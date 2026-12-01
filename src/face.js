// The mouth. The pose tracker gives only the corners of the mouth, so it cannot tell how far the mouth is open.
// The MediaPipe face tracker gives that as a "jawOpen" value. It runs on a small crop of the camera picture
// around the face, because a person who stands back has a small face in the full picture.
// No file comes from an external server: the face model is in the vendor folder.
import { FACE_MODEL, VISION_BUNDLE, VISION_WASM } from "./config.js";

export const FACE_SIZE = 256;           // pixels. The crop is drawn to a canvas of this size.
const MIN_CROP = 112;                   // pixels of the camera picture
const CROP_PER_SHOULDER = 0.95;         // the crop side, as a part of the shoulder width in the picture
const JAW_DEAD_ZONE = 0.04;             // a "jawOpen" below this is noise from a closed mouth
const JAW_FULL = 0.5;                   // a "jawOpen" of this is a wide open mouth

export async function loadFaceTracker() {
  const vision = await import(/* @vite-ignore */ VISION_BUNDLE);
  const files = await vision.FilesetResolver.forVisionTasks(VISION_WASM);
  const create = (delegate) => vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
  });
  try { return await create("GPU"); } catch { return create("CPU"); }
}

// The square of the camera picture that holds the face: { x, y, size } in pixels, or null when the pose gives no
// usable nose or shoulders. landmarks: the pose points (x and y from 0 to 1). width, height: the camera picture in pixels.
export function faceCrop(landmarks, width, height) {
  const nose = landmarks && landmarks[0], left = landmarks && landmarks[11], right = landmarks && landmarks[12];
  const ok = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  if (!ok(nose) || !ok(left) || !ok(right) || !(width > 0) || !(height > 0)) return null;
  if (nose.visibility !== undefined && !(nose.visibility >= 0.5)) return null;
  const shoulders = Math.hypot((left.x - right.x) * width, (left.y - right.y) * height);
  const size = Math.min(Math.max(shoulders * CROP_PER_SHOULDER, MIN_CROP), width, height);
  if (!(size > 0)) return null;
  // Centred on the nose, and moved inside the picture.
  const x = Math.min(Math.max(nose.x * width - size / 2, 0), width - size);
  const y = Math.min(Math.max(nose.y * height - size / 2, 0), height - size);
  return { x, y, size };
}

// "jawOpen" (0 to 1) -> how far the model's jaw opens (0 to 1).
export function jawFromScore(score) {
  if (!Number.isFinite(score)) return 0;
  return Math.min(1, Math.max(0, (score - JAW_DEAD_ZONE) / (JAW_FULL - JAW_DEAD_ZONE)));
}

// Face tracker result -> the jaw value 0 to 1, or null when no face is found.
export function readJaw(result) {
  const shapes = result && result.faceBlendshapes && result.faceBlendshapes[0];
  const category = shapes && shapes.categories && shapes.categories.find((entry) => entry.categoryName === "jawOpen");
  return category && Number.isFinite(category.score) ? jawFromScore(category.score) : null;
}
