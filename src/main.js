// Page start-up, the controls, and the frame loop.
import { createSettings, SCHEMA, FIT_KEYS } from "./settings.js";
import { createStage } from "./stage.js";
import { createBodyFollower } from "./body.js";
import { createOverlay } from "./overlay.js";
import { loadPoseTracker, readPose } from "./trackers.js";
import { demoPose, demoPlacement, demoJaw } from "./demo.js";
import { loadFaceTracker, faceCrop, readJawScore, createJawCalibration, FACE_SIZE } from "./face.js";
import { validateContent, conditionPicture, organPicture, combinePictures, organsInCondition } from "./content.js";
import { meshesForPart, PART_LABEL_POINT, ARM_PIECES, shortName } from "./config.js";
import { videoInputs, chosenCamera, cameraConstraints, cameraGone, cameraForgotten } from "./cameras.js";
import { renderList, renderChips, renderRange, markSelected, markRelated, cardSummary, renderOrganCard, renderConditionCard, renderEmptyCard } from "./cards.js";

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const DEMO = query.has("demo");
// ?debug shows the tracker points and the fit numbers in Mirror mode. It is for camera tests.
const DEBUG = query.has("debug");
const BODY_LOST_MS = 400;      // keep the model for a short time when the tracker misses a frame

const stageEl = el("stage"), video = el("video"), statusEl = el("status");
let faceLoading = false;
let storage = null;
try { storage = window.localStorage; } catch { /* storage is blocked: settings last for this visit only */ }
const settings = createSettings(storage);

// What the user selected. Nothing here is saved, and nothing here is about the user's health.
const app = { mode: null, organId: null, conditionId: null, step: 0, stream: null, tracker: null, face: null, needsDraw: true };
let view = null;               // { content, meta, stage, overlay, follower, ... }, made one time

function setStatus(text, tone = "") {
  if (statusEl.textContent !== text) statusEl.textContent = text;
  statusEl.dataset.tone = tone;
  // A problem always shows, also when the user closed the pill.
  if (tone === "bad") showStatusPill(true);
  // While the boot-up screen is shown, it shows the same step text (the status line is the one that is read aloud).
  const bootStep = el("boot-step");
  if (!el("boot").hidden && bootStep.textContent !== text) bootStep.textContent = text;
}

// The boot-up screen: from "Start the X-ray" until the picture is ready. It stays for at least BOOT_MIN_MS, so that it
// does not flash for a start that is very fast.
const BOOT_MIN_MS = 900;
let bootShownAt = 0, bootTimer = 0;
function showBoot(on) {
  const boot = el("boot");
  clearTimeout(bootTimer);
  if (on) {
    if (boot.hidden) bootShownAt = performance.now();
    boot.hidden = false;
    el("welcome").hidden = true;
    return;
  }
  if (boot.hidden) return;
  bootTimer = setTimeout(() => { boot.hidden = true; }, Math.max(0, BOOT_MIN_MS - (performance.now() - bootShownAt)));
}

// ---------- display settings ----------
const FORMATS = {
  percent: (value) => Math.round(value * 100) + "%",
  cm: (value) => (value > 0 ? "+" : "") + value.toFixed(1) + " cm",
};

function bindSettings() {
  const controls = [...document.querySelectorAll("[data-setting]")];
  for (const control of controls) {
    const key = control.dataset.setting;
    if (!Object.hasOwn(SCHEMA, key)) continue;
    const rule = SCHEMA[key];
    if (control.type === "range") { control.min = rule.min; control.max = rule.max; control.step = rule.step; }
    control.addEventListener(control.type === "range" ? "input" : "change", () => {
      if (control.type === "checkbox") settings.set(key, control.checked);
      else if (control.type === "radio") { if (control.checked) settings.set(key, control.value); }
      else if (control.type === "range") settings.set(key, Number(control.value));
      else settings.set(key, control.value);
    });
  }
  el("fit-reset").addEventListener("click", () => settings.resetKeys(FIT_KEYS));
  const refresh = (state) => {
    for (const control of controls) {
      const value = state[control.dataset.setting];
      if (control.type === "checkbox") control.checked = value;
      else if (control.type === "radio") control.checked = control.value === value;
      else control.value = value;
    }
    for (const output of document.querySelectorAll("output[data-for]")) {
      output.textContent = FORMATS[output.dataset.format](state[output.dataset.for]);
    }
    app.needsDraw = true;
  };
  settings.onChange(refresh);
  refresh(settings.state);
}

// ---------- data ----------
async function fetchChecked(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} gave HTTP ${response.status}`);
  return response;
}

// The view owns the WebGL context and the page listeners, so the page makes it one time only.
// The promise is kept, so two starts at the same time use one load. A load that fails can be tried again.
let viewPromise = null;
function getView() {
  if (!viewPromise) viewPromise = loadView().catch((error) => { viewPromise = null; throw error; });
  return viewPromise;
}

async function loadView() {
  const [content, meta, buffer] = await Promise.all([
    fetchChecked("content/gut.json").then((response) => response.json()),
    fetchChecked("data/meta.json").then((response) => response.json()),
    fetchChecked("data/meshes.bin").then((response) => response.arrayBuffer()),
  ]);
  const problems = validateContent(content, meta.meshes.map((mesh) => mesh.name));
  if (problems.length) throw new Error("The content file has problems: " + problems.slice(0, 3).join(" "));

  const stage = createStage({ canvas: el("gl"), meta, buffer });
  const overlay = createOverlay(el("hud"), content.organs, meta.labels);
  const follower = createBodyFollower(meta.anchors);
  // "view" is set here, before the first resize and the first selection, which both use it.
  view = { content, meta, stage, overlay, follower, lostAt: 0, lastPose: null, lastVideoTime: -1, lastNow: performance.now(), orbitGoal: null };

  const fitToStage = () => {
    stage.resize(stageEl.clientWidth, stageEl.clientHeight);
    overlay.resize(stageEl.clientWidth, stageEl.clientHeight);
    // A resize clears the canvas. In Mirror mode the stored pose is in picture fractions, so it is still correct.
    if (app.mode === "mirror" && view.lastPose) drawMirror(performance.now(), 0, view.lastPose);
    else if (app.mode === "explore") drawExplore();
    app.needsDraw = true;
  };
  new ResizeObserver(fitToStage).observe(stageEl);
  fitToStage();

  // Draft content is marked in the bottom bar (there is no banner). The mark goes away only when reviewStatus no longer starts with DRAFT.
  el("draft").hidden = !content.reviewStatus.trim().toUpperCase().startsWith("DRAFT");
  el("stage-caption").textContent = content.notice.caption;
  el("notice-short").textContent = content.notice.short;
  el("notice-help").textContent = content.notice.help;
  // All safety text comes from the content file, so it is in the clinical review and in the content tests.
  el("notice-compact").textContent = content.notice.compact;
  el("about-short").textContent = content.notice.short;
  el("about-help").textContent = content.notice.help;
  el("notice-model").textContent = content.notice.model;
  // A second click on the selected entry clears it. A condition and an organ can be selected together.
  renderList(el("organ-list"), content.organs, (id) => select({ organId: app.organId === id ? null : id }));
  renderChips(el("condition-list"), content.conditions, shortName, (id) => select({ conditionId: app.conditionId === id ? null : id, step: 0 }));
  el("clear").addEventListener("click", () => { select({ organId: null, conditionId: null }); const first = document.querySelector("#condition-list .cond"); if (first) first.focus(); });
  bindPointer();
  select({ organId: null, conditionId: null });
  return view;
}

// ---------- selection ----------
// A condition and an organ work together: with both selected, the picture shows the condition and keeps the organ in focus.
function currentPicture() {
  const { content } = view;
  const condition = content.conditions.find((entry) => entry.id === app.conditionId);
  const organ = content.organs.find((entry) => entry.id === app.organId);
  return combinePictures(condition ? conditionPicture(condition, app.step) : null, organ ? organPicture(organ) : null);
}

// change: { organId } and/or { conditionId, step }. A key that is not in change keeps its value; null clears it.
function select(change) {
  const { content } = view;
  if (Object.hasOwn(change, "organId")) app.organId = change.organId || null;
  const conditionBefore = app.conditionId;
  if (Object.hasOwn(change, "conditionId")) { app.conditionId = change.conditionId || null; app.step = change.step || 0; }
  const organ = content.organs.find((entry) => entry.id === app.organId) || null;
  const condition = content.conditions.find((entry) => entry.id === app.conditionId) || null;
  if (!organ) app.organId = null;
  if (!condition) app.conditionId = null;

  markSelected(el("organ-list"), app.organId);
  markSelected(el("condition-list"), app.conditionId);
  // The organs that the selected condition involves are marked in the organ list.
  const related = organsInCondition(content.organs, condition);
  markRelated(el("organ-list"), related);
  el("organ-hint").hidden = related.length === 0;
  el("clear").hidden = !organ && !condition;
  // A condition picture can be on the person's own camera picture. The caption on the picture says what it is.
  // It shows for a few seconds when a condition is selected (see showCaption).
  if (!condition) hideCaption();
  else if (condition.id !== conditionBefore) showCaption();
  renderSelected(organ, condition);

  // The card: its summary line is always in view (the card starts collapsed); the body holds the condition, then the organ.
  const summary = cardSummary(organ, condition);
  el("card-eyebrow").textContent = summary.eyebrow;
  el("card-title").textContent = summary.title;
  // The card body is in a closed <details> at the start, so it is not read aloud. This line says what is selected.
  el("card-live").textContent = `${summary.eyebrow}: ${summary.title}`;
  el("card-more").textContent = "More";
  const card = el("card");
  const parts = [];
  if (condition) {
    const box = document.createElement("section");
    renderConditionCard(box, content, condition, {
      onLinked: (id) => select({ conditionId: id, step: 0 }),
    });
    parts.push(box);
  }
  if (organ) {
    const box = document.createElement("section");
    renderOrganCard(box, content, organ);
    parts.push(box);
  }
  if (parts.length) card.replaceChildren(...parts);
  else renderEmptyCard(card, app.mode);
  // The range slider of the condition sits under the condition chips, not in the card. It is built again only when this
  // call sets the condition (that also resets the step). An organ change keeps the box, so an open step text stays open.
  if (Object.hasOwn(change, "conditionId")) {
    renderRange(el("condition-range"), content, condition, {
      step: app.step,
      onStep: (index) => { app.step = index; app.needsDraw = true; showCaption(); },
    });
  }

  // No camera view: move the camera toward the selected organ, or to the gut for a condition.
  let goal = { target: [0, 6, 0], distance: 190 };
  if (organ) {
    const first = organ.parts[0];
    const at = view.meta.labels[PART_LABEL_POINT[first] || first];
    if (at) goal = { target: [at[0] * 0.5, at[1], 0], distance: 120 };
  } else if (condition) {
    goal = { target: [0, -8, 0], distance: 130 };
  }
  view.orbitGoal = goal;
  app.needsDraw = true;
}

// The Selected bar: one chip for the condition and one for the organ. Each chip clears its own selection.
function renderSelected(organ, condition) {
  const chips = [];
  const chip = (kind, label, fullName, clear) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sel-chip " + kind;
    button.setAttribute("aria-label", "Remove " + fullName);
    button.append(document.createTextNode(label));
    const x = document.createElement("span");
    x.className = "sel-chip-x";
    x.setAttribute("aria-hidden", "true");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    button.append(x);
    button.addEventListener("click", clear);
    chips.push(button);
  };
  const fullName = (entry, short) => (short === entry.name ? short : `${short}, ${entry.name}`);
  // After a chip removes itself, the focus goes to the same entry in the list, so a keyboard user does not lose the place.
  const focusEntry = (selector) => { const target = document.querySelector(selector); if (target) target.focus(); };
  if (condition) {
    const id = condition.id;
    chip("condition", shortName(condition), fullName(condition, shortName(condition)), () => { select({ conditionId: null }); focusEntry(`#condition-list .cond[data-id="${id}"]`); });
  }
  if (organ) {
    const id = organ.id;
    chip("organ", organ.name, organ.name, () => { select({ organId: null }); focusEntry(`#organ-list .pick[data-id="${id}"]`); });
  }
  el("selected-chips").replaceChildren(...chips);
  el("selected-empty").hidden = chips.length > 0;
}

// "Example diagram. This is not your body." shows for CAPTION_MS when a condition or its step changes, then fades.
const CAPTION_MS = 3000;
let captionTimer = 0;
function showCaption() {
  const caption = el("stage-caption");
  clearTimeout(captionTimer);
  caption.hidden = false;
  caption.classList.remove("faded");
  captionTimer = setTimeout(() => caption.classList.add("faded"), CAPTION_MS);
}
function hideCaption() {
  clearTimeout(captionTimer);
  el("stage-caption").hidden = true;
}

function organOfMesh(meshId) {
  return view.content.organs.find((organ) => organ.parts.some((part) => meshesForPart(part).includes(meshId)));
}

// ---------- pointer: turn the model (Explore), touch an organ (both modes) ----------
function bindPointer() {
  const pointers = new Map();
  let moved = 0, pinch = 0;
  const place = (event) => {
    const box = stageEl.getBoundingClientRect();
    return { x: event.clientX - box.left - stageEl.clientLeft, y: event.clientY - box.top - stageEl.clientTop };
  };
  stageEl.addEventListener("pointerdown", (event) => {
    if (!app.mode || event.target.closest("button, a")) return;
    pointers.set(event.pointerId, place(event));
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) { const [p, q] = [...pointers.values()]; pinch = Math.hypot(p.x - q.x, p.y - q.y); }
    stageEl.setPointerCapture(event.pointerId);
  });
  stageEl.addEventListener("pointermove", (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const now = place(event);
    pointers.set(event.pointerId, now);
    moved += Math.abs(now.x - before.x) + Math.abs(now.y - before.y);
    if (app.mode !== "explore") return;
    const orbit = view.stage.orbit;
    view.orbitGoal = null;
    if (pointers.size === 1) {
      view.stage.setOrbit({ yaw: orbit.yaw - (now.x - before.x) * 0.008, pitch: orbit.pitch + (now.y - before.y) * 0.006 });
    } else if (pointers.size === 2) {
      const [p, q] = [...pointers.values()];
      const spread = Math.hypot(p.x - q.x, p.y - q.y);
      if (pinch > 0 && spread > 0) view.stage.setOrbit({ distance: orbit.distance * (pinch / spread) });
      pinch = spread;
    }
    app.needsDraw = true;
  });
  const release = (event) => {
    const at = pointers.get(event.pointerId);
    if (!at) return;
    pointers.delete(event.pointerId);
    if (event.type === "pointerup" && moved < 6 && pointers.size === 0) {
      const organ = organOfMesh(view.stage.pick(at.x, at.y));
      if (organ) select({ organId: organ.id });
    }
  };
  stageEl.addEventListener("pointerup", release);
  stageEl.addEventListener("pointercancel", release);
  stageEl.addEventListener("wheel", (event) => {
    if (app.mode !== "explore") return;
    event.preventDefault();
    view.orbitGoal = null;
    view.stage.setOrbit({ distance: view.stage.orbit.distance * Math.exp(event.deltaY * 0.0012) });
    app.needsDraw = true;
  }, { passive: false });
}

// ---------- drawing ----------
function drawMirror(now, elapsedMs, pose) {
  const { stage, overlay, follower } = view;
  const { width, height } = stage.size;
  view.lastPose = pose;
  const found = pose ? follower.follow(pose.landmarks, pose.world, elapsedMs, width, height) : false;
  if (found) view.lostAt = 0;
  else if (follower.state.found) {
    if (!view.lostAt) view.lostAt = now;
    if (now - view.lostAt > BODY_LOST_MS) follower.lose();
  }
  const picture = currentPicture();
  stage.setBody(follower.state.found ? follower.state : null, settings.state);
  stage.applyPicture(picture, settings.state);
  stage.render();
  overlay.draw({ stage, focus: picture.focus, showLabels: settings.state.labels, posePoints: (DEMO || DEBUG) && pose ? pose.landmarks : null });
}

function drawExplore() {
  const { stage, overlay } = view;
  if (view.orbitGoal) {
    // Move the camera toward its goal. Stop when it is near.
    const orbit = stage.orbit, goal = view.orbitGoal, k = 0.14;
    const target = [0, 1, 2].map((axis) => orbit.target.getComponent(axis) + (goal.target[axis] - orbit.target.getComponent(axis)) * k);
    const distance = orbit.distance + (goal.distance - orbit.distance) * k;
    stage.setOrbit({ target, distance });
    const near = [0, 1, 2].every((axis) => Math.abs(target[axis] - goal.target[axis]) < 0.05);
    if (near && Math.abs(distance - goal.distance) < 0.3) view.orbitGoal = null;
    else app.needsDraw = true;
  }
  const picture = currentPicture();
  stage.applyPicture(picture, settings.state);
  stage.render();
  overlay.draw({ stage, focus: picture.focus, showLabels: settings.state.labels, posePoints: null });
}

// ?debug only: a log of the tracker points and the fit, one row for each camera picture, that the user can save as a file
// and send for a diagnosis. It holds numbers only (no picture). It is made in the page and saved by the user; nothing is sent.
const LOG = DEBUG ? [] : null;
const LOG_LIMIT = 4000;
const LOG_POINTS = [0, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28];   // nose, ears, mouth, shoulders, elbows, wrists, hand points, hips, knees, ankles
const round3 = (value) => Math.round(value * 1000) / 1000;
function logRow(now, pose, state) {
  const points = pose && pose.landmarks ? LOG_POINTS.map((index) => {
    const p = pose.landmarks[index];
    return p ? [round3(p.x), round3(p.y), round3(p.visibility ?? 0)] : null;
  }) : null;
  return {
    t: Math.round(now), points,
    fit: { found: state.found, fromHips: state.fromHips, usedHips: state.usedHips, sx: round3(state.sx), sy: round3(state.sy),
      ratio: round3(state.ratio), yaw: round3(state.yaw), roll: round3(state.headRoll), jaw: round3(state.jaw), hipScale: round3(state.hipScale),
      limbs: Object.values(state.arms).filter(Boolean).length },
  };
}
function saveLog() {
  const blob = new Blob([JSON.stringify({ points: LOG_POINTS, stage: view ? view.stage.size : null, rows: LOG })], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "gastro-xray-tracking-log.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
if (DEBUG && !DEMO) {
  const button = document.createElement("button");
  button.type = "button"; button.className = "text-button"; button.textContent = "Save the tracking log (numbers only)";
  button.addEventListener("click", saveLog);
  // In the footer: the status is now a pill inside the picture, where the canvas would cover a button.
  document.querySelector(".footer-line").prepend(button);
}

// The face tracker runs on every second camera picture, on a crop around the face. It sets view.jaw (0 to 1, or null).
const faceCanvas = document.createElement("canvas");
faceCanvas.width = faceCanvas.height = FACE_SIZE;
const faceContext = faceCanvas.getContext("2d", { willReadFrequently: false });
let faceTick = 0, faceFailures = 0, lastFaceAt = 0;
const jawCalibration = createJawCalibration();
const FACE_GAP_MAX_MS = 250;   // the closed level of the mouth of the person in front of the camera
const FACE_LOAD_MS = 30000;
const FACE_MAX_FAILURES = 5;   // in a row. Then the face tracker is switched off (the jaw stays closed) and can load again later.
function detectFace(now) {
  if (!app.face || ++faceTick % 2) return;
  // With the hip fit the shoulders (and the head) are out of the picture: the crop would be built from guessed points.
  if (view.follower.state.fromHips) { view.jaw = null; lastFaceAt = 0; return; }
  const crop = view.lastPose && video.videoWidth ? faceCrop(view.lastPose.landmarks, video.videoWidth, video.videoHeight) : null;
  if (!crop) { view.jaw = null; lastFaceAt = 0; return; }
  try {
    faceContext.drawImage(video, crop.x, crop.y, crop.size, crop.size, 0, 0, FACE_SIZE, FACE_SIZE);
    // The time since the last face reading is capped: after a pause (no face, or no person) the closed level must not jump.
    view.jaw = jawCalibration.update(readJawScore(app.face.detectForVideo(faceCanvas, now)), lastFaceAt ? Math.min(now - lastFaceAt, FACE_GAP_MAX_MS) : 0);
    lastFaceAt = now;
    faceFailures = 0;
  } catch (error) {
    view.jaw = null;           // a face tracker that fails must not stop the picture
    if (++faceFailures >= FACE_MAX_FAILURES) {
      console.warn("Face tracker switched off, the jaw stays closed:", error && error.message ? error.message : error);
      app.face = null;
      faceFailures = 0;
    }
  }
}

function frame() {
  requestAnimationFrame(frame);
  if (!view || !app.mode) return;
  try {
    if (app.mode === "explore") {
      if (!app.needsDraw) return;
      app.needsDraw = false;
      drawExplore();
      return;
    }
    const now = performance.now(), elapsed = now - view.lastNow;
    if (DEMO) {
      view.lastNow = now;
      view.follower.setJaw(demoJaw(now / 1000), elapsed);
      drawMirror(now, elapsed, demoPose(now / 1000, view.meta.anchors, view.stage.size.width, view.stage.size.height));
      return;
    }
    if (!app.tracker || video.readyState < 2) return;
    // The trackers run only for a new camera picture. The model is drawn at every screen refresh: with no new
    // picture, the follower moves on toward the last tracked pose, so the motion stays smooth between the pictures.
    let newPicture = false;
    if (video.currentTime !== view.lastVideoTime) {
      newPicture = true;
      view.lastVideoTime = video.currentTime;
      view.lastPose = readPose(app.tracker.detectForVideo(video, now));
      detectFace(now);
    }
    view.lastNow = now;
    view.follower.setJaw(view.jaw, elapsed);
    drawMirror(now, elapsed, view.lastPose);
    const state = view.follower.state;
    let numbers = "";
    if (DEBUG && state.found) {
      const pieces = Object.values(state.arms).filter(Boolean).length;
      numbers = ` [width ${state.sx.toFixed(2)} px/cm, height ${state.sy.toFixed(2)} px/cm, proportion ${state.ratio.toFixed(2)}, `
        + `turn ${Math.round(state.yaw * 57.3)} deg, limb pieces tracked ${pieces} of ${ARM_PIECES.length}, hip fit ${state.fromHips ? "on" : "off"}]`;
    }
    if (LOG && newPicture && LOG.length < LOG_LIMIT) LOG.push(logRow(now, view.lastPose, state));
    if (!state.found) setStatus("No person found. Stand back so that the camera can see your shoulders and your hips.", "bad");
    else if (state.fromHips) setStatus("Tracking your hips. Your shoulders are out of the picture. Stand back to show the whole body." + numbers, "ok");
    else if (!state.usedHips) setStatus("Tracking your shoulders. Stand back to show your hips for a better fit." + numbers, "ok");
    else setStatus("Tracking your body." + numbers, "ok");
  } catch (error) {
    setStatus("The picture stopped with an error: " + (error && error.message ? error.message : error), "bad");
  }
}

// ---------- modes ----------
function stopCamera() {
  if (app.stream) for (const track of app.stream.getTracks()) track.stop();
  app.stream = null;
  video.srcObject = null;
}

function showMode(mode) {
  // A new view has new instructions in the status pill: it opens again if the user closed it in the other view.
  if (app.mode !== mode) showStatusPill(true);
  app.mode = mode;
  stageEl.dataset.mode = mode;
  el("welcome").hidden = true;
  showBoot(false);
  if (app.conditionId) showCaption();   // a condition picture appears in this view now: the caption shows for 3 s
  for (const button of document.querySelectorAll(".modes [data-mode]")) {
    const on = button.dataset.mode === mode;
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.disabled = false;
  }
  el("fit-box").hidden = mode !== "mirror";
  el("real-row").hidden = mode !== "mirror";
  view.stage.setMode(mode);
  if (!app.organId && !app.conditionId) renderEmptyCard(el("card"), mode);
  app.needsDraw = true;
}

const MIRROR_BUTTONS = '.modes [data-mode="mirror"], #start-mirror';
// Each start takes a new number. A start that sees a newer number stops: the user selected something else.
// So the 3D model is always available, also while the camera permission prompt is open.
let startToken = 0;

async function enterExplore(reason) {
  try {
    await getView();
    stopCamera();
    view.lastPose = null;      // an old pose must not be drawn when the mirror starts again
    view.jaw = null;           // and an old jaw value must not open the mouth of the next person
    jawCalibration.reset(); lastFaceAt = 0;
    view.follower.lose();
    stageEl.style.setProperty("--aspect", "1");
    showMode("explore");
    setStatus(reason || "No camera view. Drag to turn the model. No camera is in use.", reason ? "bad" : "ok");
  } catch (error) {
    setStatus("Could not load the model: " + (error && error.message ? error.message : error), "bad");
    // No view could be shown: take the boot screen away and let the user try again from the welcome screen.
    showBoot(false);
    if (app.mode === null) el("welcome").hidden = false;
    for (const button of document.querySelectorAll(MIRROR_BUTTONS)) button.disabled = false;
  }
}

async function startExplore(reason) {
  startToken++;                // stops a mirror start that is in progress
  await enterExplore(reason);
}

// The camera was unplugged or its permission was removed while the mirror was in use.
// (A camera that stops during a start is found by the check at the end of startMirror.)
function onCameraEnded() {
  if (app.mode === "mirror") startExplore("The camera stopped. This is the view with no camera.");
}

// ---------- camera choice ----------
// The list of cameras. The box shows only when the computer has more than one camera.
async function refreshCameras() {
  const select = el("camera"), box = el("camera-box");
  if (DEMO || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) { box.hidden = true; return; }
  let list = [];
  try { list = videoInputs(await navigator.mediaDevices.enumerateDevices()); } catch { /* no list: the default camera stays */ }
  select.replaceChildren(...list.map((camera) => new Option(camera.label, camera.id)));
  const track = app.stream && app.stream.getVideoTracks()[0];
  const active = track && track.getSettings ? track.getSettings().deviceId : "";
  select.value = chosenCamera(active, list) || chosenCamera(settings.state.camera, list) || (list[0] ? list[0].id : "");
  box.hidden = list.length < 2;
}

// The saved camera can be gone (unplugged). Then the default camera is used and the choice is forgotten.
async function openCamera() {
  const wanted = settings.state.camera;
  try {
    return await navigator.mediaDevices.getUserMedia(cameraConstraints(wanted));
  } catch (error) {
    if (!wanted || !cameraGone(error)) throw error;
    // A camera that does not exist any more is forgotten. A busy camera stays saved: it can be free later.
    if (cameraForgotten(error)) settings.set("camera", "");
    return navigator.mediaDevices.getUserMedia(cameraConstraints(""));
  }
}

// The camera picture can change shape, for example when a phone is turned.
video.addEventListener("resize", () => {
  if (app.mode === "mirror" && video.videoWidth && video.videoHeight) stageEl.style.setProperty("--aspect", (video.videoWidth / video.videoHeight).toFixed(4));
});

async function startMirror() {
  const token = ++startToken;
  const replaced = () => token !== startToken;
  for (const button of document.querySelectorAll(MIRROR_BUTTONS)) button.disabled = true;
  let step = "model";
  showBoot(true);
  try {
    setStatus("Loading the model…");
    await getView();
    if (replaced()) return;
    view.jaw = null;
    jawCalibration.reset(); lastFaceAt = 0;   // a new start can be a new person or a new camera
    if (DEMO) {
      stageEl.style.setProperty("--aspect", "1.3333");
      showMode("mirror");
      setStatus("Demo scene. No camera is in use.", "ok");
      return;
    }
    step = "camera";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("this browser does not give a camera to this page");
    setStatus("Waiting for camera permission…");
    // A change of camera: some cameras cannot be opened twice, so the old one is closed first.
    if (app.stream) stopCamera();
    const stream = await openCamera();
    if (replaced()) { for (const track of stream.getTracks()) track.stop(); return; }
    stopCamera();
    app.stream = stream;
    for (const track of stream.getTracks()) track.addEventListener("ended", onCameraEnded);
    video.srcObject = stream;
    await video.play();
    if (replaced()) return;
    refreshCameras();          // after the permission, the browser gives the names of the cameras
    step = "body tracker";
    setStatus("Loading the body tracker. The first time takes some seconds…");
    if (!app.tracker) app.tracker = await loadPoseTracker();
    if (replaced()) return;
    // The face tracker loads in the background. Without it the jaw stays closed; the X-ray works as before.
    if (!app.face && !faceLoading) {
      faceLoading = true;
      // A load that stalls must not block the next try, so it has a time limit.
      const limit = new Promise((resolve, reject) => setTimeout(() => reject(new Error("the face tracker took too long to load")), FACE_LOAD_MS));
      Promise.race([loadFaceTracker(), limit])
        .then((tracker) => { app.face = tracker; })
        .catch((error) => console.warn("Face tracker not loaded, the jaw stays closed:", error && error.message ? error.message : error))
        .finally(() => { faceLoading = false; });
    }
    if (!stream.getTracks().some((track) => track.readyState === "live")) throw new Error("the camera stopped");
    if (video.videoWidth && video.videoHeight) stageEl.style.setProperty("--aspect", (video.videoWidth / video.videoHeight).toFixed(4));
    showMode("mirror");
    setStatus("Stand back so that the camera can see your shoulders and your hips.");
  } catch (error) {
    if (replaced()) return;    // the user selected the 3D model during this start
    stopCamera();
    const blocked = error && (error.name === "NotAllowedError" || error.name === "SecurityError");
    const why = blocked ? "The camera is blocked, so this is the view with no camera. Drag to turn the model."
      : `Could not start the ${step} (${error && error.message ? error.message : error}). This is the view with no camera.`;
    if (step === "model") setStatus("Could not load the model: " + (error && error.message ? error.message : error), "bad");
    else await enterExplore(why);
  } finally {
    // A start that was replaced leaves the buttons to the newer start. Otherwise a click could open a third camera request.
    if (!replaced()) {
      for (const button of document.querySelectorAll(MIRROR_BUTTONS)) button.disabled = false;
      showBoot(false);
      if (app.mode === null) el("welcome").hidden = false;   // the start failed before any view was shown: the user can try again
    }
    refreshCameras();          // the drop-down shows the camera that is really open
  }
}

// ---------- the safety notice ----------
// The X hides the notice for this visit only (sessionStorage). It shows again on the next visit, and the Safety button
// in the footer shows it again now. The same text is always in the About tab.
const NOTICE_KEY = "gastro-xray/notice-closed";
function bindNotice() {
  const notice = el("notice"), close = el("notice-close"), open = el("notice-open");
  let session = null;
  try { session = window.sessionStorage; } catch { /* blocked: the notice can still be closed for this page */ }
  const show = (visible) => {
    notice.hidden = !visible;
    open.hidden = visible;
    try { if (session) { if (visible) session.removeItem(NOTICE_KEY); else session.setItem(NOTICE_KEY, "1"); } } catch { /* storage full or blocked */ }
  };
  let closed = false;
  try { closed = Boolean(session && session.getItem(NOTICE_KEY) === "1"); } catch { closed = false; }
  notice.hidden = closed;
  open.hidden = !closed;
  close.addEventListener("click", () => { show(false); open.focus(); });
  open.addEventListener("click", () => { show(true); close.focus(); });
}

// ---------- tabs ----------
function bindTabs() {
  const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
  const show = (selected, focus) => {
    for (const tab of tabs) {
      const on = tab === selected;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      el(tab.getAttribute("aria-controls")).hidden = !on;
    }
    if (focus) selected.focus();
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => show(tab, false));
    tab.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step) { event.preventDefault(); show(tabs[(index + step + tabs.length) % tabs.length], true); }
    });
  });
}

// ---------- start ----------
bindTabs();
// The X on the status pill. The pill goes out of view; its text stays in the page for a screen reader. The X itself
// leaves the Tab order while the pill is closed, so the keyboard cannot land on a control that cannot be seen.
function showStatusPill(on) {
  el("status-box").classList.toggle("closed", !on);
  el("status-close").tabIndex = on ? 0 : -1;
}
el("status-close").addEventListener("click", () => showStatusPill(false));

// Full screen. The class "full" makes the picture fill the screen on every device. Where the browser can, the page also
// goes into real full screen, which hides the browser bar (an iPhone cannot do this for a page; it gets the class only).
function bindFullScreen() {
  const wrap = el("stage-wrap"), button = el("stage-full");
  const request = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
  const fullElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const exitNative = () => (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  const set = (on) => {
    wrap.classList.toggle("full", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute("aria-label", on ? "Leave full screen" : "Show the picture in full screen");
    document.documentElement.classList.toggle("stage-is-full", on);
  };
  button.addEventListener("click", () => {
    const on = !wrap.classList.contains("full");
    set(on);
    if (on && request) {
      // The class already shows the full picture, so a refusal (for example in a frame) changes nothing for the user.
      try { Promise.resolve(request.call(wrap, { navigationUI: "hide" })).catch(() => {}); } catch { /* not allowed here */ }
    } else if (!on && fullElement()) {
      try { Promise.resolve(exitNative()).catch(() => {}); } catch { /* already out */ }
    }
  });
  // The user left real full screen with Esc or the back gesture: take the class away too.
  // A request that was still open when the user clicked again ends in real full screen with no class: leave it.
  const sync = () => {
    if (!fullElement() && wrap.classList.contains("full")) set(false);
    else if (fullElement() === wrap && !wrap.classList.contains("full")) { try { Promise.resolve(exitNative()).catch(() => {}); } catch { /* already out */ } }
  };
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  // With the class only (no real full screen), Esc leaves too.
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && wrap.classList.contains("full") && !fullElement()) set(false); });
}

bindNotice();
bindFullScreen();
bindSettings();
el("start-mirror").addEventListener("click", startMirror);
el("start-explore").addEventListener("click", () => startExplore());
el("camera").addEventListener("change", (event) => {
  settings.set("camera", event.target.value);
  startMirror();               // opens the chosen camera
});
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", refreshCameras);
for (const button of document.querySelectorAll(".modes [data-mode]")) {
  button.addEventListener("click", () => {
    if (button.dataset.mode === app.mode) return;
    if (button.dataset.mode === "mirror") startMirror(); else startExplore();
  });
}
requestAnimationFrame(frame);

if (DEMO) {
  // Test hook for the demo: draws one frame at a fixed time and measures the 3D picture.
  startMirror().then(() => {
    if (!view) return;         // the load failed; the status line says why
    window.__gut = {
      settings, app, select, startExplore,
      follower: view.follower.state,
      expected: (seconds) => demoPlacement(seconds, view.stage.size.width, view.stage.size.height),
      pose: (seconds) => demoPose(seconds, view.meta.anchors, view.stage.size.width, view.stage.size.height),
      anchors: view.meta.anchors,
      size: view.stage.size,   // the size that the picture was drawn for (a frozen tab does not follow a resize)
      still(seconds = 1.2) {
        if (app.mode === "mirror") {
          const pose = demoPose(seconds, view.meta.anchors, view.stage.size.width, view.stage.size.height);
          drawMirror(performance.now(), 1e6, pose); drawMirror(performance.now(), 1e6, pose);
        } else {
          view.orbitGoal = null; drawExplore();
        }
        return view.stage.coverage();
      },
      setJaw: (value) => view.follower.setJaw(value, 1e6),   // no smoothing: the value is used at once
      orbit: (next) => { view.orbitGoal = null; view.stage.setOrbit(next); },
      pick: (x, y) => view.stage.pick(x, y),
      locate: (pointName) => view.stage.locate(view.meta.labels[pointName]),
    };
  });
}
