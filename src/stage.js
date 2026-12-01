// The 3D picture. One body model, two ways to look at it:
//   "mirror":  a flat camera in picture pixels; the body tracker places the model on the person.
//   "explore": a perspective camera that the user turns round the model.
import * as THREE from "three";
import { decodeMesh } from "./meshdata.js";
import { clamp, lerp } from "./geometry.js";
import { LOOK, VERTEX_SHADER, FRAGMENT_SHADER } from "./shaders.js";
import { MESHES, LIMBS, INFLAMED_COLOR, GROWTH_COLOR, POUCH_COLOR } from "./config.js";

const uniform = (value) => ({ value });
const POUCH_RADIUS = 0.6;          // cm
const GROWTH_RADIUS = [0.4, 1.8];  // cm, smallest and largest
const DIMMED = 0.28;               // glow of the meshes that are not in focus
const FOCUSED = 1.35;

function buildGeometries(meta, buffer) {
  const out = {};
  for (const entry of meta.meshes) {
    const { positions, indices } = decodeMesh(buffer, entry);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    out[entry.name] = geometry;
  }
  return out;
}

function makeMaterial(style, look, shared) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uGlowColor: uniform(new THREE.Color(style.glow)),
      uLitColor: uniform(new THREE.Color(style.lit)),
      uInflamedColor: uniform(new THREE.Color(style.inflamed ?? INFLAMED_COLOR)),
      uLook: uniform(look),
      uStrength: uniform(1),
      uAlpha: uniform(1),
      uInflame: uniform(0),
      uPatchy: uniform(0),
      uFlatView: shared.flatView,
      uWorldToBody: shared.worldToBody,
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: look === LOOK.veil ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

function setLook(material, solid) {
  material.uniforms.uLook.value = solid ? LOOK.lit : LOOK.glow;
  material.blending = solid ? THREE.NormalBlending : THREE.AdditiveBlending;
  material.depthTest = solid;
  material.depthWrite = solid;
}

export function createStage({ canvas, meta, buffer }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);

  const size = { width: 2, height: 2 };
  // The camera sits back on +z and looks down -z, with a positive near plane. Raycaster starts an orthographic
  // ray on the near plane, so with a near plane of -5000 the ray would start at z = 0 and miss all of the model with z > 0.
  const flatCamera = new THREE.OrthographicCamera(0, 2, 2, 0, 1, 10000);
  flatCamera.position.z = 5000;
  flatCamera.updateMatrixWorld();   // the camera never moves again, so locate() can use its inverse before the first render
  const orbitCamera = new THREE.PerspectiveCamera(32, 1, 1, 2000);
  let mode = "explore";
  const camera = () => (mode === "mirror" ? flatCamera : orbitCamera);

  const scene = new THREE.Scene();
  const body = new THREE.Group();
  body.matrixAutoUpdate = false;
  scene.add(body);
  // The head (the skull, the mouth meshes) tilts about the top of the spine. Its matrix is set by hand: see headMatrix().
  const headGroup = new THREE.Group();
  headGroup.matrixAutoUpdate = false;
  body.add(headGroup);
  // The jaw (the mandible, the lower teeth, the tongue) opens about the jaw joint. Its meshes are moved by minus the
  // pivot, so that the group origin is the joint.
  const anchors = meta.anchors || {};
  const neckPivot = new THREE.Vector3().fromArray(anchors.neck || [0, 0, 0]);
  const jawPivot = new THREE.Vector3().fromArray(anchors.jawPivot || [0, 0, 0]);
  const jawGroup = new THREE.Group();
  jawGroup.position.copy(jawPivot);
  headGroup.add(jawGroup);

  const shared = { flatView: uniform(0), worldToBody: uniform(new THREE.Matrix4()) };
  const geometries = buildGeometries(meta, buffer);

  // Meshes that the data file does not have (for example "sigmoid" when the colon is not split) are skipped.
  const parts = MESHES.filter((style) => geometries[style.mesh]).map((style) => {
    const fixedLook = style.look ? LOOK[style.look] : null;
    const mesh = new THREE.Mesh(geometries[style.mesh], makeMaterial(style, fixedLook ?? LOOK.glow, shared));
    mesh.renderOrder = style.order;
    mesh.frustumCulled = false;
    mesh.userData.id = style.id;
    // An arm piece is not inside the body group: in Mirror mode it has its own matrix, from the tracked arm.
    if (style.arm) { mesh.matrixAutoUpdate = false; scene.add(mesh); }
    else if (style.jaw) { jawGroup.add(mesh); mesh.position.copy(jawPivot).negate(); }
    else (style.head ? headGroup : body).add(mesh);
    return { ...style, mesh, fixedLook };
  });
  const pickable = parts.filter((part) => part.group === "tract" || part.group === "accessory");

  // Markers for the condition pictures: pouches on the colon wall, and one growth.
  const ball = new THREE.SphereGeometry(1, 18, 12);
  const sites = meta.sites || { pouches: [], growth: null };
  const pouches = (sites.pouches || []).map((site) => {
    const mesh = new THREE.Mesh(ball, makeMaterial({ glow: POUCH_COLOR, lit: 0xa878c8 }, LOOK.glow, shared));
    mesh.renderOrder = 10; mesh.frustumCulled = false; mesh.visible = false;
    mesh.scale.setScalar(POUCH_RADIUS);
    mesh.position.fromArray(site.p).addScaledVector(new THREE.Vector3().fromArray(site.n), POUCH_RADIUS * 0.6);
    body.add(mesh);
    return mesh;
  });
  let growth = null;
  if (sites.growth) {
    growth = new THREE.Mesh(ball, makeMaterial({ glow: GROWTH_COLOR, lit: GROWTH_COLOR, inflamed: GROWTH_COLOR }, LOOK.glow, shared));
    growth.renderOrder = 11; growth.frustumCulled = false; growth.visible = false;
    body.add(growth);
  }
  const growthAt = sites.growth ? new THREE.Vector3().fromArray(sites.growth.p) : null;
  const growthOut = sites.growth ? new THREE.Vector3().fromArray(sites.growth.n) : null;

  // Scratch objects. The frame loop must not allocate.
  const similarity = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const userFit = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const orbit = { yaw: 0, pitch: 0.05, distance: 190, target: new THREE.Vector3(0, 4, 0) };

  function resize(width, height) {
    size.width = Math.max(2, Math.round(width));
    size.height = Math.max(2, Math.round(height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size.width, size.height, false);
    flatCamera.right = size.width;
    flatCamera.top = size.height;
    flatCamera.updateProjectionMatrix();
    orbitCamera.aspect = size.width / size.height;
    orbitCamera.updateProjectionMatrix();
  }

  function setMode(next) {
    mode = next === "mirror" ? "mirror" : "explore";
    shared.flatView.value = mode === "mirror" ? 1 : 0;
    if (mode === "explore") {
      body.matrix.identity();
      body.matrixWorldNeedsUpdate = true;
      body.visible = true;
      headMatrix(0, 0, 0, 1);
      shared.worldToBody.value.identity();
      placeArms(null);
    }
  }

  // arms: { pieceName: { a, b, tx, ty } or null } from body.js, or null. A piece with no fit stays on the trunk.
  function placeArms(arms) {
    // The arm fit puts the arm's shoulder end on the tracked shoulder. The trunk can draw its shoulder at a
    // different place: it turns with the body, and the user can change its size and position. So each arm is
    // moved by the difference, and stays on the shoulder of the trunk.
    // The same holds for the legs, with the hip as the root. The shift is stored by the name of the upper piece.
    const shift = {};
    for (const limb of LIMBS) {
      const upper = arms && arms[limb.upper];
      const anchor = meta.anchors && meta.anchors[limb.rootAnchor];
      shift[limb.upper] = [0, 0];
      shift[limb.lower] = shift[limb.upper];
      if (limb.hand) shift[limb.hand] = shift[limb.upper];
      if (!upper || !anchor) continue;
      point.fromArray(anchor).applyMatrix4(body.matrix);
      shift[limb.upper][0] = point.x - (upper.a * anchor[0] - upper.b * anchor[1] + upper.tx);
      shift[limb.upper][1] = point.y - (upper.b * anchor[0] + upper.a * anchor[1] + upper.ty);
    }
    for (const part of parts) {
      if (!part.arm) continue;
      const fit = arms && arms[part.arm];
      if (fit) {
        const scale = Math.hypot(fit.a, fit.b), move = shift[part.arm];
        part.mesh.matrix.set(fit.a, -fit.b, 0, fit.tx + move[0], fit.b, fit.a, 0, fit.ty + move[1], 0, 0, scale, 0, 0, 0, 0, 1);
      } else {
        part.mesh.matrix.copy(body.matrix);
      }
      part.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  // Mirror mode. tracked: the state object from body.js, or null when no person is in view.
  function setBody(tracked, settings) {
    if (mode !== "mirror") return;
    if (!tracked) { body.visible = false; return; }
    const fit = tracked.fit;
    // Picture pixels <- (rotation in the picture, width and height scale, shift) <- (turn about the vertical axis) <- (manual fit) <- model cm
    similarity.set(fit.xx, fit.xy, 0, fit.tx, fit.yx, fit.yy, 0, fit.ty, 0, 0, tracked.sx, 0, 0, 0, 0, 1);
    turn.makeRotationY(tracked.yaw);
    // Model +x is the left of the person and the picture is mirrored, so the x shift is reversed.
    userFit.makeScale(settings.size * settings.width, settings.size * settings.height, settings.size);
    userFit.setPosition(-settings.shiftX, settings.shiftY, 0);
    body.matrix.copy(similarity).multiply(turn).multiply(userFit);
    body.matrixWorldNeedsUpdate = true;
    body.visible = true;
    shared.worldToBody.value.copy(body.matrix).invert();
    // The trunk can be taller or shorter than the model (the learned proportion sy / sx). The head keeps its own shape:
    // its height is scaled back by sx / sy about the top of the spine, so the skull is not squashed or stretched.
    const keepShape = tracked.sy > 0 && tracked.sx > 0 ? tracked.sx / tracked.sy : 1;
    headMatrix(tracked.headRoll || 0, tracked.yaw, tracked.jaw || 0, keepShape);
    placeArms(tracked.arms);
  }

  // roll: the tilt of the head in the picture plane (rad). yaw: the turn of the body, because the head group is inside
  // that turn and a tilt in the picture plane is a tilt about the turned axis. jaw: 0 (closed) to 1 (open).
  const JAW_OPEN = 0.5;            // rad of the widest opening
  const tiltAxis = new THREE.Vector3(), tiltTurn = new THREE.Matrix4(), tiltBack = new THREE.Matrix4(), headShape = new THREE.Matrix4();
  function headMatrix(roll, yaw, jaw, keepShape) {
    tiltAxis.set(-Math.sin(yaw), 0, Math.cos(yaw));
    // The height correction is outside the tilt: the body scales the model's height after this matrix, so the two cancel.
    headGroup.matrix.makeTranslation(neckPivot.x, neckPivot.y, neckPivot.z)
      .multiply(headShape.makeScale(1, clamp(keepShape, 0.5, 2), 1))
      .multiply(tiltTurn.makeRotationAxis(tiltAxis, roll))
      .multiply(tiltBack.makeTranslation(-neckPivot.x, -neckPivot.y, -neckPivot.z));
    headGroup.matrixWorldNeedsUpdate = true;
    // The jaw turns about the joint. A positive angle about +x lowers the front of the jaw.
    jawGroup.rotation.x = clamp(jaw, 0, 1) * JAW_OPEN;
  }

  // Explore mode camera. Angles in radians, distance in cm.
  function setOrbit(next) {
    if (next.yaw !== undefined) orbit.yaw = next.yaw;
    if (next.pitch !== undefined) orbit.pitch = clamp(next.pitch, -1.2, 1.2);
    if (next.distance !== undefined) orbit.distance = clamp(next.distance, 45, 320);
    if (next.target) orbit.target.fromArray(next.target);
    const flat = Math.cos(orbit.pitch) * orbit.distance;
    orbitCamera.position.set(
      orbit.target.x + Math.sin(orbit.yaw) * flat,
      orbit.target.y + Math.sin(orbit.pitch) * orbit.distance,
      orbit.target.z + Math.cos(orbit.yaw) * flat);
    orbitCamera.lookAt(orbit.target);
  }
  setOrbit({});

  // picture: from content.js (levels, focus, pattern, pouches, inflamedPouches, growth).
  function applyPicture(picture, settings) {
    const solid = settings.look === "solid";
    const solidStrength = Math.min(1.25, 0.6 + 0.4 * settings.brightness);
    const focus = new Set(picture.focus);
    const hasFocus = focus.size > 0;
    const shown = { tract: true, accessory: settings.accessory, skeleton: settings.skeleton, outline: settings.outline, veil: mode === "mirror" };

    for (const part of parts) {
      const uniforms = part.mesh.material.uniforms;
      part.mesh.visible = (shown[part.group] === true || focus.has(part.id)) && (!part.arm || body.visible);
      if (part.fixedLook === null) setLook(part.mesh.material, solid);
      const inFocus = focus.has(part.id);
      const attention = !hasFocus || part.group === "outline" ? 1 : inFocus ? FOCUSED : DIMMED;
      uniforms.uStrength.value = solid && part.fixedLook === null
        ? solidStrength * (hasFocus && !inFocus ? 0.55 : 1)
        : settings.brightness * part.gain * attention;
      // The veil has a front and a back surface. Two layers of this alpha give 1 - real in total.
      uniforms.uAlpha.value = part.fixedLook === LOOK.veil ? 1 - Math.sqrt(clamp(settings.real, 0, 1)) : 1;
      uniforms.uInflame.value = picture.levels[part.id] || 0;
      uniforms.uPatchy.value = picture.pattern === "patchy" ? 1 : 0;
    }

    pouches.forEach((mesh, index) => {
      mesh.visible = index < picture.pouches;
      setLook(mesh.material, solid);
      mesh.material.uniforms.uStrength.value = solid ? solidStrength : settings.brightness * 1.2;
      mesh.material.uniforms.uInflame.value = index < picture.inflamedPouches ? 1 : 0;
    });
    if (growth) {
      growth.visible = picture.growth > 0;
      const radius = lerp(GROWTH_RADIUS[0], GROWTH_RADIUS[1], clamp(picture.growth, 0, 1));
      growth.scale.setScalar(radius);
      growth.position.copy(growthAt).addScaledVector(growthOut, radius * 0.5);
      setLook(growth.material, solid);
      growth.material.uniforms.uStrength.value = solid ? solidStrength : settings.brightness * 1.5;
    }
  }

  const mirrored = () => mode === "mirror";

  // Where a body point (cm) is on the heads-up layer, in pixels. The heads-up layer is never mirrored by CSS.
  function locate(bodyPoint, onHead = false) {
    point.fromArray(bodyPoint);
    if (onHead) point.applyMatrix4(headGroup.matrix);
    point.applyMatrix4(body.matrix).project(camera());
    const x = ((point.x + 1) / 2) * size.width;
    return { x: mirrored() ? size.width - x : x, y: ((1 - point.y) / 2) * size.height, behind: point.z > 1 };
  }

  // The id of the organ mesh at a point of the heads-up layer, or null.
  function pick(x, y) {
    if (!body.visible) return null;
    const pictureX = mirrored() ? size.width - x : x;
    pointerNdc.set((pictureX / size.width) * 2 - 1, 1 - (y / size.height) * 2);
    scene.updateMatrixWorld();
    camera().updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera());
    const hits = raycaster.intersectObjects(pickable.filter((part) => part.mesh.visible).map((part) => part.mesh), false);
    return hits.length ? hits[0].object.userData.id : null;
  }

  function render() {
    renderer.render(scene, camera());
  }

  // Part of the picture that has paint on it, and its mean colour. Call it immediately after render(). Used by the checks.
  function coverage() {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let painted = 0, red = 0, green = 0, blue = 0, sx = 0, sy = 0, light = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const value = pixels[i] + pixels[i + 1] + pixels[i + 2];
      if (value + pixels[i + 3] > 12) painted++;
      red += pixels[i]; green += pixels[i + 1]; blue += pixels[i + 2];
      if (value > 40) { const p = i / 4; sx += (p % w) * value; sy += Math.floor(p / w) * value; light += value; }
    }
    const total = w * h;
    return {
      painted: painted / total, red: red / total, green: green / total, blue: blue / total,
      centreX: light ? sx / light / w : 0, centreY: light ? sy / light / h : 0,
    };
  }

  return {
    size, orbit, resize, setMode, setBody, setOrbit, applyPicture, locate, pick, render, coverage,
    get mode() { return mode; },
    get bodyVisible() { return body.visible; },
    meshIds: parts.map((part) => part.id),
    isHeadMesh: (id) => parts.some((part) => part.id === id && part.head === true),
  };
}
