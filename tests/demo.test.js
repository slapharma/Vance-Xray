import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoPose, demoPlacement } from "../src/demo.js";
import { POSE } from "../src/config.js";
import { bodyYaw } from "../src/geometry.js";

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
