// Follows the body in Mirror mode: finds where the trunk and the arms are in the picture and smooths the result.
// Pure math, no browser and no three.js dependency.
import { POSE, HIP_VISIBILITY, LIMBS, ARM_PIECES } from "./config.js";
import { blendFactor, bodyYaw, clamp, invertAffine2D, quietSmallAngle, segmentFit, solveTrunkFit, turnedXY } from "./geometry.js";

const FIT_TIME = 90;       // ms. A smaller value follows faster and shows more jitter.
const YAW_TIME = 260;      // the turn comes from the tracker's depth estimate, which is noisy, so it is smoothed more
const YAW_KNEE = 0.16;     // rad (about 9 degrees). A smaller turn is made smaller still; a larger turn is used as it is.
const RATIO_TIME = 250;    // the height scale moves to a new hip measurement over this time, so it does not step
const RATIO_LIMITS = [0.7, 1.4];
const MOUTH_TIME = 90;
const MOUTH_LIMIT = 9;     // cm. The mouth meshes do not move farther than this from their place on the trunk.
const MAX_ROLL = Math.PI / 3;   // a shoulder line that is tilted more than this is a tracker error or a person who lies down

// A point is used only when the tracker is sure of it and it is in the picture. The tracker also guesses
// points that are out of view, and those guesses move about. "start" is the rule to begin the use of a point,
// "keep" is the rule to continue. The two rules are different so that a point at the limit does not flicker.
const SHOULDER_RULE = { visibility: 0.3, margin: 0.05 };
const HIP_START = { visibility: Math.max(HIP_VISIBILITY, 0.5), margin: -0.03 };
const HIP_KEEP = { visibility: HIP_VISIBILITY, margin: 0.05 };
const ARM_START = { visibility: 0.4, margin: 0 };
const ARM_KEEP = { visibility: 0.2, margin: 0.05 };
const ARM_HOLD = 350;      // ms. An arm that the tracker lost stays in its last pose for this time, then goes to its rest place.
const ARM_MIN_SCALE = 0.6; // an arm piece is not drawn thinner than this part of the trunk scale
const ARM_MIN_LENGTH = 0.3; // a segment shorter than this part of its full length points at the camera: its direction is not measurable

const AFFINE_KEYS = ["xx", "xy", "yx", "yy", "tx", "ty"];
// A limb is an arm (shoulder, elbow, wrist) or a leg (hip, knee, ankle). See LIMBS in config.js.
const isLeg = (limb) => limb.rootAnchor.startsWith("hip");

const finite = (landmark) => landmark && Number.isFinite(landmark.x) && Number.isFinite(landmark.y);
// margin: how far outside the picture the point may be (a negative value means: this far inside).
function usable(landmark, rule) {
  if (!finite(landmark)) return false;
  if (landmark.visibility !== undefined && !(landmark.visibility >= rule.visibility)) return false;
  return landmark.x >= -rule.margin && landmark.x <= 1 + rule.margin && landmark.y >= -rule.margin && landmark.y <= 1 + rule.margin;
}
const xy = (point) => [point[0], point[1]];
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

// anchors: model positions (cm) of the shoulder, elbow, wrist and hip joints and the mouth, from data/meta.json.
export function createBodyFollower(anchors) {
  const state = {
    found: false,
    // Model cm (seen from the front, after the turn) -> picture pixels with y up:
    //   x = xx * mx + xy * my + tx,  y = yx * mx + yy * my + ty
    fit: { xx: 1, xy: 0, yx: 0, yy: 1, tx: 0, ty: 0 },
    sx: 1,                 // pixels for one cm across the shoulders
    sy: 1,                 // pixels for one cm along the trunk; always sx * ratio
    ratio: 1,              // height scale / width scale of this person. The hips measure it; it stays when the hips go out of view.
    yaw: 0,
    mouthShift: [0, 0],    // cm, in the frame of "fit"
    usedHips: false,
    // Each arm piece: { a, b, tx, ty } (model cm, not turned -> picture pixels, a similarity), or null when that arm is not tracked.
    // The name "arms" stays, but it holds the pieces of all four limbs (arms and legs).
    arms: Object.fromEntries(ARM_PIECES.map((piece) => [piece, null])),
  };
  // A limb can be followed only when the model has its anchors (the arms always, the legs from the second mesh build).
  const limbs = LIMBS.filter((limb) => [limb.rootAnchor, limb.midAnchor, limb.endAnchor].every((name) => Array.isArray(anchors[name])));
  // Per limb: was the mid / end joint in use in the last frame, and for how long has the limb been lost.
  const armMemory = limbs.map(() => ({ elbow: false, wrist: false, lostMs: 0 }));

  // The model's two shoulder joints are not at exactly the same depth. This is the angle of their line
  // when the model faces the camera (world depth grows away from the camera, model z grows toward it).
  const restYaw = bodyYaw(
    { x: anchors.shoulderL[0], z: -anchors.shoulderL[2] },
    { x: anchors.shoulderR[0], z: -anchors.shoulderR[2] });

  // Moves an arm piece toward a new fit. snap: no smoothing (first frame, or the piece changed what it follows).
  function setArm(piece, next, k, snap) {
    const now = state.arms[piece];
    if (!next) { state.arms[piece] = null; return; }
    if (!now || snap) { state.arms[piece] = { a: next.a, b: next.b, tx: next.tx, ty: next.ty }; return; }
    for (const key of ["a", "b", "tx", "ty"]) now[key] += (next[key] - now[key]) * k;
  }

  // landmarks: 33 tracker points, x and y from 0 to 1 with y down, in the picture that is not mirrored.
  // world: the same points in metres, or null. width, height: stage size in pixels.
  // Returns true when the trunk was found in this frame. When it returns false, the state did not change.
  function follow(landmarks, world, elapsedMs, width, height) {
    if (!landmarks) return false;
    const left = landmarks[POSE.shoulderL], right = landmarks[POSE.shoulderR];
    if (!usable(left, SHOULDER_RULE) || !usable(right, SHOULDER_RULE)) return false;
    const toPixels = (landmark) => [landmark.x * width, (1 - landmark.y) * height];
    const seenL = toPixels(left), seenR = toPixels(right);
    // In the picture (not mirrored) the person's left shoulder is on the right. If it is not, the person faces
    // away or the tracker exchanged the two sides. A fit from that would draw the model upside down.
    const across = seenL[0] - seenR[0], tilt = seenL[1] - seenR[1];
    if (!(across > 0) || Math.abs(Math.atan2(tilt, across)) > MAX_ROLL) return false;
    const first = !state.found;

    let seenYaw = 0;
    if (world && world[POSE.shoulderL] && world[POSE.shoulderR]) {
      seenYaw = quietSmallAngle(bodyYaw(world[POSE.shoulderL], world[POSE.shoulderR]) - restYaw, YAW_KNEE);
    }
    const yaw = first ? seenYaw : state.yaw + (seenYaw - state.yaw) * blendFactor(elapsedMs, YAW_TIME);

    const hipL = landmarks[POSE.hipL], hipR = landmarks[POSE.hipR];
    // A person at a desk often has no hips in the picture. Then the shoulders give the fit,
    // with the trunk proportion that was measured the last time the hips were in view.
    const hipRule = !first && state.usedHips ? HIP_KEEP : HIP_START;
    const hipsSeen = usable(hipL, hipRule) && usable(hipR, hipRule);
    const modelHipL = turnedXY(anchors.hipL, yaw), modelHipR = turnedXY(anchors.hipR, yaw);
    const model = {
      shoulderL: turnedXY(anchors.shoulderL, yaw), shoulderR: turnedXY(anchors.shoulderR, yaw),
      hipMid: [(modelHipL[0] + modelHipR[0]) / 2, (modelHipL[1] + modelHipR[1]) / 2],
    };
    const seenHipMid = hipsSeen ? toPixels({ x: (hipL.x + hipR.x) / 2, y: (hipL.y + hipR.y) / 2 }) : null;
    // First solve: what do the hips say about the height scale?
    const measured = solveTrunkFit(model, { shoulderL: seenL, shoulderR: seenR, hipMid: seenHipMid }, state.ratio, RATIO_LIMITS);
    if (!measured) return false;
    let ratio = state.ratio;
    if (measured.usedHips) {
      const want = clamp(measured.sy / measured.sx, RATIO_LIMITS[0], RATIO_LIMITS[1]);
      ratio = first || !Number.isFinite(ratio) ? want : ratio + (want - ratio) * blendFactor(elapsedMs, RATIO_TIME);
    }
    // Second solve: the fit that is drawn. Its height scale is always width scale * ratio, so it does not step
    // when the hips come into view or go out of view.
    const solved = solveTrunkFit(model, { shoulderL: seenL, shoulderR: seenR, hipMid: null }, ratio);
    if (!solved || !AFFINE_KEYS.every((key) => Number.isFinite(solved[key]))) return false;

    // The solve was good: now change the state.
    state.yaw = yaw;
    state.usedHips = measured.usedHips;
    state.ratio = ratio;
    const k = first ? 1 : blendFactor(elapsedMs, FIT_TIME);
    for (const key of AFFINE_KEYS) state.fit[key] += (solved[key] - state.fit[key]) * k;
    state.sx += (solved.sx - state.sx) * k;
    state.sy += (solved.sy - state.sy) * k;

    // The head moves separately from the trunk. Move the mouth meshes to the tracked mouth.
    const mouthL = landmarks[POSE.mouthL], mouthR = landmarks[POSE.mouthR];
    let wantX = 0, wantY = 0;
    if (usable(mouthL, SHOULDER_RULE) && usable(mouthR, SHOULDER_RULE)) {
      const [px, py] = toPixels({ x: (mouthL.x + mouthR.x) / 2, y: (mouthL.y + mouthR.y) / 2 });
      const [mx, my] = invertAffine2D(state.fit, px, py);
      const home = turnedXY(anchors.mouth, yaw);
      wantX = mx - home[0];
      wantY = my - home[1];
      const far = Math.hypot(wantX, wantY);
      if (far > MOUTH_LIMIT) { wantX *= MOUTH_LIMIT / far; wantY *= MOUTH_LIMIT / far; }
    }
    const km = first ? 1 : blendFactor(elapsedMs, MOUTH_TIME);
    state.mouthShift[0] += (wantX - state.mouthShift[0]) * km;
    state.mouthShift[1] += (wantY - state.mouthShift[1]) * km;

    // Arms. The upper arm goes from the shoulder to the elbow. The forearm with the hand goes from the elbow
    // toward the wrist. With no wrist in view the forearm continues the line of the upper arm.
    // The arm pieces use the same smoothing time as the trunk, so the arm stays on the shoulder during a fast move.
    const minScale = ARM_MIN_SCALE * state.sx;
    for (const [index, limb] of limbs.entries()) {
      const memory = armMemory[index], upperName = limb.upper, lowerName = limb.lower;
      const root = landmarks[limb.root];
      const elbow = landmarks[limb.mid], wrist = landmarks[limb.end];
      const mShoulder = xy(anchors[limb.rootAnchor]), mElbow = xy(anchors[limb.midAnchor]), mWrist = xy(anchors[limb.endAnchor]);
      // The shoulders are in view (the trunk was found). A hip is a tracked point like the others: it can be missing.
      const rootSeen = !isLeg(limb) || usable(root, !first && memory.elbow ? HIP_KEEP : HIP_START);
      const shoulder = rootSeen ? toPixels(root) : null;
      const elbowSeen = rootSeen && usable(elbow, !first && memory.elbow ? ARM_KEEP : ARM_START);
      const wristSeen = elbowSeen && usable(wrist, !first && memory.wrist ? ARM_KEEP : ARM_START);

      if (!elbowSeen) {
        // Lost: hold the last pose for a short time, then let the arm go to its rest place on the trunk.
        memory.lostMs = first ? ARM_HOLD : memory.lostMs + Math.max(0, elapsedMs);
        memory.elbow = false; memory.wrist = false;
        if (memory.lostMs >= ARM_HOLD) { setArm(upperName, null); setArm(lowerName, null); }
        continue;
      }
      const fresh = first || !memory.elbow || !state.arms[upperName];
      const elbowPx = toPixels(elbow);
      // A segment that points at the camera is very short in the picture. Its direction is then noise, so the
      // last direction stays. With no last direction, the piece is drawn at the minimum scale.
      const upperShort = distance(shoulder, elbowPx) < ARM_MIN_LENGTH * distance(mShoulder, mElbow) * state.sx;
      const upper = upperShort && !fresh ? null : segmentFit(mShoulder, mElbow, shoulder, elbowPx, minScale);
      if (upper) setArm(upperName, upper, k, fresh);

      let lower = null;
      if (wristSeen) {
        const wristPx = toPixels(wrist);
        const lowerShort = distance(elbowPx, wristPx) < ARM_MIN_LENGTH * distance(mElbow, mWrist) * state.sx;
        const held = state.arms[lowerName];
        if (lowerShort && memory.wrist && held) {
          // The direction and the size stay, but the forearm must stay on the elbow, which can move.
          held.tx = elbowPx[0] - (held.a * mElbow[0] - held.b * mElbow[1]);
          held.ty = elbowPx[1] - (held.b * mElbow[0] + held.a * mElbow[1]);
        } else {
          lower = segmentFit(mElbow, mWrist, elbowPx, wristPx, minScale);
        }
      }
      // The forearm changes what it follows (its own wrist, or the line of the upper arm): no smoothing across that change.
      const changed = fresh || memory.wrist !== wristSeen;
      if (lower) setArm(lowerName, lower, k, changed);
      else if (!wristSeen && state.arms[upperName]) setArm(lowerName, state.arms[upperName], k, changed);
      memory.elbow = true; memory.wrist = wristSeen; memory.lostMs = 0;
    }

    state.found = true;
    return true;
  }

  function lose() {
    state.found = false;
    state.usedHips = false;
    state.ratio = 1;       // the next person can have a different trunk proportion
    for (const memory of armMemory) { memory.elbow = false; memory.wrist = false; memory.lostMs = 0; }
  }

  return { state, follow, lose };
}
