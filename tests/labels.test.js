import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chooseSide, stackColumn } from "../src/labels.js";

describe("chooseSide", () => {
  it("picks left for a point left of the split when there is no previous side", () => {
    assert.equal(chooseSide(undefined, 9, 10, 2), "left");
  });

  it("picks right for a point exactly on the split when there is no previous side", () => {
    assert.equal(chooseSide(undefined, 10, 10, 2), "right");
  });

  it("treats an unknown previous side as no previous side", () => {
    assert.equal(chooseSide("middle", 3, 10, 2), "left");
  });

  it("keeps left when the point is exactly on the far edge of the deadband", () => {
    assert.equal(chooseSide("left", 12, 10, 2), "left");
  });

  it("switches from left to right when the point passes the deadband", () => {
    assert.equal(chooseSide("left", 12.5, 10, 2), "right");
  });

  it("keeps right when the point is exactly on the far edge of the deadband", () => {
    assert.equal(chooseSide("right", 8, 10, 2), "right");
  });

  it("switches from right to left when the point passes the deadband", () => {
    assert.equal(chooseSide("right", 7.5, 10, 2), "left");
  });

  it("keeps left for a point far to the left of the split", () => {
    assert.equal(chooseSide("left", 0, 10, 2), "left");
  });

  it("switches sides at the split itself when the deadband is zero", () => {
    assert.equal(chooseSide("left", 10.1, 10, 0), "right");
  });

  it("keeps left at the split itself when the deadband is zero", () => {
    assert.equal(chooseSide("left", 10, 10, 0), "left");
  });
});

describe("stackColumn", () => {
  it("returns an empty list for empty input", () => {
    assert.deepStrictEqual(stackColumn([], 20, 100), []);
  });

  it("keeps a single label where it is wanted when it is above the bottom limit", () => {
    assert.deepStrictEqual(stackColumn([10], 20, 50), [10]);
  });

  it("moves a single label up to the bottom limit when it is below it", () => {
    assert.deepStrictEqual(stackColumn([100], 20, 50), [50]);
  });

  it("keeps a label exactly at the bottom limit", () => {
    assert.deepStrictEqual(stackColumn([50], 20, 50), [50]);
  });

  it("spaces labels that are wanted at one height by the minimum gap", () => {
    assert.deepStrictEqual(stackColumn([10, 10, 10], 5, 100), [10, 15, 20]);
  });

  it("keeps labels that are already far enough apart where they are wanted", () => {
    assert.deepStrictEqual(stackColumn([10, 30, 60], 5, 100), [10, 30, 60]);
  });

  it("returns the output in input order while keeping the vertical order", () => {
    // The label at index 1 is higher on the screen (smaller y), so it stays first in the column.
    assert.deepStrictEqual(stackColumn([12, 10], 5, 100), [15, 10]);
  });

  it("moves the whole column up when the lowest label would pass the bottom limit", () => {
    assert.deepStrictEqual(stackColumn([90, 92, 94], 10, 100), [80, 90, 100]);
  });

  it("does not move a column that already ends above the bottom limit", () => {
    assert.deepStrictEqual(stackColumn([50, 52], 5, 100), [50, 55]);
  });

  it("does not change the input list", () => {
    const wanted = [12, 10];
    stackColumn(wanted, 5, 100);
    assert.deepStrictEqual(wanted, [12, 10]);
  });
});
