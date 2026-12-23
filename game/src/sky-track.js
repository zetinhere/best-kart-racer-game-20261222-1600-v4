// The floating sky-ribbon circuit: segment-built curves and hills above a
// sea of clouds, tailwind lanes, a skybridge shortcut, item crates,
// storm-puff hazards and golden boost rings. Pure data + lookups; the
// renderer projects these segments and the racers drive over them.

export const SEG_LEN = 180;          // world units per segment
export const RUMBLE = 3;             // segments per edge-stripe band
export const TRACK_HALF = 1;         // lateral x in [-1, 1] is on the ribbon
export const TOTAL_LAPS = 3;

// One lap as [segments, curve, hill] pieces: curve < 0 bends left,
// hill is the total elevation change across the piece. The lap mixes a
// launch straight, S-bends over the cloud sea, a lighthouse hairpin, a
// climbing esses and a diving run back to the start gantry.
const PIECES = [
  [26, 0, 0],      // start straight under the rainbow gantry
  [22, 1.6, 260],  // gentle right, climbing into the dawn
  [18, -2.6, 120], // left kink past the balloons
  [24, -3.8, -420],// long left sweeper, diving
  [16, 0, -160],   // tailwind straight
  [20, 4.6, 300],  // lighthouse hairpin (right)
  [18, -1.8, 520], // climbing esses, left
  [18, 2.2, 380],  // esses, right — skybridge shortcut lives here
  [22, -4.2, -260],// fast left bowl
  [16, 0, -520],   // plunge straight, boost rings
  [20, 3.0, -140], // right bend over the islands
  [18, -3.2, 60],  // left flick
  [24, 1.2, -60],  // run to the line
];

function buildSegments() {
  const segs = [];
  let y = 0;
  for (const [count, curve, hill] of PIECES) {
    const startY = y;
    for (let i = 0; i < count; i++) {
      const t = i / count, t2 = (i + 1) / count;
      const ease = (u) => u * u * (3 - 2 * u);
      segs.push({
        index: segs.length,
        curve: curve * Math.sin(Math.PI * Math.min(1, (i + 0.5) / count)) ** 0.7,
        y1: startY + hill * ease(t),
        y2: startY + hill * ease(t2),
        // Tailwind lane: a glowing chevron strip hugging one edge,
        // alternating sides piece by piece so the fast line weaves.
        windLane: 0,
        shortcut: false,
        crate: null,      // lateral x of an item crate, or null
        puff: null,       // lateral x of a storm-puff hazard, or null
        ring: false,      // golden boost ring across the ribbon
        arch: false,      // rainbow gate over the track
        banner: null,     // roadside sign text
      });
    }
    y = startY + hill;
  }
  // Close the loop vertically: ease any residual height back to zero.
  const drift = y;
  segs.forEach((s, i) => {
    const f = i / segs.length;
    s.y1 -= drift * f; s.y2 -= drift * ((i + 1) / segs.length);
  });
  return segs;
}

export const segments = buildSegments();
export const SEG_COUNT = segments.length;
export const LAP_LENGTH = SEG_COUNT * SEG_LEN;

// Decorate the lap: wind lanes, shortcut, crates, puffs, rings, arches.
(function decorate() {
  const at = (frac) => segments[Math.floor(frac * SEG_COUNT) % SEG_COUNT];
  // Tailwind lanes on straights and gentle bends, alternating edges.
  const lanes = [[0.03, -0.62], [0.16, 0.62], [0.30, -0.62], [0.45, 0.62],
                 [0.58, -0.62], [0.71, 0.62], [0.84, -0.62], [0.94, 0.62]];
  for (const [frac, side] of lanes) {
    const start = Math.floor(frac * SEG_COUNT);
    for (let i = 0; i < 12; i++) segments[(start + i) % SEG_COUNT].windLane = side;
  }
  // Skybridge shortcut: a narrow side ribbon through the right esses.
  // Riding x > 0.78 there is faster but storm puffs guard the entry.
  const scStart = Math.floor(0.505 * SEG_COUNT);
  for (let i = 0; i < 20; i++) segments[(scStart + i) % SEG_COUNT].shortcut = true;
  segments[scStart - 2].banner = 'SKYBRIDGE →';
  segments[scStart + 2].puff = 0.86;
  segments[scStart + 11].puff = 0.9;
  // Item crates in rows of three, spread around every lap.
  for (const frac of [0.08, 0.24, 0.40, 0.55, 0.69, 0.82, 0.96]) {
    const s = at(frac);
    s.crateRow = [-0.55, 0, 0.55];
  }
  // Storm puffs: dark thunderheads squatting on the racing line.
  for (const [frac, x] of [[0.13, 0.25], [0.27, -0.35], [0.36, 0.4],
                           [0.63, -0.2], [0.76, 0.3], [0.89, -0.45]]) {
    at(frac).puff = x;
  }
  // Golden boost rings on the plunge and the run home.
  for (const frac of [0.665, 0.68, 0.695, 0.965]) at(frac).ring = true;
  // Rainbow gates + signs that teach the mechanics at speed.
  at(0.0).arch = true;
  at(0.335).arch = true;
  at(0.60).arch = true;
  at(0.025).banner = 'DRAFT = SAIL SURGE';
  at(0.155).banner = '← TAILWIND LANE';
  at(0.46).banner = 'MIND THE CROSSWIND';
  at(0.80).banner = 'FINAL STRETCH';
})();

export function segmentAt(z) {
  const i = Math.floor(((z % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH / SEG_LEN);
  return segments[i];
}

// Elevation of the ribbon surface at world z (for camera + kart bounce).
export function heightAt(z) {
  const wrapped = ((z % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH;
  const seg = segments[Math.floor(wrapped / SEG_LEN)];
  const t = (wrapped % SEG_LEN) / SEG_LEN;
  return seg.y1 + (seg.y2 - seg.y1) * t;
}

// Minimap circuit outline: a schematic closed loop (the segment track's
// bends cancel out geometrically, as in classic chase-cam racers), with
// a hairpin dent and an esses wiggle echoing the real lap's character.
// Progress fraction maps onto it, so dots chase each other truthfully.
export const minimapPoints = (() => {
  const pts = [];
  const N = 240;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const wobble = 1 + 0.16 * Math.sin(t * 3 + 0.7) + 0.1 * Math.sin(t * 5);
    const hairpin = 1 - 0.34 * Math.exp(-((t - 2.5) ** 2) / 0.08);
    pts.push({
      x: 0.5 + Math.cos(t - Math.PI / 2) * 0.42 * wobble * hairpin,
      y: 0.5 + Math.sin(t - Math.PI / 2) * 0.44 * wobble,
    });
  }
  return pts;
})();

// Deterministic scenery anchors (islands, balloons) keyed by segment, so
// the world is identical every lap and every screenshot.
export function sceneryFor(index) {
  const h = Math.sin(index * 127.1) * 43758.5453;
  const r = h - Math.floor(h);
  if (index % 17 === 5) return { kind: 'island', side: r < 0.5 ? -1 : 1, off: 2.6 + r * 2.2, scale: 0.9 + r };
  if (index % 23 === 11) return { kind: 'balloon', side: r < 0.5 ? -1 : 1, off: 2.2 + r * 2.6, scale: 0.8 + r * 0.7 };
  if (index % 29 === 7) return { kind: 'lighthouse', side: -1, off: 3.1, scale: 1 };
  return null;
}
