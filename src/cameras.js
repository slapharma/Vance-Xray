// Choice of camera. Pure functions, no browser calls, so that tests can run them.

// devices: the list from navigator.mediaDevices.enumerateDevices().
// Returns [{ id, label }] for the cameras only. The browser gives no label before the user allowed a camera,
// so a camera with no label is named "Camera 1", "Camera 2" and so on.
export function videoInputs(devices) {
  const out = [];
  for (const device of Array.isArray(devices) ? devices : []) {
    if (!device || device.kind !== "videoinput" || typeof device.deviceId !== "string" || !device.deviceId) continue;
    if (out.some((entry) => entry.id === device.deviceId)) continue;
    const label = typeof device.label === "string" ? device.label.trim() : "";
    out.push({ id: device.deviceId, label: label || `Camera ${out.length + 1}` });
  }
  return out;
}

// The saved choice is used only when that camera is still in the list. Otherwise: no choice (the default camera).
export function chosenCamera(savedId, list) {
  return typeof savedId === "string" && savedId && list.some((entry) => entry.id === savedId) ? savedId : "";
}

// The constraints for getUserMedia. With no choice, the camera that faces the user.
export function cameraConstraints(deviceId) {
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  return { video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: "user", ...size }, audio: false };
}

// An error that means: this camera does not exist any more (unplugged or changed). The saved choice can be forgotten.
// A busy camera (NotReadableError) is not this: it comes back when the other program closes it.
export function cameraForgotten(error) {
  return Boolean(error) && (error.name === "OverconstrainedError" || error.name === "NotFoundError");
}

// An error that means: this camera cannot be used, but another one can (it was unplugged, or it is busy).
export function cameraGone(error) {
  return Boolean(error) && (error.name === "OverconstrainedError" || error.name === "NotFoundError" || error.name === "NotReadableError");
}
