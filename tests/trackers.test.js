import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readPose } from "../src/trackers.js";

// Makes a list of n landmark points. Only the length matters to readPose.
const points = (n) => Array.from({ length: n }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));

describe("readPose without a person", () => {
  it("returns null for a null result", () => {
    assert.equal(readPose(null), null);
  });

  it("returns null when the result has no landmarks", () => {
    assert.equal(readPose({}), null);
  });

  it("returns null when no person is in the list of poses", () => {
    assert.equal(readPose({ landmarks: [] }), null);
  });
});

describe("readPose with too few landmarks", () => {
  it("returns null for 32 landmarks, one fewer than the 33 the app reads", () => {
    assert.equal(readPose({ landmarks: [points(32)] }), null);
  });
});

describe("readPose world landmarks", () => {
  it("returns the world points when there are 33 of them", () => {
    const world = points(33);
    const pose = readPose({ landmarks: [points(33)], worldLandmarks: [world] });
    assert.equal(pose.world, world);
  });

  it("returns world null when the result has no world landmarks", () => {
    const pose = readPose({ landmarks: [points(33)] });
    assert.equal(pose.world, null);
  });

  it("returns world null when the world list is empty", () => {
    const pose = readPose({ landmarks: [points(33)], worldLandmarks: [] });
    assert.equal(pose.world, null);
  });

  it("returns world null when the world list has fewer than 33 points", () => {
    const pose = readPose({ landmarks: [points(33)], worldLandmarks: [points(10)] });
    assert.equal(pose.world, null);
  });

  it("returns the landmarks even when the world points are missing", () => {
    const landmarks = points(33);
    const pose = readPose({ landmarks: [landmarks] });
    assert.equal(pose.landmarks, landmarks);
  });
});

describe("readPose person choice", () => {
  it("reads the first person when the tracker returns more than one", () => {
    const first = points(33);
    const pose = readPose({ landmarks: [first, points(33)] });
    assert.equal(pose.landmarks, first);
  });
});
