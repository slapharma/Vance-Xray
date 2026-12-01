// Fixed values: the mesh table, colours and tracker constants.

// Each entry draws one mesh from data/meshes.bin.
// group: "tract" (always shown), "accessory", "skeleton", "outline" or "veil" (settings switch these).
// gain lowers the glow of meshes that have many surfaces one behind the other.
// head: the mesh tilts with the tracked head in Mirror mode (about the top of the spine).
// jaw: the mesh also opens with the jaw (about the jaw joint). The jaw, the lower teeth and the tongue have it.
export const MESHES = [
  { id: "veil", mesh: "skin", group: "veil", look: "veil", glow: 0x05090d, lit: 0x05090d, order: -10, gain: 1 },
  { id: "outline", mesh: "skin", group: "outline", look: "glow", glow: 0x4da6a6, lit: 0x4da6a6, order: 1, gain: 0.5 },
  ...["armUpperL", "armLowerL", "armHandL", "armUpperR", "armLowerR", "armHandR"].flatMap((piece) => [
    { id: piece + "Veil", mesh: piece, arm: piece, group: "veil", look: "veil", glow: 0x05090d, lit: 0x05090d, order: -10, gain: 1 },
    { id: piece, mesh: piece, arm: piece, group: "outline", look: "glow", glow: 0x4da6a6, lit: 0x4da6a6, order: 1, gain: 0.5 },
  ]),
  { id: "ribs", mesh: "ribs", group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 },
  { id: "spine", mesh: "spine", group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 },
  { id: "pelvis", mesh: "pelvis", group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 },
  { id: "girdle", mesh: "girdle", group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 },
  { id: "skull", mesh: "skull", group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3, head: true },
  // Limb bones. "arm" names the limb piece (see LIMBS) whose fit moves the mesh.
  ...["armUpperL", "armLowerL", "armUpperR", "armLowerR", "legUpperL", "legLowerL", "legUpperR", "legLowerR"].map((piece) => (
    { id: "bone" + piece[0].toUpperCase() + piece.slice(1), mesh: "bone" + piece[0].toUpperCase() + piece.slice(1), arm: piece,
      group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 })),
  // The hand bones are their own piece: they follow the tracked hand points, not the forearm.
  ...["L", "R"].map((side) => (
    { id: "boneHand" + side, mesh: "boneHand" + side, arm: "armHand" + side,
      group: "skeleton", glow: 0xc9dbe6, lit: 0xe8dfc8, order: 2, gain: 0.3 })),
  { id: "jaw", mesh: "jaw", group: "tract", glow: 0xd6efff, lit: 0xe8dfc8, order: 3, gain: 0.5, head: true, jaw: true },
  { id: "teeth", mesh: "teeth", group: "tract", glow: 0xffffff, lit: 0xf4f1e6, order: 4, gain: 0.7, head: true },
  { id: "teethLower", mesh: "teethLower", group: "tract", glow: 0xffffff, lit: 0xf4f1e6, order: 4, gain: 0.7, head: true, jaw: true },
  { id: "tongue", mesh: "tongue", group: "tract", glow: 0xff9fb4, lit: 0xd9788c, order: 4, gain: 0.8, head: true, jaw: true },
  { id: "glands", mesh: "glands", group: "tract", glow: 0xffd28a, lit: 0xd9a868, order: 4, gain: 0.9, head: true },
  { id: "liver", mesh: "liver", group: "accessory", glow: 0xc7775a, lit: 0x8f4a3a, order: 5, gain: 0.45 },
  { id: "gallbladder", mesh: "gallbladder", group: "accessory", glow: 0x8fe08a, lit: 0x5f9f58, order: 7, gain: 1 },
  { id: "pancreas", mesh: "pancreas", group: "accessory", glow: 0xffd28a, lit: 0xd9a868, order: 7, gain: 0.9 },
  { id: "oesophagus", mesh: "oesophagus", group: "tract", glow: 0xffb3a1, lit: 0xd98a78, order: 6, gain: 0.9 },
  { id: "stomach", mesh: "stomach", group: "tract", glow: 0xffa48f, lit: 0xd9806c, order: 6, gain: 0.7 },
  { id: "duodenum", mesh: "duodenum", group: "tract", glow: 0xffc08f, lit: 0xd99a6c, order: 8, gain: 0.8 },
  { id: "jejunum", mesh: "jejunum", group: "tract", glow: 0xffb48a, lit: 0xd99068, order: 8, gain: 0.4 },
  { id: "ileum", mesh: "ileum", group: "tract", glow: 0xffa890, lit: 0xd9856e, order: 8, gain: 0.4 },
  { id: "caecum", mesh: "caecum", group: "tract", glow: 0xe8a0ff, lit: 0xb478c8, order: 9, gain: 0.8 },
  { id: "appendix", mesh: "appendix", group: "tract", glow: 0xe8a0ff, lit: 0xb478c8, order: 9, gain: 1 },
  { id: "ascending", mesh: "ascending", group: "tract", glow: 0xd9a0ff, lit: 0xa878c8, order: 9, gain: 0.7 },
  { id: "transverse", mesh: "transverse", group: "tract", glow: 0xd9a0ff, lit: 0xa878c8, order: 9, gain: 0.7 },
  { id: "descending", mesh: "descending", group: "tract", glow: 0xd9a0ff, lit: 0xa878c8, order: 9, gain: 0.7 },
  { id: "sigmoid", mesh: "sigmoid", group: "tract", glow: 0xd9a0ff, lit: 0xa878c8, order: 9, gain: 0.7 },
  { id: "rectum", mesh: "rectum", group: "tract", glow: 0xc9a0ff, lit: 0x9878c8, order: 9, gain: 0.8 },
  { id: "sphincter", mesh: "sphincter", group: "tract", glow: 0xc9a0ff, lit: 0x9878c8, order: 9, gain: 1 },
];

// A "part" is a name that the content file uses. Most parts are one mesh.
export const PART_MESHES = {
  mouth: ["tongue", "jaw", "teeth", "teethLower"],
  anus: ["sphincter"],
};
export const meshesForPart = (part) => PART_MESHES[part] || [part];

// The label of a part ends at the label point of this mesh (or of this named point).
export const PART_LABEL_POINT = { mouth: "tongue", anus: "anus" };

// Short names for the condition chips (known abbreviations). The full name stays in the card, the tooltip and for screen readers.
export const CONDITION_SHORT = {
  crohns: "Crohn's", uc: "UC", ibd: "IBD", diverticular: "Diverticular", microscopic: "Microscopic colitis", ibs: "IBS", cancer: "Bowel cancer",
};
// Own entries only: an id such as "constructor" must not find a property of Object.prototype.
export const shortName = (condition) => {
  if (!condition) return "";
  return Object.hasOwn(CONDITION_SHORT, condition.id) ? CONDITION_SHORT[condition.id] : condition.name;
};

export const INFLAMED_COLOR = 0xff3b30;
export const GROWTH_COLOR = 0xb0305f;
export const POUCH_COLOR = 0xd9a0ff;
export const VEIL_CSS = "#05090d";

// Pose tracker landmark numbers (MediaPipe Pose). "Left" and "right" are the person's own left and right.
export const POSE = {
  nose: 0, mouthL: 9, mouthR: 10, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16, hipL: 23, hipR: 24,
  kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28, earL: 7, earR: 8,
  pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20,
};

// The limb pieces. Each piece (the skin and the bones) follows two tracked joints in Mirror mode.
// The upper piece goes from "root" to "mid", the lower piece from "mid" to "end" (and on, to the hand or the foot).
// The anchor names are the model positions in data/meta.json.
export const LIMBS = [
  { side: "L", root: POSE.shoulderL, mid: POSE.elbowL, end: POSE.wristL, rootAnchor: "shoulderL", midAnchor: "elbowL", endAnchor: "wristL", upper: "armUpperL", lower: "armLowerL",
    hand: "armHandL", handPoints: [POSE.pinkyL, POSE.indexL], knuckleAnchor: "knuckleL" },
  { side: "R", root: POSE.shoulderR, mid: POSE.elbowR, end: POSE.wristR, rootAnchor: "shoulderR", midAnchor: "elbowR", endAnchor: "wristR", upper: "armUpperR", lower: "armLowerR",
    hand: "armHandR", handPoints: [POSE.pinkyR, POSE.indexR], knuckleAnchor: "knuckleR" },
  { side: "L", root: POSE.hipL, mid: POSE.kneeL, end: POSE.ankleL, rootAnchor: "hipL", midAnchor: "kneeL", endAnchor: "ankleL", upper: "legUpperL", lower: "legLowerL" },
  { side: "R", root: POSE.hipR, mid: POSE.kneeR, end: POSE.ankleR, rootAnchor: "hipR", midAnchor: "kneeR", endAnchor: "ankleR", upper: "legUpperR", lower: "legLowerR" },
];
// An arm also has a hand piece (hand, handPoints, knuckleAnchor): it goes from the wrist to the middle of the knuckles of the
// index finger and the little finger, and it follows those two tracked points, so it has its own size and direction.
export const ARM_PIECES = LIMBS.flatMap((limb) => [limb.upper, limb.lower, ...(limb.hand ? [limb.hand] : [])]);

// A hand piece is not drawn smaller or larger than this part of the forearm piece. The tracker's hand points are less exact than
// the elbow and the wrist; a hand that is close to the camera is larger than the arm, but not many times.
export const HAND_SCALE_LIMITS = [0.7, 2.2];

// A hip landmark is used only when the tracker is at least this sure that it can see the hip.
export const HIP_VISIBILITY = 0.3;

export const FACE_MODEL = new URL("../vendor/mediapipe/face_landmarker.task", import.meta.url).href;
export const POSE_MODEL = new URL("../vendor/mediapipe/pose_landmarker_lite.task", import.meta.url).href;
export const VISION_BUNDLE = new URL("../vendor/mediapipe/vision_bundle.mjs", import.meta.url).href;
export const VISION_WASM = new URL("../vendor/mediapipe/wasm", import.meta.url).href;
