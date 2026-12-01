import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { faceCrop, readJawScore, createJawCalibration } from "../src/face.js";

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

describe("readJawScore", () => {
  const withScores = (categories) => ({ faceBlendshapes: [{ categories }] });

  it("returns null when there is no result", () => {
    assert.equal(readJawScore(null), null);
  });

  it("returns null when the result has no blendshapes field", () => {
    assert.equal(readJawScore({}), null);
  });

  it("returns null when no face is found (an empty list of faces)", () => {
    assert.equal(readJawScore({ faceBlendshapes: [] }), null);
  });

  it("returns null when the jawOpen category is missing", () => {
    assert.equal(readJawScore(withScores([{ categoryName: "mouthSmileLeft", score: 0.9 }])), null);
  });

  it("returns null when the jawOpen score is not a number", () => {
    assert.equal(readJawScore(withScores([{ categoryName: "jawOpen", score: NaN }])), null);
  });

  it("returns the raw jawOpen score, found among other categories", () => {
    const result = withScores([
      { categoryName: "mouthSmileLeft", score: 0.9 },
      { categoryName: "eyeBlinkLeft", score: 0.1 },
      { categoryName: "jawOpen", score: 0.27 },
    ]);
    assert.equal(readJawScore(result), 0.27);
  });

  it("returns the raw score and does not map it to the jaw value", () => {
    assert.equal(readJawScore(withScores([{ categoryName: "jawOpen", score: 0.6 }])), 0.6);
  });
});

describe("createJawCalibration starting level", () => {
  it("starts with a closed level of 0.2", () => {
    assert.equal(createJawCalibration().base, 0.2);
  });

  it("returns the closed level to 0.2 on reset", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    calibration.reset();
    assert.equal(calibration.base, 0.2);
  });

  it("reads a fresh calibration's score of 0.27 as closed after reset, the same as before any learning", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    calibration.reset();
    // Start is max(0.25, 0.2 + 0.1) = 0.3, so 0.27 is below it.
    assert.equal(calibration.update(0.27, 0), 0);
  });

  it("keeps two calibrations apart: learning in one does not change the other", () => {
    const first = createJawCalibration();
    const second = createJawCalibration();
    first.update(0.13, 0);
    assert.equal(second.base, 0.2);
  });
});

describe("createJawCalibration closed mouth from the real camera log", () => {
  it("reads a closed mouth at 0.13 as closed once the closed level is learned", () => {
    const calibration = createJawCalibration();
    assert.equal(calibration.update(0.13, 0), 0);
  });

  it("reads a closed mouth at 0.27 as nearly closed when the closed level was learned near 0.13", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    // Start is max(0.25, 0.13 + 0.1) = 0.25, so the value is (0.27 - 0.25) / 0.35 = 0.0571 (under 0.1).
    const value = calibration.update(0.27, 0);
    assert.ok(Math.abs(value - 0.02 / 0.35) < EXACT, `value was ${value}`);
    assert.ok(value < 0.1, `value was ${value}`);
  });

  it("reads a wide-open mouth at 0.6 as fully open once the closed level is learned near 0.13", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    // Start is 0.25, so (0.6 - 0.25) / 0.35 = 1.
    assert.ok(Math.abs(calibration.update(0.6, 0) - 1) < EXACT);
  });

  it("reads 0.6 as 0.86 with no closed level learned yet, because the start is then 0.3", () => {
    // Characterises the start before any closed frame: (0.6 - 0.3) / 0.35 = 0.857. A wide-open 0.6 reads as 1 only once
    // the closed level has been learned near 0.15 or lower.
    const calibration = createJawCalibration();
    assert.ok(Math.abs(calibration.update(0.6, 0) - 0.3 / 0.35) < EXACT);
  });

  it("clamps a score far above the open level to 1", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    assert.equal(calibration.update(0.9, 0), 1);
  });

  it("clamps a score of 0 to 0 and does not give a negative jaw value", () => {
    const calibration = createJawCalibration();
    assert.equal(calibration.update(0, 0), 0);
  });

  it("drops the closed level at once to a lower score", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    assert.equal(calibration.base, 0.13);
  });
});

describe("createJawCalibration for a person whose closed level is 0.35", () => {
  it("reads a sudden 0.35 at the start as partly open", () => {
    const calibration = createJawCalibration();
    // The closed level is still 0.2, so the start is 0.3 and (0.35 - 0.3) / 0.35 = 1/7.
    const value = calibration.update(0.35, 0);
    assert.ok(Math.abs(value - 1 / 7) < EXACT, `value was ${value}`);
  });

  it("rises the closed level toward 0.35 at 0.02 per second, not at once", () => {
    const calibration = createJawCalibration();
    calibration.update(0.35, 1000);
    assert.ok(Math.abs(calibration.base - 0.22) < EXACT, `base was ${calibration.base}`);
  });

  it("reaches the closed level 0.35 after 7.5 seconds at the rise limit", () => {
    const calibration = createJawCalibration();
    calibration.update(0.35, 7500);
    assert.ok(Math.abs(calibration.base - 0.35) < EXACT, `base was ${calibration.base}`);
  });

  it("reads a closed mouth at 0.35 as closed after enough seconds", () => {
    const calibration = createJawCalibration();
    calibration.update(0.35, 0);
    assert.equal(calibration.update(0.35, 10000), 0);
  });

  it("reads 0.35 as closed once the closed level has reached 0.35: the start is 0.45", () => {
    const calibration = createJawCalibration();
    calibration.update(0.35, 7500);
    assert.equal(calibration.update(0.35, 0), 0);
  });
});

describe("createJawCalibration rise limit", () => {
  it("does not rise faster than 0.02 per second, even on a long step with a high score", () => {
    const calibration = createJawCalibration();
    calibration.update(0.9, 1000);
    // 0.2 + 0.02 * 1 second = 0.22. The score is 0.9, so only the rise limit stops it.
    assert.ok(Math.abs(calibration.base - 0.22) < EXACT, `base was ${calibration.base}`);
  });

  it("never rises above the score itself", () => {
    const calibration = createJawCalibration();
    calibration.update(0.21, 10000);
    // The limit would allow 0.2 + 200 but the score is 0.21, so the closed level is 0.21.
    assert.equal(calibration.base, 0.21);
  });

  it("does not rise when no time has passed", () => {
    const calibration = createJawCalibration();
    calibration.update(0.9, 0);
    assert.equal(calibration.base, 0.2);
  });

  it("does not rise for a negative elapsed time", () => {
    const calibration = createJawCalibration();
    calibration.update(0.9, -1000);
    assert.equal(calibration.base, 0.2);
  });
});

describe("createJawCalibration start margin", () => {
  it("keeps the start 0.1 above a closed level of 0.35", () => {
    const calibration = createJawCalibration();
    calibration.update(0.35, 7500);
    // Start is 0.35 + 0.1 = 0.45, so 0.5 reads (0.5 - 0.45) / 0.35 = 1/7.
    assert.ok(Math.abs(calibration.update(0.5, 0) - 1 / 7) < EXACT);
  });
});

describe("createJawCalibration null and non-finite scores", () => {
  it("returns null for a null score", () => {
    assert.equal(createJawCalibration().update(null, 100), null);
  });

  it("returns null for a NaN score", () => {
    assert.equal(createJawCalibration().update(NaN, 100), null);
  });

  it("returns null for an Infinity score", () => {
    assert.equal(createJawCalibration().update(Infinity, 100), null);
  });

  it("does not change the closed level for a null score", () => {
    const calibration = createJawCalibration();
    calibration.update(0.13, 0);
    calibration.update(null, 10000);
    assert.equal(calibration.base, 0.13);
  });

  it("does not change the closed level for a NaN score, even after a long time", () => {
    const calibration = createJawCalibration();
    calibration.update(NaN, 10000);
    assert.equal(calibration.base, 0.2);
  });
});
