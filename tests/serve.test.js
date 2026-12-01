import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRequest } from "../serve.mjs";

// The same root that serve.mjs uses: the project folder, without a trailing separator.
const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

describe("resolveRequest maps allowed paths to files", () => {
  it("maps / to index.html", () => {
    assert.equal(resolveRequest(ROOT, "/"), resolve(ROOT, "index.html"));
  });

  it("maps a page in a folder to its file", () => {
    assert.equal(resolveRequest(ROOT, "/src/config.js"), resolve(ROOT, "src", "config.js"));
  });

  it("ignores the query string", () => {
    assert.equal(resolveRequest(ROOT, "/src/config.js?v=2"), resolve(ROOT, "src", "config.js"));
  });

  it("allows the .mjs module type", () => {
    assert.equal(resolveRequest(ROOT, "/vendor/mediapipe/vision_bundle.mjs"), resolve(ROOT, "vendor", "mediapipe", "vision_bundle.mjs"));
  });

  it("allows the .wasm type used by the vendored MediaPipe files", () => {
    assert.equal(resolveRequest(ROOT, "/vendor/mediapipe/wasm/vision_wasm_internal.wasm"), resolve(ROOT, "vendor", "mediapipe", "wasm", "vision_wasm_internal.wasm"));
  });

  it("allows the .task type used by the pose model", () => {
    assert.equal(resolveRequest(ROOT, "/vendor/mediapipe/pose_landmarker_lite.task"), resolve(ROOT, "vendor", "mediapipe", "pose_landmarker_lite.task"));
  });

  it("allows the .bin type used by the mesh data", () => {
    assert.equal(resolveRequest(ROOT, "/data/meshes.bin"), resolve(ROOT, "data", "meshes.bin"));
  });

  it("allows the .json, .css and .html types", () => {
    assert.equal(resolveRequest(ROOT, "/content/gut.json"), resolve(ROOT, "content", "gut.json"));
    assert.equal(resolveRequest(ROOT, "/styles.css"), resolve(ROOT, "styles.css"));
    assert.equal(resolveRequest(ROOT, "/index.html"), resolve(ROOT, "index.html"));
  });

  it("matches the extension without regard to case", () => {
    assert.equal(resolveRequest(ROOT, "/INDEX.HTML"), resolve(ROOT, "INDEX.HTML"));
  });

  // The URL parser removes the leading "..", so this request asks for /x.js inside the project.
  it("normalises a leading .. in the URL to a path inside the project", () => {
    assert.equal(resolveRequest(ROOT, "/../x.js"), resolve(ROOT, "x.js"));
  });
});

describe("resolveRequest refuses other file types", () => {
  it("gives null for a markdown file", () => {
    assert.equal(resolveRequest(ROOT, "/tasks/todo.md"), null);
  });

  it("gives null for a Python script", () => {
    assert.equal(resolveRequest(ROOT, "/tools/build_meshes.py"), null);
  });
});

describe("resolveRequest refuses paths outside the project", () => {
  it("gives null for an encoded slash that climbs out of the folder", () => {
    assert.equal(resolveRequest(ROOT, "/..%2F..%2Fsecret.js"), null);
  });

  // This works on Windows, where a backslash is a path separator. On a system where it is not, the
  // request would stay inside the folder as a file name.
  it("gives null for an encoded backslash that climbs out of the folder", () => {
    assert.equal(resolveRequest(ROOT, "/..%5C..%5Csecret.js"), null);
  });

  // The root is ".../gut-explorer". A sibling folder ".../gut-explorer-evil" shares its start, so only the
  // separator after the root stops this request.
  it("gives null for a sibling folder whose name starts with the project folder name", () => {
    assert.equal(resolveRequest(ROOT, "/..%2Fgut-explorer-evil%2Fsecret.js"), null);
  });
});

describe("resolveRequest refuses hidden files and folders", () => {
  it("gives null for a file in a hidden folder", () => {
    assert.equal(resolveRequest(ROOT, "/.secret/key.json"), null);
  });

  it("gives null for a hidden file with an allowed extension", () => {
    assert.equal(resolveRequest(ROOT, "/src/.hidden.js"), null);
  });
});

describe("resolveRequest refuses malformed requests", () => {
  it("gives null for a malformed percent escape", () => {
    assert.equal(resolveRequest(ROOT, "/%zz.js"), null);
  });

  it("gives null for a null byte in the path", () => {
    assert.equal(resolveRequest(ROOT, "/index.html%00.js"), null);
  });
});
