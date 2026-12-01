import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cardSummary } from "../src/cards.js";

// cards.js is imported here in Node with no DOM. That works because it touches the DOM only inside its functions.
// Only cardSummary is tested here: it is pure. The DOM functions (renderList, renderChips, markSelected, markRelated) are in cards-dom.test.js, with a fake document.
const ILEUM = { id: "ileum", name: "Ileum", parts: ["ileum"] };
const CROHNS = { id: "crohns", name: "Crohn's disease" };
const START = { eyebrow: "Start here", title: "Follow your food from the mouth to the anus" };

describe("cardSummary with nothing selected", () => {
  it("returns the start line when the organ and the condition are both null", () => {
    assert.deepStrictEqual(cardSummary(null, null), START);
  });

  it("returns the start line when no arguments are given", () => {
    assert.deepStrictEqual(cardSummary(), START);
  });
});

describe("cardSummary with one selection", () => {
  it("shows the organ name under the Organ eyebrow when only an organ is selected", () => {
    assert.deepStrictEqual(cardSummary(ILEUM, null), { eyebrow: "Organ", title: "Ileum" });
  });

  it("shows the condition name under the Condition eyebrow when only a condition is selected", () => {
    assert.deepStrictEqual(cardSummary(null, CROHNS), { eyebrow: "Condition", title: "Crohn's disease" });
  });
});

describe("cardSummary with both selections", () => {
  it("shows Condition and organ as the eyebrow", () => {
    assert.equal(cardSummary(ILEUM, CROHNS).eyebrow, "Condition and organ");
  });

  it("shows the condition, a colon and the organ as the title", () => {
    assert.equal(cardSummary(ILEUM, CROHNS).title, "Crohn's disease: Ileum");
  });
});

describe("cardSummary does not change its inputs", () => {
  it("leaves the organ and the condition as they were", () => {
    const organBefore = structuredClone(ILEUM);
    const conditionBefore = structuredClone(CROHNS);
    cardSummary(ILEUM, CROHNS);
    assert.deepStrictEqual(ILEUM, organBefore);
    assert.deepStrictEqual(CROHNS, conditionBefore);
  });
});
