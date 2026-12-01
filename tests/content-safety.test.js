import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// These checks protect the rule that the app never diagnoses. They read the real content file on purpose.
// A failure here means the content changed in a way that needs a clinician's review, not a code fix.
const content = JSON.parse(readFileSync(new URL("../content/gut.json", import.meta.url), "utf8"));

const HUB = "https://vancehealthhub.co.uk/";
const EN_DASH = String.fromCharCode(0x2013);
const EM_DASH = String.fromCharCode(0x2014);

// Every string in a value, with the path to it, so that a failure names the field.
function stringsWithPaths(value, path = "content") {
  if (typeof value === "string") return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((item, index) => stringsWithPaths(item, `${path}[${index}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) => stringsWithPaths(item, `${path}.${key}`));
  }
  return [];
}

const owners = [...content.organs, ...content.conditions];

describe("content safety: conditions", () => {
  // Seven conditions are reviewed as a set. Adding or removing one must change this test on purpose.
  it("has exactly 7 conditions, so that adding or removing one is a deliberate review change", () => {
    assert.equal(content.conditions.length, 7);
  });

  // Every condition links to the Health Hub, so a reader who wants advice goes to the reviewed page and not to another site.
  it("gives every condition a hub link on vancehealthhub.co.uk", () => {
    const offSite = content.conditions
      .filter((condition) => !(typeof condition.hubUrl === "string" && condition.hubUrl.startsWith(HUB)))
      .map((condition) => condition.id);
    assert.deepStrictEqual(offSite, []);
  });

  // Every condition needs a source, so that each claim can be checked against a published page.
  it("gives every condition at least one source", () => {
    const withoutSource = content.conditions
      .filter((condition) => !Array.isArray(condition.sources) || condition.sources.length === 0)
      .map((condition) => condition.id);
    assert.deepStrictEqual(withoutSource, []);
  });

  // A "when to get help" line tells the reader what to do about danger signs. Without one, a reader gets no safety advice.
  it("gives every condition at least one urgent line, so the reader always sees when to get help", () => {
    const withoutUrgent = content.conditions
      .filter((condition) => !Array.isArray(condition.urgent) || condition.urgent.length === 0)
      .map((condition) => condition.id);
    assert.deepStrictEqual(withoutUrgent, []);
  });

  // A changing picture must start from the healthy state. Otherwise the first picture a reader sees shows disease.
  it("starts every condition that has steps with a healthy step that has no levels", () => {
    const unhealthyStart = content.conditions
      .filter((condition) => condition.steps && condition.steps.length > 0)
      .filter((condition) => Object.keys(condition.steps[0].levels || {}).length > 0)
      .map((condition) => condition.id);
    assert.deepStrictEqual(unhealthyStart, []);
  });
});

describe("content safety: organs and sources", () => {
  // Organ text is general information. It needs a source for the same reason as the conditions.
  it("gives every organ at least one source", () => {
    const withoutSource = content.organs
      .filter((organ) => !Array.isArray(organ.sources) || organ.sources.length === 0)
      .map((organ) => organ.id);
    assert.deepStrictEqual(withoutSource, []);
  });

  // A source key with no https address would give the reader a link that is not safe, or no link at all.
  it("resolves every source key used by an organ or a condition to an https address", () => {
    const unresolved = owners.flatMap((owner) => (owner.sources || [])
      .filter((key) => !(Object.hasOwn(content.sources, key) && content.sources[key].url.startsWith("https://")))
      .map((key) => `${owner.id}:${key}`));
    assert.deepStrictEqual(unresolved, []);
  });
});

describe("content safety: wording and status", () => {
  // The VANCE style does not permit long dashes. The check covers every string in the file, not only the fields
  // that validateContent reads, so that a dash in a review note is also found.
  it("contains no long dash (en or em) in any text in the file", () => {
    const dashed = stringsWithPaths(content)
      .filter(([, text]) => text.includes(EN_DASH) || text.includes(EM_DASH))
      .map(([path]) => path);
    assert.deepStrictEqual(dashed, []);
  });

  // Negative control for the dash check above: a dash in a test value must be found, or the check cannot fail.
  it("finds a long dash when one is present, so that the check above can fail", () => {
    const dashed = stringsWithPaths({ text: `a${EM_DASH}b`, other: "plain" })
      .filter(([, text]) => text.includes(EN_DASH) || text.includes(EM_DASH))
      .map(([path]) => path);
    assert.deepStrictEqual(dashed, ["content.text"]);
  });

  // The file is a draft until a clinician has reviewed it. Changing this field must be a deliberate step.
  it("marks the content as DRAFT, so that nobody ships it unreviewed without changing this field", () => {
    assert.match(content.reviewStatus, /^DRAFT/);
  });

  // The notice texts are shown to every reader. A missing one would leave a reader without the disclaimer.
  it("has a non-empty text for every notice, so no disclaimer is missing from the page", () => {
    const keys = ["short", "help", "symptoms", "diagram", "hidden", "model"];
    const empty = keys.filter((key) => typeof content.notice[key] !== "string" || content.notice[key].trim() === "");
    assert.deepStrictEqual(empty, []);
  });

  // The short notice is the disclaimer. It must say that the picture cannot diagnose.
  it("says in the short notice that the picture cannot diagnose", () => {
    assert.ok(content.notice.short.includes("cannot diagnose"), `short notice was: ${content.notice.short}`);
  });

  // A phone shows the compact line instead of the full help text, so it must still give both numbers.
  // The About tab shows the full help text, so that one must give both numbers too.
  it("gives the emergency number 999 and NHS 111 in the compact phone notice and in the full help text", () => {
    for (const key of ["compact", "help"]) {
      const text = content.notice[key];
      assert.equal(typeof text, "string", `notice.${key} is missing`);
      assert.match(text, /\b999\b/, `notice.${key} has no 999: ${text}`);
      assert.match(text, /\bNHS 111\b/, `notice.${key} has no NHS 111: ${text}`);
    }
  });

  // The compact line is on screen with the short disclaimer; it must stay short enough for one or two phone lines.
  it("keeps the compact phone notice under 90 characters", () => {
    assert.ok(content.notice.compact.length < 90, `compact notice has ${content.notice.compact.length} characters`);
  });
});
