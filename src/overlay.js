// The heads-up canvas above the 3D picture: organ labels and, in the demo, the tracker points.
import { chooseSide, stackColumn } from "./labels.js";
import { meshesForPart, PART_LABEL_POINT, POSE } from "./config.js";

const LABEL_GAP = 20;
const LABEL_MARGIN = 26;
const LABEL_FONT = '600 13px Inter, system-ui, sans-serif';
const LABEL_COLOR = "#e8fbfb";

export function createOverlay(hudCanvas, organs, labelPoints) {
  const hud = hudCanvas.getContext("2d");
  const memory = new Map();          // organ id -> { side, y, seen }
  let width = 2, height = 2, frame = 0;

  function resize(w, h) {
    width = Math.max(2, Math.round(w)); height = Math.max(2, Math.round(h));
    hudCanvas.width = width; hudCanvas.height = height;
  }

  // The organs to label: those that have a mesh in focus, or all organs when nothing is in focus.
  function labelledOrgans(focus) {
    if (!focus.length) return organs;
    const wanted = new Set(focus);
    return organs.filter((organ) => organ.parts.some((part) => meshesForPart(part).some((mesh) => wanted.has(mesh))));
  }

  function drawLabels(stage, focus) {
    const centre = stage.locate([0, 0, 0]);
    const edge = stage.locate([17, 0, 0]);
    const half = Math.max(40, Math.abs(edge.x - centre.x));
    const columns = { left: [], right: [] };
    for (const organ of labelledOrgans(focus)) {
      const first = organ.parts[0];
      const pointName = PART_LABEL_POINT[first] || first;
      const bodyPoint = labelPoints[pointName];
      if (!bodyPoint) continue;
      const spot = stage.locate(bodyPoint, stage.isHeadMesh(meshesForPart(first)[0]));
      if (spot.behind || spot.x < -50 || spot.x > width + 50 || spot.y < -50 || spot.y > height + 50) continue;
      let state = memory.get(organ.id);
      if (!state || frame - state.seen > 3) { state = { side: null, y: spot.y, seen: frame }; memory.set(organ.id, state); }
      state.side = chooseSide(state.side, spot.x, centre.x, half * 0.2);
      state.y += (spot.y - state.y) * 0.5;
      state.seen = frame;
      columns[state.side].push({ text: organ.name, x: spot.x, y: spot.y, state });
    }
    hud.font = LABEL_FONT;
    hud.textBaseline = "middle";
    hud.lineJoin = "round";
    for (const side of ["left", "right"]) {
      const list = columns[side];
      if (!list.length) continue;
      const rows = stackColumn(list.map((item) => item.state.y), LABEL_GAP, height - 14);
      // Keep the full text of the widest label inside the picture.
      const widest = Math.max(0, ...list.map((item) => hud.measureText(item.text).width));
      const textX = side === "left" ? Math.max(8 + widest, centre.x - half - LABEL_MARGIN) : Math.min(width - 8 - widest, centre.x + half + LABEL_MARGIN);
      list.forEach((item, index) => {
        const y = Math.max(12, rows[index]);
        hud.strokeStyle = LABEL_COLOR; hud.globalAlpha = 0.7; hud.lineWidth = 1;
        hud.beginPath(); hud.moveTo(item.x, item.y); hud.lineTo(textX + (side === "left" ? 5 : -5), y); hud.stroke();
        hud.globalAlpha = 1; hud.fillStyle = LABEL_COLOR;
        hud.beginPath(); hud.arc(item.x, item.y, 2.8, 0, Math.PI * 2); hud.fill();
        hud.textAlign = side === "left" ? "right" : "left";
        hud.strokeStyle = "rgba(5, 9, 13, 0.92)"; hud.lineWidth = 4;
        hud.strokeText(item.text, textX, y);
        hud.fillText(item.text, textX, y);
      });
    }
  }

  // landmarks: pose tracker points in the picture that is not mirrored (the display is mirrored).
  function drawPosePoints(landmarks) {
    hud.fillStyle = "#facc15";
    for (const index of Object.values(POSE)) {
      const p = landmarks[index];
      if (!p) continue;
      // A point that the tracker is not sure about is drawn as a ring.
      const sure = p.visibility === undefined || p.visibility >= 0.3;
      hud.beginPath(); hud.arc((1 - p.x) * width, p.y * height, 4, 0, Math.PI * 2);
      if (sure) hud.fill(); else { hud.strokeStyle = "#facc15"; hud.lineWidth = 1.5; hud.stroke(); }
    }
  }

  function draw({ stage, focus, showLabels, posePoints }) {
    frame++;
    hud.clearRect(0, 0, width, height);
    if (showLabels && stage.bodyVisible) drawLabels(stage, focus);
    if (posePoints) drawPosePoints(posePoints);
  }

  return { resize, draw };
}
