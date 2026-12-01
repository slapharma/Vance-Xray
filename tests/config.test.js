import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MESHES, ARM_PIECES, LIMBS, PART_MESHES, POSE } from "../src/config.js";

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
  it("lists the ten limb pieces: each arm has upper, lower and hand, and each leg has upper and lower", () => {
    assert.deepStrictEqual(ARM_PIECES, [
      "armUpperL", "armLowerL", "armHandL", "armUpperR", "armLowerR", "armHandR",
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

describe("LIMBS hands", () => {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  it("gives each arm a hand piece and the legs no hand piece", () => {
    assert.deepStrictEqual(LIMBS.map((limb) => limb.hand), ["armHandL", "armHandR", undefined, undefined]);
  });

  it("uses the pinky and index landmarks of its own side as the hand points", () => {
    assert.deepStrictEqual(LIMBS[0].handPoints, [17, 19]);
    assert.deepStrictEqual(LIMBS[1].handPoints, [18, 20]);
  });

  it("names the knuckle anchors in data/meta.json, one for each hand", () => {
    assert.deepStrictEqual(LIMBS.map((limb) => limb.knuckleAnchor), ["knuckleL", "knuckleR", undefined, undefined]);
    const missing = LIMBS.filter((limb) => limb.hand).map((limb) => limb.knuckleAnchor).filter((name) => !Array.isArray(meta.anchors[name]));
    assert.deepStrictEqual(missing, []);
  });

  it("names the hand meshes in data/meta.json for both arms and both hand bones", () => {
    const names = meta.meshes.map((entry) => entry.name);
    const missing = ["armHandL", "armHandR", "boneHandL", "boneHandR"].filter((name) => !names.includes(name));
    assert.deepStrictEqual(missing, []);
  });

  it("puts each knuckle anchor 6 to 12 cm from its wrist anchor", () => {
    const lengths = LIMBS.filter((limb) => limb.hand).map((limb) => dist(meta.anchors[limb.knuckleAnchor], meta.anchors[limb.endAnchor]));
    assert.equal(lengths.length, 2);
    const outside = lengths.filter((length) => length < 6 || length > 12);
    assert.deepStrictEqual(outside, []);
  });

  it("gives each hand piece a veil entry, an outline entry and a bone entry that move with it", () => {
    assert.deepStrictEqual(MESHES.filter((entry) => entry.arm === "armHandL").map((entry) => entry.id), ["armHandLVeil", "armHandL", "boneHandL"]);
    assert.deepStrictEqual(MESHES.filter((entry) => entry.arm === "armHandR").map((entry) => entry.id), ["armHandRVeil", "armHandR", "boneHandR"]);
  });
});

describe("MESHES skeleton group", () => {
  it("has the skull, the girdle, the eight limb bones and the two hand bones", () => {
    const skeleton = MESHES.filter((entry) => entry.group === "skeleton").map((entry) => entry.id);
    assert.deepStrictEqual(skeleton, [
      "ribs", "spine", "pelvis", "girdle", "skull",
      "boneArmUpperL", "boneArmLowerL", "boneArmUpperR", "boneArmLowerR",
      "boneLegUpperL", "boneLegLowerL", "boneLegUpperR", "boneLegLowerR",
      "boneHandL", "boneHandR",
    ]);
  });

  it("moves each limb bone with its own piece: the arm, leg and hand bones", () => {
    const bones = MESHES.filter((entry) => entry.id.startsWith("bone"));
    assert.deepStrictEqual(bones.map((entry) => [entry.id, entry.arm]), [
      ["boneArmUpperL", "armUpperL"], ["boneArmLowerL", "armLowerL"],
      ["boneArmUpperR", "armUpperR"], ["boneArmLowerR", "armLowerR"],
      ["boneLegUpperL", "legUpperL"], ["boneLegLowerL", "legLowerL"],
      ["boneLegUpperR", "legUpperR"], ["boneLegLowerR", "legLowerR"],
      ["boneHandL", "armHandL"], ["boneHandR", "armHandR"],
    ]);
  });
});

describe("MESHES head and jaw flags", () => {
  it("gives the head flag to every mesh that has the jaw flag", () => {
    const jawWithoutHead = MESHES.filter((entry) => entry.jaw && !entry.head).map((entry) => entry.id);
    assert.deepStrictEqual(jawWithoutHead, []);
  });

  it("gives the jaw flag to the jaw, the lower teeth and the tongue, and no other mesh", () => {
    assert.deepStrictEqual(MESHES.filter((entry) => entry.jaw).map((entry) => entry.id), ["jaw", "teethLower", "tongue"]);
  });
});

describe("PART_MESHES mouth", () => {
  it("lists the tongue, the jaw, the upper teeth and the lower teeth", () => {
    assert.deepStrictEqual(PART_MESHES.mouth, ["tongue", "jaw", "teeth", "teethLower"]);
  });

  it("names only meshes that exist in data/meta.json", () => {
    const names = meta.meshes.map((entry) => entry.name);
    const missing = Object.values(PART_MESHES).flat().filter((name) => !names.includes(name));
    assert.deepStrictEqual(missing, []);
  });
});

describe("POSE ears", () => {
  it("numbers the left and right ears 7 and 8 in the pose tracker", () => {
    assert.deepStrictEqual([POSE.earL, POSE.earR], [7, 8]);
  });
});

describe("data/meta.json jaw anchors", () => {
  it("has the neck and the jaw pivot as three finite numbers each", () => {
    assert.deepStrictEqual(meta.anchors.neck.map(Number.isFinite), [true, true, true]);
    assert.deepStrictEqual(meta.anchors.jawPivot.map(Number.isFinite), [true, true, true]);
  });

  it("puts the jaw pivot above the mouth anchor", () => {
    assert.ok(meta.anchors.jawPivot[1] > meta.anchors.mouth[1],
      `pivot y ${meta.anchors.jawPivot[1]}, mouth y ${meta.anchors.mouth[1]}`);
  });

  it("puts the jaw pivot below the top of the skull mesh", () => {
    const skull = meta.meshes.find((entry) => entry.name === "skull");
    const top = skull.min[1] + skull.size[1];
    assert.ok(meta.anchors.jawPivot[1] < top, `pivot y ${meta.anchors.jawPivot[1]}, skull top ${top}`);
  });
});
