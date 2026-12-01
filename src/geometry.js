// Pure math. This file has no browser and no three.js dependency, so Node can test it.

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (from, to, t) => from + (to - from) * t;

// Exponential smoothing that does not depend on the frame rate.
// Returns the part of the distance to the target to move in this step (0 to 1).
export function blendFactor(elapsedMs, timeConstantMs) {
  if (!(elapsedMs > 0)) return 0;
  if (!(timeConstantMs > 0)) return 1;
  return 1 - Math.exp(-elapsedMs / timeConstantMs);
}

// Least-squares similarity (rotation, uniform scale, shift) that moves the points "model" onto "seen".
// Each list holds [x, y] pairs. The result satisfies:
//   seen.x ~ a * model.x - b * model.y + tx
//   seen.y ~ b * model.x + a * model.y + ty
// Returns null when there are fewer than 2 points or the model points are all in one place.
export function solveSimilarity2D(model, seen) {
  const count = Math.min(model.length, seen.length);
  if (count < 2) return null;
  let mx = 0, my = 0, sx = 0, sy = 0;
  for (let i = 0; i < count; i++) {
    mx += model[i][0]; my += model[i][1];
    sx += seen[i][0]; sy += seen[i][1];
  }
  mx /= count; my /= count; sx /= count; sy /= count;
  let dot = 0, cross = 0, spread = 0;
  for (let i = 0; i < count; i++) {
    const px = model[i][0] - mx, py = model[i][1] - my;
    const qx = seen[i][0] - sx, qy = seen[i][1] - sy;
    dot += px * qx + py * qy;
    cross += px * qy - py * qx;
    spread += px * px + py * py;
  }
  if (!(spread > 1e-12)) return null;
  const a = dot / spread, b = cross / spread;
  return { a, b, tx: sx - (a * mx - b * my), ty: sy - (b * mx + a * my), scale: Math.hypot(a, b), angle: Math.atan2(b, a) };
}

export function applySimilarity2D(fit, x, y) {
  return [fit.a * x - fit.b * y + fit.tx, fit.b * x + fit.a * y + fit.ty];
}

// The point (x, y) in model space that the similarity moves to (sx, sy).
export function invertSimilarity2D(fit, sx, sy) {
  const dx = sx - fit.tx, dy = sy - fit.ty;
  const det = fit.a * fit.a + fit.b * fit.b;
  if (!(det > 1e-12)) return [0, 0];
  return [(fit.a * dx + fit.b * dy) / det, (-fit.b * dx + fit.a * dy) / det];
}

// Trunk fit: where the model's trunk is in the picture.
// The two shoulders always fix the position, the rotation and the width scale. So the fit does not jump
// when the hips come into view or go out of view: the hips change the height scale only.
//   model: { shoulderL: [x, y], shoulderR: [x, y], hipMid: [x, y] }   model cm, seen from the front
//   seen:  { shoulderL: [x, y], shoulderR: [x, y], hipMid: [x, y] or null }   picture pixels, y up
//   ratio: height scale / width scale to use when the hips are not usable (1 = the model's own proportions)
// Returns an affine map (see applyAffine2D) with sx, sy (pixels for one cm) and usedHips, or null.
// limits: a hip measurement is used only when height scale / width scale is inside these two values.
export function solveTrunkFit(model, seen, ratio = 1, limits = [0.6, 1.7]) {
  const widthModel = model.shoulderL[0] - model.shoulderR[0];
  const dx = seen.shoulderL[0] - seen.shoulderR[0], dy = seen.shoulderL[1] - seen.shoulderR[1];
  const widthSeen = Math.hypot(dx, dy);
  if (!(widthModel > 1e-6) || !(widthSeen > 1e-6)) return null;
  const ex = [dx / widthSeen, dy / widthSeen];      // along the shoulders, from the person's right to the left
  const ey = [-ex[1], ex[0]];                       // up the trunk
  const sx = widthSeen / widthModel;
  const midModel = [(model.shoulderL[0] + model.shoulderR[0]) / 2, (model.shoulderL[1] + model.shoulderR[1]) / 2];
  const midSeen = [(seen.shoulderL[0] + seen.shoulderR[0]) / 2, (seen.shoulderL[1] + seen.shoulderR[1]) / 2];

  let sy = sx * ratio, usedHips = false;
  const trunkModel = midModel[1] - model.hipMid[1];
  if (seen.hipMid && trunkModel > 1e-6) {
    const trunkSeen = (midSeen[0] - seen.hipMid[0]) * ey[0] + (midSeen[1] - seen.hipMid[1]) * ey[1];
    const measured = trunkSeen / trunkModel;
    // A trunk that is much shorter or longer than the shoulders suggest is a bad hip point, not a real body.
    if (measured >= sx * limits[0] && measured <= sx * limits[1]) { sy = measured; usedHips = true; }
  }
  const xx = ex[0] * sx, yx = ex[1] * sx, xy = ey[0] * sy, yy = ey[1] * sy;
  return {
    xx, xy, yx, yy,
    tx: midSeen[0] - xx * midModel[0] - xy * midModel[1],
    ty: midSeen[1] - yx * midModel[0] - yy * midModel[1],
    sx, sy, usedHips,
  };
}

// picture.x = xx * x + xy * y + tx,  picture.y = yx * x + yy * y + ty
export function applyAffine2D(fit, x, y) {
  return [fit.xx * x + fit.xy * y + fit.tx, fit.yx * x + fit.yy * y + fit.ty];
}

// The model point that the affine map moves to (px, py).
export function invertAffine2D(fit, px, py) {
  const det = fit.xx * fit.yy - fit.xy * fit.yx;
  if (!(Math.abs(det) > 1e-12)) return [0, 0];
  const dx = px - fit.tx, dy = py - fit.ty;
  return [(fit.yy * dx - fit.xy * dy) / det, (-fit.yx * dx + fit.xx * dy) / det];
}

// Similarity that moves the model segment (m0 -> m1) onto the picture segment (p0 -> p1), exact at both ends.
// If the picture segment is very short (an arm that points at the camera), the scale is raised to minScale
// and the first end (m0 -> p0) stays exact. Returns null when a segment has no length.
export function segmentFit(m0, m1, p0, p1, minScale = 0) {
  const fit = solveSimilarity2D([m0, m1], [p0, p1]);
  if (!fit || !(fit.scale > 1e-9)) return null;
  let { a, b } = fit;
  if (fit.scale < minScale) { a *= minScale / fit.scale; b *= minScale / fit.scale; }
  return { a, b, tx: p0[0] - (a * m0[0] - b * m0[1]), ty: p0[1] - (b * m0[0] + a * m0[1]), scale: Math.hypot(a, b) };
}

// How far the body is turned about its vertical axis (radians), from the two shoulder points
// of the tracker's 3D ("world") result. In that result x grows to the right of the picture
// and z grows away from the camera. 0 means the person faces the camera.
export function bodyYaw(leftShoulder, rightShoulder, limit = Math.PI / 3) {
  const dx = leftShoulder.x - rightShoulder.x;
  const dz = leftShoulder.z - rightShoulder.z;
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || Math.hypot(dx, dz) < 1e-6) return 0;
  return clamp(Math.atan2(dz, Math.abs(dx)), -limit, limit);
}

// Makes a small angle smaller and leaves an angle at or above "knee" unchanged, with no jump between.
// It removes the shake of a noisy angle near zero and adds no error to a real turn.
export function quietSmallAngle(angle, knee) {
  if (!Number.isFinite(angle)) return 0;
  if (!(knee > 0)) return angle;
  const t = clamp(Math.abs(angle) / knee, 0, 1);
  return angle * t * t * (3 - 2 * t);
}

// Rotates a model point about the vertical (y) axis and returns its x and y as seen from the front.
export function turnedXY(point, yaw) {
  return [point[0] * Math.cos(yaw) + point[2] * Math.sin(yaw), point[1]];
}

// How much each of "count" glowing layers shines. More layers give less glow each,
// because additive light from many layers becomes white.
export function glowShare(count) {
  return 1 / Math.pow(Math.max(1, count), 0.8);
}
