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
  it("returns false and does not set found when the left shoulder is missing and the hips are not usable", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL] = undefined;
    landmarks[POSE.hipL].visibility = 0;
    landmarks[POSE.hipR].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false and does not set found when the right shoulder has low visibility and the hips are not usable", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderR].visibility = 0.1;
    landmarks[POSE.hipL].visibility = 0;
    landmarks[POSE.hipR].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(landmarks, world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false when a shoulder has no finite coordinates and the hips are not usable", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].x = NaN;
    landmarks[POSE.hipL].visibility = 0;
    landmarks[POSE.hipR].visibility = 0;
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
  // Frame 1 is the demo at t = 0. Frame 2 is the demo at t = 2 * PI, where the body is facing the camera (the yaw is 0),
  // so the yaw does not lag behind the target. At 2 * PI the shoulders are in view; 4 * PI is in the close phase (9 s to 14 s),
  // where the hips give the fit.
  function followTwoFrames(elapsedMs) {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(0, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = { ...body.state.fit };
    const second = demoPose(2 * Math.PI, ANCHORS, W, H);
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
    const second = demoPose(2 * Math.PI, ANCHORS, W, H);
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

describe("createBodyFollower limits how fast the turn moves", () => {
  // The turn moves at most YAW_MAX_RATE (4 rad/s) times the frame time. The tracker's turn is set with the world shoulder
  // points: a pair 0.3 m apart with a depth difference of 0.3 * tan(turn). The follower takes the model's own rest turn
  // (about 0.008 rad) off that, so the turn it holds is always about 0.008 rad less than the tracker's turn.
  const FRAME_MS = 33;
  const RATE_STEP = 4 * FRAME_MS / 1000;   // 0.132 rad: the most the turn can move in one 33 ms frame
  const frameWithTurn = (turn) => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    world[POSE.shoulderL] = { x: 0.15, y: 0, z: 0.15 * Math.tan(turn), visibility: 1 };
    world[POSE.shoulderR] = { x: -0.15, y: 0, z: -0.15 * Math.tan(turn), visibility: 1 };
    return { landmarks, world };
  };
  // The turn that the follower holds on its first frame for this tracker turn (the first frame snaps).
  const trackedTurn = (turn) => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = frameWithTurn(turn);
    body.follow(landmarks, world, 0, W, H);
    return body.state.yaw;
  };

  it("snaps to the tracked turn on the first frame, even when it is far past the rate limit", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = frameWithTurn(-1.0);

    body.follow(landmarks, world, 0, W, H);

    assert.ok(Math.abs(body.state.yaw - trackedTurn(-1.0)) < EXACT, `turn was ${body.state.yaw}`);
  });

  it("moves the turn toward the new side by 0.132 rad or less in one 33 ms frame when the tracker flips from -1.0 to +1.0", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(-1.0);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const flip = frameWithTurn(1.0);
    body.follow(flip.landmarks, flip.world, FRAME_MS, W, H);

    const moved = body.state.yaw - turnBefore;
    assert.ok(moved > 0, `turn moved by ${moved}`);
    assert.ok(moved <= RATE_STEP + EXACT, `turn moved by ${moved}, limit ${RATE_STEP}`);
  });

  it("moves the turn by exactly 0.132 rad in that frame, because the flip is far larger than the limit", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(-1.0);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const flip = frameWithTurn(1.0);
    body.follow(flip.landmarks, flip.world, FRAME_MS, W, H);

    assert.ok(Math.abs((body.state.yaw - turnBefore) - RATE_STEP) < EXACT, `turn moved by ${body.state.yaw - turnBefore}`);
  });

  it("never moves the turn more than 0.132 rad in one frame on the way to a +1.0 turn", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(-1.0);
    body.follow(before.landmarks, before.world, 0, W, H);
    const steps = [];
    let previous = body.state.yaw;
    for (let frame = 0; frame < 150; frame++) {
      const next = frameWithTurn(1.0);
      body.follow(next.landmarks, next.world, FRAME_MS, W, H);
      steps.push(Math.abs(body.state.yaw - previous));
      previous = body.state.yaw;
    }
    assert.ok(Math.max(...steps) <= RATE_STEP + EXACT, `largest step was ${Math.max(...steps)}`);
  });

  it("converges on the +1.0 turn within 150 frames of 33 ms", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(-1.0);
    body.follow(before.landmarks, before.world, 0, W, H);
    for (let frame = 0; frame < 150; frame++) {
      const next = frameWithTurn(1.0);
      body.follow(next.landmarks, next.world, FRAME_MS, W, H);
    }
    assert.ok(Math.abs(body.state.yaw - trackedTurn(1.0)) < EXACT, `turn was ${body.state.yaw}, want ${trackedTurn(1.0)}`);
  });

  it("moves a 0.1 rad turn by plain exponential smoothing with a 260 ms time, because the limit does not bind", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(0.5);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const next = frameWithTurn(0.6);
    body.follow(next.landmarks, next.world, FRAME_MS, W, H);

    const plain = turnBefore + 0.1 * (1 - Math.exp(-FRAME_MS / 260));
    assert.ok(Math.abs(body.state.yaw - plain) < EXACT, `turn was ${body.state.yaw}, plain smoothing gives ${plain}`);
  });

  it("does not limit a flip over a 1000 ms gap below plain exponential smoothing", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(-1.0);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const flip = frameWithTurn(1.0);
    body.follow(flip.landmarks, flip.world, 1000, W, H);

    const plain = turnBefore + (trackedTurn(1.0) - turnBefore) * (1 - Math.exp(-1000 / 260));
    assert.ok(Math.abs(body.state.yaw - plain) < EXACT, `turn was ${body.state.yaw}, plain smoothing gives ${plain}`);
  });

  it("does not change the turn when no time has passed", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(0.5);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const flip = frameWithTurn(-1.0);
    body.follow(flip.landmarks, flip.world, 0, W, H);

    assert.equal(body.state.yaw, turnBefore);
  });

  it("does not change the turn when the frame time is negative", () => {
    const body = createBodyFollower(ANCHORS);
    const before = frameWithTurn(0.5);
    body.follow(before.landmarks, before.world, 0, W, H);
    const turnBefore = body.state.yaw;

    const flip = frameWithTurn(-1.0);
    body.follow(flip.landmarks, flip.world, -50, W, H);

    assert.equal(body.state.yaw, turnBefore);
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

  it("gives no fit when a shoulder is outside the picture and the hips are not usable, because the tracker only guesses it", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].y = -0.2;
    landmarks[POSE.hipL].visibility = 0;
    landmarks[POSE.hipR].visibility = 0;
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

// ---- Hip fit for a person who stands close to the camera (the shoulders are out of the picture) ----

// Width scale tolerance (px per cm). Measured errors are far below this, so it only catches a real change of scale.
const HIP_FIT_SX = 0.001;
// The model's hip line is tilted 0.0043 rad against its shoulder line (meta.json: the hip anchors differ in height by
// 0.069 cm over 16.2 cm). The hip fit takes that tilt off its turn (turnHip in body.js). Without the take-off, the
// synthetic shoulders are about 1.2 px from the shoulder fit (measured on the demo at 4 s). With it, the error is about
// 0.003 px. So 0.5 px catches the tilt, and a wrong width or height scale still moves a shoulder by tens of pixels.
const HIP_FIT_PX = 0.5;
// The same tilt moves the model origin (the fit's tx, ty) by about 0.57 px along x without the take-off (measured on the
// demo at 4 s). With it, the error is about 0.004 px. 0.2 px catches the tilt.
const HIP_FIT_ORIGIN_PX = 0.2;
// The model with both hips moved toward (factor below 1) or away from (factor above 1) the middle, so the hip width is factor times the model's.
const hipsScaled = (factor) => ({
  ...ANCHORS,
  hipL: [ANCHORS.hipL[0] * factor, ANCHORS.hipL[1], ANCHORS.hipL[2]],
  hipR: [ANCHORS.hipR[0] * factor, ANCHORS.hipR[1], ANCHORS.hipR[2]],
});
const NARROW = hipsScaled(0.8);
// Both shoulder points stay in the pose, but the tracker does not see them.
function hideShoulders(pose) {
  pose.landmarks[POSE.shoulderL] = { ...pose.landmarks[POSE.shoulderL], visibility: 0 };
  pose.landmarks[POSE.shoulderR] = { ...pose.landmarks[POSE.shoulderR], visibility: 0 };
  return pose;
}
// A tracked landmark at a picture point (pixels, y up).
const pictureLandmark = (px, py, visibility = 1) => ({ x: px / W, y: 1 - py / H, z: 0, visibility });
// The demo person with the shoulders hidden, and the hip line tilted by the given angle (degrees). The left hip is at
// (440, 300) and the right hip is 80 px to its side of the picture, at the height that gives this angle.
function hipLineTilted(degrees) {
  const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
  pose.landmarks[POSE.hipL] = pictureLandmark(440, 300);
  pose.landmarks[POSE.hipR] = pictureLandmark(360, 300 - 80 * Math.tan(degrees * Math.PI / 180));
  return pose;
}
// Both shoulders at the given height (landmark y, 0 is the top edge), visible.
function shouldersAtY(pose, y) {
  pose.landmarks[POSE.shoulderL] = { ...pose.landmarks[POSE.shoulderL], y, visibility: 1 };
  pose.landmarks[POSE.shoulderR] = { ...pose.landmarks[POSE.shoulderR], y, visibility: 1 };
  return pose;
}

describe("createBodyFollower hip fit when the shoulders are out of the picture", () => {
  it("starts a hip fit from the hips alone: found and fromHips are true", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), true);
    assert.equal(body.state.found, true);
    assert.equal(body.state.fromHips, true);
  });

  it("gives a hip fit when the left shoulder is missing and the hips are usable", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL] = undefined;
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("gives a hip fit when the right shoulder has low visibility and the hips are usable", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderR].visibility = 0.1;
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("gives a hip fit when a shoulder has no finite coordinates and the hips are usable", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].x = NaN;
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("gives a hip fit when a shoulder is outside the picture and the hips are usable", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.shoulderL].y = -0.2;
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("gives the same width scale as the shoulder fit of the same person when hipScale is 1", () => {
    const shoulders = createBodyFollower(ANCHORS);
    const seen = demoPose(T, ANCHORS, W, H);
    shoulders.follow(seen.landmarks, seen.world, 0, W, H);
    const hips = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    hips.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(hips.state.hipScale, 1);
    assert.ok(Math.abs(hips.state.sx - shoulders.state.sx) < HIP_FIT_SX, `sx was ${hips.state.sx}, shoulder fit ${shoulders.state.sx}`);
  });

  it("puts both synthetic shoulders within 0.5 px of where the shoulder fit puts them", () => {
    const shoulders = createBodyFollower(ANCHORS);
    const seen = demoPose(T, ANCHORS, W, H);
    shoulders.follow(seen.landmarks, seen.world, 0, W, H);
    const hips = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    hips.follow(pose.landmarks, pose.world, 0, W, H);
    const [lx, ly] = onPicture(hips.state, ANCHORS.shoulderL);
    const [rx, ry] = onPicture(hips.state, ANCHORS.shoulderR);
    const [wantLX, wantLY] = onPicture(shoulders.state, ANCHORS.shoulderL);
    const [wantRX, wantRY] = onPicture(shoulders.state, ANCHORS.shoulderR);
    assert.ok(Math.hypot(lx - wantLX, ly - wantLY) < HIP_FIT_PX, `left shoulder at ${lx}, ${ly}, shoulder fit ${wantLX}, ${wantLY}`);
    assert.ok(Math.hypot(rx - wantRX, ry - wantRY) < HIP_FIT_PX, `right shoulder at ${rx}, ${ry}, shoulder fit ${wantRX}, ${wantRY}`);
  });

  it("takes the turn from the world hips when the shoulders are out of view", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    // Both world shoulders at one point read as a turn of 0. So a yaw that is not 0 must come from the hips.
    pose.world[POSE.shoulderL] = { x: 0, y: 0, z: 0, visibility: 0 };
    pose.world[POSE.shoulderR] = { x: 0, y: 0, z: 0, visibility: 0 };
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.ok(Math.abs(body.state.yaw - demoPlacement(T, W, H).yaw) < 1e-9, `yaw was ${body.state.yaw}`);
  });

  it("gives the left upper leg the same piece with the shoulders in view as with them out of view", () => {
    // A knee 207 px above the hip: a leg long enough that the arm minimum scale does not apply, so the piece is only
    // the hip-to-knee segment. (A short leg hits that minimum, which depends on the width scale of the frame.)
    const knee = pictureLandmark(480, 380);
    const seen = demoPose(T, ANCHORS, W, H);
    seen.landmarks[POSE.kneeL] = knee;
    const withShoulders = createBodyFollower(ANCHORS);
    withShoulders.follow(seen.landmarks, seen.world, 0, W, H);
    const hidden = hideShoulders(demoPose(T, ANCHORS, W, H));
    hidden.landmarks[POSE.kneeL] = knee;
    const withoutShoulders = createBodyFollower(ANCHORS);
    withoutShoulders.follow(hidden.landmarks, hidden.world, 0, W, H);
    assert.equal(withoutShoulders.state.fromHips, true);
    assert.notEqual(withShoulders.state.arms.legUpperL, null);
    assert.deepStrictEqual(withoutShoulders.state.arms.legUpperL, withShoulders.state.arms.legUpperL);
  });

  it("roots the left upper arm at the synthetic shoulder, not at the hidden tracked shoulder", () => {
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    // The tracker's guess for the hidden shoulder is far from the body. An arm rooted there would miss.
    pose.landmarks[POSE.shoulderL] = { x: 0.1, y: 0.2, z: 0, visibility: 0 };
    const body = createBodyFollower(ANCHORS);
    body.follow(pose.landmarks, pose.world, 0, W, H);
    const piece = body.state.arms.armUpperL;
    const [sx, sy] = applySimilarity2D(piece, ANCHORS.shoulderL[0], ANCHORS.shoulderL[1]);
    const [wantSX, wantSY] = onPicture(body.state, ANCHORS.shoulderL);
    assert.ok(Math.abs(sx - wantSX) < SHOULDER_TOL && Math.abs(sy - wantSY) < SHOULDER_TOL, `shoulder was ${sx}, ${sy}, want ${wantSX}, ${wantSY}`);
    const [ex, ey] = applySimilarity2D(piece, ANCHORS.elbowL[0], ANCHORS.elbowL[1]);
    const [wantEX, wantEY] = tracked(pose.landmarks[POSE.elbowL]);
    assert.ok(Math.abs(ex - wantEX) < EXACT && Math.abs(ey - wantEY) < EXACT, `elbow was ${ex}, ${ey}`);
  });
});

describe("createBodyFollower hip fit takes the model's hip tilt out of the turn", () => {
  // Turns every landmark about the middle of the picture by the angle (rad, counter-clockwise with y up). The world points
  // are not turned: the follower reads only the turn from them, and a roll in the picture plane is a 2D change.
  const rolledPose = (pose, angle) => {
    const cx = W / 2, cy = H / 2;
    pose.landmarks = pose.landmarks.map((point) => {
      const px = point.x * W - cx, py = (1 - point.y) * H - cy;
      const x = px * Math.cos(angle) - py * Math.sin(angle) + cx;
      const y = px * Math.sin(angle) + py * Math.cos(angle) + cy;
      return { ...point, x: x / W, y: 1 - y / H };
    });
    return pose;
  };
  // The angle of the model's shoulder line in the picture (rad). The model's shoulders are level, so this is the roll.
  const pictureRoll = (state) => {
    const [lx, ly] = onPicture(state, ANCHORS.shoulderL);
    const [rx, ry] = onPicture(state, ANCHORS.shoulderR);
    return Math.atan2(ly - ry, lx - rx);
  };
  const ROLL = 0.3;

  it("puts the model origin within 0.2 px of the demo placement on both axes, with the shoulders hidden", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(pose.landmarks, pose.world, 0, W, H);
    const place = demoPlacement(T, W, H);
    assert.equal(body.state.fromHips, true);
    assert.ok(Math.abs(body.state.fit.tx - place.tx) < HIP_FIT_ORIGIN_PX, `tx was ${body.state.fit.tx}, placed ${place.tx}`);
    assert.ok(Math.abs(body.state.fit.ty - place.ty) < HIP_FIT_ORIGIN_PX, `ty was ${body.state.fit.ty}, placed ${place.ty}`);
  });

  it("reads the rolled body in shoulder mode as its placed roll plus 0.3 rad, within 0.001 rad", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = rolledPose(demoPose(T, ANCHORS, W, H), ROLL);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    const place = demoPlacement(T, W, H);
    const wantRoll = ROLL + Math.atan2(place.b, place.a);
    assert.equal(body.state.fromHips, false);
    assert.ok(Math.abs(pictureRoll(body.state) - wantRoll) < 0.001, `roll was ${pictureRoll(body.state)}, want ${wantRoll}`);
  });

  it("gives the same roll in hips-only mode as in shoulder mode for a body rolled 0.3 rad, within 0.005 rad", () => {
    const shoulders = createBodyFollower(ANCHORS);
    const seen = rolledPose(demoPose(T, ANCHORS, W, H), ROLL);
    shoulders.follow(seen.landmarks, seen.world, 0, W, H);
    const hips = createBodyFollower(ANCHORS);
    const hidden = hideShoulders(rolledPose(demoPose(T, ANCHORS, W, H), ROLL));
    hips.follow(hidden.landmarks, hidden.world, 0, W, H);
    assert.equal(hips.state.fromHips, true);
    const diff = Math.abs(pictureRoll(hips.state) - pictureRoll(shoulders.state));
    assert.ok(diff < 0.005, `hips roll ${pictureRoll(hips.state)}, shoulder roll ${pictureRoll(shoulders.state)}`);
  });

  // The 0.005 test above is looser than the uncorrected error (about 0.0043 rad), so this one is the test that
  // fails without the hip tilt take-off.
  it("matches the shoulder-mode roll to within 0.0001 rad in hips-only mode for a body rolled 0.3 rad", () => {
    const shoulders = createBodyFollower(ANCHORS);
    const seen = rolledPose(demoPose(T, ANCHORS, W, H), ROLL);
    shoulders.follow(seen.landmarks, seen.world, 0, W, H);
    const hips = createBodyFollower(ANCHORS);
    const hidden = hideShoulders(rolledPose(demoPose(T, ANCHORS, W, H), ROLL));
    hips.follow(hidden.landmarks, hidden.world, 0, W, H);
    assert.equal(hips.state.fromHips, true);
    const diff = Math.abs(pictureRoll(hips.state) - pictureRoll(shoulders.state));
    assert.ok(diff < 1e-4, `hips roll ${pictureRoll(hips.state)}, shoulder roll ${pictureRoll(shoulders.state)}`);
  });
});

describe("createBodyFollower hip fit continues the shoulder fit", () => {
  it("keeps the width scale when the shoulders go out of view after a shoulder fit", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, ANCHORS, W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    const before = body.state.sx;
    const hidden = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(hidden.landmarks, hidden.world, 10000, W, H);
    assert.equal(body.state.fromHips, true);
    assert.ok(Math.abs(body.state.sx - before) < HIP_FIT_SX, `sx went from ${before} to ${body.state.sx}`);
  });

  it("keeps the width scale of a narrow-hipped person when the shoulders go out of view", () => {
    // The hips are 0.8 of the model's width, so the hip fit gives a width 0.8 times too small unless hipScale is learned.
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, NARROW, W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    const before = body.state.sx;
    const hidden = hideShoulders(demoPose(T, NARROW, W, H));
    body.follow(hidden.landmarks, hidden.world, 10000, W, H);
    assert.equal(body.state.fromHips, true);
    assert.ok(Math.abs(body.state.sx - before) < HIP_FIT_SX, `sx went from ${before} to ${body.state.sx}`);
  });

  it("keeps the size when the shoulders go out of view before any hip measurement", () => {
    // The hips are hidden in the first frame, so no hip scale has been measured when the shoulders go.
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, NARROW, W, H);
    seen.landmarks[POSE.hipL].visibility = 0;
    seen.landmarks[POSE.hipR].visibility = 0;
    body.follow(seen.landmarks, seen.world, 0, W, H);
    const before = body.state.sx;
    const hidden = hideShoulders(demoPose(T, NARROW, W, H));
    body.follow(hidden.landmarks, hidden.world, 10000, W, H);
    assert.equal(body.state.fromHips, true);
    assert.ok(Math.abs(body.state.sx - before) < HIP_FIT_SX, `sx went from ${before} to ${body.state.sx}`);
  });
});

describe("createBodyFollower learns the hip scale of this person", () => {
  it("learns a hip scale of 1.25 when the hips are 0.8 of the model's width", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, NARROW, W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    assert.ok(Math.abs(body.state.hipScale - 1.25) < 0.001, `hipScale was ${body.state.hipScale}`);
  });

  it("snaps to the first hip measurement even on a later frame with a short time", () => {
    const body = createBodyFollower(ANCHORS);
    // First frame: the shoulders are out of view and no measurement is made.
    const hidden = hideShoulders(demoPose(T, NARROW, W, H));
    body.follow(hidden.landmarks, hidden.world, 0, W, H);
    // Second frame, 33 ms later: both are in view. The first measurement snaps; it does not blend over 600 ms.
    const seen = demoPose(T, NARROW, W, H);
    body.follow(seen.landmarks, seen.world, 33, W, H);
    assert.ok(Math.abs(body.state.hipScale - 1.25) < 0.001, `hipScale was ${body.state.hipScale}`);
  });

  it("moves the hip scale 1 - 1/e of the way to a new measurement after 600 ms", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = demoPose(T, NARROW, W, H);
    body.follow(second.landmarks, second.world, 600, W, H);
    const want = 1 + 0.25 * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.hipScale - want) < 0.001, `hipScale was ${body.state.hipScale}, want ${want}`);
  });

  it("clamps the hip scale to 2.2 when the hips are a third of the model's width", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, hipsScaled(0.3), W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    assert.equal(body.state.hipScale, 2.2);
  });

  it("clamps the hip scale to 0.6 when the hips are twice the model's width", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, hipsScaled(2), W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    assert.equal(body.state.hipScale, 0.6);
  });
});

describe("createBodyFollower hip rules when the shoulders are out of view", () => {
  it("returns false and does not set found when the hips are reversed", () => {
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    const keep = pose.landmarks[POSE.hipL];
    pose.landmarks[POSE.hipL] = pose.landmarks[POSE.hipR];
    pose.landmarks[POSE.hipR] = keep;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false and does not set found when the hips are not visible", () => {
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    pose.landmarks[POSE.hipL].visibility = 0;
    pose.landmarks[POSE.hipR].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false and does not set found when the hips are outside the picture on the left", () => {
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    pose.landmarks[POSE.hipL].x = -0.2;
    pose.landmarks[POSE.hipR].x = -0.2;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("returns false and does not set found when the hip line is tilted 70 degrees", () => {
    const pose = hipLineTilted(70);
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("gives a hip fit when the hip line is tilted 55 degrees, under the 60 degree limit", () => {
    const pose = hipLineTilted(55);
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("does not start a hip fit at a hip visibility of 0.4, under the start rule of 0.5", () => {
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    pose.landmarks[POSE.hipL].visibility = 0.4;
    pose.landmarks[POSE.hipR].visibility = 0.4;
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(pose.landmarks, pose.world, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("keeps a hip fit at a hip visibility of 0.4, over the keep rule of 0.3", () => {
    const body = createBodyFollower(ANCHORS);
    const first = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = hideShoulders(demoPose(T, ANCHORS, W, H));
    second.landmarks[POSE.hipL].visibility = 0.4;
    second.landmarks[POSE.hipR].visibility = 0.4;
    assert.equal(body.follow(second.landmarks, second.world, 33, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("drops a hip fit at a hip visibility of 0.25, under the keep rule of 0.3", () => {
    const body = createBodyFollower(ANCHORS);
    const first = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = hideShoulders(demoPose(T, ANCHORS, W, H));
    second.landmarks[POSE.hipL].visibility = 0.25;
    second.landmarks[POSE.hipR].visibility = 0.25;
    assert.equal(body.follow(second.landmarks, second.world, 33, W, H), false);
  });
});

describe("createBodyFollower returns to the shoulder fit only from clear shoulders", () => {
  // -0.03 is above the top edge by 0.03. That is inside the old shoulder rule (margin 0.05) and outside the return rule (margin -0.02).
  const EDGE_Y = -0.03;

  it("uses shoulders at the edge of the picture before any hip fit", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = shouldersAtY(demoPose(T, ANCHORS, W, H), EDGE_Y);
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.fromHips, false);
  });

  it("stays on the hip fit when the shoulders are only at the edge of the picture", () => {
    const body = createBodyFollower(ANCHORS);
    const first = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(first.landmarks, first.world, 0, W, H);
    const edge = shouldersAtY(demoPose(T, ANCHORS, W, H), EDGE_Y);
    body.follow(edge.landmarks, edge.world, 33, W, H);
    assert.equal(body.state.fromHips, true);
  });

  it("returns to the shoulder fit when the shoulders are clearly in the picture", () => {
    const body = createBodyFollower(ANCHORS);
    const first = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(first.landmarks, first.world, 0, W, H);
    const clear = demoPose(T, ANCHORS, W, H);
    body.follow(clear.landmarks, clear.world, 33, W, H);
    assert.equal(body.state.fromHips, false);
  });
});

describe("createBodyFollower lose() during a hip fit", () => {
  it("clears fromHips, so the next frame starts from the shoulders", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = hideShoulders(demoPose(T, ANCHORS, W, H));
    body.follow(pose.landmarks, pose.world, 0, W, H);
    assert.equal(body.state.fromHips, true);
    body.lose();
    assert.equal(body.state.fromHips, false);
  });

  it("resets hipScale to 1 after a learned hip scale", () => {
    const body = createBodyFollower(ANCHORS);
    const seen = demoPose(T, NARROW, W, H);
    body.follow(seen.landmarks, seen.world, 0, W, H);
    assert.ok(Math.abs(body.state.hipScale - 1.25) < 0.001, `hipScale before lose was ${body.state.hipScale}`);
    body.lose();
    assert.equal(body.state.hipScale, 1);
  });

  it("measures the next person's hip scale fresh, not from the old person's calibration", () => {
    const body = createBodyFollower(ANCHORS);
    const previous = demoPose(T, NARROW, W, H);
    body.follow(previous.landmarks, previous.world, 0, W, H);
    body.lose();
    // The new person's first frame has both hips in view at 0 ms. Its measurement must snap to 1.25, not blend from 1.
    const next = demoPose(T, NARROW, W, H);
    body.follow(next.landmarks, next.world, 0, W, H);
    assert.ok(Math.abs(body.state.hipScale - 1.25) < 0.001, `hipScale was ${body.state.hipScale}`);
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

// ---- Hand piece: from the wrist to the middle of the index and little-finger points ----

const scaleOf = (piece) => Math.hypot(piece.a, piece.b);
const onPiece = (piece, anchor) => applySimilarity2D(piece, anchor[0], anchor[1]);
// The demo's hand points are at 1.5 times the arm (see DEMO_HAND_SCALE in demo.js). This gives a hand point at the wanted
// ratio of the hand to the arm, by moving the demo point along its line from the wrist.
const handAtRatio = (point, wrist, ratio) => ({
  x: wrist.x + (point.x - wrist.x) * (ratio / 1.5), y: wrist.y + (point.y - wrist.y) * (ratio / 1.5), z: 0, visibility: 1,
});
// The demo with the elbow hidden: the arm is lost.
const withElbowLost = () => {
  const pose = demoPose(T, ANCHORS, W, H);
  pose.landmarks[POSE.elbowL].visibility = 0;
  return pose;
};

describe("createBodyFollower hand piece", () => {
  it("draws the hand at 1.5 times the forearm when the hand points are the demo's", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}`);
  });

  it("maps the model wrist onto the tracked wrist with the hand piece", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [wx, wy] = onPiece(body.state.arms.armHandL, ANCHORS.wristL);
    const [wantX, wantY] = tracked(landmarks[POSE.wristL]);
    assert.ok(Math.abs(wx - wantX) < EXACT && Math.abs(wy - wantY) < EXACT, `wrist was ${wx}, ${wy}`);
  });

  it("maps the model knuckle onto the middle of the index and little-finger points", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const demoPoint = landmarks[POSE.pinkyL];
    // The little-finger point is 0.01 of the picture width right of the demo point, and the index point the same distance left.
    // Their middle is the demo point. A hand that follows one of the two points alone is 8 px off that middle.
    landmarks[POSE.pinkyL] = { x: demoPoint.x + 0.01, y: demoPoint.y, z: 0, visibility: 1 };
    landmarks[POSE.indexL] = { x: demoPoint.x - 0.01, y: demoPoint.y, z: 0, visibility: 1 };
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [kx, ky] = onPiece(body.state.arms.armHandL, ANCHORS.knuckleL);
    const [wantX, wantY] = tracked(demoPoint);
    assert.ok(Math.abs(kx - wantX) < EXACT && Math.abs(ky - wantY) < EXACT, `knuckle was ${kx}, ${ky}`);
  });

  it("clamps the hand to 2.2 times the forearm when the hand is 4 times the forearm", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 4);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 4);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 2.2) < EXACT, `ratio was ${ratio}`);
  });

  it("keeps the wrist on the tracked wrist when the hand is clamped to 2.2 times the forearm", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 4);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 4);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [wx, wy] = onPiece(body.state.arms.armHandL, ANCHORS.wristL);
    const [wantX, wantY] = tracked(landmarks[POSE.wristL]);
    assert.ok(Math.abs(wx - wantX) < EXACT && Math.abs(wy - wantY) < EXACT, `wrist was ${wx}, ${wy}`);
  });

  it("clamps the hand to 0.7 times the forearm when the hand is 0.5 times the forearm", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 0.5);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 0.5);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 0.7) < EXACT, `ratio was ${ratio}`);
  });

  it("keeps the wrist on the tracked wrist when the hand is clamped to 0.7 times the forearm", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 0.5);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 0.5);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [wx, wy] = onPiece(body.state.arms.armHandL, ANCHORS.wristL);
    const [wantX, wantY] = tracked(landmarks[POSE.wristL]);
    assert.ok(Math.abs(wx - wantX) < EXACT && Math.abs(wy - wantY) < EXACT, `wrist was ${wx}, ${wy}`);
  });

  it("draws a hand of 2 times the forearm as it is, because that is inside the limits", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 2);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 2);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 2) < EXACT, `ratio was ${ratio}`);
  });

  // A hand that is too short to start (under HAND_MIN_CM, 2.5 cm of the person) is not used, so it follows the forearm.
  // 0.2 times the forearm is about 1.6 cm, so this hand never starts and never reaches the 0.7 limit.
  it("follows the forearm when the hand is too short to start: 0.2 times the forearm (about 1.6 cm) is not used", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL] = handAtRatio(landmarks[POSE.pinkyL], landmarks[POSE.wristL], 0.2);
    landmarks[POSE.indexL] = handAtRatio(landmarks[POSE.indexL], landmarks[POSE.wristL], 0.2);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("draws the forearm's hand when the hand points are 1 px from the wrist", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    landmarks[POSE.pinkyL] = pictureLandmark(wx, wy + 1);
    landmarks[POSE.indexL] = pictureLandmark(wx, wy + 1);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("does not use hand points that are 2.4 cm of the person from the wrist", () => {
    const probe = createBodyFollower(ANCHORS);
    const sample = demoPose(T, ANCHORS, W, H);
    probe.follow(sample.landmarks, sample.world, 0, W, H);
    const sx = probe.state.sx;
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    landmarks[POSE.pinkyL] = pictureLandmark(wx, wy + 2.4 * sx);
    landmarks[POSE.indexL] = pictureLandmark(wx, wy + 2.4 * sx);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("uses hand points that are 2.6 cm of the person from the wrist, drawn at the 0.7 limit", () => {
    const probe = createBodyFollower(ANCHORS);
    const sample = demoPose(T, ANCHORS, W, H);
    probe.follow(sample.landmarks, sample.world, 0, W, H);
    const sx = probe.state.sx;
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    landmarks[POSE.pinkyL] = pictureLandmark(wx, wy + 2.6 * sx);
    landmarks[POSE.indexL] = pictureLandmark(wx, wy + 2.6 * sx);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 0.7) < EXACT, `ratio was ${ratio}`);
  });

  it("draws the forearm's hand when the index point is missing", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.indexL] = undefined;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
    assert.notStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("draws the forearm's hand when the pinky point has a visibility of 0.3, under the start rule of 0.4", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyL].visibility = 0.3;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("draws the forearm's hand when the index point is outside the picture", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.indexL].x = 1.2;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("draws the hand from the upper arm when the wrist is not seen", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.wristL].visibility = 0;
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armUpperL);
  });

  it("snaps the hand to its own points on the first frame that has them, with no smoothing", () => {
    const body = createBodyFollower(ANCHORS);
    const without = demoPose(T, ANCHORS, W, H);
    without.landmarks[POSE.indexL] = undefined;
    body.follow(without.landmarks, without.world, 0, W, H);
    const withPoints = demoPose(T, ANCHORS, W, H);
    body.follow(withPoints.landmarks, withPoints.world, 33, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}, a smoothed hand would be near 1.1`);
  });

  it("snaps the hand back to the forearm on the first frame without points, with no smoothing", () => {
    const body = createBodyFollower(ANCHORS);
    const withPoints = demoPose(T, ANCHORS, W, H);
    body.follow(withPoints.landmarks, withPoints.world, 0, W, H);
    const without = demoPose(T, ANCHORS, W, H);
    without.landmarks[POSE.indexL] = undefined;
    body.follow(without.landmarks, without.world, 33, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("keeps the hand for 349 ms after the arm is lost", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const held = JSON.stringify(body.state.arms.armHandL);
    const lost = withElbowLost();
    body.follow(lost.landmarks, lost.world, 349, W, H);
    assert.equal(JSON.stringify(body.state.arms.armHandL), held);
  });

  it("clears the hand once 350 ms have passed with the arm lost", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const lost = withElbowLost();
    body.follow(lost.landmarks, lost.world, 349, W, H);
    const lostMore = withElbowLost();
    body.follow(lostMore.landmarks, lostMore.world, 1, W, H);
    assert.equal(body.state.arms.armHandL, null);
  });

  it("keeps the hand from points at visibility 0.3 on the next frame when lose() was not called", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const weak = demoPose(T, ANCHORS, W, H);
    weak.landmarks[POSE.pinkyL].visibility = 0.3;
    weak.landmarks[POSE.indexL].visibility = 0.3;
    body.follow(weak.landmarks, weak.world, 33, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}`);
  });

  it("does not start the hand from points at visibility 0.3 after lose()", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    body.lose();
    const weak = demoPose(T, ANCHORS, W, H);
    weak.landmarks[POSE.pinkyL].visibility = 0.3;
    weak.landmarks[POSE.indexL].visibility = 0.3;
    body.follow(weak.landmarks, weak.world, 33, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("gives the left hand the left points: the left hand stays at 1.5 when only the right points are at 4", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyR] = handAtRatio(landmarks[POSE.pinkyR], landmarks[POSE.wristR], 4);
    landmarks[POSE.indexR] = handAtRatio(landmarks[POSE.indexR], landmarks[POSE.wristR], 4);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}`);
  });

  it("gives the right hand the right points: the right hand is clamped to 2.2 when the right points are at 4", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    landmarks[POSE.pinkyR] = handAtRatio(landmarks[POSE.pinkyR], landmarks[POSE.wristR], 4);
    landmarks[POSE.indexR] = handAtRatio(landmarks[POSE.indexR], landmarks[POSE.wristR], 4);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandR) / scaleOf(body.state.arms.armLowerR);
    assert.ok(Math.abs(ratio - 2.2) < EXACT, `ratio was ${ratio}`);
  });

  it("follows the forearm for the hand when the model has no knuckle anchors, and still follows the trunk", () => {
    const body = createBodyFollower({ ...ANCHORS, knuckleL: undefined, knuckleR: undefined });
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    assert.equal(body.follow(landmarks, world, 0, W, H), true);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  // ---- Start and keep lengths, hold, root, turn limit and smoothing of the hand ----
  // The hand length in cm of the person is the picture length from the forearm end to the middle of the two hand points, over sx.
  // The model hand is 8.216 cm from the wrist to the knuckles, so a hand of ratio r is about 8.2 r cm long.
  const HAND_TURN_LIMIT = 1.4; // rad. The limit in src/body.js.
  const angleBetween = (p, q) => Math.atan2(Math.sin(p - q), Math.cos(p - q));
  // Pixels for one cm of the person, as a fresh follower measures it on the demo.
  const demoSx = () => {
    const probe = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    probe.follow(landmarks, world, 0, W, H);
    return probe.state.sx;
  };
  // Both hand points at one place: cm of the person above the tracked wrist (straight up in the picture).
  const handPointsCm = (landmarks, cm, sx) => {
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    landmarks[POSE.pinkyL] = pictureLandmark(wx, wy + cm * sx);
    landmarks[POSE.indexL] = pictureLandmark(wx, wy + cm * sx);
  };
  // Turns both hand points about the tracked wrist by the angle (rad, counter-clockwise in the picture, y up).
  const turnHandPoints = (landmarks, angle) => {
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    const [px, py] = tracked(landmarks[POSE.pinkyL]);
    const dx = px - wx, dy = py - wy;
    const x = wx + dx * Math.cos(angle) - dy * Math.sin(angle);
    const y = wy + dx * Math.sin(angle) + dy * Math.cos(angle);
    landmarks[POSE.pinkyL] = pictureLandmark(x, y);
    landmarks[POSE.indexL] = pictureLandmark(x, y);
  };

  it("does not start the hand from points 2.2 cm long on the first frame (between the keep and the start length)", () => {
    const sx = demoSx();
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    handPointsCm(landmarks, 2.2, sx);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("does not start the hand from 2.2 cm points that come in after a frame without them", () => {
    const sx = demoSx();
    const body = createBodyFollower(ANCHORS);
    const without = demoPose(T, ANCHORS, W, H);
    without.landmarks[POSE.indexL] = undefined;
    body.follow(without.landmarks, without.world, 0, W, H);
    const withPoints = demoPose(T, ANCHORS, W, H);
    handPointsCm(withPoints.landmarks, 2.2, sx);
    body.follow(withPoints.landmarks, withPoints.world, 33, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("keeps the hand on its points at 2.0 cm once it has started", () => {
    const sx = demoSx();
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = demoPose(T, ANCHORS, W, H);
    handPointsCm(second.landmarks, 2.0, sx);
    // A long frame time, so the smoothing has settled on the new hand size.
    body.follow(second.landmarks, second.world, 5000, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 0.7) < EXACT, `ratio was ${ratio}, the forearm gives 1`);
  });

  it("keeps the hand on its points at 1.6 cm, just above the keep length, once it has started", () => {
    const sx = demoSx();
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const second = demoPose(T, ANCHORS, W, H);
    handPointsCm(second.landmarks, 1.6, sx);
    // A long frame time, so the smoothing has settled on the new hand size.
    body.follow(second.landmarks, second.world, 5000, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 0.7) < EXACT, `ratio was ${ratio}, the forearm gives 1`);
  });

  it("holds the hand's last size and direction when the hand points at the camera (1.4 cm, under the keep length)", () => {
    const sx = demoSx();
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const held = { a: body.state.arms.armHandL.a, b: body.state.arms.armHandL.b };
    const short = demoPose(T, ANCHORS, W, H);
    handPointsCm(short.landmarks, 1.4, sx);
    body.follow(short.landmarks, short.world, 33, W, H);
    const after = body.state.arms.armHandL;
    assert.equal(after.a, held.a);
    assert.equal(after.b, held.b);
  });

  it("keeps the held hand on the forearm's wrist end when the hand points at the camera and the wrist moved", () => {
    const sx = demoSx();
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const short = demoPose(T, ANCHORS, W, H);
    const [wx, wy] = tracked(short.landmarks[POSE.wristL]);
    short.landmarks[POSE.wristL] = pictureLandmark(wx + 10, wy);
    handPointsCm(short.landmarks, 1.4, sx);
    // A long frame time, so the smoothing has settled. While the wrist moves, the hand lags the forearm end by its own smoothing.
    body.follow(short.landmarks, short.world, 5000, W, H);
    const [handX, handY] = onPiece(body.state.arms.armHandL, ANCHORS.wristL);
    const [forearmX, forearmY] = onPiece(body.state.arms.armLowerL, ANCHORS.wristL);
    assert.ok(Math.abs(handX - forearmX) < EXACT && Math.abs(handY - forearmY) < EXACT, `hand wrist ${handX}, ${handY}, forearm end ${forearmX}, ${forearmY}`);
  });

  it("follows the forearm when the hand is 1.0 cm long and has never followed its points", () => {
    const sx = demoSx();
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    handPointsCm(landmarks, 1.0, sx);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    assert.deepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
  });

  it("roots the hand where the forearm ends, so the two pieces meet when the forearm is drawn at the minimum scale", () => {
    const sx = demoSx();
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const [ex, ey] = tracked(landmarks[POSE.elbowL]);
    // The wrist is 3 px from the elbow. The forearm is far too short, so it is drawn at ARM_MIN_SCALE and its wrist end
    // lands past the tracked wrist.
    landmarks[POSE.wristL] = pictureLandmark(ex + 3, ey);
    handPointsCm(landmarks, 4, sx);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const [forearmX, forearmY] = onPiece(body.state.arms.armLowerL, ANCHORS.wristL);
    const [wx, wy] = tracked(landmarks[POSE.wristL]);
    // The test only means something when the forearm end is far from the tracked wrist.
    assert.ok(Math.hypot(forearmX - wx, forearmY - wy) > 10, `forearm end ${forearmX}, ${forearmY} is at the tracked wrist`);
    assert.notDeepStrictEqual(body.state.arms.armHandL, body.state.arms.armLowerL);
    const [handX, handY] = onPiece(body.state.arms.armHandL, ANCHORS.wristL);
    assert.ok(Math.abs(handX - forearmX) < EXACT && Math.abs(handY - forearmY) < EXACT, `hand wrist ${handX}, ${handY}`);
  });

  it("clamps the hand's turn from the forearm to +1.4 rad when the hand points are turned 120 degrees", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    turnHandPoints(landmarks, (120 * Math.PI) / 180);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const hand = body.state.arms.armHandL, lower = body.state.arms.armLowerL;
    const turn = angleBetween(Math.atan2(hand.b, hand.a), Math.atan2(lower.b, lower.a));
    assert.ok(Math.abs(turn - HAND_TURN_LIMIT) < EXACT, `turn was ${turn}`);
  });

  it("clamps the hand's turn from the forearm to -1.4 rad when the hand points are turned -120 degrees", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    turnHandPoints(landmarks, (-120 * Math.PI) / 180);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const hand = body.state.arms.armHandL, lower = body.state.arms.armLowerL;
    const turn = angleBetween(Math.atan2(hand.b, hand.a), Math.atan2(lower.b, lower.a));
    assert.ok(Math.abs(turn + HAND_TURN_LIMIT) < EXACT, `turn was ${turn}`);
  });

  it("keeps the hand at 1.5 times the forearm when its turn is clamped", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    turnHandPoints(landmarks, (120 * Math.PI) / 180);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}`);
  });

  it("does not change a hand turn of 60 degrees, which is inside the limit", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    turnHandPoints(landmarks, (60 * Math.PI) / 180);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 0, W, H);
    const hand = body.state.arms.armHandL, lower = body.state.arms.armLowerL;
    const turn = angleBetween(Math.atan2(hand.b, hand.a), Math.atan2(lower.b, lower.a));
    assert.ok(Math.abs(turn - (60 * Math.PI) / 180) < EXACT, `turn was ${turn}`);
  });

  it("moves a hand that follows its points by the hand's own 200 ms time when the trunk is still", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = onPiece(body.state.arms.armHandL, ANCHORS.knuckleL);
    const second = demoPose(T, ANCHORS, W, H);
    second.landmarks[POSE.pinkyL] = handAtRatio(second.landmarks[POSE.pinkyL], second.landmarks[POSE.wristL], 2);
    second.landmarks[POSE.indexL] = handAtRatio(second.landmarks[POSE.indexL], second.landmarks[POSE.wristL], 2);
    body.follow(second.landmarks, second.world, 33, W, H);
    const after = onPiece(body.state.arms.armHandL, ANCHORS.knuckleL);
    const target = tracked(second.landmarks[POSE.pinkyL]);
    // The step is measurable: the knuckle moves more than 1 px.
    assert.ok(Math.hypot(target[0] - before[0], target[1] - before[1]) > 1, "the hand point did not move");
    const f = 1 - Math.exp(-33 / 200);
    const expectX = before[0] + f * (target[0] - before[0]);
    const expectY = before[1] + f * (target[1] - before[1]);
    assert.ok(Math.abs(after[0] - expectX) < EXACT && Math.abs(after[1] - expectY) < EXACT, `knuckle was ${after[0]}, ${after[1]}, want ${expectX}, ${expectY}`);
  });

  it("moves a hand that follows the forearm by the trunk's time toward the forearm, not by the hand's time", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    first.landmarks[POSE.indexL] = undefined;
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = onPiece(body.state.arms.armHandL, ANCHORS.knuckleL);
    const second = demoPose(T, ANCHORS, W, H);
    second.landmarks[POSE.indexL] = undefined;
    const [wx, wy] = tracked(second.landmarks[POSE.wristL]);
    second.landmarks[POSE.wristL] = pictureLandmark(wx + 10, wy);
    body.follow(second.landmarks, second.world, 33, W, H);
    const lowerAfter = onPiece(body.state.arms.armLowerL, ANCHORS.knuckleL);
    const after = onPiece(body.state.arms.armHandL, ANCHORS.knuckleL);
    // The forearm moved, so the test has a gap to measure.
    assert.ok(Math.hypot(lowerAfter[0] - before[0], lowerAfter[1] - before[1]) > 1, "the forearm did not move");
    const k = 1 - Math.exp(-33 / 150);
    const expectX = before[0] + k * (lowerAfter[0] - before[0]);
    const expectY = before[1] + k * (lowerAfter[1] - before[1]);
    assert.ok(Math.abs(after[0] - expectX) < EXACT && Math.abs(after[1] - expectY) < EXACT, `knuckle was ${after[0]}, ${after[1]}, want ${expectX}, ${expectY}`);
  });

  it("puts the hand on its points at once on the first frame, whatever the frame time", () => {
    const { landmarks, world } = demoPose(T, ANCHORS, W, H);
    const body = createBodyFollower(ANCHORS);
    body.follow(landmarks, world, 33, W, H);
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio - 1.5) < EXACT, `ratio was ${ratio}`);
  });
});

// Added with the 2026-12-01 camera log: the upside-down rule, the shoulder and hip span rules, the proportion limits, and the
// relax of the proportion when the hips leave. A "log person" has its shoulders at y 0.90, its hips at y 0.88 and its nose at
// y 0.94 (picture fractions, y down), as in the log. Only the points that follow() reads are set.
function logPerson({ shoulderSpan, hipY, hipVisibility = 1 }) {
  const landmarks = Array.from({ length: 33 }, () => undefined);
  landmarks[POSE.nose] = { x: 0.5, y: 0.94, z: 0, visibility: 1 };
  landmarks[POSE.shoulderL] = { x: 0.5 + shoulderSpan / 2, y: 0.9, z: 0, visibility: 1 };
  landmarks[POSE.shoulderR] = { x: 0.5 - shoulderSpan / 2, y: 0.9, z: 0, visibility: 1 };
  landmarks[POSE.hipL] = { x: 0.51, y: hipY, z: 0, visibility: hipVisibility };
  landmarks[POSE.hipR] = { x: 0.49, y: hipY, z: 0, visibility: hipVisibility };
  return landmarks;
}

// Hips only (no shoulders in view), the nose above them, so the hip fit is the only fit that can be made.
function hipsOnly(span) {
  const landmarks = Array.from({ length: 33 }, () => undefined);
  landmarks[POSE.nose] = { x: 0.5, y: 0.2, z: 0, visibility: 1 };
  landmarks[POSE.hipL] = { x: 0.5 + span / 2, y: 0.6, z: 0, visibility: 1 };
  landmarks[POSE.hipR] = { x: 0.5 - span / 2, y: 0.6, z: 0, visibility: 1 };
  return landmarks;
}

// The model's anchors with the hips moved along the trunk by the factor k. The demo drawn from them has a trunk
// k times the model's, so the measured proportion is (1 + k) / 2 (1.3 gives 1.15, 0.7 gives 0.85).
function stretchedHips(k) {
  return { ...ANCHORS, hipL: [ANCHORS.hipL[0], ANCHORS.hipL[1] * k, ANCHORS.hipL[2]], hipR: [ANCHORS.hipR[0], ANCHORS.hipR[1] * k, ANCHORS.hipR[2]] };
}

describe("createBodyFollower upside-down rule", () => {
  it("gives no fit for the small person from the log, whose hips are above the shoulders", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.02, hipY: 0.88 }), null, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("gives no fit when the hips are above the shoulders, even with wide shoulders", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.2, hipY: 0.88 }), null, 0, W, H), false);
  });

  it("gives a fit with wide shoulders and the hips below them (the same frame with the hips moved)", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.2, hipY: 0.92 }), null, 0, W, H), true);
  });

  it("does not change the state when a frame with the hips above the shoulders is rejected", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const before = JSON.stringify(body.state);
    const upside = demoPose(T, ANCHORS, W, H);
    const shoulderY = (upside.landmarks[POSE.shoulderL].y + upside.landmarks[POSE.shoulderR].y) / 2;
    upside.landmarks[POSE.hipL].y = shoulderY - 0.05;
    upside.landmarks[POSE.hipR].y = shoulderY - 0.05;
    assert.equal(body.follow(upside.landmarks, upside.world, 33, W, H), false);
    assert.equal(JSON.stringify(body.state), before);
  });

  it("applies the rule when both hips have visibility exactly 0.5", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.2, hipY: 0.88, hipVisibility: 0.5 }), null, 0, W, H), false);
  });

  it("does not apply the rule when a hip has visibility 0.49, so the shoulders alone give a fit", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.2, hipY: 0.88, hipVisibility: 0.49 }), null, 0, W, H), true);
  });

  it("does not apply the rule when a hip is above the top of the picture", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.2, hipY: -0.01 }), null, 0, W, H), true);
  });
});

describe("createBodyFollower shoulder span rule", () => {
  it("gives no fit when the shoulders are 0.05 of the width apart, under the minimum of 0.06", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.05, hipY: 0.92 }), null, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("gives a fit when the shoulders are 0.07 of the width apart, over the minimum", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.07, hipY: 0.92 }), null, 0, W, H), true);
  });

  it("gives no fit for the small person from the log when only the span rule applies (hips below the shoulders)", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(logPerson({ shoulderSpan: 0.02, hipY: 0.92 }), null, 0, W, H), false);
    assert.equal(body.state.found, false);
  });
});

describe("createBodyFollower hip span rule", () => {
  it("gives no hip fit when the hips are 0.02 of the width apart, under the minimum of 0.03", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(hipsOnly(0.02), null, 0, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("gives a hip fit when the hips are 0.04 of the width apart (control)", () => {
    const body = createBodyFollower(ANCHORS);
    assert.equal(body.follow(hipsOnly(0.04), null, 0, W, H), true);
    assert.equal(body.state.usedHips, true);
  });
});

describe("createBodyFollower proportion limits of 0.8 to 1.25", () => {
  it("does not use a measured proportion of 1.3, which the old limit of 1.4 let in", () => {
    const body = createBodyFollower(ANCHORS);
    const frame = demoPose(T, stretchedHips(1.6), W, H);
    assert.equal(body.follow(frame.landmarks, frame.world, 0, W, H), true);
    assert.equal(body.state.usedHips, false);
    assert.equal(body.state.ratio, 1);
  });

  it("does not use a measured proportion of 0.75, which the old limit of 0.7 let in", () => {
    const body = createBodyFollower(ANCHORS);
    const frame = demoPose(T, stretchedHips(0.5), W, H);
    assert.equal(body.follow(frame.landmarks, frame.world, 0, W, H), true);
    assert.equal(body.state.usedHips, false);
    assert.equal(body.state.ratio, 1);
  });

  it("uses a measured proportion of 1.225, which is inside the limits", () => {
    const body = createBodyFollower(ANCHORS);
    const frame = demoPose(T, stretchedHips(1.45), W, H);
    body.follow(frame.landmarks, frame.world, 0, W, H);
    assert.equal(body.state.usedHips, true);
    assert.ok(Math.abs(body.state.ratio - 1.225) < RATIO_TOL, `ratio was ${body.state.ratio}`);
  });
});

describe("createBodyFollower proportion relaxes to 1 when the hips leave", () => {
  it("moves a learned proportion of 1.15 toward 1 by 1 - 1/e after 4000 ms without hips", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, TALL, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const learned = body.state.ratio;
    const hidden = demoPose(T, TALL, W, H);
    hidden.landmarks[POSE.hipL].visibility = 0;
    hidden.landmarks[POSE.hipR].visibility = 0;
    body.follow(hidden.landmarks, hidden.world, 4000, W, H);
    const expected = learned + (1 - learned) * (1 - Math.exp(-1));
    assert.equal(body.state.usedHips, false);
    assert.ok(Math.abs(body.state.ratio - expected) < EXACT, `ratio was ${body.state.ratio}, expected ${expected}`);
  });

  it("moves a learned proportion of 0.85 up toward 1 after the hips leave", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, stretchedHips(0.7), W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const learned = body.state.ratio;
    const hidden = demoPose(T, stretchedHips(0.7), W, H);
    hidden.landmarks[POSE.hipL].visibility = 0;
    hidden.landmarks[POSE.hipR].visibility = 0;
    body.follow(hidden.landmarks, hidden.world, 4000, W, H);
    const expected = learned + (1 - learned) * (1 - Math.exp(-1));
    assert.ok(Math.abs(body.state.ratio - expected) < EXACT, `ratio was ${body.state.ratio}, expected ${expected}`);
  });

  it("does not change the proportion when no time has passed after the hips leave", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(T, TALL, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const learned = body.state.ratio;
    const hidden = demoPose(T, TALL, W, H);
    hidden.landmarks[POSE.hipL].visibility = 0;
    hidden.landmarks[POSE.hipR].visibility = 0;
    body.follow(hidden.landmarks, hidden.world, 0, W, H);
    assert.equal(body.state.ratio, learned);
  });

  it("moves to a new hip measurement by 1 - 1/e over 250 ms, not over the 4000 ms relax time", () => {
    const reference = createBodyFollower(ANCHORS);
    const tall = demoPose(T, TALL, W, H);
    reference.follow(tall.landmarks, tall.world, 0, W, H);
    const measured = reference.state.ratio;
    const body = createBodyFollower(ANCHORS);
    const hidden = demoPose(T, TALL, W, H);
    hidden.landmarks[POSE.hipL].visibility = 0;
    hidden.landmarks[POSE.hipR].visibility = 0;
    body.follow(hidden.landmarks, hidden.world, 0, W, H);
    const seen = demoPose(T, TALL, W, H);
    body.follow(seen.landmarks, seen.world, 33, W, H);
    const expected = 1 + (measured - 1) * (1 - Math.exp(-33 / 250));
    assert.equal(body.state.usedHips, true);
    assert.ok(Math.abs(body.state.ratio - expected) < EXACT, `ratio was ${body.state.ratio}, expected ${expected}`);
  });
});
