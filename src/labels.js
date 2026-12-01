// Label layout rules. Pure functions, no DOM.

// Selects the column for a label. A label changes column only when its point moves
// more than "deadband" pixels past the split line. This prevents flicker at the line.
export function chooseSide(previous, x, splitX, deadband) {
  if (previous !== "left" && previous !== "right") return x < splitX ? "left" : "right";
  if (previous === "left" && x > splitX + deadband) return "right";
  if (previous === "right" && x < splitX - deadband) return "left";
  return previous;
}

// Puts labels in one column. "wanted" holds the y that each label prefers.
// Returns the y for each label, in the same order as the input:
//   - labels keep their vertical order,
//   - adjacent labels are at least "gap" apart,
//   - the lowest label is not below "bottom" (the column moves up when necessary).
export function stackColumn(wanted, gap, bottom) {
  const order = wanted.map((_, index) => index).sort((a, b) => wanted[a] - wanted[b]);
  const placed = new Array(wanted.length);
  let previous = -Infinity;
  for (const index of order) {
    placed[index] = Math.max(wanted[index], previous + gap);
    previous = placed[index];
  }
  const overflow = previous - bottom;
  if (overflow > 0) for (let i = 0; i < placed.length; i++) placed[i] -= overflow;
  return placed;
}
