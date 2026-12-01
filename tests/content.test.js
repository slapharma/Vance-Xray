import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateContent, conditionPicture, organPicture, combinePictures, organsInCondition } from "../src/content.js";

const meta = JSON.parse(readFileSync(new URL("../data/meta.json", import.meta.url), "utf8"));
const realContent = JSON.parse(readFileSync(new URL("../content/gut.json", import.meta.url), "utf8"));
const realMeshNames = meta.meshes.map((entry) => entry.name);

// Long dashes, built from code points so that no dash character appears in this source.
const EN_DASH = String.fromCharCode(0x2013);
const EM_DASH = String.fromCharCode(0x2014);

// A small content object that passes every rule. Each validation test copies it and breaks one thing.
const BASE = {
  reviewStatus: "DRAFT. Test fixture.",
  notice: { short: "Short notice.", help: "Help notice.", compact: "Compact notice.", model: "Model notice.", symptoms: "Symptoms notice.", diagram: "Diagram notice.", caption: "Caption notice." },
  sources: { A: { name: "Source A", url: "https://example.org/a" } },
  organs: [
    { id: "mouth", name: "Mouth", parts: ["mouth"], text: "Teeth chew food.", sources: ["A"] },
  ],
  conditions: [
    {
      id: "c1",
      name: "Condition one",
      hubUrl: "https://vancehealthhub.co.uk/c1/",
      pattern: "patchy",
      where: "Where it is.",
      change: "How it changes.",
      symptoms: ["Pain"],
      urgent: ["See a GP."],
      sources: ["A"],
      steps: [
        { label: "Healthy", text: "Smooth lining.", levels: {} },
        { label: "Patches", text: "Patches form.", levels: { ileum: 0.4 } },
      ],
    },
  ],
};

const MESH_NAMES = ["tongue", "jaw", "teeth", "teethLower", "sphincter", "ileum", "caecum", "sigmoid", "descending", "rectum"];

// Copies the base content, lets the test break one thing, and returns the problems list.
function problemsAfter(change) {
  const content = structuredClone(BASE);
  change(content);
  return validateContent(content, MESH_NAMES);
}

describe("validateContent on the real content", () => {
  it("returns no problems for content/gut.json with the meshes in data/meta.json", () => {
    assert.deepStrictEqual(validateContent(realContent, realMeshNames), []);
  });
});

describe("validateContent accepts valid content", () => {
  it("returns no problems for the base content", () => {
    assert.deepStrictEqual(problemsAfter(() => {}), []);
  });

  it("accepts a condition with the hidden pattern and no steps", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "hidden";
      c.conditions[0].steps = [];
      c.notice.hidden = "Hidden notice.";
    }), []);
  });

  it("reports a missing hidden notice when a condition has the hidden pattern", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "hidden";
      c.conditions[0].steps = [];
    }), ["notice.hidden is missing."]);
  });

  it("reports a hidden pattern that has steps, because its picture does not change", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "hidden";
      c.notice.hidden = "Hidden notice.";
    }), ['condition c1: pattern "hidden" must have no steps.']);
  });

  it("reports a source with no name, because its link would be empty", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.sources.A.name = " "; }), [
      'organ mouth: source "A" has no name.',
      'condition c1: source "A" has no name.',
    ]);
  });

  it("reports a missing review status", () => {
    assert.deepStrictEqual(problemsAfter((c) => { delete c.reviewStatus; }), ["reviewStatus is missing."]);
  });

  it("reports a pouches pattern whose steps have no pouches, and more inflamed pouches than pouches", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "pouches";
      c.conditions[0].steps = [{ label: "A", text: "A.", levels: {} }, { label: "B", text: "B.", levels: {}, inflamed: 2 }];
    }), [
      "condition c1: no step has pouches, so the slider does nothing.",
      "condition c1 step 2: more inflamed pouches than pouches.",
    ]);
  });

  it("reports a growth pattern whose steps have no growth", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "growth";
      c.conditions[0].steps = [{ label: "A", text: "A.", levels: {} }, { label: "B", text: "B.", levels: {} }];
    }), ["condition c1: no step has a growth, so the slider does nothing."]);
  });

  it("accepts a level of exactly 0 and exactly 1", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].steps[1].levels = { ileum: 0, sphincter: 1 };
    }), []);
  });

  it("returns one problem for content with no organs or conditions list", () => {
    assert.deepStrictEqual(validateContent({ notice: BASE.notice }, MESH_NAMES), [
      "The content has no organs or no conditions list.",
    ]);
  });
});

describe("validateContent rules for organs", () => {
  it("reports a part whose mesh is not in the mesh list", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].parts = ["nosuch"]; }), [
      'organ mouth: part "nosuch" needs mesh "nosuch", which does not exist.',
    ]);
  });

  it("reports an organ with no parts", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].parts = []; }), [
      "organ mouth: no parts.",
    ]);
  });

  it("reports an organ whose source key is not in the sources list", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].sources = ["Z"]; }), [
      'organ mouth: source "Z" is not in the sources list.',
    ]);
  });

  it("reports an organ with no sources", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].sources = []; }), [
      "organ mouth: no source.",
    ]);
  });

  it("reports a source that is not an https address", () => {
    // The organ and the condition both cite source A, so both report it.
    assert.deepStrictEqual(problemsAfter((c) => { c.sources.A.url = "http://example.org/a"; }), [
      'organ mouth: source "A" has no https address.',
      'condition c1: source "A" has no https address.',
    ]);
  });

  it("reports an organ text that is only spaces", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].text = "   "; }), [
      "organ mouth text: the text is empty.",
    ]);
  });

  it("reports an organ text that contains an em dash", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs[0].text = "Teeth" + EM_DASH + "chew food."; }), [
      "organ mouth text: the text has a long dash, which the VANCE style does not permit.",
    ]);
  });

  it("reports an id that is used by two organs", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.organs.push({ ...c.organs[0] }); }), [
      "organ mouth: the id is missing or used twice.",
    ]);
  });
});

describe("validateContent rules for conditions", () => {
  it("reports a hub link on another domain", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].hubUrl = "https://example.org/c1/"; }), [
      "condition c1: the hub link is not a vancehealthhub.co.uk address.",
    ]);
  });

  it("reports a hub link whose host only starts with the hub name", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].hubUrl = "https://vancehealthhub.co.uk.example.org/c1/"; }), [
      "condition c1: the hub link is not a vancehealthhub.co.uk address.",
    ]);
  });

  it("reports a condition whose source key is not in the sources list", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].sources = ["Missing"]; }), [
      'condition c1: source "Missing" is not in the sources list.',
    ]);
  });

  it("reports a condition with an unknown pattern", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].pattern = "wobbly"; }), [
      'condition c1: unknown pattern "wobbly".',
    ]);
  });

  it("reports a condition with no symptoms", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].symptoms = []; }), [
      "condition c1: no symptoms.",
    ]);
  });

  it("reports a condition with no when-to-get-help text", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].urgent = []; }), [
      'condition c1: no "when to get help" text.',
    ]);
  });

  it("reports a linked condition that does not exist", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].linked = ["ghost"]; }), [
      'condition c1: linked condition "ghost" does not exist.',
    ]);
  });

  it("reports an id that is used by a condition and an organ", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].id = "mouth"; }), [
      "condition mouth: the id is missing or used twice.",
    ]);
  });

  it("reports a condition with a changing pattern and only one step", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps = [c.conditions[0].steps[0]]; }), [
      "condition c1: a picture that changes needs 2 or more steps.",
      "condition c1: no step has a level above 0, so the slider does nothing.",
    ]);
  });

  it("reports the pouches pattern with no steps", () => {
    assert.deepStrictEqual(problemsAfter((c) => {
      c.conditions[0].pattern = "pouches";
      c.conditions[0].steps = [];
    }), [
      "condition c1: a picture that changes needs 2 or more steps.",
    ]);
  });

  it("reports a step level for a mesh that does not exist", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[1].levels = { nosuch: 0.5 }; }), [
      'condition c1 step 2: part "nosuch" needs mesh "nosuch", which does not exist.',
    ]);
  });

  it("reports a step level above 1", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[1].levels = { ileum: 1.5 }; }), [
      'condition c1 step 2: level of "ileum" is not from 0 to 1.',
    ]);
  });

  it("reports a step level below 0", () => {
    // Only step 2 of the fixture has a level, so a negative level there also leaves the slider with no effect.
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[1].levels = { ileum: -0.1 }; }), [
      'condition c1 step 2: level of "ileum" is not from 0 to 1.',
      "condition c1: no step has a level above 0, so the slider does nothing.",
    ]);
  });

  it("reports a step level that is not a number", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[1].levels = { ileum: "0.5" }; }), [
      'condition c1 step 2: level of "ileum" is not from 0 to 1.',
    ]);
  });

  it("reports a first step that already has levels", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[0].levels = { ileum: 0.2 }; }), [
      "condition c1: the first step must be the healthy state, with no levels.",
    ]);
  });

  it("reports a step label that contains an en dash", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.conditions[0].steps[1].label = "Patches" + EN_DASH + "small"; }), [
      "condition c1 step 2 label: the text has a long dash, which the VANCE style does not permit.",
    ]);
  });
});

describe("validateContent rules for notices", () => {
  it("reports each notice text that is missing", () => {
    assert.deepStrictEqual(problemsAfter((c) => { delete c.notice; }), [
      "notice.short is missing.",
      "notice.help is missing.",
      "notice.compact is missing.",
      "notice.model is missing.",
      "notice.symptoms is missing.",
      "notice.diagram is missing.",
      "notice.caption is missing.",
    ]);
  });

  it("reports a notice text that is empty", () => {
    assert.deepStrictEqual(problemsAfter((c) => { c.notice.help = ""; }), [
      "notice.help is missing.",
      "notice.help: the text is empty.",
    ]);
  });
});

// A condition with three steps. Step 1 is healthy, step 2 uses the mouth part, step 3 uses the anus part.
const PICTURE = {
  pattern: "patchy",
  highlight: ["rectum"],
  steps: [
    { label: "Healthy", levels: {} },
    { label: "Middle", levels: { mouth: 0.4, ileum: 0.7 } },
    { label: "Late", levels: { anus: 1, caecum: 0.2 } },
  ],
};

describe("conditionPicture step index", () => {
  it("returns the levels of the step at the index, by mesh name", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, 1).levels, { tongue: 0.4, jaw: 0.4, teeth: 0.4, teethLower: 0.4, ileum: 0.7 });
  });

  it("returns the pattern of the condition", () => {
    assert.equal(conditionPicture(PICTURE, 1).pattern, "patchy");
  });

  it("uses the last step for an index past the end", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, 99).levels, { sphincter: 1, caecum: 0.2 });
  });

  it("uses the first step for a negative index", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, -3).levels, {});
  });

  it("rounds an index of 1.6 up to the next step", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, 1.6).levels, { sphincter: 1, caecum: 0.2 });
  });

  it("rounds an index of 1.4 down to the same step", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, 1.4).levels, { tongue: 0.4, jaw: 0.4, teeth: 0.4, teethLower: 0.4, ileum: 0.7 });
  });

  it("uses the first step for a NaN index", () => {
    assert.deepStrictEqual(conditionPicture(PICTURE, NaN).levels, {});
  });
});

describe("conditionPicture levels and focus", () => {
  it("maps the anus part to the sphincter mesh", () => {
    assert.equal(conditionPicture(PICTURE, 2).levels.sphincter, 1);
  });

  it("does not keep a part name as a mesh name", () => {
    assert.equal(conditionPicture(PICTURE, 2).levels.anus, undefined);
  });

  it("clamps a level above 1 to 1", () => {
    const condition = { pattern: "patchy", steps: [{ levels: {} }, { levels: { ileum: 1.7 } }] };
    assert.deepStrictEqual(conditionPicture(condition, 1).levels, { ileum: 1 });
  });

  it("lists in focus every mesh of every step and the highlight", () => {
    const focus = [...conditionPicture(PICTURE, 0).focus].sort();
    assert.deepStrictEqual(focus, ["caecum", "ileum", "jaw", "rectum", "sphincter", "teeth", "teethLower", "tongue"]);
  });

  it("gives the same focus whichever step is shown", () => {
    assert.deepStrictEqual(
      [...conditionPicture(PICTURE, 0).focus].sort(),
      [...conditionPicture(PICTURE, 2).focus].sort(),
    );
  });

  it("adds the sigmoid and descending colon to the focus of a pouches condition", () => {
    const focus = [...conditionPicture({ pattern: "pouches", steps: [] }, 0).focus].sort();
    assert.deepStrictEqual(focus, ["descending", "sigmoid"]);
  });

  it("adds the sigmoid and descending colon to the focus of a growth condition", () => {
    const focus = [...conditionPicture({ pattern: "growth", steps: [] }, 0).focus].sort();
    assert.deepStrictEqual(focus, ["descending", "sigmoid"]);
  });
});

describe("conditionPicture pouches, inflamed pouches and growth", () => {
  it("takes the pouch and inflamed counts from the step and rounds them down", () => {
    const condition = { pattern: "pouches", steps: [{ levels: {} }, { levels: {}, pouches: 12.7, inflamed: 2.9 }] };
    const picture = conditionPicture(condition, 1);
    assert.equal(picture.pouches, 12);
    assert.equal(picture.inflamedPouches, 2);
  });

  it("gives zero pouches for a negative count", () => {
    const condition = { pattern: "pouches", steps: [{ levels: {} }, { levels: {}, pouches: -3 }] };
    assert.equal(conditionPicture(condition, 1).pouches, 0);
  });

  it("takes the growth amount from the step", () => {
    const condition = { pattern: "growth", steps: [{ levels: {} }, { levels: {}, growth: 0.65 }] };
    assert.equal(conditionPicture(condition, 1).growth, 0.65);
  });

  it("clamps the growth amount to 1", () => {
    const condition = { pattern: "growth", steps: [{ levels: {} }, { levels: {}, growth: 1.7 }] };
    assert.equal(conditionPicture(condition, 1).growth, 1);
  });

  it("gives zero counts when the step has no count fields", () => {
    const picture = conditionPicture(PICTURE, 1);
    assert.equal(picture.pouches, 0);
    assert.equal(picture.inflamedPouches, 0);
    assert.equal(picture.growth, 0);
  });
});

describe("conditionPicture for a condition with no steps", () => {
  it("gives no levels and only the highlight in focus", () => {
    const picture = conditionPicture({ pattern: "hidden", highlight: ["caecum"], steps: [] }, 0);
    assert.deepStrictEqual(picture, {
      pattern: "hidden",
      levels: {},
      focus: ["caecum"],
      pouches: 0,
      inflamedPouches: 0,
      growth: 0,
    });
  });

  it("does not throw when the condition has no steps list", () => {
    assert.deepStrictEqual(conditionPicture({ pattern: "hidden" }, 0).levels, {});
  });
});

describe("organPicture", () => {
  it("lists the meshes of the mouth and anus parts in focus, with no levels", () => {
    assert.deepStrictEqual(organPicture({ parts: ["mouth", "anus"] }), {
      pattern: "none",
      levels: {},
      focus: ["tongue", "jaw", "teeth", "teethLower", "sphincter"],
      pouches: 0,
      inflamedPouches: 0,
      growth: 0,
    });
  });

  it("gives an empty focus for an organ with no parts", () => {
    assert.deepStrictEqual(organPicture({}).focus, []);
  });
});

// Two pictures for one selection (a condition and an organ). Each one can be null.
const CONDITION_PIC = { pattern: "patchy", levels: { ileum: 0.4 }, focus: ["ileum"], pouches: 3, inflamedPouches: 1, growth: 0.5 };
const ORGAN_PIC = { pattern: "none", levels: {}, focus: ["caecum", "rectum"], pouches: 0, inflamedPouches: 0, growth: 0 };
const EMPTY = { pattern: "none", levels: {}, focus: [], pouches: 0, inflamedPouches: 0, growth: 0 };

describe("combinePictures with a missing picture", () => {
  it("returns the organ picture when the condition picture is null", () => {
    assert.equal(combinePictures(null, ORGAN_PIC), ORGAN_PIC);
  });

  it("returns the organ picture when the condition picture is undefined", () => {
    assert.equal(combinePictures(undefined, ORGAN_PIC), ORGAN_PIC);
  });

  it("returns the condition picture when the organ picture is null", () => {
    assert.equal(combinePictures(CONDITION_PIC, null), CONDITION_PIC);
  });

  it("returns an empty picture when both are null", () => {
    assert.deepStrictEqual(combinePictures(null, null), EMPTY);
  });
});

describe("combinePictures focus and other fields", () => {
  it("gives the union of both focus lists with no duplicate, the condition's meshes first", () => {
    const condition = { ...CONDITION_PIC, focus: ["ileum", "caecum"] };
    assert.deepStrictEqual(combinePictures(condition, ORGAN_PIC).focus, ["ileum", "caecum", "rectum"]);
  });

  it("keeps the focus of the condition when the organ adds no meshes", () => {
    const organ = { ...ORGAN_PIC, focus: [] };
    assert.deepStrictEqual(combinePictures(CONDITION_PIC, organ).focus, ["ileum"]);
  });

  it("takes the pattern, levels, pouches, inflamed pouches and growth from the condition picture", () => {
    const combined = combinePictures(CONDITION_PIC, ORGAN_PIC);
    assert.equal(combined.pattern, "patchy");
    assert.deepStrictEqual(combined.levels, { ileum: 0.4 });
    assert.equal(combined.pouches, 3);
    assert.equal(combined.inflamedPouches, 1);
    assert.equal(combined.growth, 0.5);
  });

  it("does not change either picture it is given", () => {
    const conditionBefore = structuredClone(CONDITION_PIC);
    const organBefore = structuredClone(ORGAN_PIC);
    combinePictures(CONDITION_PIC, ORGAN_PIC);
    assert.deepStrictEqual(CONDITION_PIC, conditionBefore);
    assert.deepStrictEqual(ORGAN_PIC, organBefore);
  });
});

// The real content: the condition "crohns" in content/gut.json.
const CROHNS = realContent.conditions.find((condition) => condition.id === "crohns");

describe("organsInCondition on the real content", () => {
  it("returns the organs of crohns: ileum, caecum, colon and rectum, in the order of the organ list", () => {
    assert.deepStrictEqual(organsInCondition(realContent.organs, CROHNS), ["ileum", "caecum", "colon", "rectum"]);
  });

  it("returns the caecum and the colon for the hidden condition microscopic, from its highlight", () => {
    const microscopic = realContent.conditions.find((condition) => condition.id === "microscopic");
    assert.deepStrictEqual(organsInCondition(realContent.organs, microscopic), ["caecum", "colon"]);
  });
});

describe("organsInCondition rules", () => {
  it("returns an empty list when the condition is null", () => {
    assert.deepStrictEqual(organsInCondition(realContent.organs, null), []);
  });

  it("returns an empty list when the organ list is missing", () => {
    assert.deepStrictEqual(organsInCondition(undefined, CROHNS), []);
  });

  it("returns an empty list when the organ list is empty", () => {
    assert.deepStrictEqual(organsInCondition([], CROHNS), []);
  });

  it("includes an organ when only one of its parts is in the picture", () => {
    const organs = [{ id: "colon", parts: ["ascending", "transverse", "descending", "sigmoid"] }];
    const condition = { pattern: "hidden", highlight: ["sigmoid"], steps: [] };
    assert.deepStrictEqual(organsInCondition(organs, condition), ["colon"]);
  });

  it("leaves out an organ whose parts have no mesh in the picture", () => {
    const organs = [{ id: "stomach", parts: ["stomach"] }, { id: "rectum", parts: ["rectum"] }];
    const condition = { pattern: "hidden", highlight: ["rectum"], steps: [] };
    assert.deepStrictEqual(organsInCondition(organs, condition), ["rectum"]);
  });

  it("counts the colon for a pouches condition with no steps, through its sigmoid and descending meshes", () => {
    const organs = [{ id: "colon", parts: ["ascending", "transverse", "descending", "sigmoid"] }];
    const condition = { pattern: "pouches", steps: [] };
    assert.deepStrictEqual(organsInCondition(organs, condition), ["colon"]);
  });
});
