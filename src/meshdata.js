// Decoder for data/meshes.bin. No browser and no three.js dependency.
//
// Each mesh has "nv" vertices and "ni" indices in one shared buffer:
//   positions: nv * 3 unsigned 16-bit values at byte offset "offV".
//              value / 65535 gives the position inside the box (min, size), per axis.
//   indices:   ni unsigned 16-bit values at byte offset "offI".
// All values are little-endian.

export function decodeMesh(buffer, entry) {
  const { nv, ni, offV, offI, min, size } = entry;
  for (const n of [nv, ni, offV, offI]) {
    if (!Number.isInteger(n) || n < 0) throw new RangeError(`Mesh "${entry.name}": bad count or offset`);
  }
  if (ni % 3 !== 0) throw new RangeError(`Mesh "${entry.name}": index count is not a multiple of 3`);
  if (offV + nv * 6 > buffer.byteLength || offI + ni * 2 > buffer.byteLength) {
    throw new RangeError(`Mesh "${entry.name}": data is outside the buffer`);
  }

  const view = new DataView(buffer);
  const positions = new Float32Array(nv * 3);
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    positions[i] = min[axis] + (view.getUint16(offV + i * 2, true) / 65535) * size[axis];
  }
  const indices = new Uint16Array(ni);
  for (let i = 0; i < ni; i++) {
    const index = view.getUint16(offI + i * 2, true);
    if (index >= nv) throw new RangeError(`Mesh "${entry.name}": index ${index} has no vertex`);
    indices[i] = index;
  }
  return { positions, indices };
}
