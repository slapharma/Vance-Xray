import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { faceCrop, jawFromScore, readJaw } from "../src/face.js";

const EXACT = 1e-9;
const W = 800;
const H = 600;

// A pose with the nose at the centre-top and the shoulders 160 px apart (0.2 of the width), level.
// Only the points that faceCrop reads are set: 0 (nose), 11 and 12 (shoulders). The rest are left out.
function pose({ nose = { x: 0.5, y: 0.4, visibility: 1 }, left = { x: 0.6, y: 0.5 }, right = { x: 0.4, y: 0.5 } } = {}) {
  const landmarks = Array.from({ length: 33 }, () => undefined);
  landmarks[0] = nose;
  landmarks[11] = left;
  landmarks[12] = right;
  return landmarks;
}

describe("faceCrop returns null", () => {
  it("when there are no landmarks", () => {
    assert.equal(faceCrop(null, W, H), null);
  });

  it("when the nose is missing", () => {
    const landmarks = pose();
    landmarks[0] = undefined;
    assert.equal(faceCrop(landmarks, W, H), null);
  });

  it("when a shoulder has no finite coordinates", () => {
    assert.equal(faceCrop(pose({ left: { x: NaN, y: 0.5 } }), W, H), null);
  });

  it("when the picture has no width", () => {
    assert.equal(faceCrop(pose(), 0, H), null);
  });

  it("when the picture has no height", () => {
    assert.equal(faceCrop(pose(), W, 0), null);
  });

  it("when the nose visibility is under 0.5", () => {
    assert.equal(faceCrop(pose({ nose: { x: 0.5, y: 0.4, visibility: 0.49 } }), W, H), null);
  });

  it("does not return null when the nose visibility is exactly 0.5", () => {
    assert.notEqual(faceCrop(pose({ nose: { x: 0.5, y: 0.4, visibility: 0.5 } }), W, H), null);
  });
});

describe("faceCrop size", () => {
  it("makes the square 0.95 of the shoulder width in pixels", () => {
    // Shoulders 0.2 of 800 px apart: 160 px, and 0.95 of that is 152 px.
    const crop = faceCrop(pose(), W, H);
    assert.ok(Math.abs(crop.size - 152) < EXACT, `size was ${crop.size}`);
  });

  it("uses the minimum size of 112 px for narrow shoulders", () => {
    // Shoulders 0.05 of 800 px apart: 40 px, and 0.95 of that is 38 px, so the minimum of 112 px applies.
    const crop = faceCrop(pose({ left: { x: 0.45, y: 0.5 }, right: { x: 0.4, y: 0.5 } }), W, H);
    assert.ok(Math.abs(crop.size - 112) < EXACT, `size was ${crop.size}`);
  });

  it("is never larger than the picture is wide", () => {
    // A picture 100 px wide: the crop is 100 px, not the 112 px minimum.
    const crop = faceCrop(pose(), 100, 600);
    assert.ok(Math.abs(crop.size - 100) < EXACT, `size was ${crop.size}`);
  });

  it("is never larger than the picture is high", () => {
    // Shoulders 0.9 of an 800 px picture apart: 0.95 of 720 px is 684 px, which is taller than the 600 px picture.
    const crop = faceCrop(pose({ left: { x: 0.95, y: 0.5 }, right: { x: 0.05, y: 0.5 } }), W, H);
    assert.ok(Math.abs(crop.size - 600) < EXACT, `size was ${crop.size}`);
  });
});

describe("faceCrop position", () => {
  it("centres the square on the nose", () => {
    // Nose at (400, 240) px and size 152: the square starts at (324, 164).
    const crop = faceCrop(pose(), W, H);
    assert.ok(Math.abs(crop.x - 324) < EXACT, `x was ${crop.x}`);
    assert.ok(Math.abs(crop.y - 164) < EXACT, `y was ${crop.y}`);
  });

  it("keeps the square inside the left edge when the nose is at the left edge", () => {
    const crop = faceCrop(pose({ nose: { x: 0, y: 0.4, visibility: 1 } }), W, H);
    assert.equal(crop.x, 0);
  });

  it("keeps the square inside the right edge when the nose is at the right edge", () => {
    const crop = faceCrop(pose({ nose: { x: 1, y: 0.4, visibility: 1 } }), W, H);
    assert.ok(Math.abs(crop.x - (W - 152)) < EXACT, `x was ${crop.x}`);
  });

  it("keeps the square inside the top edge when the nose is at the top edge", () => {
    const crop = faceCrop(pose({ nose: { x: 0.5, y: 0, visibility: 1 } }), W, H);
    assert.equal(crop.y, 0);
  });

  it("keeps the square inside the bottom edge when the nose is at the bottom edge", () => {
    const crop = faceCrop(pose({ nose: { x: 0.5, y: 1, visibility: 1 } }), W, H);
    assert.ok(Math.abs(crop.y - (H - 152)) < EXACT, `y was ${crop.y}`);
  });
});

describe("jawFromScore", () => {
  it("is 0 at the dead zone edge of 0.04", () => {
    assert.equal(jawFromScore(0.04), 0);
  });

  it("is 0 for a score under the dead zone", () => {
    assert.equal(jawFromScore(0.02), 0);
  });

  it("is 0.5 at the middle score of 0.27", () => {
    assert.ok(Math.abs(jawFromScore(0.27) - 0.5) < EXACT, `value was ${jawFromScore(0.27)}`);
  });

  it("is 1 at a score of 0.5, the full open mouth", () => {
    assert.equal(jawFromScore(0.5), 1);
  });

  it("is 1 for a score above 0.5", () => {
    assert.equal(jawFromScore(0.9), 1);
  });

  it("is 0 for a negative score", () => {
    assert.equal(jawFromScore(-0.3), 0);
  });

  it("is 0 for NaN", () => {
    assert.equal(jawFromScore(NaN), 0);
  });
});

describe("readJaw", () => {
  const withScores = (categories) => ({ faceBlendshapes: [{ categories }] });

  it("returns null when there is no result", () => {
    assert.equal(readJaw(null), null);
  });

  it("returns null when the result has no blendshapes field", () => {
    assert.equal(readJaw({}), null);
  });

  it("returns null when no face is found (an empty list of faces)", () => {
    assert.equal(readJaw({ faceBlendshapes: [] }), null);
  });

  it("returns null when the jawOpen category is missing", () => {
    assert.equal(readJaw(withScores([{ categoryName: "mouthSmileLeft", score: 0.9 }])), null);
  });

  it("returns null when the jawOpen score is not a number", () => {
    assert.equal(readJaw(withScores([{ categoryName: "jawOpen", score: NaN }])), null);
  });

  it("returns the jaw value for the jawOpen score, found among other categories", () => {
    const result = withScores([
      { categoryName: "mouthSmileLeft", score: 0.9 },
      { categoryName: "eyeBlinkLeft", score: 0.1 },
      { categoryName: "jawOpen", score: 0.27 },
    ]);
    assert.ok(Math.abs(readJaw(result) - 0.5) < EXACT, `value was ${readJaw(result)}`);
  });

  it("returns 1 for a jawOpen score of 0.5 or more", () => {
    assert.equal(readJaw(withScores([{ categoryName: "jawOpen", score: 0.7 }])), 1);
  });
});
