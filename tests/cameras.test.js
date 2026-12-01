import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { videoInputs, chosenCamera, cameraConstraints, cameraGone, cameraForgotten } from "../src/cameras.js";

const cam = (deviceId, label) => ({ kind: "videoinput", deviceId, label });
const mic = (deviceId, label) => ({ kind: "audioinput", deviceId, label });

describe("videoInputs", () => {
  it("returns the id and label of each camera", () => {
    const list = videoInputs([cam("a", "Front camera")]);
    assert.deepStrictEqual(list, [{ id: "a", label: "Front camera" }]);
  });

  it("drops microphones and speakers", () => {
    const list = videoInputs([mic("m", "Mic"), { kind: "audiooutput", deviceId: "s", label: "Speakers" }]);
    assert.deepStrictEqual(list, []);
  });

  it("keeps only the cameras from a mixed list, in their order", () => {
    const list = videoInputs([mic("m", "Mic"), cam("b", "Second"), cam("a", "First")]);
    assert.deepStrictEqual(list, [{ id: "b", label: "Second" }, { id: "a", label: "First" }]);
  });

  it("keeps the first of two entries with the same id and drops the later one", () => {
    const list = videoInputs([cam("a", "First"), cam("a", "Second")]);
    assert.deepStrictEqual(list, [{ id: "a", label: "First" }]);
  });

  it("drops a camera whose id is an empty string", () => {
    assert.deepStrictEqual(videoInputs([cam("", "No id")]), []);
  });

  it("drops a camera whose id is not a string", () => {
    assert.deepStrictEqual(videoInputs([cam(5, "Number id")]), []);
  });

  it("drops null and undefined entries in the list", () => {
    assert.deepStrictEqual(videoInputs([null, undefined, cam("a", "Front")]), [{ id: "a", label: "Front" }]);
  });

  it("names a camera with no label \"Camera 1\"", () => {
    assert.deepStrictEqual(videoInputs([cam("a", undefined)]), [{ id: "a", label: "Camera 1" }]);
  });

  it("names a camera with an empty label \"Camera 1\"", () => {
    assert.deepStrictEqual(videoInputs([cam("a", "")]), [{ id: "a", label: "Camera 1" }]);
  });

  it("names a camera with a label of only spaces \"Camera 1\"", () => {
    assert.deepStrictEqual(videoInputs([cam("a", "   ")]), [{ id: "a", label: "Camera 1" }]);
  });

  it("names a camera with a label that is not a string \"Camera 1\"", () => {
    assert.deepStrictEqual(videoInputs([cam("a", 42)]), [{ id: "a", label: "Camera 1" }]);
  });

  it("trims spaces around a label", () => {
    assert.deepStrictEqual(videoInputs([cam("a", "  Front  ")]), [{ id: "a", label: "Front" }]);
  });

  it("numbers unlabelled cameras by their place in the output, not in the input", () => {
    // The microphone and the duplicate are dropped, so the unlabelled camera is still "Camera 2" in the output.
    const list = videoInputs([cam("a", "Front"), mic("m", "Mic"), cam("a", "Again"), cam("b", "")]);
    assert.deepStrictEqual(list, [{ id: "a", label: "Front" }, { id: "b", label: "Camera 2" }]);
  });

  it("keeps a label with emoji and accents as it is", () => {
    assert.deepStrictEqual(videoInputs([cam("a", "Kamera Lübeck 📷")]), [{ id: "a", label: "Kamera Lübeck 📷" }]);
  });

  it("keeps a very long label whole", () => {
    const long = "x".repeat(1000);
    assert.deepStrictEqual(videoInputs([cam("a", long)]), [{ id: "a", label: long }]);
  });

  it("returns an empty list for an empty input list", () => {
    assert.deepStrictEqual(videoInputs([]), []);
  });

  it("returns an empty list for null", () => {
    assert.deepStrictEqual(videoInputs(null), []);
  });

  it("returns an empty list for undefined", () => {
    assert.deepStrictEqual(videoInputs(undefined), []);
  });

  it("returns an empty list when the input is an object and not an array", () => {
    assert.deepStrictEqual(videoInputs(cam("a", "Front")), []);
  });

  it("does not change the device objects it is given", () => {
    const devices = [cam("a", "  Front  "), cam("b", "")];
    const before = JSON.stringify(devices);
    videoInputs(devices);
    assert.equal(JSON.stringify(devices), before);
  });
});

describe("chosenCamera", () => {
  const list = [{ id: "a", label: "Front" }, { id: "b", label: "Back" }];

  it("returns the saved id when that camera is in the list", () => {
    assert.equal(chosenCamera("b", list), "b");
  });

  it("returns an empty string when the saved id is not in the list", () => {
    assert.equal(chosenCamera("gone", list), "");
  });

  it("returns an empty string when the saved id differs only in case", () => {
    assert.equal(chosenCamera("A", list), "");
  });

  it("returns an empty string when the saved id is an empty string", () => {
    assert.equal(chosenCamera("", list), "");
  });

  it("returns an empty string when the saved id is null", () => {
    assert.equal(chosenCamera(null, list), "");
  });

  it("returns an empty string when the saved id is undefined", () => {
    assert.equal(chosenCamera(undefined, list), "");
  });

  it("returns an empty string when the saved id is a number", () => {
    assert.equal(chosenCamera(0, [{ id: "0", label: "Zero" }]), "");
  });

  it("returns an empty string when the list is empty", () => {
    assert.equal(chosenCamera("a", []), "");
  });
});

describe("cameraConstraints", () => {
  it("asks for the user-facing camera when there is no chosen camera", () => {
    assert.deepStrictEqual(cameraConstraints(""), {
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  });

  it("asks for the exact device id when a camera is chosen", () => {
    assert.deepStrictEqual(cameraConstraints("abc"), {
      video: { deviceId: { exact: "abc" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  });

  it("does not ask for a facing mode when a camera is chosen", () => {
    assert.equal("facingMode" in cameraConstraints("abc").video, false);
  });

  it("treats a null device id as no choice", () => {
    assert.equal(cameraConstraints(null).video.facingMode, "user");
  });

  it("never asks for audio", () => {
    assert.equal(cameraConstraints("abc").audio, false);
    assert.equal(cameraConstraints("").audio, false);
  });

  it("returns new objects on each call, so a change to one does not change the next", () => {
    const first = cameraConstraints("");
    first.video.width.ideal = 1;
    assert.equal(cameraConstraints("").video.width.ideal, 1280);
  });
});

describe("cameraGone", () => {
  it("is true for an OverconstrainedError", () => {
    assert.equal(cameraGone({ name: "OverconstrainedError" }), true);
  });

  it("is true for a NotFoundError", () => {
    assert.equal(cameraGone({ name: "NotFoundError" }), true);
  });

  it("is true for a NotReadableError", () => {
    assert.equal(cameraGone({ name: "NotReadableError" }), true);
  });

  it("is false for a NotAllowedError, because the user must allow the camera and another one will not help", () => {
    assert.equal(cameraGone({ name: "NotAllowedError" }), false);
  });

  it("is false for an AbortError", () => {
    assert.equal(cameraGone({ name: "AbortError" }), false);
  });

  it("is false for a plain Error", () => {
    assert.equal(cameraGone(new Error("boom")), false);
  });

  it("is false when the name is only in the message", () => {
    assert.equal(cameraGone(new Error("NotFoundError")), false);
  });

  it("is false for null", () => {
    assert.equal(cameraGone(null), false);
  });

  it("is false for undefined", () => {
    assert.equal(cameraGone(undefined), false);
  });

  it("is false for a string that names an error", () => {
    assert.equal(cameraGone("NotFoundError"), false);
  });
});

describe("cameraForgotten", () => {
  it("is true only for a camera that does not exist any more", () => {
    assert.equal(cameraForgotten({ name: "OverconstrainedError" }), true);
    assert.equal(cameraForgotten({ name: "NotFoundError" }), true);
  });
  it("is false for a busy camera, a refused permission and other errors", () => {
    for (const error of [{ name: "NotReadableError" }, { name: "NotAllowedError" }, { name: "AbortError" }, new Error("x"), null, undefined, "NotFoundError"]) {
      assert.equal(cameraForgotten(error), false);
    }
  });
});
