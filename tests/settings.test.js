import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sanitize, defaults, createSettings } from "../src/settings.js";

const KEY = "gut-xray/display-v1";

// In-memory stand-in for localStorage. It records every write so that a test can check what was saved.
function fakeStorage(initialText) {
  const data = new Map();
  if (initialText !== undefined) data.set(KEY, initialText);
  const writes = [];
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { writes.push([key, value]); data.set(key, value); },
    writes,
  };
}

const throwingStorage = {
  getItem() { throw new Error("storage blocked"); },
  setItem() { throw new Error("storage full"); },
};

describe("defaults", () => {
  it("returns the default value of every setting", () => {
    assert.deepStrictEqual(defaults(), {
      accessory: true,
      skeleton: true,
      camera: "",
      outline: true,
      labels: true,
      look: "xray",
      brightness: 1,
      real: 0.35,
      size: 1,
      width: 1,
      height: 1,
      shiftX: 0,
      shiftY: 0,
    });
  });

  it("returns a new object each time, so a change to one result does not change the next", () => {
    const first = defaults();
    first.brightness = 2;
    assert.equal(defaults().brightness, 1);
  });
});

describe("sanitize for flags", () => {
  it("keeps a boolean", () => {
    assert.equal(sanitize("labels", false), false);
  });

  it("returns the default for a string", () => {
    assert.equal(sanitize("skeleton", "yes"), true);
  });

  it("returns the default for a number", () => {
    assert.equal(sanitize("accessory", 0), true);
  });
});

describe("sanitize for choices", () => {
  it("keeps a listed option", () => {
    assert.equal(sanitize("look", "solid"), "solid");
  });

  it("returns the default for an option that is not listed", () => {
    assert.equal(sanitize("look", "neon"), "xray");
  });

  it("returns the default for a choice given as a number", () => {
    assert.equal(sanitize("look", 1), "xray");
  });
});

describe("sanitize for numbers", () => {
  it("keeps a number inside the range", () => {
    assert.equal(sanitize("size", 1.2), 1.2);
  });

  it("clamps a number above the maximum", () => {
    assert.equal(sanitize("brightness", 9), 2.2);
  });

  it("clamps a number below the minimum", () => {
    assert.equal(sanitize("brightness", -1), 0.3);
  });

  it("keeps a number exactly at the minimum", () => {
    assert.equal(sanitize("shiftY", -8), -8);
  });

  it("returns the default for a numeric string instead of converting it", () => {
    assert.equal(sanitize("size", "1.2"), 1);
  });

  it("returns the default for NaN", () => {
    assert.equal(sanitize("real", NaN), 0.35);
  });

  // Infinity is not a finite number, so it takes the default and not the nearest limit.
  it("returns the default for Infinity, not the limit", () => {
    assert.equal(sanitize("real", Infinity), 0.35);
  });
});

describe("sanitize for names that are not settings", () => {
  it("returns undefined for a key that is not in the schema", () => {
    assert.equal(sanitize("unknownSetting", 1), undefined);
  });

  it("returns undefined for an inherited name such as toString", () => {
    assert.equal(sanitize("toString", 1), undefined);
  });

  it("returns undefined for an inherited name such as constructor", () => {
    assert.equal(sanitize("constructor", 1), undefined);
  });

  it("returns undefined for __proto__", () => {
    assert.equal(sanitize("__proto__", 1), undefined);
  });
});

describe("createSettings loading", () => {
  it("uses the defaults when there is no storage", () => {
    assert.deepStrictEqual(createSettings(null).state, defaults());
  });

  it("uses the defaults when the saved text is not JSON", () => {
    assert.deepStrictEqual(createSettings(fakeStorage("{not json")).state, defaults());
  });

  it("uses the defaults when the saved value is null", () => {
    assert.deepStrictEqual(createSettings(fakeStorage("null")).state, defaults());
  });

  it("uses the defaults when the saved value is an array", () => {
    assert.deepStrictEqual(createSettings(fakeStorage("[1, 2]")).state, defaults());
  });

  it("replaces a saved value of the wrong type with its default", () => {
    const settings = createSettings(fakeStorage('{"brightness":"big","accessory":"no","look":"neon"}'));
    assert.equal(settings.state.brightness, 1);
    assert.equal(settings.state.accessory, true);
    assert.equal(settings.state.look, "xray");
  });

  it("clamps a saved number to its range", () => {
    const settings = createSettings(fakeStorage('{"size":5,"shiftX":-50}'));
    assert.equal(settings.state.size, 1.4);
    assert.equal(settings.state.shiftX, -6);
  });

  it("keeps valid saved values", () => {
    const settings = createSettings(fakeStorage('{"look":"solid","skeleton":true,"real":0.8}'));
    assert.equal(settings.state.look, "solid");
    assert.equal(settings.state.skeleton, true);
    assert.equal(settings.state.real, 0.8);
  });

  it("ignores saved keys that are not in the schema", () => {
    const settings = createSettings(fakeStorage('{"foo":1,"toString":2,"__proto__":{"x":1}}'));
    assert.deepStrictEqual(Object.keys(settings.state), Object.keys(defaults()));
    assert.equal(Object.hasOwn(settings.state, "foo"), false);
  });

  it("uses the defaults when storage throws on read", () => {
    assert.deepStrictEqual(createSettings(throwingStorage).state, defaults());
  });

  it("loads a saved value and does not write it back on load", () => {
    const storage = fakeStorage('{"look":"solid"}');
    assert.equal(createSettings(storage).state.look, "solid");
    assert.equal(storage.writes.length, 0);
  });
});

describe("createSettings patch", () => {
  it("applies several changes and notifies once", () => {
    const settings = createSettings(null);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.patch({ brightness: 2, look: "solid" });
    assert.equal(settings.state.brightness, 2);
    assert.equal(settings.state.look, "solid");
    assert.equal(calls, 1);
  });

  it("ignores keys that are not in the schema, including inherited names", () => {
    const settings = createSettings(null);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.patch({ toString: 1, constructor: 2, foo: 3 });
    assert.equal(calls, 0);
    assert.equal(Object.hasOwn(settings.state, "toString"), false);
    assert.equal(Object.hasOwn(settings.state, "foo"), false);
  });

  it("clamps a patched number", () => {
    const settings = createSettings(null);
    settings.patch({ brightness: 9 });
    assert.equal(settings.state.brightness, 2.2);
  });

  it("does not notify listeners when the value is the same as the current one", () => {
    const settings = createSettings(null);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.set("labels", true);
    assert.equal(calls, 0);
  });

  it("does not notify listeners when a value is clamped to the value already set", () => {
    const settings = createSettings(null);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.set("brightness", 9);
    settings.set("brightness", 3);
    assert.equal(calls, 1);
    assert.equal(settings.state.brightness, 2.2);
  });

  it("passes the current state object to each listener", () => {
    const settings = createSettings(null);
    const seen = [];
    settings.onChange((state) => seen.push(state));
    settings.onChange((state) => seen.push(state));
    settings.set("real", 0.5);
    assert.equal(seen.length, 2);
    assert.equal(seen[0], settings.state);
    assert.equal(seen[1].real, 0.5);
  });

  it("saves the full state as JSON under the display key", () => {
    const storage = fakeStorage();
    const settings = createSettings(storage);
    settings.set("look", "solid");
    assert.equal(storage.writes.length, 1);
    assert.equal(storage.writes[0][0], KEY);
    assert.deepStrictEqual(JSON.parse(storage.writes[0][1]), settings.state);
  });

  it("saves under the key that the caller gives", () => {
    const storage = fakeStorage();
    const settings = createSettings(storage, "other-key");
    settings.set("look", "solid");
    assert.equal(storage.writes[0][0], "other-key");
  });

  it("does not write to storage when nothing changed", () => {
    const storage = fakeStorage();
    const settings = createSettings(storage);
    settings.set("labels", true);
    assert.equal(storage.writes.length, 0);
  });

  it("applies the change and notifies listeners when storage throws on write", () => {
    const settings = createSettings(throwingStorage);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.set("brightness", 2);
    assert.equal(settings.state.brightness, 2);
    assert.equal(calls, 1);
  });
});

describe("createSettings resetKeys", () => {
  it("resets the given keys to their defaults and leaves the others", () => {
    const settings = createSettings(null);
    settings.patch({ brightness: 2, look: "solid", size: 1.2 });
    settings.resetKeys(["brightness", "look"]);
    assert.equal(settings.state.brightness, 1);
    assert.equal(settings.state.look, "xray");
    assert.equal(settings.state.size, 1.2);
  });

  it("does not throw for keys that are not in the schema", () => {
    const settings = createSettings(null);
    settings.patch({ size: 1.2 });
    assert.doesNotThrow(() => settings.resetKeys(["nope", "toString", "__proto__"]));
    assert.equal(settings.state.size, 1.2);
  });
});

describe("sanitize for text", () => {
  it("keeps a short text", () => {
    assert.equal(sanitize("camera", "abc"), "abc");
  });

  it("keeps a text of exactly 512 characters", () => {
    assert.equal(sanitize("camera", "x".repeat(512)), "x".repeat(512));
  });

  it("returns the default for a text one character over 512", () => {
    assert.equal(sanitize("camera", "x".repeat(513)), "");
  });

  it("returns the default for a number", () => {
    assert.equal(sanitize("camera", 5), "");
  });

  it("returns the default for null", () => {
    assert.equal(sanitize("camera", null), "");
  });

  it("returns the default for an array that holds a string", () => {
    assert.equal(sanitize("camera", ["abc"]), "");
  });
});

describe("camera setting", () => {
  it("has an empty string as its default", () => {
    assert.equal(defaults().camera, "");
  });

  it("keeps a saved camera id", () => {
    const settings = createSettings(fakeStorage('{"camera":"abc123"}'));
    assert.equal(settings.state.camera, "abc123");
  });

  it("replaces a saved camera id that is too long with the default", () => {
    const settings = createSettings(fakeStorage(JSON.stringify({ camera: "x".repeat(513) })));
    assert.equal(settings.state.camera, "");
  });

  it("replaces a saved camera id of the wrong type with the default", () => {
    const settings = createSettings(fakeStorage('{"camera":7}'));
    assert.equal(settings.state.camera, "");
  });

  it("saves a changed camera id to storage", () => {
    const storage = fakeStorage();
    const settings = createSettings(storage);
    settings.set("camera", "abc123");
    assert.equal(JSON.parse(storage.writes[0][1]).camera, "abc123");
  });

  it("notifies listeners once when the camera id changes", () => {
    const settings = createSettings(null);
    let calls = 0;
    settings.onChange(() => { calls++; });
    settings.set("camera", "abc123");
    assert.equal(calls, 1);
    assert.equal(settings.state.camera, "abc123");
  });

  it("keeps the camera id when other settings are reset", () => {
    const settings = createSettings(null);
    settings.patch({ camera: "abc123", look: "solid" });
    settings.resetKeys(["look"]);
    assert.equal(settings.state.camera, "abc123");
    assert.equal(settings.state.look, "xray");
  });

  it("resets the camera id to the default when it is named in resetKeys", () => {
    const settings = createSettings(null);
    settings.patch({ camera: "abc123" });
    settings.resetKeys(["camera"]);
    assert.equal(settings.state.camera, "");
  });
});
