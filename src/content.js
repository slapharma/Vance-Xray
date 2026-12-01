// Rules for the content file (content/gut.json). Pure functions, no DOM and no three.js.
import { meshesForPart } from "./config.js";

const PATTERNS = ["patchy", "continuous", "pouches", "growth", "hidden", "umbrella"];
const LONG_DASH = /[–—]/;

function eachText(content, visit) {
  for (const key of Object.keys(content.notice || {})) visit(`notice.${key}`, content.notice[key]);
  for (const organ of content.organs || []) {
    visit(`organ ${organ.id} name`, organ.name);
    visit(`organ ${organ.id} text`, organ.text);
  }
  for (const condition of content.conditions || []) {
    const at = `condition ${condition.id}`;
    visit(`${at} name`, condition.name);
    visit(`${at} where`, condition.where);
    visit(`${at} change`, condition.change);
    (condition.symptoms || []).forEach((text, i) => visit(`${at} symptom ${i + 1}`, text));
    (condition.urgent || []).forEach((text, i) => visit(`${at} urgent ${i + 1}`, text));
    (condition.steps || []).forEach((step, i) => {
      visit(`${at} step ${i + 1} label`, step.label);
      visit(`${at} step ${i + 1} text`, step.text);
    });
  }
}

// Returns a list of problems as text. An empty list means that the content is valid.
// meshNames: the mesh names that exist in data/meta.json.
export function validateContent(content, meshNames) {
  const problems = [];
  const known = new Set(meshNames);
  const sources = (content && content.sources) || {};
  if (!content || !Array.isArray(content.organs) || !Array.isArray(content.conditions)) return ["The content has no organs or no conditions list."];
  // The page shows each of these notices. A missing one must stop the page, not leave an empty line.
  // "compact" is the short safety line on a phone (with "short"); the About tab shows "short" and "help" in full.
  const notices = ["short", "help", "compact", "model", "symptoms", "diagram", "caption"];
  if (content.conditions.some((condition) => condition.pattern === "hidden")) notices.push("hidden");
  for (const key of notices) {
    if (!content.notice || typeof content.notice[key] !== "string" || !content.notice[key].trim()) problems.push(`notice.${key} is missing.`);
  }
  if (typeof content.reviewStatus !== "string" || !content.reviewStatus.trim()) problems.push("reviewStatus is missing.");

  const checkParts = (owner, parts) => {
    for (const part of parts) {
      for (const mesh of meshesForPart(part)) if (!known.has(mesh)) problems.push(`${owner}: part "${part}" needs mesh "${mesh}", which does not exist.`);
    }
  };
  const checkSources = (owner, list) => {
    if (!Array.isArray(list) || list.length === 0) { problems.push(`${owner}: no source.`); return; }
    for (const key of list) {
      const source = Object.hasOwn(sources, key) ? sources[key] : null;
      if (!source) problems.push(`${owner}: source "${key}" is not in the sources list.`);
      else if (typeof source.url !== "string" || !source.url.startsWith("https://")) problems.push(`${owner}: source "${key}" has no https address.`);
      else if (typeof source.name !== "string" || !source.name.trim()) problems.push(`${owner}: source "${key}" has no name.`);
    }
  };

  const ids = new Set();
  for (const organ of content.organs) {
    const owner = `organ ${organ.id}`;
    if (!organ.id || ids.has(organ.id)) problems.push(`${owner}: the id is missing or used twice.`);
    ids.add(organ.id);
    if (!Array.isArray(organ.parts) || organ.parts.length === 0) problems.push(`${owner}: no parts.`);
    else checkParts(owner, organ.parts);
    checkSources(owner, organ.sources);
  }

  const conditionIds = new Set(content.conditions.map((condition) => condition.id));
  for (const condition of content.conditions) {
    const owner = `condition ${condition.id}`;
    if (!condition.id || ids.has(condition.id)) problems.push(`${owner}: the id is missing or used twice.`);
    ids.add(condition.id);
    if (!PATTERNS.includes(condition.pattern)) problems.push(`${owner}: unknown pattern "${condition.pattern}".`);
    if (typeof condition.hubUrl !== "string" || !condition.hubUrl.startsWith("https://vancehealthhub.co.uk/")) problems.push(`${owner}: the hub link is not a vancehealthhub.co.uk address.`);
    if (!Array.isArray(condition.symptoms) || condition.symptoms.length === 0) problems.push(`${owner}: no symptoms.`);
    if (!Array.isArray(condition.urgent) || condition.urgent.length === 0) problems.push(`${owner}: no "when to get help" text.`);
    checkSources(owner, condition.sources);
    checkParts(owner, condition.highlight || []);
    for (const linked of condition.linked || []) if (!conditionIds.has(linked)) problems.push(`${owner}: linked condition "${linked}" does not exist.`);
    const steps = condition.steps || [];
    if (["patchy", "continuous", "pouches", "growth"].includes(condition.pattern) && steps.length < 2) problems.push(`${owner}: a picture that changes needs 2 or more steps.`);
    steps.forEach((step, index) => {
      const levels = step.levels || {};
      checkParts(`${owner} step ${index + 1}`, Object.keys(levels));
      for (const part of Object.keys(levels)) {
        if (typeof levels[part] !== "number" || !(levels[part] >= 0 && levels[part] <= 1)) problems.push(`${owner} step ${index + 1}: level of "${part}" is not from 0 to 1.`);
      }
    });
    if (steps.length && Object.keys(steps[0].levels || {}).length) problems.push(`${owner}: the first step must be the healthy state, with no levels.`);
    // A slider must change the picture, and a condition with no visible change must not have a slider.
    if (["hidden", "umbrella"].includes(condition.pattern) && steps.length) problems.push(`${owner}: pattern "${condition.pattern}" must have no steps.`);
    const some = (test) => steps.some(test);
    if (["patchy", "continuous"].includes(condition.pattern) && steps.length && !some((step) => Object.values(step.levels || {}).some((level) => level > 0))) problems.push(`${owner}: no step has a level above 0, so the slider does nothing.`);
    if (condition.pattern === "pouches" && steps.length && !some((step) => step.pouches > 0)) problems.push(`${owner}: no step has pouches, so the slider does nothing.`);
    if (condition.pattern === "growth" && steps.length && !some((step) => step.growth > 0)) problems.push(`${owner}: no step has a growth, so the slider does nothing.`);
    steps.forEach((step, index) => {
      if ((step.inflamed || 0) > (step.pouches || 0)) problems.push(`${owner} step ${index + 1}: more inflamed pouches than pouches.`);
    });
  }

  eachText(content, (where, text) => {
    if (typeof text !== "string" || !text.trim()) problems.push(`${where}: the text is empty.`);
    else if (LONG_DASH.test(text)) problems.push(`${where}: the text has a long dash, which the VANCE style does not permit.`);
  });
  return problems;
}

// What the 3D picture must show for a condition at one step of its slider.
// Returns mesh names, not part names:
//   levels:    { meshName: 0..1 }  how inflamed each mesh is
//   focus:     mesh names that the condition is about (they stay bright; other meshes are dimmed)
//   pattern, pouches, inflamedPouches, growth
export function conditionPicture(condition, stepIndex) {
  const steps = condition.steps || [];
  const step = steps.length ? steps[Math.min(steps.length - 1, Math.max(0, Math.round(stepIndex) || 0))] : null;
  const levels = {};
  const focus = new Set();
  const addParts = (parts) => { for (const part of parts) for (const mesh of meshesForPart(part)) focus.add(mesh); };
  for (const any of steps) addParts(Object.keys(any.levels || {}));
  addParts(condition.highlight || []);
  if (step) {
    for (const part of Object.keys(step.levels || {})) {
      for (const mesh of meshesForPart(part)) levels[mesh] = Math.min(1, Math.max(0, step.levels[part]));
    }
  }
  if (condition.pattern === "pouches" || condition.pattern === "growth") { focus.add("sigmoid"); focus.add("descending"); }
  return {
    pattern: condition.pattern,
    levels,
    focus: [...focus],
    pouches: step && Number.isFinite(step.pouches) ? Math.max(0, Math.floor(step.pouches)) : 0,
    inflamedPouches: step && Number.isFinite(step.inflamed) ? Math.max(0, Math.floor(step.inflamed)) : 0,
    growth: step && Number.isFinite(step.growth) ? Math.min(1, Math.max(0, step.growth)) : 0,
  };
}

export function organPicture(organ) {
  const focus = [];
  for (const part of organ.parts || []) for (const mesh of meshesForPart(part)) focus.push(mesh);
  return { pattern: "none", levels: {}, focus, pouches: 0, inflamedPouches: 0, growth: 0 };
}

export const EMPTY_PICTURE = Object.freeze({ pattern: "none", levels: {}, focus: [], pouches: 0, inflamedPouches: 0, growth: 0 });

// A condition and an organ can be selected together. The picture is the condition's picture, and the organ stays in
// focus too, so the user sees the organ inside the condition. Either one can be null.
export function combinePictures(conditionPic, organPic) {
  if (!conditionPic) return organPic || EMPTY_PICTURE;
  if (!organPic) return conditionPic;
  return { ...conditionPic, focus: [...new Set([...conditionPic.focus, ...organPic.focus])] };
}

// The ids of the organs that a condition involves: the organs that have a mesh in the condition's picture.
export function organsInCondition(organs, condition) {
  if (!condition) return [];
  const focus = new Set(conditionPicture(condition, 0).focus);
  return (organs || []).filter((organ) => (organ.parts || []).some((part) => meshesForPart(part).some((mesh) => focus.has(mesh)))).map((organ) => organ.id);
}
