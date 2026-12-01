import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBodyFollower } from "../src/body.js";
import { HIP_VISIBILITY, POSE } from "../src/config.js";
import { applyAffine2D, applySimilarity2D, turnedXY } from "../src/geometry.js";
import { demoPose, demoPlacement } from "../src/demo.js";

// The real anchors (cm) from data/meta.json, as the app passes them to createBodyFollower.
const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));
const ANCHORS = meta.anchors;

const W = 800;
const H = 600;
// Four seconds into the demo the body is turned about 0.27 rad, so the fit has a real rotation to recover.
const T = 4;
// Used where the fit is exact up to floating point.
const EXACT = 1e-6;
// The model's shoulder anchors are 0.001 cm out of level (25.537 and 25.536). The shoulder axis of the fit is
// level in its own frame, so each shoulder lands about 0.0025 px off its tracked point. 0.01 px allows for that.
const SHOULDER_TOL = 0.01;
// The hip middle lands about 0.1 px off across the shoulders, because the follower turns the model by its own yaw
// and the demo turns it by the placed yaw. Along the trunk the error is exact (see its test).
const HIP_TOL = 0.5;
// A trunk 15% longer than the model: the hips 58.73 cm below the shoulder middle, not 51.07 cm.
const TALL = {
  ...ANCHORS,
  hipL: [8.099, -33.198, 0.151],
  hipR: [-8.086, -33.198, 0.134],
};
const TALL_RATIO = 1.15;
const RATIO_TOL = 0.001;

// Picture point (pixels, y up) of a model anchor, where the follower places it now.
const onPicture = (state, anchor) => applyAffine2D(state.fit, ...turnedXY(anchor, state.yaw));
// Picture point (pixels, y up) of a tracked landmark.
const tracked = (landmark) => [landmark.x * W, (1 - landmark.y) * H];
// Middle of the two hips, on the picture and as tracked. An affine map keeps midpoints, so this is the image of the middle.
const hipMidOnPicture = (state) => {
  const [lx, ly] = onPicture(state, ANCHORS.hipL);
  const [rx, ry] = onPicture(state, ANCHORS.hipR);
  return [(lx + rx) / 2, (ly + ry) / 2];
};
const trackedHipMid = (landmarks) => {
  const [lx, ly] = tracked(landmarks[POSE.hipL]);
  const [rx, ry] = tracked(landmarks[POSE.hipR]);
  return [(lx + rx) / 2, (ly + ry) / 2];
};

// A synthetic pose that holds only the points the head roll reads: both shoulders, both ears and both mouth corners,
// in picture pixels (y up). The shoulder line runs at shoulderAngle, the ear line at shoulderAngle + earAngle and the
// mouth line at shoulderAngle + mouthAngle. The person's left side is on the right of the picture, as the follower expects.
function headPose({ shoulderAngle = 0, earAngle = 0, mouthAngle = earAngle, earsVisible = true, earsReversed = false } = {}) {
  const at = (px, py, visibility = 1) => ({ x: px / W, y: 1 - py / H, z: 0, visibility });
  const landmarks = Array.from({ length: 33 }, () => undefined);
  const s = shoulderAngle;
  landmarks[POSE.shoulderL] = at(400 + 80 * Math.cos(s), 300 + 80 * Math.sin(s));
  landmarks[POSE.shoulderR] = at(400 - 80 * Math.cos(s), 300 - 80 * Math.sin(s));
  const e = s + earAngle;
  const earVisibility = earsVisible ? 1 : 0;
  landmarks[POSE.earR] = at(400, 200, earVisibility);
  landmarks[POSE.earL] = at(400 + 60 * Math.cos(e), 200 + 60 * Math.sin(e), earVisibility);
  const m = s + mouthAngle;
  landmarks[POSE.mouthR] = at(400, 380);
  landmarks[POSE.mouthL] = at(400 + 40 * Math.cos(m), 380 + 40 * Math.sin(m));
  if (earsReversed) {
    // The left ear is now on the left of the picture: the ears are not in the person's order.
    const leftEar = landmarks[POSE.earL];
    landmarks[POSE.earL] = landmarks[POSE.earR];
    landmarks[POSE.earR] = leftEar;
  }
  return landmarks;
}

describe("createBodyFollower follow on the demo pose", () => {
  it("maps the left shoulder onto the tracked left shoulder on the first frame", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [x, y] = onPicture(body.state, ANCHORS.shoulderL);
    const [wantX, wantY] = tracked(landmarks[POSE.shoulderL]);
    assert.ok(Math.abs(x - wantX) < SHOULDER_TOL, `x was ${x}, want ${wantX}`);
    assert.ok(Math.abs(y - wantY) < SHOULDER_TOL, `y was ${y}, want ${wantY}`);
  });

  it("maps the right shoulder onto the tracked right shoulder on the first frame", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [x, y] = onPicture(body.state, ANCHORS.shoulderR);
    const [wantX, wantY] = tracked(landmarks[POSE.shoulderR]);
    assert.ok(Math.abs(x - wantX) < SHOULDER_TOL, `x was ${x}, want ${wantX}`);
    assert.ok(Math.abs(y - wantY) < SHOULDER_TOL, `y was ${y}, want ${wantY}`);
  });

  it("maps the hip middle onto the tracked hip middle along the trunk axis", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [mx, my] = hipMidOnPicture(body.state);
    const [tx, ty] = trackedHipMid(landmarks);
    // The trunk axis in the picture is the direction of the model's up axis: (xy, yy).
    const { xy, yy } = body.state.fit;
    const along = ((mx - tx) * xy + (my - ty) * yy) / Math.hypot(xy, yy);
    assert.ok(Math.abs(along) < EXACT, `error along the trunk was ${along} px`);
  });

  it("maps the hip middle within half a pixel of the tracked hip middle", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [mx, my] = hipMidOnPicture(body.state);
    const [tx, ty] = trackedHipMid(landmarks);
    assert.ok(Math.hypot(mx - tx, my - ty) < HIP_TOL, `error was ${mx - tx}, ${my - ty} px`);
  });

  it("returns true and sets found when the trunk is found", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.found, true);
  });

  it("uses the hips when both hips are visible", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.usedHips, true);
  });
});

describe("createBodyFollower hip fallback", () => {
  it("does not use the hips when their visibility is just below HIP_VISIBILITY", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].visibility = HIP_VISIBILITY - 0.01;
    landmarks[POSE.hipR].visibility = HIP_VISIBILITY - 0.01;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.usedHips, false);
  });

  it("does not start to use hips at only HIP_VISIBILITY: the start needs a visibility of 0.5", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].visibility = HIP_VISIBILITY;
    landmarks[POSE.hipR].visibility = HIP_VISIBILITY;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.usedHips, false);
  });

  it("starts to use the hips at a visibility of 0.5", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].visibility = 0.5;
    landmarks[POSE.hipR].visibility = 0.5;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.usedHips, true);
  });

  it("places both shoulders on their tracked points when the hips are low and in the wrong place", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    // The hips are moved far to the right and given low visibility. A fit that used them would miss the shoulders.
    landmarks[POSE.hipL] = { x: 0.95, y: 0.1, z: 0, visibility: 0.05 };
    landmarks[POSE.hipR] = { x: 0.95, y: 0.1, z: 0, visibility: 0.05 };
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.usedHips, false);

    const [lx, ly] = onPicture(body.state, ANCHORS.shoulderL);
    const [rx, ry] = onPicture(body.state, ANCHORS.shoulderR);
    const [wantLX, wantLY] = tracked(landmarks[POSE.shoulderL]);
    const [wantRX, wantRY] = tracked(landmarks[POSE.shoulderR]);
    assert.ok(Math.abs(lx - wantLX) < SHOULDER_TOL, `left x was ${lx}`);
    assert.ok(Math.abs(ly - wantLY) < SHOULDER_TOL, `left y was ${ly}`);
    assert.ok(Math.abs(rx - wantRX) < SHOULDER_TOL, `right x was ${rx}`);
    assert.ok(Math.abs(ry - wantRY) < SHOULDER_TOL, `right y was ${ry}`);
  });
});

describe("createBodyFollower rejects frames without usable shoulders", () => {
  it("returns false and does not set found when the left shoulder is missing", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL] = undefined;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false and does not set found when the right shoulder has low visibility", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderR].visibility = 0.1;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false when a shoulder has no finite coordinates", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].x = NaN;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false for null landmarks and leaves the fit unchanged", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(null, null, 0, W, H), false);
    assert.equal(body.state.found, false);
    assert.deepStrictEqual(body.state.fit, { xx: 1, xy: 0, yx: 0, yy: 1, tx: 0, ty: 0 });
  });
});

describe("createBodyFollower smoothing", () => {
  // Frame 1 is the demo at t = 0. Frame 2 is the demo at t = 4 * PI, where the body is facing the camera,
  // so the yaw does not lag behind the target.
  function followTwoFrames(elapsedMs) {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(0, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = { ...body.state.fit };
    const second = demoPose(4 * Math.PI, ANCHORS, W, H);
    body.follow(second.landmarks, second.world, elapsedMs, W, H);
    // The same second frame followed from nothing: the fit that the smoothing moves toward.
    const reference = createBodyFollower(ANCHORS);
    reference.follow(second.landmarks, second.world, 0, W, H);
    return { body, before, target: { ...reference.state.fit } };
  }

  // Frame 1 is the demo at t = 0 (no turn, no roll). Frame 2 is the same frame moved sideways by shiftCm, measured
  // in the model's own scale (cm times the shoulder scale). No world points are given, so the turn stays at 0.
  // A sideways move changes only tx, so the expected tx is the old tx plus the move in pixels times the smoothing share.
  function followMovedFrame(shiftCm, elapsedMs) {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(0, ANCHORS, W, H);
    body.follow(first.landmarks, null, 0, W, H);
    const before = { ...body.state.fit };
    const shiftPx = shiftCm * body.state.sx;
    const moved = first.landmarks.map((point) => ({ ...point, x: point.x + shiftPx / W }));
    body.follow(moved, null, elapsedMs, W, H);
    return { body, before, shiftPx };
  }

  it("moves a still fit (under 0.4 cm) with a time of 150 ms: 1 - 1/e of the way after 150 ms", () => {
    // A move of 0.1 cm is still, so the time is FIT_TIME_STILL = 150 ms.
    const { body, before, shiftPx } = followMovedFrame(0.1, 150);
    const expected = before.tx + shiftPx * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.fit.tx - expected) < EXACT, `tx was ${body.state.fit.tx}, expected ${expected}`);
  });

  it("moves a fast fit (3 cm) with a time of 40 ms: 1 - 1/e of the way after 40 ms", () => {
    // A move of 3 cm is fast, so the time is FIT_TIME_FAST = 40 ms. A fixed 90 ms time would give only 0.36 of the way after 40 ms.
    const { body, before, shiftPx } = followMovedFrame(3, 40);
    const expected = before.tx + shiftPx * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.fit.tx - expected) < EXACT, `tx was ${body.state.fit.tx}, expected ${expected}`);
  });

  it("keeps the fast time of 40 ms for a move of 6 cm, which is over 3 cm", () => {
    const { body, before, shiftPx } = followMovedFrame(6, 40);
    const expected = before.tx + shiftPx * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.fit.tx - expected) < EXACT, `tx was ${body.state.fit.tx}, expected ${expected}`);
  });

  it("uses a time of 95 ms for a move of 1.7 cm, halfway between the still and fast times", () => {
    // Speed = (1.7 - 0.4) / (3 - 0.4) = 0.5, so the time is 150 + (40 - 150) * 0.5 = 95 ms.
    const { body, before, shiftPx } = followMovedFrame(1.7, 95);
    const expected = before.tx + shiftPx * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.fit.tx - expected) < EXACT, `tx was ${body.state.fit.tx}, expected ${expected}`);
  });

  it("does not move the fit at all when zero time has passed", () => {
    const { body, before } = followTwoFrames(0);
    assert.deepStrictEqual(body.state.fit, before);
  });

  it("reaches the new pose after a long gap between frames", () => {
    const { body, target } = followTwoFrames(10000);
    assert.ok(Math.abs(body.state.fit.tx - target.tx) < EXACT, `tx was ${body.state.fit.tx}`);
    assert.ok(Math.abs(body.state.fit.xx - target.xx) < EXACT, `xx was ${body.state.fit.xx}`);
  });

  it("snaps to the new pose on the first frame after lose(), with no smoothing", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(0, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    body.lose();
    const second = demoPose(4 * Math.PI, ANCHORS, W, H);
    body.follow(second.landmarks, second.world, 0, W, H);
    const [x, y] = onPicture(body.state, ANCHORS.shoulderL);
    const [wantX, wantY] = tracked(second.landmarks[POSE.shoulderL]);
    assert.ok(Math.abs(x - wantX) < SHOULDER_TOL, `x was ${x}, want ${wantX}`);
    assert.ok(Math.abs(y - wantY) < SHOULDER_TOL, `y was ${y}, want ${wantY}`);
  });
});

describe("createBodyFollower keeps the shoulders fixed when the hips come into view", () => {
  // Frame 1: the hips are too low in visibility to use. Frame 2: the same body with the hips in view.
  function standUp(elapsedMs) {
    const body = createBodyFollower(ANCHORS);
    const hidden = demoPose(T, TALL, W, H);
    hidden.landmarks[POSE.hipL].visibility = 0.05;
    hidden.landmarks[POSE.hipR].visibility = 0.05;
    body.follow(hidden.landmarks, hidden.world, 0, W, H);
    const before = { ...body.state.fit, sx: body.state.sx, sy: body.state.sy };
    const seated = demoPose(T, TALL, W, H);
    body.follow(seated.landmarks, seated.world, elapsedMs, W, H);
    return { body, before, seated };
  }

  it("keeps the shoulders on the same pixels when the hips come into view", () => {
    const { body, seated } = standUp(10000);
    assert.equal(body.state.usedHips, true);
    const [x, y] = onPicture(body.state, ANCHORS.shoulderL);
    const [wantX, wantY] = tracked(seated.landmarks[POSE.shoulderL]);
    assert.ok(Math.abs(x - wantX) < SHOULDER_TOL, `left x was ${x}, want ${wantX}`);
    assert.ok(Math.abs(y - wantY) < SHOULDER_TOL, `left y was ${y}, want ${wantY}`);
  });

  it("changes only the height scale when the hips come into view", () => {
    const { body, before } = standUp(10000);
    assert.ok(Math.abs(body.state.sx - before.sx) < EXACT, `sx moved from ${before.sx} to ${body.state.sx}`);
    assert.ok(Math.abs(body.state.fit.xx - before.xx) < EXACT, `xx moved to ${body.state.fit.xx}`);
    assert.ok(Math.abs(body.state.fit.yx - before.yx) < EXACT, `yx moved to ${body.state.fit.yx}`);
    // The height scale is now clearly taller than the width scale (a ratio near 1 would mean it did not move).
    assert.ok(body.state.sy / body.state.sx > 1.1, `sy / sx was ${body.state.sy / body.state.sx}`);
  });
});

describe("createBodyFollower learns the trunk proportion from visible hips", () => {
  it("keeps the learned proportion when the hips go out of view, instead of snapping to 1", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, TALL, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = demoPose(T, TALL, W, H);
    body.follow(second.landmarks, second.world, 10000, W, H);
    const learned = body.state.ratio;
    assert.ok(learned > 1.1, `learned ratio was ${learned}`);

    const hidden = demoPose(T, TALL, W, H);
    hidden.landmarks[POSE.hipL].visibility = 0;
    hidden.landmarks[POSE.hipR].visibility = 0;
    body.follow(hidden.landmarks, hidden.world, 33, W, H);
    assert.equal(body.state.usedHips, false);
    assert.ok(Math.abs(body.state.sy / body.state.sx - learned) < RATIO_TOL, `sy / sx was ${body.state.sy / body.state.sx}`);
  });

  // The demo's trunk is 15% longer than the model, so the learned ratio must be 1.15.
  // (An earlier rule made every turn 0.08 rad too small, which gave about 1.17. This test found it.)
  it("learns the demo's trunk proportion of 1.15 to within 0.001", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, TALL, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    assert.ok(Math.abs(body.state.ratio - TALL_RATIO) < RATIO_TOL, `learned ratio was ${body.state.ratio}`);
  });
});

describe("createBodyFollower arms", () => {
  it("maps the left upper arm onto the tracked left shoulder and elbow", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armUpperL;
    // Arm pieces use the model joints as they are (not turned by the yaw).
    const [sx, sy] = applySimilarity2D(piece, ANCHORS.shoulderL[0], ANCHORS.shoulderL[1]);
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowL[0], ANCHORS.elbowL[1]);
    const [wantSX, wantSY] = tracked(landmarks[POSE.shoulderL]);
    const [wantEX, wantEY] = tracked(landmarks[POSE.elbowL]);
    assert.ok(Math.abs(sx - wantSX) < EXACT && Math.abs(sy - wantSY) < EXACT, `shoulder was ${sx}, ${sy}`);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
  });

  it("maps the left forearm onto the tracked left elbow and wrist", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armLowerL;
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowL[0], ANCHORS.elbowL[1]);
    const [wx, wy] = applySimilarity2D(piece, ANCHORS.wristL[0], ANCHORS.wristL[1]);
    const [wantEX, wantEY] = tracked(landmarks[POSE.elbowL]);
    const [wantWX, wantWY] = tracked(landmarks[POSE.wristL]);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
    assert.ok(Math.abs(wx - wantWX) < EXACT && Math.abs(wy - wantWY) < EXACT, `wrist was ${wx}, ${wy}`);
  });

  it("maps the right upper arm onto the tracked right shoulder and elbow", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armUpperR;
    const [sx, sy] = applySimilarity2D(piece, ANCHORS.shoulderR[0], ANCHORS.shoulderR[1]);
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowR[0], ANCHORS.elbowR[1]);
    const [wantSX, wantSY] = tracked(landmarks[POSE.shoulderR]);
    const [wantEX, wantEY] = tracked(landmarks[POSE.elbowR]);
    assert.ok(Math.abs(sx - wantSX) < EXACT && Math.abs(sy - wantSY) < EXACT, `shoulder was ${sx}, ${sy}`);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
  });

  it("maps the right forearm onto the tracked right elbow and wrist", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armLowerR;
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowR[0], ANCHORS.elbowR[1]);
    const [wx, wy] = applySimilarity2D(piece, ANCHORS.wristR[0], ANCHORS.wristR[1]);
    const [wantEX, wantEY] = tracked(landmarks[POSE.elbowR]);
    const [wantWX, wantWY] = tracked(landmarks[POSE.wristR]);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
    assert.ok(Math.abs(wx - wantWX) < EXACT && Math.abs(wy - wantWY) < EXACT, `wrist was ${wx}, ${wy}`);
  });

  it("gives no arm pieces on a side whose elbow is hidden, and keeps the other side", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.elbowL].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.arms.armUpperL, null);
    assert.equal(body.state.arms.armLowerL, null);
    assert.notEqual(body.state.arms.armUpperR, null);
  });

  it("uses the upper arm fit for the forearm when the wrist is hidden", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.wristL].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.notEqual(body.state.arms.armUpperL, null);
    assert.deepStrictEqual(body.state.arms.armLowerL, body.state.arms.armUpperL);
  });

  it("holds an arm that points at the camera at the minimum scale, with the shoulder end exact", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    // The elbow is 0.0001 of the picture width from the shoulder: about 0.08 px, far below the minimum.
    const shoulder = landmarks[POSE.shoulderL];
    landmarks[POSE.elbowL] = { x: shoulder.x + 0.0001, y: shoulder.y, z: 0, visibility: 1 };
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armUpperL;
    assert.ok(Math.abs(Math.hypot(piece.a, piece.b) - 0.6 * body.state.sx) < EXACT,
      `scale was ${Math.hypot(piece.a, piece.b)}, want ${0.6 * body.state.sx}`);
    const [sx, sy] = applySimilarity2D(piece, ANCHORS.shoulderL[0], ANCHORS.shoulderL[1]);
    const [wantSX, wantSY] = tracked(shoulder);
    assert.ok(Math.abs(sx - wantSX) < EXACT && Math.abs(sy - wantSY) < EXACT, `shoulder was ${sx}, ${sy}`);
  });

  it("holds a forearm that points at the camera at the minimum scale, with the elbow end exact", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    // The wrist is 0.0001 of the picture width from the elbow: about 0.08 px, far below the minimum.
    // The elbow is the joint the forearm shares with the upper arm, so it must stay on its tracked point.
    const elbow = landmarks[POSE.elbowL];
    landmarks[POSE.wristL] = { x: elbow.x + 0.0001, y: elbow.y, z: 0, visibility: 1 };
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.armLowerL;
    assert.ok(Math.abs(Math.hypot(piece.a, piece.b) - 0.6 * body.state.sx) < EXACT,
      `scale was ${Math.hypot(piece.a, piece.b)}, want ${0.6 * body.state.sx}`);
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowL[0], ANCHORS.elbowL[1]);
    const [wantEX, wantEY] = tracked(elbow);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
  });
});

describe("createBodyFollower turn of the body", () => {
  it("makes a small turn smaller, because the tracker's depth is noisy near zero", () => {
    // At t = 0.5 the demo turns the body by 0.074 rad. That is under the knee (0.16 rad), so the follower
    // holds less than the placed turn, but in the same direction and not zero.
    const placed = demoPlacement(0.5, W, H).yaw;
    const { landmarks, world } = demoPose(0.5, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.ok(body.state.yaw > 0 && body.state.yaw < placed * 0.6, `yaw was ${body.state.yaw}, placed ${placed}`);
  });

  it("uses a turn above the knee exactly as it is, so a real turn has no error", () => {
    // The demo turns the body by +0.27 rad at t = 4.
    const placed = demoPlacement(T, W, H).yaw;
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.ok(Math.abs(body.state.yaw - placed) < 1e-9, `yaw was ${body.state.yaw}, placed ${placed}`);
  });
});

describe("createBodyFollower head roll", () => {
  // Positive roll is counter-clockwise in the picture (y up): the person's left ear is higher than the right ear.
  it("gives a roll of 0 when the ears and the shoulders are level", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose(), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll) < EXACT, `roll was ${body.state.headRoll}`);
  });

  // The model's shoulder anchors are 0.001 cm apart in height (meta.json), which tilts the shoulder line by about
  // 3e-5 rad. So the roll reads about -3e-5 here, not exactly 0. The tolerance of 1e-4 rad allows for that.
  it("gives a roll near 0 at the demo's start, where the head is level", () => {
    const { landmarks, world } = demoPose(0, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll) < 1e-4, `roll was ${body.state.headRoll}`);
  });

  it("gives a positive roll, counter-clockwise with y up, when the left ear is higher in the picture", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("gives a negative roll when the left ear is lower in the picture", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: -0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll + 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("subtracts the shoulder tilt: ears 0.3 rad from a shoulder line tilted 0.2 rad give a roll of 0.3", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ shoulderAngle: 0.2, earAngle: 0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("uses the mouth corners when the ears are not visible", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earsVisible: false, earAngle: 0, mouthAngle: 0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("uses the ears, not the mouth corners, when both are visible", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3, mouthAngle: -0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("gives a roll of 0 when the ears are reversed in the picture", () => {
    // The same tilt as the positive-roll test, with the ears swapped: the points are not a head in the right order.
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3, earsReversed: true }), null, 0, W, H);
    assert.equal(body.state.headRoll, 0);
  });

  it("clamps the roll to +0.6 rad when the ears tilt farther than the limit", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 1.0 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.6) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("clamps the roll to -0.6 rad when the ears tilt farther than the limit the other way", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: -1.0 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll + 0.6) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("snaps to the full roll on the first frame, with no smoothing", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("moves 1 - 1/e of the way to a new roll after one time of 110 ms", () => {
    // HEAD_TIME is 110 ms in body.js. The first frame is level; the second frame tilts the ears by 0.3 rad.
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0 }), null, 0, W, H);
    body.follow(headPose({ earAngle: 0.3 }), null, 110, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3 * (1 - Math.exp(-1))) < EXACT, `roll was ${body.state.headRoll}`);
  });

  it("does not move the roll when zero time has passed", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0 }), null, 0, W, H);
    body.follow(headPose({ earAngle: 0.3 }), null, 0, W, H);
    assert.equal(body.state.headRoll, 0);
  });

  it("reaches the new roll after a long gap between frames", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0 }), null, 0, W, H);
    body.follow(headPose({ earAngle: 0.3 }), null, 10000, W, H);
    assert.ok(Math.abs(body.state.headRoll - 0.3) < EXACT, `roll was ${body.state.headRoll}`);
  });
});

describe("createBodyFollower jaw", () => {
  it("opens with an attack of 45 ms: 1 - 1/e of the way after 45 ms", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 45);
    assert.ok(Math.abs(body.state.jaw - (1 - Math.exp(-1))) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("closes with a release of 90 ms: 1 - 1/e of the way after 90 ms", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 10000);
    body.setJaw(0, 90);
    assert.ok(Math.abs(body.state.jaw - Math.exp(-1)) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("opens faster than it closes: 45 ms moves the jaw farther up than it moves the jaw down", () => {
    // Opening 45 ms moves 0.632 of the way. Closing 45 ms moves 0.393 of the way, so the jaw stays above 0.6.
    const opening = createBodyFollower(ANCHORS);
    opening.setJaw(1, 45);
    const closing = createBodyFollower(ANCHORS);
    closing.setJaw(1, 10000);
    closing.setJaw(0, 45);
    assert.ok(opening.state.jaw > 1 - closing.state.jaw, `opened to ${opening.state.jaw}, closed to ${closing.state.jaw}`);
  });

  it("closes the jaw when the value is null", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 10000);
    body.setJaw(null, 90);
    assert.ok(Math.abs(body.state.jaw - Math.exp(-1)) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("closes the jaw when the value is NaN", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 10000);
    body.setJaw(NaN, 90);
    assert.ok(Math.abs(body.state.jaw - Math.exp(-1)) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("clamps a value above 1 to 1", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(5, 10000);
    assert.ok(Math.abs(body.state.jaw - 1) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("clamps a value below 0 to 0", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 10000);
    body.setJaw(-3, 10000);
    assert.ok(Math.abs(body.state.jaw) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("moves to a value between 0 and 1 as it is", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(0.4, 10000);
    assert.ok(Math.abs(body.state.jaw - 0.4) < EXACT, `jaw was ${body.state.jaw}`);
  });

  it("does not move the jaw when zero time has passed", () => {
    const body = createBodyFollower(ANCHORS);
    body.setJaw(1, 0);
    assert.equal(body.state.jaw, 0);
  });
});

describe("createBodyFollower lose", () => {
  it("clears found so that the next frame starts a new track", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    body.lose();
    assert.equal(body.state.found, false);
  });

  it("resets the head roll and the jaw to 0", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3 }), null, 0, W, H);
    body.setJaw(1, 10000);
    body.lose();
    assert.equal(body.state.headRoll, 0);
    assert.equal(body.state.jaw, 0);
  });

  it("snaps the roll to the first frame after lose(), with no smoothing from the old roll", () => {
    const body = createBodyFollower(ANCHORS);
    body.follow(headPose({ earAngle: 0.3 }), null, 0, W, H);
    body.lose();
    body.follow(headPose({ earAngle: -0.2 }), null, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll + 0.2) < EXACT, `roll was ${body.state.headRoll}`);
  });
});

describe("createBodyFollower hip rules for a person at a desk", () => {
  it("does not use hips that the tracker guessed below the picture, even with high visibility", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].y = 1.3;
    landmarks[POSE.hipR].y = 1.3;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.usedHips, false);
  });

  it("does not start to use hips that are just outside the picture: the start needs hips inside the picture", () => {
    // Moving the hips to x = -0.04 keeps the trunk length near the model's, so the only test here is the edge rule.
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].x = -0.04;
    landmarks[POSE.hipR].x = -0.04;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.equal(body.state.usedHips, false);
  });

  it("keeps hips in use when they move just outside the picture, inside the margin", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    assert.equal(body.state.usedHips, true);
    const second = demoPose(T, ANCHORS, W, H);
    second.landmarks[POSE.hipL].x = -0.04;
    second.landmarks[POSE.hipR].x = -0.04;
    body.follow(second.landmarks, second.world, 33, W, H);
    assert.equal(body.state.usedHips, true);
  });

  it("puts the model upside down for no frame: reversed shoulders give no fit and no change", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = JSON.stringify(body.state);
    const swapped = demoPose(T, ANCHORS, W, H);
    const keep = swapped.landmarks[POSE.shoulderL];
    swapped.landmarks[POSE.shoulderL] = swapped.landmarks[POSE.shoulderR];
    swapped.landmarks[POSE.shoulderR] = keep;
    assert.equal(body.follow(swapped.landmarks, swapped.world, 33, W, H), false);
    assert.equal(JSON.stringify(body.state), before);
  });

  it("gives no fit when a shoulder is outside the picture, because the tracker only guesses it", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].y = -0.2;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("does not step when the hips go out of view: the height scale keeps the measured proportion", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = body.state.sy;
    const second = demoPose(T, ANCHORS, W, H);
    second.landmarks[POSE.hipL].visibility = 0;
    second.landmarks[POSE.hipR].visibility = 0;
    body.follow(second.landmarks, second.world, 33, W, H);
    assert.equal(body.state.usedHips, false);
    assert.ok(Math.abs(body.state.sy - before) < 1e-9, `sy went from ${before} to ${body.state.sy}`);
  });

  it("moves the height scale only part of the way in one frame when the hips give a new measurement", () => {
    // Frame 1 has no hips, so the proportion is 1. Frame 2, 33 ms later, shows hips that say 1.15.
    const TALL_HIPS = { ...ANCHORS, hipL: [ANCHORS.hipL[0], ANCHORS.hipL[1] * 1.3, ANCHORS.hipL[2]], hipR: [ANCHORS.hipR[0], ANCHORS.hipR[1] * 1.3, ANCHORS.hipR[2]] };
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, TALL_HIPS, W, H);
    first.landmarks[POSE.hipL].visibility = 0;
    first.landmarks[POSE.hipR].visibility = 0;
    body.follow(first.landmarks, first.world, 0, W, H);
    assert.equal(body.state.ratio, 1);
    const second = demoPose(T, TALL_HIPS, W, H);
    body.follow(second.landmarks, second.world, 33, W, H);
    assert.equal(body.state.usedHips, true);
    assert.ok(body.state.ratio > 1.005 && body.state.ratio < 1.05, `ratio after one frame was ${body.state.ratio}`);
  });

  it("does not use hips that are well outside the left edge of the picture", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.hipL].x = -0.2;
    landmarks[POSE.hipR].x = -0.2;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.usedHips, false);
  });

  it("keeps the hips in use when their visibility falls a little below the limit, so the fit does not flicker", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    assert.equal(body.state.usedHips, true);
    const second = demoPose(T, ANCHORS, W, H);
    // 0.4 is under the limit to start (0.5) and over the limit to keep (HIP_VISIBILITY).
    second.landmarks[POSE.hipL].visibility = 0.4;
    second.landmarks[POSE.hipR].visibility = 0.4;
    body.follow(second.landmarks, second.world, 33, W, H);
    assert.equal(body.state.usedHips, true);
  });

  it("stops the use of the hips when their visibility falls far below the limit", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = demoPose(T, ANCHORS, W, H);
    second.landmarks[POSE.hipL].visibility = HIP_VISIBILITY - 0.15;
    second.landmarks[POSE.hipR].visibility = HIP_VISIBILITY - 0.15;
    body.follow(second.landmarks, second.world, 33, W, H);
    assert.equal(body.state.usedHips, false);
  });

  it("does not change the state when the solve fails (both shoulders at one point)", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = JSON.stringify(body.state);
    const bad = demoPose(1, ANCHORS, W, H);
    bad.landmarks[POSE.shoulderR] = { ...bad.landmarks[POSE.shoulderL] };
    bad.landmarks[POSE.hipL].visibility = 0;
    bad.landmarks[POSE.hipR].visibility = 0;
    assert.equal(body.follow(bad.landmarks, bad.world, 33, W, H), false);
    assert.equal(JSON.stringify(body.state), before);
  });
});

describe("createBodyFollower arm that the tracker loses", () => {
  const hideLeftElbow = (pose) => { pose.landmarks[POSE.elbowL].visibility = 0; return pose; };

  it("holds the last pose of a lost arm for a short time, so the arm does not flicker", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const held = JSON.stringify(body.state.arms.armUpperL);
    assert.notEqual(held, "null");
    const lost = hideLeftElbow(demoPose(T, ANCHORS, W, H));
    body.follow(lost.landmarks, lost.world, 100, W, H);
    assert.equal(JSON.stringify(body.state.arms.armUpperL), held);
    assert.notEqual(body.state.arms.armLowerL, null);
  });

  it("lets a lost arm go to its rest place after the hold time", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    for (let frame = 0; frame < 4; frame++) {
      const lost = hideLeftElbow(demoPose(T, ANCHORS, W, H));
      body.follow(lost.landmarks, lost.world, 100, W, H);
    }
    assert.equal(body.state.arms.armUpperL, null);
    assert.equal(body.state.arms.armLowerL, null);
    assert.notEqual(body.state.arms.armUpperR, null);
  });

  it("does not start an arm at a visibility of 0.3, and keeps a started arm at 0.3", () => {
    const fresh = createBodyFollower(ANCHORS);
    const weak = demoPose(T, ANCHORS, W, H);
    weak.landmarks[POSE.elbowL].visibility = 0.3;
    fresh.follow(weak.landmarks, weak.world, 0, W, H);
    assert.equal(fresh.state.arms.armUpperL, null);

    const started = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    started.follow(first.landmarks, first.world, 0, W, H);
    for (let frame = 0; frame < 6; frame++) {
      const again = demoPose(T, ANCHORS, W, H);
      again.landmarks[POSE.elbowL].visibility = 0.3;
      started.follow(again.landmarks, again.world, 100, W, H);
    }
    assert.notEqual(started.state.arms.armUpperL, null);
  });

  it("does not use an elbow that is outside the picture", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = demoPose(T, ANCHORS, W, H);
    pose.landmarks[POSE.elbowL].x = 1.3;
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.arms.armUpperL, null);
  });

  it("gives the forearm its own object when it follows the upper arm, so the two never share one", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = demoPose(T, ANCHORS, W, H);
    pose.landmarks[POSE.wristL].visibility = 0;
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armLowerL, body.state.arms.armUpperL);
    assert.notStrictEqual(body.state.arms.armLowerL, body.state.arms.armUpperL);
  });
});

describe("createBodyFollower forearm that points at the camera", () => {
  const forearmElbow = (body) => {
    const fit = body.state.arms.armLowerL, m = ANCHORS.elbowL;
    return [fit.a * m[0] - fit.b * m[1] + fit.tx, fit.b * m[0] + fit.a * m[1] + fit.ty];
  };

  it("keeps the direction and the size of the forearm, and keeps it on the elbow when the elbow moves", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = { ...body.state.arms.armLowerL };

    // The elbow moves, and the wrist is now almost on the elbow in the picture (the forearm points at the camera).
    const second = demoPose(T, ANCHORS, W, H);
    const elbow = second.landmarks[POSE.elbowL];
    elbow.x += 0.03; elbow.y -= 0.04;
    second.landmarks[POSE.wristL] = { x: elbow.x + 0.0005, y: elbow.y, z: 0, visibility: 1 };
    body.follow(second.landmarks, second.world, 33, W, H);

    const after = body.state.arms.armLowerL;
    assert.equal(after.a, before.a);
    assert.equal(after.b, before.b);
    const [ex, ey] = forearmElbow(body);
    assert.ok(Math.abs(ex - elbow.x * W) < 1e-9, `elbow x was ${ex}, wanted ${elbow.x * W}`);
    assert.ok(Math.abs(ey - (1 - elbow.y) * H) < 1e-9, `elbow y was ${ey}, wanted ${(1 - elbow.y) * H}`);
  });
});

// Legs. The demo's legs are about 400 px long at this scale and hang below the picture. So these tests put each
// knee and ankle sideways from its hip, 0.2 and 0.4 of the picture width away. At that length the fit draws the leg in full
// (a shorter segment would be drawn at the minimum scale, and its far end would not be exact).
const LEG_REACH = 0.2;
function poseWithLegsInView() {
  const pose = demoPose(T, ANCHORS, W, H);
  const hipL = pose.landmarks[POSE.hipL], hipR = pose.landmarks[POSE.hipR];
  pose.landmarks[POSE.kneeL] = { x: hipL.x - LEG_REACH, y: hipL.y, z: 0, visibility: 1 };
  pose.landmarks[POSE.ankleL] = { x: hipL.x - 2 * LEG_REACH, y: hipL.y, z: 0, visibility: 1 };
  pose.landmarks[POSE.kneeR] = { x: hipR.x + LEG_REACH, y: hipR.y, z: 0, visibility: 1 };
  pose.landmarks[POSE.ankleR] = { x: hipR.x + 2 * LEG_REACH, y: hipR.y, z: 0, visibility: 1 };
  return pose;
}

describe("createBodyFollower legs", () => {
  it("gives all four leg pieces when the hips, knees and ankles are in view", () => {
    const { landmarks, world } = poseWithLegsInView();
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.ok(body.state.arms.legUpperL);
    assert.ok(body.state.arms.legLowerL);
    assert.ok(body.state.arms.legUpperR);
    assert.ok(body.state.arms.legLowerR);
  });

  it("maps the left upper leg onto the tracked left hip and knee", () => {
    const { landmarks, world } = poseWithLegsInView();
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.legUpperL;
    const [hx, hy] = applySimilarity2D(piece, ANCHORS.hipL[0], ANCHORS.hipL[1]);
    const [kx, ky] = applySimilarity2D(piece, ANCHORS.kneeL[0], ANCHORS.kneeL[1]);
    const [wantHX, wantHY] = tracked(landmarks[POSE.hipL]);
    const [wantKX, wantKY] = tracked(landmarks[POSE.kneeL]);
    assert.ok(Math.abs(hx - wantHX) < EXACT && Math.abs(hy - wantHY) < EXACT, `hip was ${hx}, ${hy}`);
    assert.ok(Math.abs(kx - wantKX) < EXACT && Math.abs(ky - wantKY) < EXACT, `knee was ${kx}, ${ky}`);
  });

  it("maps the left lower leg onto the tracked left knee and ankle", () => {
    const { landmarks, world } = poseWithLegsInView();
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.legLowerL;
    const [kx, ky] = applySimilarity2D(piece, ANCHORS.kneeL[0], ANCHORS.kneeL[1]);
    const [ax, ay] = applySimilarity2D(piece, ANCHORS.ankleL[0], ANCHORS.ankleL[1]);
    const [wantKX, wantKY] = tracked(landmarks[POSE.kneeL]);
    const [wantAX, wantAY] = tracked(landmarks[POSE.ankleL]);
    assert.ok(Math.abs(kx - wantKX) < EXACT && Math.abs(ky - wantKY) < EXACT, `knee was ${kx}, ${ky}`);
    assert.ok(Math.abs(ax - wantAX) < EXACT && Math.abs(ay - wantAY) < EXACT, `ankle was ${ax}, ${ay}`);
  });

  it("maps the right upper leg onto the tracked right hip and knee", () => {
    const { landmarks, world } = poseWithLegsInView();
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.legUpperR;
    const [hx, hy] = applySimilarity2D(piece, ANCHORS.hipR[0], ANCHORS.hipR[1]);
    const [kx, ky] = applySimilarity2D(piece, ANCHORS.kneeR[0], ANCHORS.kneeR[1]);
    const [wantHX, wantHY] = tracked(landmarks[POSE.hipR]);
    const [wantKX, wantKY] = tracked(landmarks[POSE.kneeR]);
    assert.ok(Math.abs(hx - wantHX) < EXACT && Math.abs(hy - wantHY) < EXACT, `hip was ${hx}, ${hy}`);
    assert.ok(Math.abs(kx - wantKX) < EXACT && Math.abs(ky - wantKY) < EXACT, `knee was ${kx}, ${ky}`);
  });

  it("maps the right lower leg onto the tracked right knee and ankle", () => {
    const { landmarks, world } = poseWithLegsInView();
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const piece = body.state.arms.legLowerR;
    const [kx, ky] = applySimilarity2D(piece, ANCHORS.kneeR[0], ANCHORS.kneeR[1]);
    const [ax, ay] = applySimilarity2D(piece, ANCHORS.ankleR[0], ANCHORS.ankleR[1]);
    const [wantKX, wantKY] = tracked(landmarks[POSE.kneeR]);
    const [wantAX, wantAY] = tracked(landmarks[POSE.ankleR]);
    assert.ok(Math.abs(kx - wantKX) < EXACT && Math.abs(ky - wantKY) < EXACT, `knee was ${kx}, ${ky}`);
    assert.ok(Math.abs(ax - wantAX) < EXACT && Math.abs(ay - wantAY) < EXACT, `ankle was ${ax}, ${ay}`);
  });

  it("gives no leg piece on a side whose knee is out of the picture, and keeps the other leg", () => {
    const pose = poseWithLegsInView();
    pose.landmarks[POSE.kneeL].y = 1.2;
    const body = createBodyFollower(ANCHORS);
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.arms.legUpperL, null);
    assert.equal(body.state.arms.legLowerL, null);
    assert.ok(body.state.arms.legUpperR);
  });

  it("gives no leg piece on a side whose hip is not usable, and keeps the other leg", () => {
    const pose = poseWithLegsInView();
    pose.landmarks[POSE.hipL].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.arms.legUpperL, null);
    assert.equal(body.state.arms.legLowerL, null);
    assert.ok(body.state.arms.legUpperR);
  });

  it("holds a lost leg in its last pose for 349 ms", () => {
    const body = createBodyFollower(ANCHORS);
    const first = poseWithLegsInView();
    body.follow(first.landmarks, first.world, 0, W, H);
    const held = JSON.stringify(body.state.arms.legUpperL);
    const lost = poseWithLegsInView();
    lost.landmarks[POSE.kneeL].visibility = 0;
    body.follow(lost.landmarks, lost.world, 349, W, H);
    assert.equal(JSON.stringify(body.state.arms.legUpperL), held);
    assert.ok(body.state.arms.legLowerL);
  });

  it("clears a lost leg at 350 ms, the same hold time as the arms", () => {
    const body = createBodyFollower(ANCHORS);
    const first = poseWithLegsInView();
    body.follow(first.landmarks, first.world, 0, W, H);
    const lost = poseWithLegsInView();
    lost.landmarks[POSE.kneeL].visibility = 0;
    body.follow(lost.landmarks, lost.world, 350, W, H);
    assert.equal(body.state.arms.legUpperL, null);
    assert.equal(body.state.arms.legLowerL, null);
    assert.ok(body.state.arms.legUpperR);
  });

  it("does not hold a leg from the old track after lose(), because the next frame starts a new track", () => {
    const body = createBodyFollower(ANCHORS);
    const first = poseWithLegsInView();
    body.follow(first.landmarks, first.world, 0, W, H);
    body.lose();
    const next = poseWithLegsInView();
    next.landmarks[POSE.kneeL].visibility = 0;
    body.follow(next.landmarks, next.world, 0, W, H);
    assert.equal(body.state.arms.legUpperL, null);
  });

  it("draws a short lower leg at the minimum scale after lose(), not with the direction of the old track", () => {
    const body = createBodyFollower(ANCHORS);
    const first = poseWithLegsInView();
    body.follow(first.landmarks, first.world, 0, W, H);
    body.lose();
    // The ankle now sits on the knee in the picture, so the lower leg points at the camera.
    const next = poseWithLegsInView();
    const knee = next.landmarks[POSE.kneeL];
    next.landmarks[POSE.ankleL] = { x: knee.x + 0.0001, y: knee.y, z: 0, visibility: 1 };
    body.follow(next.landmarks, next.world, 0, W, H);
    const piece = body.state.arms.legLowerL;
    assert.ok(Math.abs(Math.hypot(piece.a, piece.b) - 0.6 * body.state.sx) < EXACT,
      `scale was ${Math.hypot(piece.a, piece.b)}, want ${0.6 * body.state.sx}`);
  });
});

describe("createBodyFollower without knee and ankle anchors", () => {
  // The anchors from data/meta.json have the knees and ankles. This model has none of them, as an older model build would not.
  const ARMS_ONLY = { ...ANCHORS, kneeL: undefined, kneeR: undefined, ankleL: undefined, ankleR: undefined };

  it("still follows the trunk and gives the arm pieces the same fit as with the leg anchors", () => {
    const pose = poseWithLegsInView();
    const withLegs = createBodyFollower(ANCHORS);
    withLegs.follow(pose.landmarks, pose.world, 0, W, H);
    const armsOnly = createBodyFollower(ARMS_ONLY);
    assert.equal(armsOnly.follow(pose.landmarks, pose.world, 0, W, H), true);
    assert.deepStrictEqual(armsOnly.state.fit, withLegs.state.fit);
    assert.deepStrictEqual(armsOnly.state.arms.armUpperL, withLegs.state.arms.armUpperL);
    assert.deepStrictEqual(armsOnly.state.arms.armLowerR, withLegs.state.arms.armLowerR);
  });

  it("leaves state.arms.legUpperL null when the model has no knee or ankle", () => {
    const pose = poseWithLegsInView();
    const body = createBodyFollower(ARMS_ONLY);
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.arms.legUpperL, null);
    assert.equal(body.state.arms.legLowerR, null);
  });
});
