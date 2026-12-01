import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoPose } from "../src/demo.js";
import { createBodyFollower } from "../src/body.js";
import { POSE } from "../src/config.js";

const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));
const ANCHORS = meta.anchors;
const W = 800, H = 600;
const CLOSE = 11;      // the demo person stands close to the camera at 11 s: the shoulders are above the picture
const FAR = 16;        // and at 16 s the shoulders are in the picture again

// A demo pose at the time, with the nose placed at the fraction y of the picture height.
function poseWithNose(seconds, noseY) {
  const pose = demoPose(seconds, ANCHORS, W, H);
  pose.landmarks[POSE.nose] = { x: 0.5, y: noseY, z: 0, visibility: 1 };
  return pose;
}

describe("hip fit: guessed hips of a person at a desk", () => {
  it("is not used when the hips are not clearly below the nose", () => {
    const hips = demoPose(CLOSE, ANCHORS, W, H).landmarks;
    const hipY = (hips[POSE.hipL].y + hips[POSE.hipR].y) / 2;
    const body = createBodyFollower(ANCHORS);
    // The nose is lower in the picture than the hips: the "hips" are a guess.
    const pose = poseWithNose(CLOSE, hipY + 0.05);
    assert.equal(body.follow(pose.landmarks, pose.world, 33, W, H), false);
    assert.equal(body.state.found, false);
  });

  it("is used when the hips are clearly below the nose (control)", () => {
    const hips = demoPose(CLOSE, ANCHORS, W, H).landmarks;
    const hipY = (hips[POSE.hipL].y + hips[POSE.hipR].y) / 2;
    const body = createBodyFollower(ANCHORS);
    const pose = poseWithNose(CLOSE, hipY - 0.4);
    assert.equal(body.follow(pose.landmarks, pose.world, 33, W, H), true);
    assert.equal(body.state.fromHips, true);
  });

  it("is used when the nose is not sure (the rule needs a nose it can trust)", () => {
    const body = createBodyFollower(ANCHORS);
    const pose = demoPose(CLOSE, ANCHORS, W, H);
    pose.landmarks[POSE.nose] = { x: 0.5, y: 0.99, z: 0, visibility: 0.2 };
    assert.equal(body.follow(pose.landmarks, pose.world, 33, W, H), true);
    assert.equal(body.state.fromHips, true);
  });
});

describe("hip fit: a start with the hips only", () => {
  // A person whose hips are 0.8 of the model's width compared with the shoulders: the learned hipScale is 1.25.
  function narrowHips(pose) {
    const l = pose.landmarks[POSE.hipL], r = pose.landmarks[POSE.hipR];
    const mid = (l.x + r.x) / 2;
    l.x = mid + (l.x - mid) * 0.8;
    r.x = mid + (r.x - mid) * 0.8;
    return pose;
  }

  it("does not count the hip width as a measure of the shoulders: the next frame with the shoulders learns hipScale at once", () => {
    const body = createBodyFollower(ANCHORS);
    for (const seconds of [CLOSE, CLOSE + 0.033, CLOSE + 0.066]) {
      const pose = narrowHips(demoPose(seconds, ANCHORS, W, H));
      assert.equal(body.follow(pose.landmarks, pose.world, 33, W, H), true);
    }
    assert.equal(body.state.fromHips, true);
    assert.equal(body.state.hipScale, 1);      // nothing was measured yet
    // The shoulders come back (clearly inside the picture): the proportion is measured and used at once, not blended from 1.
    const pose = narrowHips(demoPose(FAR, ANCHORS, W, H));
    assert.equal(body.follow(pose.landmarks, pose.world, 33, W, H), true);
    assert.equal(body.state.fromHips, false);
    assert.ok(Math.abs(body.state.hipScale - 1.25) < 0.02, `hipScale is ${body.state.hipScale}`);
  });
});
