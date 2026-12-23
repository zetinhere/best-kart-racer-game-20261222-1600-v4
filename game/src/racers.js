// The eight kite-sail racers: names, sail colours, driving temperaments,
// and the AI that holds a racing line, drafts, dodges storm puffs, grabs
// crates and uses items — with gentle rubber-banding so the pack stays
// a pack and comebacks stay possible.

export const RACER_DEFS = [
  { name: 'YOU',     sail: '#ffcf3f', hull: '#e63b2e', trim: '#fff3e0', skill: 1.0,  brave: 0.8 },
  { name: 'Mira',    sail: '#ff5d8f', hull: '#7b2d8b', trim: '#ffe3ef', skill: 1.03,  brave: 0.9 },
  { name: 'Bodhi',   sail: '#2ec4b6', hull: '#14532d', trim: '#d9fff8', skill: 1.018, brave: 0.6 },
  { name: 'Petra',   sail: '#4cc9f0', hull: '#1d3557', trim: '#e0f6ff', skill: 1.026, brave: 0.75 },
  { name: 'Juno',    sail: '#f4845f', hull: '#8a3324', trim: '#ffe8dc', skill: 1.01,  brave: 0.95 },
  { name: 'Silas',   sail: '#b8f135', hull: '#386641', trim: '#f2ffd9', skill: 1.014, brave: 0.5 },
  { name: 'Noor',    sail: '#c77dff', hull: '#3c096c', trim: '#f3e8ff', skill: 1.022, brave: 0.7 },
  { name: 'Captain', sail: '#f1fa8c', hull: '#0f4c5c', trim: '#fffbe0', skill: 1.034, brave: 0.85 },
];

export function makeRacers() {
  return RACER_DEFS.map((def, i) => ({
    def, index: i, isPlayer: i === 0,
    z: 0,            // total race distance (world units, laps included)
    x: 0,            // lateral position, [-1, 1] on the ribbon
    speed: 0,
    lap: 1,
    finished: false, finishTime: null,
    boostT: 0, spinT: 0, shieldT: 0, slowT: 0,
    item: null, itemT: 0,
    laneBias: (i % 3 - 1) * 0.28,      // each rival favours a line
    wobble: i * 1.7,                    // phase for gentle weaving
    lastCrateSeg: -1,
    bestLap: null, lapStart: 0,
    place: i + 1,
  }));
}

// Grid: player starts 8th, rivals staggered ahead in two columns —
// the first draft of the race is there for the taking.
export function placeOnGrid(racers) {
  const order = [7, 1, 6, 2, 5, 3, 4, 0]; // grid slots, front to back
  order.forEach((racerIdx, slot) => {
    const r = racers[racerIdx];
    r.z = -slot * 950 - (slot % 2) * 260;
    r.x = slot % 2 === 0 ? -0.42 : 0.42;
    r.speed = 0; r.lap = 1; r.finished = false; r.finishTime = null;
    r.boostT = 0; r.spinT = 0; r.shieldT = 0; r.slowT = 0;
    r.item = null; r.bestLap = null; r.lapStart = 0; r.lastCrateSeg = -1;
  });
}

export function sortStandings(racers) {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
}

// Target lateral position for an AI kart: inside of the coming bend,
// shaded by its lane bias, dodging puffs and hunting crates/boost lanes.
export function aiTargetX(racer, lookaheadSeg, time) {
  let target = Math.max(-0.72, Math.min(0.72, -lookaheadSeg.curve * 0.16)) + racer.laneBias * 0.5;
  target += Math.sin(time * 0.7 + racer.wobble) * 0.08;
  if (lookaheadSeg.windLane && racer.def.brave > 0.55) target = lookaheadSeg.windLane;
  if (lookaheadSeg.crateRow && !racer.item) {
    target = lookaheadSeg.crateRow.reduce((best, cx) =>
      Math.abs(cx - racer.x) < Math.abs(best - racer.x) ? cx : best, lookaheadSeg.crateRow[0]);
  }
  if (lookaheadSeg.puff !== null && Math.abs(lookaheadSeg.puff - target) < 0.5) {
    target = lookaheadSeg.puff > 0 ? lookaheadSeg.puff - 0.85 : lookaheadSeg.puff + 0.85;
  }
  if (lookaheadSeg.shortcut && racer.def.brave > 0.8) target = 0.92;
  return Math.max(-0.95, Math.min(1.05, target));
}

// Rubber-band factor: rivals far ahead ease off a touch, rivals far
// behind find a tailwind. Kept gentle — skill and items still decide.
export function rubberBand(racer, playerZ) {
  if (racer.isPlayer) return 1;
  const gap = racer.z - playerZ;
  if (gap > 9000) return 0.965;
  if (gap > 4500) return 0.985;
  if (gap < -9000) return 1.045;
  if (gap < -4500) return 1.025;
  return 1;
}
