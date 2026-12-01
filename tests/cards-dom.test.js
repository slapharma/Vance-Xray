import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { renderList, renderChips, markSelected, markRelated, renderRange } from "../src/cards.js";

// A small fake of the browser DOM, for the functions in cards.js that build or mark buttons.
// The project has no DOM library and must not get one, so this is all the DOM these tests use:
// elements with class names, data, attributes, children, listeners and class selectors.
// Only class selectors (".name", or ".a, .b") are understood. Any other selector throws, so a typo fails loudly.
// title is reflected to the title attribute, as in a browser, so getAttribute("title") sees what the code sets.

class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.parent = null;
    this.attributes = new Map();
    this.classes = new Set();
    this.dataset = {};
    this.listeners = new Map();
    // A details element is open or closed. Setting open does not fire "toggle" by itself, as in a browser.
    if (tag === "details") this.open = false;
    this.textContent = "";
    this.classList = {
      toggle: (name, force) => {
        const on = force === undefined ? !this.classes.has(name) : force;
        if (on) this.classes.add(name);
        else this.classes.delete(name);
        return on;
      },
      contains: (name) => this.classes.has(name),
    };
  }

  get className() {
    return [...this.classes].join(" ");
  }

  set className(value) {
    this.classes = new Set(String(value).split(" ").filter(Boolean));
  }

  get title() {
    return this.attributes.has("title") ? this.attributes.get("title") : "";
  }

  set title(value) {
    this.setAttribute("title", value);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.append(...nodes);
  }

  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }

  click() {
    const handler = this.listeners.get("click");
    if (handler) handler();
  }

  // Runs the listener for an event type, as the browser does when the event happens (for example "input" or "toggle").
  dispatch(type) {
    const handler = this.listeners.get(type);
    if (handler) handler();
  }

  get lastChild() {
    return this.children.length ? this.children[this.children.length - 1] : null;
  }

  descendants() {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }

  querySelectorAll(selector) {
    const names = selector.split(",").map((part) => {
      const trimmed = part.trim();
      if (!trimmed.startsWith(".")) throw new Error("fake DOM supports class selectors only: " + trimmed);
      return trimmed.slice(1);
    });
    return this.descendants().filter((node) => names.some((name) => node.classes.has(name)));
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

const fakeDocument = {
  createElement: (tag) => new FakeElement(tag),
};

const noop = () => {};
const SHORT = (entry) => entry.short;
const CHIPS = [
  { id: "crohns", name: "Crohn's disease", short: "Crohn's" },
  { id: "uc", name: "Ulcerative colitis", short: "UC" },
];
const ORGANS = [
  { id: "ileum", name: "Ileum" },
  { id: "liver", name: "Liver" },
  { id: "stomach", name: "Stomach" },
];

describe("cards.js DOM functions with a fake document", () => {
  let previousDocument;

  before(() => {
    previousDocument = globalThis.document;
    globalThis.document = fakeDocument;
  });

  after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });

  describe("renderChips", () => {
    it("builds one list item with one button for each entry", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children.map((node) => node.tagName)), [["button"], ["button"]]);
    });

    it("gives each chip the class cond", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].className), ["cond", "cond"]);
    });

    it("sets data-id of each chip to the entry id", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].dataset.id), ["crohns", "uc"]);
    });

    it("shows the short name as the text of each chip", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].textContent), ["Crohn's", "UC"]);
    });

    it("gives each chip the full name as its title", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].getAttribute("title")), ["Crohn's disease", "Ulcerative colitis"]);
    });

    it("gives each chip an aria-label that starts with the visible short name, then the full name (label in name)", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].getAttribute("aria-label")),
        ["Crohn's, Crohn's disease", "UC, Ulcerative colitis"]);
    });

    it("uses the name once when the short name is the full name", () => {
      const list = document.createElement("ul");
      renderChips(list, [{ id: "ibs", name: "IBS" }], () => "IBS", noop);
      assert.equal(list.children[0].children[0].getAttribute("aria-label"), "IBS");
    });

    it("calls onSelect with the id of the chip that is clicked", () => {
      const list = document.createElement("ul");
      const picked = [];
      renderChips(list, CHIPS, SHORT, (id) => picked.push(id));
      list.children[1].children[0].click();
      assert.deepStrictEqual(picked, ["uc"]);
    });

    it("does not call onSelect when the chips are only built", () => {
      const list = document.createElement("ul");
      const picked = [];
      renderChips(list, CHIPS, SHORT, (id) => picked.push(id));
      assert.deepStrictEqual(picked, []);
    });

    it("leaves only the new chips when it is called again on the same list", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      renderChips(list, [{ id: "ibd", name: "Inflammatory bowel disease (IBD)", short: "IBD" }], SHORT, noop);
      assert.deepStrictEqual(list.children.map((item) => item.children[0].dataset.id), ["ibd"]);
    });

    it("builds no chips for an empty list of entries", () => {
      const list = document.createElement("ul");
      renderChips(list, [], SHORT, noop);
      assert.equal(list.children.length, 0);
    });

    it("does not change the entries it is given", () => {
      const list = document.createElement("ul");
      const snapshot = structuredClone(CHIPS);
      renderChips(list, CHIPS, SHORT, noop);
      assert.deepStrictEqual(CHIPS, snapshot);
    });
  });

  describe("markSelected", () => {
    it("marks the chip whose id is selected with class on", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      markSelected(list, "uc");
      assert.deepStrictEqual(list.querySelectorAll(".cond").map((chip) => chip.classList.contains("on")), [false, true]);
    });

    it("gives aria-pressed true to the selected chip and false to the others", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      markSelected(list, "uc");
      assert.deepStrictEqual(list.querySelectorAll(".cond").map((chip) => chip.getAttribute("aria-pressed")), ["false", "true"]);
    });

    it("marks the organ button whose id is selected with class on", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markSelected(list, "liver");
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.classList.contains("on")), [false, true, false]);
    });

    it("gives aria-pressed true to the selected organ button and false to the others", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markSelected(list, "liver");
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.getAttribute("aria-pressed")), ["false", "true", "false"]);
    });

    it("takes the mark off the previous selection when a new id is selected", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      markSelected(list, "crohns");
      markSelected(list, "uc");
      assert.deepStrictEqual(list.querySelectorAll(".cond").map((chip) => chip.classList.contains("on")), [false, true]);
    });

    it("marks no button when the id is null", () => {
      const list = document.createElement("ul");
      renderChips(list, CHIPS, SHORT, noop);
      markSelected(list, null);
      assert.deepStrictEqual(list.querySelectorAll(".cond").map((chip) => chip.getAttribute("aria-pressed")), ["false", "false"]);
    });

    it("does not touch a button that is neither .pick nor .cond, even with the same id", () => {
      const list = document.createElement("ul");
      const other = document.createElement("button");
      other.className = "other";
      other.dataset.id = "uc";
      list.append(other);
      markSelected(list, "uc");
      assert.equal(other.classList.contains("on"), false);
      assert.equal(other.getAttribute("aria-pressed"), null);
    });
  });

  describe("markRelated", () => {
    it("adds the class related only to the buttons whose id is in the list", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "stomach"]);
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.classList.contains("related")), [true, false, true]);
    });

    it("adds one IN CONDITION tag to each related button and none to the others", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "stomach"]);
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.querySelector(".pick-tag") !== null), [true, false, true]);
    });

    it("gives the tag the text IN CONDITION", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["liver"]);
      assert.equal(list.querySelector(".pick-tag").textContent, "IN CONDITION");
    });

    it("hides the tag from screen readers", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["liver"]);
      assert.equal(list.querySelector(".pick-tag").getAttribute("aria-hidden"), "true");
    });

    it("does not add a second tag when it is called again with the same ids", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "stomach"]);
      markRelated(list, ["ileum", "stomach"]);
      assert.equal(list.querySelectorAll(".pick-tag").length, 2);
    });

    it("sets aria-description on each related button and no other", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "stomach"]);
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.getAttribute("aria-description")),
        ["Part of the selected condition", null, "Part of the selected condition"]);
    });

    it("sets title on each related button and no other", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "stomach"]);
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.getAttribute("title")),
        ["Part of the selected condition", null, "Part of the selected condition"]);
    });

    it("removes the related class from a button that is no longer related", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum"]);
      markRelated(list, []);
      assert.equal(list.querySelector(".pick").classList.contains("related"), false);
    });

    it("removes the tag from a button that is no longer related", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum"]);
      markRelated(list, []);
      assert.equal(list.querySelector(".pick").querySelector(".pick-tag"), null);
    });

    it("removes aria-description and title from a button that is no longer related", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum"]);
      markRelated(list, []);
      const button = list.querySelector(".pick");
      assert.deepStrictEqual([button.getAttribute("aria-description"), button.getAttribute("title")], [null, null]);
    });

    it("keeps the tag only on the buttons that are still related after a change", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "liver"]);
      markRelated(list, ["liver"]);
      assert.deepStrictEqual(list.querySelectorAll(".pick").map((button) => button.querySelector(".pick-tag") !== null), [false, true, false]);
    });

    it("removes every mark when the ids are null", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      markRelated(list, ["ileum", "liver"]);
      markRelated(list, null);
      assert.equal(list.querySelectorAll(".pick-tag").length, 0);
    });

    it("does not change the array of ids it is given", () => {
      const list = document.createElement("ul");
      renderList(list, ORGANS, noop);
      const ids = ["ileum"];
      markRelated(list, ids);
      assert.deepStrictEqual(ids, ["ileum"]);
    });
  });

  describe("renderRange", () => {
    // The box children are, in order: the label, the slider, the scale, the details (state-now), and a note.
    // The details children are, in order: the summary (strong = step label, span = More/Less) and the step text paragraph.
    const STEPS = [
      { label: "Healthy", text: "The gut lining is intact." },
      { label: "Mild", text: "Some inflammation in the lining." },
      { label: "Severe", text: "Deep ulcers across the lining." },
    ];
    const CONTENT = { notice: { diagram: "Diagram note." } };

    function buildRange(steps, onStep = noop) {
      const box = document.createElement("div");
      renderRange(box, CONTENT, { steps }, { step: 0, onStep });
      return box;
    }

    it("shows the step box closed by default", () => {
      const box = buildRange(STEPS);
      assert.equal(box.querySelector(".state-now").open, false);
    });

    it("shows the box when the condition has steps", () => {
      const box = buildRange(STEPS);
      assert.equal(box.hidden, false);
    });

    it("shows the first step label in the summary at the start", () => {
      const box = buildRange(STEPS);
      assert.equal(box.querySelector(".state-now").children[0].children[0].textContent, "Healthy");
    });

    it("shows More in the summary while the step box is closed", () => {
      const box = buildRange(STEPS);
      assert.equal(box.querySelector(".state-now").children[0].children[1].textContent, "More");
    });

    it("shows the first step text below the summary at the start", () => {
      const box = buildRange(STEPS);
      assert.equal(box.querySelector(".state-now").children[1].textContent, "The gut lining is intact.");
    });

    it("sets aria-valuetext on the slider to the first step label at the start", () => {
      const box = buildRange(STEPS);
      assert.equal(box.children[1].getAttribute("aria-valuetext"), "Healthy");
    });

    it("shows the label of the step the slider moves to", () => {
      const box = buildRange(STEPS);
      const slider = box.children[1];
      slider.value = "2";
      slider.dispatch("input");
      assert.equal(box.querySelector(".state-now").children[0].children[0].textContent, "Severe");
    });

    it("shows the text of the step the slider moves to", () => {
      const box = buildRange(STEPS);
      const slider = box.children[1];
      slider.value = "2";
      slider.dispatch("input");
      assert.equal(box.querySelector(".state-now").children[1].textContent, "Deep ulcers across the lining.");
    });

    it("sets aria-valuetext on the slider to the label of the step it moves to", () => {
      const box = buildRange(STEPS);
      const slider = box.children[1];
      slider.value = "1";
      slider.dispatch("input");
      assert.equal(slider.getAttribute("aria-valuetext"), "Mild");
    });

    it("calls onStep with the index of the step the slider moves to", () => {
      const picked = [];
      const box = buildRange(STEPS, (at) => picked.push(at));
      const slider = box.children[1];
      slider.value = "2";
      slider.dispatch("input");
      assert.deepStrictEqual(picked, [2]);
    });

    it("keeps the same details node when the slider moves", () => {
      const box = buildRange(STEPS);
      const before = box.querySelector(".state-now");
      const slider = box.children[1];
      slider.value = "1";
      slider.dispatch("input");
      assert.equal(box.querySelector(".state-now"), before);
    });

    it("keeps the details open when the slider moves", () => {
      const box = buildRange(STEPS);
      const now = box.querySelector(".state-now");
      now.open = true;
      now.dispatch("toggle");
      const slider = box.children[1];
      slider.value = "1";
      slider.dispatch("input");
      assert.equal(now.open, true);
    });

    it("shows Less in the summary when the details is opened", () => {
      const box = buildRange(STEPS);
      const now = box.querySelector(".state-now");
      now.open = true;
      now.dispatch("toggle");
      assert.equal(now.children[0].children[1].textContent, "Less");
    });

    it("shows More in the summary when the details is closed again", () => {
      const box = buildRange(STEPS);
      const now = box.querySelector(".state-now");
      now.open = true;
      now.dispatch("toggle");
      now.open = false;
      now.dispatch("toggle");
      assert.equal(now.children[0].children[1].textContent, "More");
    });

    it("hides the box for a condition with an empty list of steps", () => {
      const box = buildRange([]);
      assert.equal(box.hidden, true);
    });

    it("hides the box for a condition that has no steps property", () => {
      const box = document.createElement("div");
      renderRange(box, CONTENT, {}, { step: 0, onStep: noop });
      assert.equal(box.hidden, true);
    });

    it("removes the old step box when a condition with no steps is shown after one with steps", () => {
      const box = buildRange(STEPS);
      renderRange(box, CONTENT, { steps: [] }, { step: 0, onStep: noop });
      assert.equal(box.children.length, 0);
    });
  });
});
