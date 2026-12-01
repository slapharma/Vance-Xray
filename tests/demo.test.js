import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoPose, demoPlacement, demoHeadRoll, demoJaw, demoStandsClose, DEMO_HAND_SCALE } from "../src/demo.js";
import { createBodyFollower } from "../src/body.js";
import { POSE } from "../src/config.js";
import { applySimilarity2D, bodyYaw } from "../src/geometry.js";

const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));
const ANCHORS = meta.anchors;
const W = 800;
const H = 600;
const EPS = 1e-9;

describe("demoPose shape", () => {
  it("returns 33 landmarks and 33 world points", () => {
    const { landmarks, world } = demoPose(0, ANCHORS, W, H);
    assert.equal(landmarks.length, 33);
    assert.equal(world.length, 33);
  });

  it("gives visibility 1 to the six landmarks that the app reads", () => {
    const { landmarks } = demoPose(0, ANCHORS, W, H);
    const used = [POSE.mouthL, POSE.mouthR, POSE.shoulderL, POSE.shoulderR, POSE.hipL, POSE.hipR];
    assert.deepStrictEqual(used.map((index) => landmarks[index].visibility), [1, 1, 1, 1, 1, 1]);
  });

  it("gives visibility 0 to a landmark that the app does not read", () => {
    const { landmarks } = demoPose(0, ANCHORS, W, H);
    assert.equal(landmarks[0].visibility, 0);
  });

  it("returns the same points for the same time", () => {
    assert.deepStrictEqual(demoPose(2.5, ANCHORS, W, H), demoPose(2.5, ANCHORS, W, H));
  });
});

describe("demoPose picture positions", () => {
  // At t = 0 the placement is scale 5.04 pixels per cm (600 * 0.42 / 50), no turn, and a shift of (400, 300).
  // Landmark y is measured from the top, so y = 1 - pixel_y / 600.
  it("puts the left shoulder at the hand-worked picture position at t = 0", () => {
    const { landmarks } = demoPose(0, ANCHORS, W, H);
    const shoulder = landmarks[POSE.shoulderL];
    assert.ok(Math.abs(shoulder.x - (5.04 * ANCHORS.shoulderL[0] + 400) / 800) < EPS, `x was ${shoulder.x}`);
    assert.ok(Math.abs(shoulder.y - (1 - (5.04 * ANCHORS.shoulderL[1] + 300) / 600)) < EPS, `y was ${shoulder.y}`);
  });

  it("puts the right shoulder at the hand-worked picture position at t = 0", () => {
    const { landmarks } = demoPose(0, ANCHORS, W, H);
    const shoulder = landmarks[POSE.shoulderR];
    assert.ok(Math.abs(shoulder.x - (5.04 * ANCHORS.shoulderR[0] + 400) / 800) < EPS, `x was ${shoulder.x}`);
    assert.ok(Math.abs(shoulder.y - (1 - (5.04 * ANCHORS.shoulderR[1] + 300) / 600)) < EPS, `y was ${shoulder.y}`);
  });
});

describe("demoPose world points", () => {
  it("gives world points in metres, with y pointing down", () => {
    // World y is the anchor's y in metres, with the sign reversed (y points down).
    const { world } = demoPose(0, ANCHORS, W, H);
    assert.ok(Math.abs(world[POSE.shoulderL].y + ANCHORS.shoulderL[1] / 100) < EPS, `y was ${world[POSE.shoulderL].y}`);
  });

  // The two shoulder anchors are not mirror images of each other: their depths differ by a fraction of a cm.
  // That makes the measured yaw differ a little from the placed yaw (body.js removes this offset).
  // A tolerance of 0.01 rad allows for that and still catches a sign or scale error.
  it("measures the placed yaw from the world shoulders at t = 4", () => {
    const { world } = demoPose(4, ANCHORS, W, H);
    const measured = bodyYaw(world[POSE.shoulderL], world[POSE.shoulderR]);
    assert.ok(Math.abs(measured - demoPlacement(4, W, H).yaw) < 0.01, `measured ${measured}`);
  });

  it("measures the placed yaw from the world shoulders at t = 1.3", () => {
    const { world } = demoPose(1.3, ANCHORS, W, H);
    const measured = bodyYaw(world[POSE.shoulderL], world[POSE.shoulderR]);
    assert.ok(Math.abs(measured - demoPlacement(1.3, W, H).yaw) < 0.01, `measured ${measured}`);
  });
});

describe("demoPose elbows and wrists", () => {
  const T = 4;

  it("gives visibility 1 to both elbows and both wrists", () => {
    const { landmarks } = demoPose(T, ANCHORS, W, H);
    const arm = [POSE.elbowL, POSE.elbowR, POSE.wristL, POSE.wristR];
    assert.deepStrictEqual(arm.map((index) => landmarks[index].visibility), [1, 1, 1, 1]);
  });

  it("keeps the left upper arm at the model length times the placement scale", () => {
    const { landmarks } = demoPose(T, ANCHORS, W, H);
    const scale = Math.hypot(demoPlacement(T, W, H).a, demoPlacement(T, W, H).b);
    const shoulder = landmarks[POSE.shoulderL], elbow = landmarks[POSE.elbowL];
    const pixels = Math.hypot((elbow.x - shoulder.x) * W, (elbow.y - shoulder.y) * H);
    const model = Math.hypot(ANCHORS.elbowL[0] - ANCHORS.shoulderL[0], ANCHORS.elbowL[1] - ANCHORS.shoulderL[1]);
    assert.ok(Math.abs(pixels - scale * model) < 1e-6, `length was ${pixels} px, want ${scale * model}`);
  });

  it("keeps the right upper arm at the model length times the placement scale", () => {
    const { landmarks } = demoPose(T, ANCHORS, W, H);
    const scale = Math.hypot(demoPlacement(T, W, H).a, demoPlacement(T, W, H).b);
    const shoulder = landmarks[POSE.shoulderR], elbow = landmarks[POSE.elbowR];
    const pixels = Math.hypot((elbow.x - shoulder.x) * W, (elbow.y - shoulder.y) * H);
    const model = Math.hypot(ANCHORS.elbowR[0] - ANCHORS.shoulderR[0], ANCHORS.elbowR[1] - ANCHORS.shoulderR[1]);
    assert.ok(Math.abs(pixels - scale * model) < 1e-6, `length was ${pixels} px, want ${scale * model}`);
  });

  // At rest the elbow sits at the model offset from the shoulder, moved by the placement's linear part.
  // The demo lifts the left arm (positive angle), which takes the elbow farther right in the picture.
  it("swings the left elbow farther right of its shoulder than at rest", () => {
    const { landmarks } = demoPose(T, ANCHORS, W, H);
    const place = demoPlacement(T, W, H);
    const dx = ANCHORS.elbowL[0] - ANCHORS.shoulderL[0], dy = ANCHORS.elbowL[1] - ANCHORS.shoulderL[1];
    const restX = place.a * dx - place.b * dy;
    const shoulder = landmarks[POSE.shoulderL], elbow = landmarks[POSE.elbowL];
    const offsetX = (elbow.x - shoulder.x) * W;
    assert.ok(offsetX > restX, `offset was ${offsetX} px, rest is ${restX} px`);
  });

  it("swings the right elbow farther left of its shoulder than at rest", () => {
    const { landmarks } = demoPose(T, ANCHORS, W, H);
    const place = demoPlacement(T, W, H);
    const dx = ANCHORS.elbowR[0] - ANCHORS.shoulderR[0], dy = ANCHORS.elbowR[1] - ANCHORS.shoulderR[1];
    const restX = place.a * dx - place.b * dy;
    const shoulder = landmarks[POSE.shoulderR], elbow = landmarks[POSE.elbowR];
    const offsetX = (elbow.x - shoulder.x) * W;
    assert.ok(offsetX < restX, `offset was ${offsetX} px, rest is ${restX} px`);
  });
});

describe("demoPose ears", () => {
  it("gives visibility 1 to both ears", () => {
    const { landmarks } = demoPose(0, ANCHORS, W, H);
    assert.deepStrictEqual([landmarks[POSE.earL].visibility, landmarks[POSE.earR].visibility], [1, 1]);
  });
});

describe("demoHeadRoll", () => {
  it("is 0 at the start, when the head is level", () => {
    assert.equal(demoHeadRoll(0), 0);
  });

  it("reaches +0.3 rad at pi / 1.6 seconds, the largest tilt to one side", () => {
    assert.ok(Math.abs(demoHeadRoll(Math.PI / 1.6) - 0.3) < EPS, `roll was ${demoHeadRoll(Math.PI / 1.6)}`);
  });

  it("reaches -0.3 rad at minus pi / 1.6 seconds, the largest tilt to the other side", () => {
    assert.ok(Math.abs(demoHeadRoll(-Math.PI / 1.6) + 0.3) < EPS, `roll was ${demoHeadRoll(-Math.PI / 1.6)}`);
  });
});

describe("demoJaw", () => {
  it("is 0.5 at the start, half open", () => {
    assert.equal(demoJaw(0), 0.5);
  });

  it("is 1 (fully open) at its widest, where the raw value 1.2 is clamped", () => {
    assert.equal(demoJaw(Math.PI / (2 * 2.1)), 1);
  });

  it("is 0 (closed) at its lowest, where the raw value -0.2 is clamped", () => {
    assert.equal(demoJaw(-Math.PI / (2 * 2.1)), 0);
  });

  it("is between 0 and 1 in between, about 0.91 at 0.3 seconds", () => {
    const value = demoJaw(0.3);
    assert.ok(value > 0.91 && value < 0.92, `value was ${value}`);
  });
});

// The demo turns its ears and mouth corners about the neck by demoHeadRoll. The follower measures the roll in the picture.
// A turn of the head shortens the ear line in the picture, so at a turn of 0.25 rad the measured roll reads about 0.01 rad
// high (the follower does not undo that shortening; see the report). The tolerance of 0.02 rad allows for it and still
// catches a sign flip (0.6 rad error) or a scale error of 0.5 (0.15 rad error).
describe("createBodyFollower head roll follows demoHeadRoll", () => {
  const ROLL_TOL = 0.02;

  it("reads the demo head roll on the first frame at 2 s, within 0.02 rad", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(2, ANCHORS, W, H);
    body.follow(landmarks, world, 0, W, H);
    assert.ok(Math.abs(body.state.headRoll - demoHeadRoll(2)) < ROLL_TOL,
      `roll was ${body.state.headRoll}, demo ${demoHeadRoll(2)}`);
  });

  it("settles on the demo head roll after a long gap at -2 s, with the negative sign", () => {
    const body = createBodyFollower(ANCHORS);
    const first = demoPose(0, ANCHORS, W, H);
    body.follow(first.landmarks, first.world, 0, W, H);
    const later = demoPose(-2, ANCHORS, W, H);
    body.follow(later.landmarks, later.world, 10000, W, H);
    assert.ok(Math.abs(body.state.headRoll - demoHeadRoll(-2)) < ROLL_TOL,
      `roll was ${body.state.headRoll}, demo ${demoHeadRoll(-2)}`);
  });
});

describe("demoStandsClose", () => {
  it("is true at 9 s, when the person starts to stand close", () => {
    assert.equal(demoStandsClose(9), true);
  });

  it("is false just before 9 s", () => {
    assert.equal(demoStandsClose(8.99), false);
  });

  it("is true just before 14 s", () => {
    assert.equal(demoStandsClose(13.99), true);
  });

  it("is false at 14 s, when the person steps back", () => {
    assert.equal(demoStandsClose(14), false);
  });

  it("repeats every 20 s: true at 29 s and false at 34 s", () => {
    assert.equal(demoStandsClose(29), true);
    assert.equal(demoStandsClose(34), false);
  });

  it("is true at -11 s, which is 9 s into the 20 s cycle", () => {
    assert.equal(demoStandsClose(-11), true);
  });
});

describe("demoPose when the person stands close", () => {
  it("puts both shoulders above the picture with a visibility of 0.35 at 11 s", () => {
    const { landmarks } = demoPose(11, ANCHORS, W, H);
    const shoulders = [landmarks[POSE.shoulderL], landmarks[POSE.shoulderR]];
    assert.deepStrictEqual(shoulders.map((point) => point.y), [-0.12, -0.12]);
    assert.deepStrictEqual(shoulders.map((point) => point.visibility), [0.35, 0.35]);
  });

  it("keeps both shoulders in view with a visibility of 1 at 8 s", () => {
    const { landmarks } = demoPose(8, ANCHORS, W, H);
    assert.deepStrictEqual([landmarks[POSE.shoulderL].visibility, landmarks[POSE.shoulderR].visibility], [1, 1]);
  });

  it("keeps both hips in view with a visibility of 1 at 11 s", () => {
    const { landmarks } = demoPose(11, ANCHORS, W, H);
    assert.deepStrictEqual([landmarks[POSE.hipL].visibility, landmarks[POSE.hipR].visibility], [1, 1]);
  });
});

// The hip fit must reproduce the demo placement at 11 s. The model's hip line is tilted about 0.0043 rad against its
// shoulders, which moves the fit's x by about 0.6 px, so x is not compared here. The width scale and the vertical place are.
describe("createBodyFollower on the demo when the person stands close", () => {
  // Frames: 5 s (shoulders in view, not the first frame), 8 s (shoulders in view), then 11 s (shoulders above the picture).
  function followToEleven() {
    const body = createBodyFollower(ANCHORS);
    const early = demoPose(5, ANCHORS, W, H);
    body.follow(early.landmarks, early.world, 0, W, H);
    const middle = demoPose(8, ANCHORS, W, H);
    body.follow(middle.landmarks, middle.world, 3000, W, H);
    const close = demoPose(11, ANCHORS, W, H);
    body.follow(close.landmarks, close.world, 3000, W, H);
    return body;
  }

  it("uses the hips at 11 s", () => {
    assert.equal(followToEleven().state.fromHips, true);
  });

  it("gives the demo width scale at 11 s, within 0.01 px per cm", () => {
    const place = demoPlacement(11, W, H);
    const body = followToEleven();
    assert.ok(Math.abs(body.state.sx - Math.hypot(place.a, place.b)) < 0.01, `sx was ${body.state.sx}, demo ${Math.hypot(place.a, place.b)}`);
  });

  it("gives the demo vertical place at 11 s, within 0.1 px", () => {
    const place = demoPlacement(11, W, H);
    const body = followToEleven();
    assert.ok(Math.abs(body.state.fit.ty - place.ty) < 0.1, `ty was ${body.state.fit.ty}, demo ${place.ty}`);
  });
});

// The hand pieces of the follower against the demo's hands. The demo puts the hand points at DEMO_HAND_SCALE times the arm.
// Smoothing means the hand is only near the demo after a move, so the scale is checked after a settle (3 s, then 4 s after 1 s).
// The knuckle is checked on the first frame at 4 s, where the fit has no smoothing and must be exact.
describe("createBodyFollower hands against the demo", () => {
  const pictureOf = (landmark) => [landmark.x * W, (1 - landmark.y) * H];
  const scaleOf = (piece) => Math.hypot(piece.a, piece.b);

  function settledAtFour() {
    const body = createBodyFollower(ANCHORS);
    const early = demoPose(3, ANCHORS, W, H);
    body.follow(early.landmarks, early.world, 0, W, H);
    const late = demoPose(4, ANCHORS, W, H);
    body.follow(late.landmarks, late.world, 1000, W, H);
    return body;
  }

  it("gives the left hand DEMO_HAND_SCALE times the left forearm within 1 percent after settling", () => {
    const body = settledAtFour();
    const ratio = scaleOf(body.state.arms.armHandL) / scaleOf(body.state.arms.armLowerL);
    assert.ok(Math.abs(ratio / DEMO_HAND_SCALE - 1) < 0.01, `ratio was ${ratio}, demo ${DEMO_HAND_SCALE}`);
  });

  it("gives the right hand DEMO_HAND_SCALE times the right forearm within 1 percent after settling", () => {
    const body = settledAtFour();
    const ratio = scaleOf(body.state.arms.armHandR) / scaleOf(body.state.arms.armLowerR);
    assert.ok(Math.abs(ratio / DEMO_HAND_SCALE - 1) < 0.01, `ratio was ${ratio}, demo ${DEMO_HAND_SCALE}`);
  });

  it("puts the left hand exactly on the demo's left knuckle points at 4 s", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(4, ANCHORS, W, H);
    body.follow(landmarks, world, 0, W, H);
    const [kx, ky] = applySimilarity2D(body.state.arms.armHandL, ANCHORS.knuckleL[0], ANCHORS.knuckleL[1]);
    const a = pictureOf(landmarks[POSE.pinkyL]), b = pictureOf(landmarks[POSE.indexL]);
    const wantX = (a[0] + b[0]) / 2, wantY = (a[1] + b[1]) / 2;
    assert.ok(Math.abs(kx - wantX) < 1e-6 && Math.abs(ky - wantY) < 1e-6, `knuckle was ${kx}, ${ky}, demo ${wantX}, ${wantY}`);
  });

  it("puts the right hand exactly on the demo's right knuckle points at 4 s", () => {
    const body = createBodyFollower(ANCHORS);
    const { landmarks, world } = demoPose(4, ANCHORS, W, H);
    body.follow(landmarks, world, 0, W, H);
    const [kx, ky] = applySimilarity2D(body.state.arms.armHandR, ANCHORS.knuckleR[0], ANCHORS.knuckleR[1]);
    const a = pictureOf(landmarks[POSE.pinkyR]), b = pictureOf(landmarks[POSE.indexR]);
    const wantX = (a[0] + b[0]) / 2, wantY = (a[1] + b[1]) / 2;
    assert.ok(Math.abs(kx - wantX) < 1e-6 && Math.abs(ky - wantY) < 1e-6, `knuckle was ${kx}, ${ky}, demo ${wantX}, ${wantY}`);
  });
});
