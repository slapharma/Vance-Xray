import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeMesh } from "../src/meshdata.js";
import { MESHES } from "../src/config.js";

// Hand-built buffer: 2 vertices (6 bytes each, 16-bit little-endian x, y, z), then 3 indices.
// Vertex 0 is raw (0, 0, 0). Vertex 1 is raw (65535, 65535, 65535). Indices are 0, 1, 0.
const TINY = Uint8Array.of(
  0, 0, 0, 0, 0, 0,
  255, 255, 255, 255, 255, 255,
  0, 0, 1, 0, 0, 0,
).buffer;

const TINY_ENTRY = { name: "tiny", nv: 2, ni: 3, offV: 0, offI: 12, min: [1, 2, 3], size: [4, 8, 16] };

describe("decodeMesh", () => {
  it("decodes positions as min plus the full size at the largest raw value", () => {
    const { positions } = decodeMesh(TINY, TINY_ENTRY);
    assert.deepStrictEqual(Array.from(positions), [1, 2, 3, 5, 10, 19]);
  });

  it("decodes indices in the order they are stored", () => {
    const { indices } = decodeMesh(TINY, TINY_ENTRY);
    assert.deepStrictEqual(Array.from(indices), [0, 1, 0]);
  });

  it("reads 16-bit values as little-endian for positions", () => {
    // Raw x of vertex 0 is bytes 0x00 0x01, which is 256 little-endian. The size is 65535, so x is 256.
    const buffer = Uint8Array.of(0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0).buffer;
    const entry = { name: "le", nv: 2, ni: 3, offV: 0, offI: 12, min: [0, 0, 0], size: [65535, 65535, 65535] };
    assert.deepStrictEqual(Array.from(decodeMesh(buffer, entry).positions), [256, 0, 0, 0, 0, 0]);
  });

  it("reads 16-bit values as little-endian for indices", () => {
    // Index bytes 0x01 0x00 are index 1 little-endian. Big-endian would be 256, which has no vertex.
    const buffer = Uint8Array.of(0, 0, 0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 1, 0, 0, 0, 1, 0).buffer;
    assert.deepStrictEqual(Array.from(decodeMesh(buffer, TINY_ENTRY).indices), [1, 0, 1]);
  });

  it("accepts index data that ends exactly at the end of the buffer", () => {
    const { indices } = decodeMesh(TINY, TINY_ENTRY);
    assert.equal(indices.length, 3);
  });

  it("decodes an empty mesh to empty arrays", () => {
    const entry = { name: "empty", nv: 0, ni: 0, offV: 0, offI: 0, min: [0, 0, 0], size: [1, 1, 1] };
    const { positions, indices } = decodeMesh(new ArrayBuffer(0), entry);
    assert.equal(positions.length, 0);
    assert.equal(indices.length, 0);
  });

  it("does not change the buffer", () => {
    const before = Array.from(new Uint8Array(TINY));
    decodeMesh(TINY, TINY_ENTRY);
    assert.deepStrictEqual(Array.from(new Uint8Array(TINY)), before);
  });

  it("throws when the index data runs one byte past the end of the buffer", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, offI: 13 }),
      { name: "RangeError", message: 'Mesh "tiny": data is outside the buffer' },
    );
  });

  it("throws when the position data runs past the end of the buffer", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, nv: 4 }),
      { name: "RangeError", message: 'Mesh "tiny": data is outside the buffer' },
    );
  });

  it("throws for a negative vertex count", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, nv: -1 }),
      { name: "RangeError", message: 'Mesh "tiny": bad count or offset' },
    );
  });

  it("throws for a fractional index count", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, ni: 1.5 }),
      { name: "RangeError", message: 'Mesh "tiny": bad count or offset' },
    );
  });

  it("throws for a NaN vertex count", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, nv: NaN }),
      { name: "RangeError", message: 'Mesh "tiny": bad count or offset' },
    );
  });

  it("throws for a negative offset", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, offV: -6 }),
      { name: "RangeError", message: 'Mesh "tiny": bad count or offset' },
    );
  });

  it("throws when the index count is not a multiple of 3", () => {
    assert.throws(
      () => decodeMesh(TINY, { ...TINY_ENTRY, ni: 2 }),
      { name: "RangeError", message: 'Mesh "tiny": index count is not a multiple of 3' },
    );
  });

  it("throws when an index has no vertex", () => {
    // Indices 0, 2, 0 with only 2 vertices. Index 2 is one past the last vertex.
    const buffer = Uint8Array.of(
      0, 0, 0, 0, 0, 0,
      255, 255, 255, 255, 255, 255,
      0, 0, 2, 0, 0, 0,
    ).buffer;
    assert.throws(
      () => decodeMesh(buffer, TINY_ENTRY),
      { name: "RangeError", message: 'Mesh "tiny": index 2 has no vertex' },
    );
  });
});

describe("decodeMesh on data/meshes.bin", () => {
  const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));
  const buffer = new Uint8Array(readFileSync(new URL("../data/meshes.bin", import.meta.url))).buffer;

  // Counts the position values that fall outside the box of the mesh. The tolerance allows for float32 rounding.
  function countOutsideBox(positions, entry) {
    let outside = 0;
    for (let i = 0; i < positions.length; i++) {
      const axis = i % 3;
      const low = entry.min[axis] - 1e-4;
      const high = entry.min[axis] + entry.size[axis] + 1e-4;
      if (positions[i] < low || positions[i] > high) outside++;
    }
    return outside;
  }

  // The count is not fixed: the build script decides which meshes exist. The app needs the names in MESHES.
  it("lists every mesh that the app draws in meta.json", () => {
    const names = meta.meshes.map((entry) => entry.name);
    const missing = MESHES.map((entry) => entry.mesh).filter((name) => !names.includes(name));
    assert.deepStrictEqual(missing, []);
  });

  it("decodes every mesh with the declared vertex and index counts", () => {
    const decoded = meta.meshes.map((entry) => {
      const { positions, indices } = decodeMesh(buffer, entry);
      return [entry.name, positions.length / 3, indices.length];
    });
    const declared = meta.meshes.map((entry) => [entry.name, entry.nv, entry.ni]);
    assert.deepStrictEqual(decoded, declared);
  });

  it("places every decoded position inside the box of its mesh", () => {
    const outsideByMesh = meta.meshes
      .map((entry) => [entry.name, countOutsideBox(decodeMesh(buffer, entry).positions, entry)])
      .filter(([, outside]) => outside > 0);
    assert.deepStrictEqual(outsideByMesh, []);
  });
});
