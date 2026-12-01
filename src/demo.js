// Simulated pose tracker results for the demo (?demo in the address). Pure math.
// The demo makes a person from the model's own joint positions, so the correct fit is known exactly.
import { POSE } from "./config.js";
import { applySimilarity2D, turnedXY } from "./geometry.js";

// The placement that demoPose uses at a given time. Tests compare the follower's result with it.
export function demoPlacement(seconds, width, height) {
  const scale = (height * 0.42) / 50;                      // pixels for one cm: the trunk is about 42% of the height
  const roll = 0.05 * Math.sin(seconds * 0.6);
  return {
    a: scale * Math.cos(roll), b: scale * Math.sin(roll),
    tx: width * (0.5 + 0.05 * Math.sin(seconds * 0.4)), ty: height * 0.5,
    yaw: 0.3 * Math.sin(seconds * 0.5),
  };
}

// How far each arm is lifted away from the body (radians), at the shoulder and at the elbow.
export function demoArmAngles(seconds) {
  return { shoulder: 0.45 + 0.35 * Math.sin(seconds * 0.9), elbow: 0.5 + 0.4 * Math.sin(seconds * 1.3 + 1) };
}

// Rotates the point about the centre by the angle, in the picture plane of the model (x, y).
function swing(point, centre, angle) {
  const dx = point[0] - centre[0], dy = point[1] - centre[1];
  return [centre[0] + dx * Math.cos(angle) - dy * Math.sin(angle), centre[1] + dx * Math.sin(angle) + dy * Math.cos(angle), point[2]];
}

// Returns { landmarks, world } in the shapes that trackers.js returns.
export function demoPose(seconds, anchors, width, height) {
  const place = demoPlacement(seconds, width, height);
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const put = (index, anchor, turned = true) => {
    const [mx, my] = turned ? turnedXY(anchor, place.yaw) : [anchor[0], anchor[1]];
    const [px, py] = applySimilarity2D(place, mx, my);
    landmarks[index] = { x: px / width, y: 1 - py / height, z: 0, visibility: 1 };
    // World points: metres, x to the right of the picture, z away from the camera.
    world[index] = {
      x: (anchor[0] * Math.cos(place.yaw) + anchor[2] * Math.sin(place.yaw)) / 100,
      y: -anchor[1] / 100,
      z: (anchor[0] * Math.sin(place.yaw) - anchor[2] * Math.cos(place.yaw)) / 100,
      visibility: 1,
    };
  };
  put(POSE.shoulderL, anchors.shoulderL);
  put(POSE.shoulderR, anchors.shoulderR);
  put(POSE.hipL, anchors.hipL);
  put(POSE.hipR, anchors.hipR);
  // Legs: knees and ankles at their model places (a person who stands straight). At this scale they are
  // below the picture, so the follower leaves the legs at rest, as with a real person at a desk.
  for (const name of ["kneeL", "kneeR", "ankleL", "ankleR"]) if (anchors[name]) put(POSE[name], anchors[name]);
  const half = 2.5;
  put(POSE.mouthL, [anchors.mouth[0] + half, anchors.mouth[1], anchors.mouth[2]]);
  put(POSE.mouthR, [anchors.mouth[0] - half, anchors.mouth[1], anchors.mouth[2]]);

  // Arms: each arm swings out from the body. A positive angle lifts the left arm; the right arm is the mirror image.
  if (anchors.elbowL && anchors.wristL && anchors.elbowR && anchors.wristR) {
    const angles = demoArmAngles(seconds);
    for (const [side, sign] of [["L", 1], ["R", -1]]) {
      const shoulder = turnedXY(anchors["shoulder" + side], place.yaw).concat(0);
      const offset = [shoulder[0] - anchors["shoulder" + side][0], shoulder[1] - anchors["shoulder" + side][1]];
      // The arm joints start at their model places, moved to the turned shoulder.
      const move = (anchor) => [anchor[0] + offset[0], anchor[1] + offset[1], anchor[2]];
      const elbow = swing(move(anchors["elbow" + side]), shoulder, sign * angles.shoulder);
      const wrist = swing(swing(move(anchors["wrist" + side]), shoulder, sign * angles.shoulder), elbow, sign * angles.elbow);
      put(POSE["elbow" + side], elbow, false);
      put(POSE["wrist" + side], wrist, false);
    }
  }
  return { landmarks, world };
}
