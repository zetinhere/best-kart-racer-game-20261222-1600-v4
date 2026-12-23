// The signature mechanic and the toybox: slipstream drafting fills the
// Sail Charge, tailwind lanes and tack-drifting top it up, a full charge
// fires a Sail Surge. Item crates deal comebacks to trailing racers and
// defence to leaders. Crosswind gusts shove the whole field sideways.

export const ITEMS = {
  tailwind: { label: 'TAILWIND KITE', icon: '🪁', color: '#2ec4b6' },
  gust:     { label: 'GUST ORB',      icon: '🌀', color: '#4cc9f0' },
  anchor:   { label: 'STORM ANCHOR',  icon: '⚓', color: '#5a4a7a' },
  bubble:   { label: 'AEGIS BUBBLE',  icon: '🫧', color: '#ffd166' },
  second:   { label: 'SECOND WIND',   icon: '🌬️', color: '#ff5d8f' },
};

// Weighted draw by race position: leaders get defence, the back of the
// pack gets the big comeback toys. Place is 1..8.
export function drawItem(place, rand = Math.random) {
  const table = place <= 2
    ? [['anchor', 4], ['bubble', 4], ['tailwind', 2]]
    : place <= 5
      ? [['tailwind', 4], ['gust', 3], ['bubble', 2], ['anchor', 1]]
      : [['second', 4], ['gust', 3], ['tailwind', 3]];
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rand() * total;
  for (const [key, w] of table) { roll -= w; if (roll <= 0) return key; }
  return 'tailwind';
}

// Is `racer` sitting in someone's slipstream? Returns the rival being
// drafted (close ahead, roughly in line) or null. Drafting is the fast
// way to charge the sail — and the reason to hunt the pack, not flee it.
export function draftTarget(racer, racers) {
  let best = null, bestGap = Infinity;
  for (const other of racers) {
    if (other === racer || other.finished) continue;
    const gap = other.z - racer.z;
    if (gap > 500 && gap < 3400 && Math.abs(other.x - racer.x) < 0.42 && gap < bestGap) {
      best = other; bestGap = gap;
    }
  }
  return best;
}

// Crosswind schedule: every ~14 s a gust front rolls through for 3 s,
// pushing every kart sideways. Deterministic from race time so the
// banner, flags and physics always agree.
export function crosswindAt(raceTime) {
  const cycle = raceTime % 15;
  const gustIndex = Math.floor(raceTime / 15);
  if (raceTime < 6 || cycle > 3.2) return { active: false, dir: 0, strength: 0, warning: raceTime >= 6 && cycle > 13.6 };
  const dir = gustIndex % 2 === 0 ? 1 : -1;
  const strength = Math.sin(Math.PI * Math.min(1, cycle / 3.2));
  return { active: true, dir, strength, warning: false };
}

export const SAIL_MAX = 100;
export const SAIL_SURGE_TIME = 2.2;   // seconds of boost at full charge
export const DRAFT_CHARGE_RATE = 38;  // charge per second in a slipstream
export const LANE_CHARGE_RATE = 20;   // charge per second in a tailwind lane
export const TACK_CHARGE_RATE = 26;   // charge per second tack-drifting
