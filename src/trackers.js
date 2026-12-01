// Loads the MediaPipe pose tracker from the vendor folder and converts its result to a plain object.
// No file comes from an external server.
import { POSE_MODEL, VISION_BUNDLE, VISION_WASM } from "./config.js";

export async function loadPoseTracker() {
  const vision = await import(/* @vite-ignore */ VISION_BUNDLE);
  const files = await vision.FilesetResolver.forVisionTasks(VISION_WASM);
  const create = (delegate) => vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: POSE_MODEL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });
  try { return await create("GPU"); } catch { return create("CPU"); }
}

// Pose tracker result -> { landmarks, world }, or null when there is no person.
export function readPose(result) {
  const landmarks = result && result.landmarks && result.landmarks[0];
  if (!landmarks || landmarks.length < 33) return null;
  const world = result.worldLandmarks && result.worldLandmarks[0];
  return { landmarks, world: world && world.length >= 33 ? world : null };
}
