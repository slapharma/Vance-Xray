import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clamp,
  lerp,
  blendFactor,
  solveSimilarity2D,
  applySimilarity2D,
  invertSimilarity2D,
  bodyYaw,
  turnedXY,
  glowShare,
  solveTrunkFit,
  applyAffine2D,
  invertAffine2D,
  segmentFit,
} from "../src/geometry.js";

const EPS = 1e-9;

describe("clamp", () => {
  it("returns the value when it is inside the range", () => {
    assert.equal(clamp(0.4, 0, 1), 0.4);
  });

  it("returns the low limit when the value is below the range", () => {
    assert.equal(clamp(-3, 0, 1), 0);
  });

  it("returns the high limit when the value is above the range", () => {
    assert.equal(clamp(7, 0, 1), 1);
  });

  it("keeps a value that is exactly on a limit", () => {
    assert.equal(clamp(1, 0, 1), 1);
  });

  it("clamps negative values to a negative range", () => {
    assert.equal(clamp(-10, -9, 9), -9);
  });
});

describe("lerp", () => {
  it("returns the start value at t = 0", () => {
    assert.equal(lerp(2, 10, 0), 2);
  });

  it("returns the end value at t = 1", () => {
    assert.equal(lerp(2, 10, 1), 10);
  });

  it("returns the point one quarter of the way at t = 0.25", () => {
    assert.equal(lerp(2, 10, 0.25), 4);
  });
});

describe("blendFactor", () => {
  it("returns 0 when no time has passed", () => {
    assert.equal(blendFactor(0, 70), 0);
  });

  it("returns 0 for a negative elapsed time", () => {
    assert.equal(blendFactor(-5, 70), 0);
  });

  it("returns 0 for a NaN elapsed time", () => {
    assert.equal(blendFactor(NaN, 70), 0);
  });

  it("returns 1 when the time constant is zero, so there is no smoothing", () => {
    assert.equal(blendFactor(16, 0), 1);
  });

  it("returns 1 minus 1/e after one time constant", () => {
    assert.ok(Math.abs(blendFactor(70, 70) - (1 - Math.exp(-1))) < EPS);
  });

  it("gives the same result for two half steps as for one full step", () => {
    const twoHalfSteps = 1 - (1 - blendFactor(35, 70)) * (1 - blendFactor(35, 70));
    assert.ok(Math.abs(twoHalfSteps - blendFactor(70, 70)) < EPS);
  });

  it("moves almost all the way to the target after many time constants", () => {
    assert.ok(blendFactor(10000, 70) > 0.9999);
  });
});

describe("solveSimilarity2D", () => {
  // Known transform: rotation 0.5 rad, scale 2, shift (10, -4), in the model-to-seen form from geometry.js.
  const MODEL = [[0, 0], [1, 0], [0, 1], [2, 3]];
  const A = 2 * Math.cos(0.5);
  const B = 2 * Math.sin(0.5);
  const TX = 10;
  const TY = -4;
  const SEEN = MODEL.map(([x, y]) => [A * x - B * y + TX, B * x + A * y + TY]);

  it("recovers a known rotation, scale and shift", () => {
    const fit = solveSimilarity2D(MODEL, SEEN);
    assert.ok(Math.abs(fit.a - A) < EPS, `a was ${fit.a}`);
    assert.ok(Math.abs(fit.b - B) < EPS, `b was ${fit.b}`);
    assert.ok(Math.abs(fit.tx - TX) < EPS, `tx was ${fit.tx}`);
    assert.ok(Math.abs(fit.ty - TY) < EPS, `ty was ${fit.ty}`);
  });

  it("reports the scale and the angle of the known transform", () => {
    const fit = solveSimilarity2D(MODEL, SEEN);
    assert.ok(Math.abs(fit.scale - 2) < EPS, `scale was ${fit.scale}`);
    assert.ok(Math.abs(fit.angle - 0.5) < EPS, `angle was ${fit.angle}`);
  });

  it("fits two points exactly with a quarter turn, scale 2 and a shift", () => {
    // Model (0,0) and (1,0) go to (5,5) and (5,7). That is a turn of 90 degrees and scale 2.
    const fit = solveSimilarity2D([[0, 0], [1, 0]], [[5, 5], [5, 7]]);
    assert.ok(Math.abs(fit.a) < EPS, `a was ${fit.a}`);
    assert.ok(Math.abs(fit.b - 2) < EPS, `b was ${fit.b}`);
    assert.ok(Math.abs(fit.tx - 5) < EPS, `tx was ${fit.tx}`);
    assert.ok(Math.abs(fit.ty - 5) < EPS, `ty was ${fit.ty}`);
  });

  it("returns null for one point", () => {
    assert.equal(solveSimilarity2D([[1, 1]], [[2, 2]]), null);
  });

  it("returns null for no points", () => {
    assert.equal(solveSimilarity2D([], []), null);
  });

  it("returns null when all model points are in one place", () => {
    assert.equal(solveSimilarity2D([[3, 3], [3, 3], [3, 3]], [[0, 0], [1, 0], [0, 1]]), null);
  });

  it("does not change the input points", () => {
    const model = [[0, 0], [1, 0], [0, 1], [2, 3]];
    const seen = [[10, -4], [11, -2], [10, -3], [14, 0]];
    solveSimilarity2D(model, seen);
    assert.deepStrictEqual(model, [[0, 0], [1, 0], [0, 1], [2, 3]]);
    assert.deepStrictEqual(seen, [[10, -4], [11, -2], [10, -3], [14, 0]]);
  });
});

describe("applySimilarity2D", () => {
  it("turns a point a quarter turn counter-clockwise for a fit with a = 0 and b = 1", () => {
    assert.deepStrictEqual(applySimilarity2D({ a: 0, b: 1, tx: 0, ty: 0 }, 1, 0), [0, 1]);
  });

  it("applies scale and shift", () => {
    assert.deepStrictEqual(applySimilarity2D({ a: 2, b: 0, tx: 1, ty: -1 }, 3, 4), [7, 7]);
  });
});

describe("invertSimilarity2D", () => {
  it("returns the model point that the fit moved to the seen point", () => {
    // The fit a = 0, b = 2 and shift (5, 5) moves model (1, 0) to seen (5, 7).
    const [x, y] = invertSimilarity2D({ a: 0, b: 2, tx: 5, ty: 5 }, 5, 7);
    assert.ok(Math.abs(x - 1) < EPS, `x was ${x}`);
    assert.ok(Math.abs(y) < EPS, `y was ${y}`);
  });

  it("undoes applySimilarity2D for a general fit", () => {
    const fit = { a: 1.2, b: -0.7, tx: 33, ty: -8 };
    const [sx, sy] = applySimilarity2D(fit, 7.5, -2.25);
    const [x, y] = invertSimilarity2D(fit, sx, sy);
    assert.ok(Math.abs(x - 7.5) < EPS, `x was ${x}`);
    assert.ok(Math.abs(y + 2.25) < EPS, `y was ${y}`);
  });

  it("returns the origin for a degenerate fit with zero scale", () => {
    assert.deepStrictEqual(invertSimilarity2D({ a: 0, b: 0, tx: 3, ty: 4 }, 10, 10), [0, 0]);
  });
});

describe("bodyYaw", () => {
  it("returns 0 when both shoulders are the same distance from the camera", () => {
    assert.equal(bodyYaw({ x: 1, y: 0, z: 0.5 }, { x: -1, y: 0, z: 0.5 }), 0);
  });

  it("returns a positive yaw when the left shoulder is farther from the camera", () => {
    // Left at z 1 and right at z 0, with a width of 2. The yaw is atan(1 / 2).
    assert.ok(Math.abs(bodyYaw({ x: 1, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }) - Math.atan2(1, 2)) < EPS);
  });

  it("returns a negative yaw when the left shoulder is closer to the camera", () => {
    assert.ok(Math.abs(bodyYaw({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 1 }) + Math.atan2(1, 2)) < EPS);
  });

  it("ignores the height of the shoulders", () => {
    assert.ok(Math.abs(bodyYaw({ x: 1, y: 5, z: 1 }, { x: -1, y: -5, z: 0 }) - Math.atan2(1, 2)) < EPS);
  });

  it("is clamped to 60 degrees by default when the body is turned farther", () => {
    assert.equal(bodyYaw({ x: 0.001, y: 0, z: 100 }, { x: -0.001, y: 0, z: 0 }), Math.PI / 3);
  });

  it("is clamped to minus 60 degrees for a turn the other way", () => {
    assert.equal(bodyYaw({ x: 0.001, y: 0, z: 0 }, { x: -0.001, y: 0, z: 100 }), -Math.PI / 3);
  });

  it("uses the limit that the caller gives", () => {
    assert.equal(bodyYaw({ x: 0.001, y: 0, z: 100 }, { x: -0.001, y: 0, z: 0 }, 0.2), 0.2);
  });

  it("returns 0 when a coordinate is NaN", () => {
    assert.equal(bodyYaw({ x: NaN, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }), 0);
  });

  it("returns 0 when a coordinate is infinite", () => {
    assert.equal(bodyYaw({ x: 1, y: 0, z: Infinity }, { x: -1, y: 0, z: 0 }), 0);
  });

  it("returns 0 when both shoulders are at the same point", () => {
    assert.equal(bodyYaw({ x: 1, y: 0, z: 1 }, { x: 1, y: 0, z: 1 }), 0);
  });
});

describe("turnedXY", () => {
  it("leaves x and y unchanged when the yaw is 0", () => {
    assert.deepStrictEqual(turnedXY([1, 2, 3], 0), [1, 2]);
  });

  it("moves depth into the picture when the body turns a quarter turn", () => {
    const [x, y] = turnedXY([0, 0, 4], Math.PI / 2);
    assert.ok(Math.abs(x - 4) < EPS, `x was ${x}`);
    assert.ok(Math.abs(y) < EPS, `y was ${y}`);
  });

  it("moves depth the other way for a negative yaw", () => {
    const [x] = turnedXY([0, 0, 4], -Math.PI / 2);
    assert.ok(Math.abs(x + 4) < EPS, `x was ${x}`);
  });

  it("never changes the height", () => {
    assert.equal(turnedXY([1, 7, 3], 0.7)[1], 7);
  });
});

describe("glowShare", () => {
  it("gives a single layer the full glow", () => {
    assert.equal(glowShare(1), 1);
  });

  it("treats zero layers as one layer", () => {
    assert.equal(glowShare(0), 1);
  });

  it("gives four layers each 4 to the power minus 0.8", () => {
    assert.ok(Math.abs(glowShare(4) - Math.pow(4, -0.8)) < EPS);
  });

  it("gives each layer less glow as the number of layers grows", () => {
    assert.ok(glowShare(2) > glowShare(3));
    assert.ok(glowShare(3) > glowShare(4));
  });
});

describe("solveTrunkFit", () => {
  // Model (cm, seen from the front): shoulders 20 cm apart, hip middle 30 cm below the shoulder middle.
  const MODEL = { shoulderL: [10, 0], shoulderR: [-10, 0], hipMid: [0, -30] };

  it("maps both shoulders exactly for a roll of 0.4 rad and scale 2", () => {
    const sim = { a: 2 * Math.cos(0.4), b: 2 * Math.sin(0.4), tx: 300, ty: 200 };
    const seen = { shoulderL: applySimilarity2D(sim, 10, 0), shoulderR: applySimilarity2D(sim, -10, 0), hipMid: null };
    const fit = solveTrunkFit(MODEL, seen);
    const [lx, ly] = applyAffine2D(fit, 10, 0);
    const [rx, ry] = applyAffine2D(fit, -10, 0);
    assert.ok(Math.abs(lx - seen.shoulderL[0]) < EPS, `left x was ${lx}`);
    assert.ok(Math.abs(ly - seen.shoulderL[1]) < EPS, `left y was ${ly}`);
    assert.ok(Math.abs(rx - seen.shoulderR[0]) < EPS, `right x was ${rx}`);
    assert.ok(Math.abs(ry - seen.shoulderR[1]) < EPS, `right y was ${ry}`);
    assert.ok(Math.abs(fit.sx - 2) < EPS, `sx was ${fit.sx}`);
  });

  it("maps both shoulders exactly for a roll of minus 1.1 rad and scale 0.5", () => {
    const sim = { a: 0.5 * Math.cos(-1.1), b: 0.5 * Math.sin(-1.1), tx: -40, ty: 15 };
    const seen = { shoulderL: applySimilarity2D(sim, 10, 0), shoulderR: applySimilarity2D(sim, -10, 0), hipMid: null };
    const fit = solveTrunkFit(MODEL, seen);
    const [lx, ly] = applyAffine2D(fit, 10, 0);
    const [rx, ry] = applyAffine2D(fit, -10, 0);
    assert.ok(Math.abs(lx - seen.shoulderL[0]) < EPS, `left x was ${lx}`);
    assert.ok(Math.abs(ly - seen.shoulderL[1]) < EPS, `left y was ${ly}`);
    assert.ok(Math.abs(rx - seen.shoulderR[0]) < EPS, `right x was ${rx}`);
    assert.ok(Math.abs(ry - seen.shoulderR[1]) < EPS, `right y was ${ry}`);
    assert.ok(Math.abs(fit.sx - 0.5) < EPS, `sx was ${fit.sx}`);
  });

  it("maps the hip middle exactly and takes the height scale from the hips", () => {
    // The hip middle is 45 model-cm below the shoulder middle in the picture: 1.5 times the model trunk.
    const sim = { a: 2 * Math.cos(0.4), b: 2 * Math.sin(0.4), tx: 300, ty: 200 };
    const seen = {
      shoulderL: applySimilarity2D(sim, 10, 0),
      shoulderR: applySimilarity2D(sim, -10, 0),
      hipMid: applySimilarity2D(sim, 0, -45),
    };
    const fit = solveTrunkFit(MODEL, seen);
    const [hx, hy] = applyAffine2D(fit, 0, -30);
    assert.ok(Math.abs(hx - seen.hipMid[0]) < EPS, `hip x was ${hx}`);
    assert.ok(Math.abs(hy - seen.hipMid[1]) < EPS, `hip y was ${hy}`);
    assert.equal(fit.usedHips, true);
    assert.ok(Math.abs(fit.sy - 3) < EPS, `sy was ${fit.sy}`);
    assert.ok(Math.abs(fit.sx - 2) < EPS, `sx was ${fit.sx}`);
  });

  it("uses the ratio for the height scale when there is no hip middle", () => {
    const sim = { a: 2 * Math.cos(0.4), b: 2 * Math.sin(0.4), tx: 300, ty: 200 };
    const seen = { shoulderL: applySimilarity2D(sim, 10, 0), shoulderR: applySimilarity2D(sim, -10, 0), hipMid: null };
    const fit = solveTrunkFit(MODEL, seen, 1.25);
    assert.equal(fit.usedHips, false);
    assert.ok(Math.abs(fit.sy - 2.5) < EPS, `sy was ${fit.sy}`);
    assert.ok(Math.abs(fit.sx - 2) < EPS, `sx was ${fit.sx}`);
  });

  it("uses a ratio of 1 when none is given", () => {
    const sim = { a: 2, b: 0, tx: 300, ty: 200 };
    const seen = { shoulderL: applySimilarity2D(sim, 10, 0), shoulderR: applySimilarity2D(sim, -10, 0), hipMid: null };
    const fit = solveTrunkFit(MODEL, seen);
    assert.equal(fit.sy, fit.sx);
  });

  it("rejects a hip middle that makes the trunk too short and falls back to the ratio", () => {
    // The hip middle is 15 model-cm below the shoulders: a height scale of 1, which is under 0.6 times sx (1.2).
    const sim = { a: 2, b: 0, tx: 300, ty: 200 };
    const seen = {
      shoulderL: applySimilarity2D(sim, 10, 0),
      shoulderR: applySimilarity2D(sim, -10, 0),
      hipMid: applySimilarity2D(sim, 0, -15),
    };
    const fit = solveTrunkFit(MODEL, seen);
    assert.equal(fit.usedHips, false);
    assert.ok(Math.abs(fit.sy - 2) < EPS, `sy was ${fit.sy}`);
  });

  it("rejects a hip middle that makes the trunk too long and falls back to the ratio", () => {
    // The hip middle is 60 model-cm below the shoulders: a height scale of 4, which is over 1.7 times sx (3.4).
    const sim = { a: 2, b: 0, tx: 300, ty: 200 };
    const seen = {
      shoulderL: applySimilarity2D(sim, 10, 0),
      shoulderR: applySimilarity2D(sim, -10, 0),
      hipMid: applySimilarity2D(sim, 0, -60),
    };
    const fit = solveTrunkFit(MODEL, seen);
    assert.equal(fit.usedHips, false);
    assert.ok(Math.abs(fit.sy - 2) < EPS, `sy was ${fit.sy}`);
  });

  it("keeps the shoulder axis and the mapped shoulders when the hips appear", () => {
    const sim = { a: 2 * Math.cos(0.4), b: 2 * Math.sin(0.4), tx: 300, ty: 200 };
    const shoulderL = applySimilarity2D(sim, 10, 0);
    const shoulderR = applySimilarity2D(sim, -10, 0);
    const without = solveTrunkFit(MODEL, { shoulderL, shoulderR, hipMid: null });
    const withHips = solveTrunkFit(MODEL, { shoulderL, shoulderR, hipMid: applySimilarity2D(sim, 0, -45) });
    assert.equal(withHips.xx, without.xx);
    assert.equal(withHips.yx, without.yx);
    const [lx0, ly0] = applyAffine2D(without, 10, 0);
    const [lx1, ly1] = applyAffine2D(withHips, 10, 0);
    const [rx0, ry0] = applyAffine2D(without, -10, 0);
    const [rx1, ry1] = applyAffine2D(withHips, -10, 0);
    assert.ok(Math.abs(lx1 - lx0) < EPS && Math.abs(ly1 - ly0) < EPS, `left moved to ${lx1}, ${ly1}`);
    assert.ok(Math.abs(rx1 - rx0) < EPS && Math.abs(ry1 - ry0) < EPS, `right moved to ${rx1}, ${ry1}`);
  });

  it("changes only the height scale when the hips appear", () => {
    const sim = { a: 2 * Math.cos(0.4), b: 2 * Math.sin(0.4), tx: 300, ty: 200 };
    const shoulderL = applySimilarity2D(sim, 10, 0);
    const shoulderR = applySimilarity2D(sim, -10, 0);
    const without = solveTrunkFit(MODEL, { shoulderL, shoulderR, hipMid: null });
    const withHips = solveTrunkFit(MODEL, { shoulderL, shoulderR, hipMid: applySimilarity2D(sim, 0, -45) });
    assert.equal(withHips.sx, without.sx);
    assert.ok(Math.abs(withHips.sy - 3) < EPS, `sy with hips was ${withHips.sy}`);
    assert.ok(Math.abs(without.sy - 2) < EPS, `sy without hips was ${without.sy}`);
  });

  it("returns null when the shoulders have no width in the model", () => {
    const model = { shoulderL: [5, 0], shoulderR: [5, 0], hipMid: [0, -30] };
    const seen = { shoulderL: [100, 300], shoulderR: [60, 300], hipMid: null };
    assert.equal(solveTrunkFit(model, seen), null);
  });

  it("returns null when the shoulders have no width in the picture", () => {
    const seen = { shoulderL: [80, 300], shoulderR: [80, 300], hipMid: null };
    assert.equal(solveTrunkFit(MODEL, seen), null);
  });
});

describe("applyAffine2D and invertAffine2D", () => {
  const FIT = { xx: 2, xy: 3, yx: -1, yy: 4, tx: 5, ty: -6 };

  it("applies the matrix and the shift", () => {
    // x = 2 * 1 + 3 * 2 + 5 = 13, y = -1 * 1 + 4 * 2 - 6 = 1
    assert.deepStrictEqual(applyAffine2D(FIT, 1, 2), [13, 1]);
  });

  it("undoes applyAffine2D for a general map", () => {
    const [px, py] = applyAffine2D(FIT, 1.5, -2);
    const [x, y] = invertAffine2D(FIT, px, py);
    assert.ok(Math.abs(x - 1.5) < EPS, `x was ${x}`);
    assert.ok(Math.abs(y + 2) < EPS, `y was ${y}`);
  });

  it("returns the origin for a degenerate map whose determinant is zero", () => {
    assert.deepStrictEqual(invertAffine2D({ xx: 1, xy: 1, yx: 1, yy: 1, tx: 0, ty: 0 }, 10, 10), [0, 0]);
  });
});

describe("segmentFit", () => {
  // Model segment from (0, 0) to (3, 4), length 5. Picture segment from (10, 20) to (16, 28), length 10: scale 2.
  const M0 = [0, 0], M1 = [3, 4], P0 = [10, 20], P1 = [16, 28];

  it("maps both ends of the segment exactly", () => {
    const fit = segmentFit(M0, M1, P0, P1);
    const [ax, ay] = applySimilarity2D(fit, 0, 0);
    const [bx, by] = applySimilarity2D(fit, 3, 4);
    assert.ok(Math.abs(ax - 10) < EPS && Math.abs(ay - 20) < EPS, `start was ${ax}, ${ay}`);
    assert.ok(Math.abs(bx - 16) < EPS && Math.abs(by - 28) < EPS, `end was ${bx}, ${by}`);
    assert.ok(Math.abs(fit.scale - 2) < EPS, `scale was ${fit.scale}`);
  });

  it("raises a scale below minScale to minScale and keeps the first end exact", () => {
    // Picture segment of length 0.5 from the model's length 5: natural scale 0.1, raised to 0.6.
    const fit = segmentFit(M0, M1, P0, [10.5, 20], 0.6);
    const [ax, ay] = applySimilarity2D(fit, 0, 0);
    assert.ok(Math.abs(ax - 10) < EPS && Math.abs(ay - 20) < EPS, `start was ${ax}, ${ay}`);
    assert.ok(Math.abs(Math.hypot(fit.a, fit.b) - 0.6) < EPS, `scale was ${Math.hypot(fit.a, fit.b)}`);
    assert.ok(Math.abs(fit.scale - 0.6) < EPS, `scale field was ${fit.scale}`);
  });

  it("keeps the natural scale when it is already above minScale", () => {
    const fit = segmentFit(M0, M1, P0, [10.5, 20], 0.05);
    assert.ok(Math.abs(fit.scale - 0.1) < EPS, `scale was ${fit.scale}`);
  });

  it("returns null when the model segment has no length", () => {
    assert.equal(segmentFit([1, 1], [1, 1], P0, P1), null);
  });

  it("returns null when the picture segment has no length", () => {
    assert.equal(segmentFit(M0, M1, P0, P0), null);
  });
});

describe("quietSmallAngle", async () => {
  const { quietSmallAngle } = await import("../src/geometry.js");
  const KNEE = 0.16;

  it("returns 0 for 0", () => {
    assert.equal(quietSmallAngle(0, KNEE), 0);
  });

  it("returns an angle at the knee unchanged", () => {
    assert.ok(Math.abs(quietSmallAngle(KNEE, KNEE) - KNEE) < 1e-12);
    assert.ok(Math.abs(quietSmallAngle(-KNEE, KNEE) + KNEE) < 1e-12);
  });

  it("returns an angle above the knee exactly as it is, so a real turn has no error", () => {
    assert.equal(quietSmallAngle(0.3, KNEE), 0.3);
    assert.equal(quietSmallAngle(-1.2, KNEE), -1.2);
  });

  it("gives half of an angle that is half of the knee", () => {
    assert.ok(Math.abs(quietSmallAngle(KNEE / 2, KNEE) - KNEE / 4) < 1e-12);
  });

  it("makes a small angle much smaller: a tenth of the knee gives under 3% of itself", () => {
    const out = quietSmallAngle(KNEE / 10, KNEE);
    assert.ok(out > 0 && out < (KNEE / 10) * 0.03, `was ${out}`);
  });

  it("keeps the sign and is the same size for a positive and a negative angle", () => {
    assert.equal(quietSmallAngle(-0.05, KNEE), -quietSmallAngle(0.05, KNEE));
  });

  it("never goes down when the angle goes up, so there is no jump and no reversal", () => {
    let previous = -Infinity;
    for (let angle = -0.4; angle <= 0.4; angle += 0.001) {
      const out = quietSmallAngle(angle, KNEE);
      assert.ok(out >= previous, `went down at ${angle}`);
      previous = out;
    }
  });

  it("returns 0 for an angle that is not a finite number", () => {
    assert.equal(quietSmallAngle(NaN, KNEE), 0);
    assert.equal(quietSmallAngle(Infinity, KNEE), 0);
  });

  it("returns the angle unchanged when the knee is 0 or less", () => {
    assert.equal(quietSmallAngle(0.01, 0), 0.01);
  });
});
