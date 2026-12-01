// Display settings: one schema, validation, and storage. No DOM code here.
// The app stores display settings only. It stores nothing about the user's health.

const flag = (fallback) => ({ kind: "flag", fallback });
const number = (min, max, step, fallback) => ({ kind: "number", min, max, step, fallback });
const choice = (options, fallback) => ({ kind: "choice", options, fallback });
// A short text, for example the id of the camera that the user chose. It is not about the user's health.
const text = (maxLength, fallback) => ({ kind: "text", maxLength, fallback });

export const SCHEMA = {
  accessory: flag(true),
  skeleton: flag(true),
  camera: text(512, ""),
  outline: flag(true),
  labels: flag(true),
  look: choice(["xray", "solid"], "xray"),
  brightness: number(0.3, 2.2, 0.01, 1),
  real: number(0, 1, 0.01, 0.35),
  size: number(0.7, 1.4, 0.005, 1),
  width: number(0.8, 1.25, 0.005, 1),
  height: number(0.8, 1.25, 0.005, 1),
  shiftX: number(-6, 6, 0.1, 0),
  shiftY: number(-8, 8, 0.1, 0),
};

export const FIT_KEYS = ["size", "width", "height", "shiftX", "shiftY"];

// Returns a valid value for the key. A value of the wrong type becomes the default value.
export function sanitize(key, value) {
  if (!Object.hasOwn(SCHEMA, key)) return undefined;
  const rule = SCHEMA[key];
  if (rule.kind === "flag") return typeof value === "boolean" ? value : rule.fallback;
  if (rule.kind === "choice") return rule.options.includes(value) ? value : rule.fallback;
  if (rule.kind === "text") return typeof value === "string" && value.length <= rule.maxLength ? value : rule.fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) return rule.fallback;
  return Math.min(rule.max, Math.max(rule.min, value));
}

export function defaults() {
  const out = {};
  for (const key of Object.keys(SCHEMA)) out[key] = SCHEMA[key].fallback;
  return out;
}

// "storage" is an object with getItem and setItem (for example localStorage), or null.
export function createSettings(storage, storageKey = "gut-xray/display-v1") {
  const state = defaults();
  const listeners = [];

  try {
    const saved = JSON.parse((storage && storage.getItem(storageKey)) || "{}");
    if (saved && typeof saved === "object") {
      for (const key of Object.keys(SCHEMA)) if (Object.hasOwn(saved, key)) state[key] = sanitize(key, saved[key]);
    }
  } catch {
    // Unreadable saved data: continue with the defaults.
  }

  function patch(changes) {
    let changed = false;
    for (const key of Object.keys(changes)) {
      if (!Object.hasOwn(SCHEMA, key)) continue;
      const next = sanitize(key, changes[key]);
      if (next !== state[key]) { state[key] = next; changed = true; }
    }
    if (!changed) return;
    try { if (storage) storage.setItem(storageKey, JSON.stringify(state)); } catch { /* storage full or blocked */ }
    for (const listener of listeners) listener(state);
  }

  return {
    state,
    patch,
    set: (key, value) => patch({ [key]: value }),
    resetKeys: (keys) => patch(Object.fromEntries(
      keys.filter((key) => Object.hasOwn(SCHEMA, key)).map((key) => [key, SCHEMA[key].fallback]))),
    onChange: (listener) => { listeners.push(listener); },
  };
}
