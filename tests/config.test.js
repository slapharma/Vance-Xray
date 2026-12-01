import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MESHES, ARM_PIECES, LIMBS } from "../src/config.js";

const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));

describe("MESHES arm links", () => {
  it("names only pieces that are in ARM_PIECES in every entry with an arm field", () => {
    const unknown = MESHES.filter((entry) => entry.arm !== undefined && !ARM_PIECES.includes(entry.arm)).map((entry) => entry.id);
    assert.deepStrictEqual(unknown, []);
  });

  it("has at least one mesh entry that moves each arm piece", () => {
    const unmoved = ARM_PIECES.filter((piece) => !MESHES.some((entry) => entry.arm === piece));
    assert.deepStrictEqual(unmoved, []);
  });
});

describe("ARM_PIECES", () => {
  it("lists the eight limb pieces: two arms and two legs, upper and lower", () => {
    assert.deepStrictEqual(ARM_PIECES, [
      "armUpperL", "armLowerL", "armUpperR", "armLowerR",
      "legUpperL", "legLowerL", "legUpperR", "legLowerR",
    ]);
  });
});

describe("LIMBS", () => {
  it("has four limbs", () => {
    assert.equal(LIMBS.length, 4);
  });

  it("uses hip, knee and ankle landmarks 23, 25, 27 for the left leg and 24, 26, 28 for the right", () => {
    const legs = LIMBS.filter((limb) => limb.rootAnchor.startsWith("hip"));
    assert.deepStrictEqual(legs.map((limb) => [limb.root, limb.mid, limb.end]), [[23, 25, 27], [24, 26, 28]]);
  });

  it("names an anchor in data/meta.json for every joint of every limb", () => {
    // body.js skips a limb whose anchor is missing, without any message. A typo here would hide a whole limb.
    const missing = LIMBS.flatMap((limb) => [limb.rootAnchor, limb.midAnchor, limb.endAnchor])
      .filter((name) => !Array.isArray(meta.anchors[name]));
    assert.deepStrictEqual(missing, []);
  });
});

describe("MESHES skeleton group", () => {
  it("has the skull, the girdle and the eight limb bones", () => {
    const skeleton = MESHES.filter((entry) => entry.group === "skeleton").map((entry) => entry.id);
    assert.deepStrictEqual(skeleton, [
      "ribs", "spine", "pelvis", "girdle", "skull",
      "boneArmUpperL", "boneArmLowerL", "boneArmUpperR", "boneArmLowerR",
      "boneLegUpperL", "boneLegLowerL", "boneLegUpperR", "boneLegLowerR",
    ]);
  });

  it("moves each limb bone with the piece of its own name", () => {
    const bones = MESHES.filter((entry) => entry.id.startsWith("bone"));
    assert.deepStrictEqual(bones.map((entry) => [entry.id, entry.arm]), [
      ["boneArmUpperL", "armUpperL"], ["boneArmLowerL", "armLowerL"],
      ["boneArmUpperR", "armUpperR"], ["boneArmLowerR", "armLowerR"],
      ["boneLegUpperL", "legUpperL"], ["boneLegLowerL", "legLowerL"],
      ["boneLegUpperR", "legUpperR"], ["boneLegLowerR", "legLowerR"],
    ]);
  });
});
