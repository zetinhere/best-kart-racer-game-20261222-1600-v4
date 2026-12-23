// Zephyr Sail GP — game state and race simulation.
// Eight kite-sail karts, three laps of a floating dawn sky-ribbon.
// Draft rivals to charge your sail, ride tailwind lanes, tack-drift,
// dodge storm puffs and crosswinds, and take the lavender skybridge
// shortcut if you dare. Chase camera; keyboard + mouse.

import { segments, segmentAt, LAP_LENGTH, SEG_LEN, TOTAL_LAPS } from './sky-track.js';
import { makeRacers, placeOnGrid, sortStandings, aiTargetX, rubberBand } from './racers.js';
import { drawItem, draftTarget, crosswindAt, SAIL_MAX, SAIL_SURGE_TIME,
         DRAFT_CHARGE_RATE, LANE_CHARGE_RATE, TACK_CHARGE_RATE } from './drafting-items.js';
import { SkyRenderer, VIEW_W, VIEW_H } from './render-sky.js';
import { drawHud, drawCountdown, drawTitle, drawResults } from './hud.js';
import { WindAudio } from './wind-audio.js';

const MAX_SPEED = 5450;
const BOOST_SPEED = 6680;
const ACCEL = 2350;
const BRAKE = 5400;
const OFFROAD_CAP = 2950;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const renderer = new SkyRenderer(canvas);
const audio = new WindAudio();
const keys = new Set();
let mouseSteer = 0, mouseActive = false;

const state = {
  screen: 'title',           // title | countdown | race | results
  time: 0, raceTime: 0, countdown: 0, lastCountBeep: 9,
  racers: makeRacers(),
  standings: [], results: [],
  sail: 0, item: null, rouletteT: 0,
  drafting: null, crosswind: { active: false, dir: 0, strength: 0, warning: false },
  banner: '', bannerT: 0, bannerColor: '#ffd60a',
  particles: [], orbs: [], anchors: [],
  paused: false, muted: false,
  steerVis: 0, curveLean: 0,
  cratesTaken: 0, surges: 0,
  finishCelebrationT: 0,
  shot: new URLSearchParams(location.search).get('shot'),
};
state.player = state.racers[0];
placeOnGrid(state.racers);
state.standings = sortStandings(state.racers);
updatePlaces();

function updatePlaces() {
  state.standings = sortStandings(state.racers);
  state.standings.forEach((r, i) => { r.place = i + 1; });
}

function showBanner(msg, color = '#ffd60a', dur = 2.1) {
  state.banner = msg; state.bannerColor = color; state.bannerT = dur;
}

function resetRace(toCountdown = true) {
  placeOnGrid(state.racers);
  state.raceTime = 0; state.sail = 0; state.item = null; state.rouletteT = 0;
  state.particles = []; state.orbs = []; state.anchors = [];
  state.cratesTaken = 0; state.surges = 0; state.paused = false;
  state.finishCelebrationT = 0; state.bannerT = 0;
  for (const r of state.racers) { r.draftT = 0; r.puffCd = 0; r.ringCd = 0; r.bumpCd = 0; }
  updatePlaces();
  if (toCountdown) {
    state.screen = 'countdown';
    state.countdown = 3.4; state.lastCountBeep = 9;
  }
}

function startRace() {
  audio.ensure();
  resetRace(true);
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.ensure();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') { state.muted = !state.muted; audio.setMuted(state.muted); }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state.screen === 'race') state.paused = !state.paused;
  }
  if (e.code === 'KeyR' && state.screen !== 'title') startRace();
  if (e.code === 'Enter') {
    if (state.screen === 'title' || state.screen === 'results') startRace();
  }
  if (e.code === 'Space' && state.screen === 'race' && !state.paused) usePlayerItem();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const fx = (e.clientX - rect.left) / rect.width;
  mouseSteer = Math.max(-1, Math.min(1, (fx - 0.5) * 3.2));
  mouseActive = Math.abs(mouseSteer) > 0.18;
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (state.screen === 'title' || state.screen === 'results') startRace();
  else if (state.screen === 'race' && !state.paused) usePlayerItem();
});

function playerInput() {
  let steer = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (steer === 0 && mouseActive) steer = mouseSteer;
  return {
    steer,
    accel: keys.has('ArrowUp') || keys.has('KeyW'),
    brake: keys.has('ArrowDown') || keys.has('KeyS'),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

// ---------- items ----------
function useItem(racer, item) {
  const isP = racer.isPlayer;
  racer.itemCd = 4.5; // no crate chaining straight after a use
  if (item === 'tailwind') {
    racer.boostT = Math.max(racer.boostT, 1.6);
    if (isP) { showBanner('🪁 TAILWIND KITE!', '#2ec4b6', 1.3); audio.blip('surge'); }
  } else if (item === 'second') {
    racer.boostT = Math.max(racer.boostT, 2.8);
    if (isP) { showBanner('🌬️ SECOND WIND!', '#ff5d8f', 1.5); audio.blip('surge'); }
  } else if (item === 'bubble') {
    racer.shieldT = 9;
    if (isP) { showBanner('🫧 AEGIS BUBBLE!', '#ffd166', 1.3); audio.blip('shield'); }
  } else if (item === 'anchor') {
    state.anchors.push({ z: racer.z - 900, x: racer.x, owner: racer, life: 14 });
    if (isP) { showBanner('⚓ STORM ANCHOR DROPPED!', '#c77dff', 1.3); audio.blip('gust'); }
  } else if (item === 'gust') {
    const ahead = state.racers
      .filter((r) => r !== racer && !r.finished && r.z > racer.z)
      .sort((a, b) => a.z - b.z)[0];
    if (ahead) {
      state.orbs.push({ z: racer.z + 700, x: racer.x, owner: racer, target: ahead, life: 6 });
      if (isP) { showBanner(`🌀 GUST ORB → ${ahead.def.name}!`, '#4cc9f0', 1.3); audio.blip('gust'); }
    } else {
      racer.boostT = Math.max(racer.boostT, 1.6);
      if (isP) showBanner('🌀 GUST ORB → BOOST!', '#4cc9f0', 1.2);
    }
  }
}

function usePlayerItem() {
  if (!state.item || state.rouletteT > 0) return;
  const item = state.item;
  state.item = null;
  useItem(state.player, item);
}

function hitRacer(victim, kind) {
  if (victim.shieldT > 0) {
    victim.shieldT = 0;
    if (victim.isPlayer) { showBanner('🫧 BUBBLE SAVED YOU!', '#ffd166', 1.4); audio.blip('shield'); }
    return;
  }
  if (kind === 'spin') {
    victim.spinT = 0.95;
    victim.speed = Math.min(victim.speed, 1750);
    if (victim.isPlayer) { showBanner('⛈️ STORM PUFF! SPUN OUT!', '#ffb3a0', 1.5); audio.blip('spin'); }
  } else {
    victim.slowT = 2.4;
    victim.x += (victim.x > 0 ? -0.35 : 0.35);
    if (victim.isPlayer) { showBanner('🌀 GUSTED SIDEWAYS!', '#4cc9f0', 1.4); audio.blip('gust'); }
  }
}

// ---------- simulation ----------
function lapOf(z) { return z < 0 ? 1 : Math.floor(z / LAP_LENGTH) + 1; }

function commonTrackEffects(racer, dt) {
  const seg = segmentAt(racer.z);
  const lapKey = lapOf(racer.z) * 10000 + seg.index;
  // Item crates.
  if (seg.crateRow && racer.lastCrateSeg !== lapKey) {
    const hit = seg.crateRow.some((cx) => Math.abs(racer.x - cx) < 0.36);
    if (hit && (racer.itemCd || 0) <= 0) {
      racer.lastCrateSeg = lapKey;
      if (racer.isPlayer) {
        if (!state.item && state.rouletteT <= 0) {
          state.rouletteT = 0.9; state.cratesTaken++;
          audio.blip('crate');
        }
      } else if (!racer.item) {
        racer.item = drawItem(racer.place);
        racer.itemT = 1.6 + Math.random() * 3.2;
      }
    }
  }
  // Storm puffs.
  racer.puffCd = Math.max(0, (racer.puffCd || 0) - dt);
  if (seg.puff !== null && racer.puffCd <= 0 && Math.abs(racer.x - seg.puff) < 0.34 && racer.speed > 900) {
    racer.puffCd = 2.5;
    hitRacer(racer, 'spin');
  }
  // Golden boost rings.
  racer.ringCd = Math.max(0, (racer.ringCd || 0) - dt);
  if (seg.ring && racer.ringCd <= 0 && Math.abs(racer.x) < 0.95) {
    racer.ringCd = 3;
    racer.boostT = Math.max(racer.boostT, 0.9);
    if (racer.isPlayer) { showBanner('✨ BOOST RING!', '#ffd60a', 1.0); audio.blip('ring'); }
  }
  return seg;
}

function advanceRacer(racer, dt) {
  const seg = segmentAt(racer.z);
  let mult = 1;
  if (seg.shortcut && racer.x > 0.78) mult = 1.38;   // skybridge shortcut
  racer.z += racer.speed * dt * mult;
  const newLap = lapOf(racer.z);
  if (newLap > racer.lap && !racer.finished) {
    const lapTime = state.raceTime - racer.lapStart;
    if (racer.lap >= 1 && racer.z > LAP_LENGTH * 0.9) {
      if (racer.bestLap === null || lapTime < racer.bestLap) racer.bestLap = lapTime;
    }
    racer.lapStart = state.raceTime;
    racer.lap = newLap;
    if (newLap > TOTAL_LAPS) {
      racer.finished = true;
      racer.finishTime = state.raceTime;
      if (racer.isPlayer) onPlayerFinish();
    } else if (racer.isPlayer) {
      showBanner(newLap === TOTAL_LAPS ? '🏁 FINAL LAP!' : `LAP ${newLap}!`,
                 newLap === TOTAL_LAPS ? '#ff5d8f' : '#7df0e0', 1.8);
      audio.blip('lap');
    }
  }
}

function onPlayerFinish() {
  showBanner(state.player.place === 1 ? '🏆 YOU WIN!' : '🏁 FINISH!', '#ffd60a', 2.6);
  audio.blip('finish');
  state.finishCelebrationT = 1.6;
  for (let i = 0; i < 130; i++) {
    state.particles.push({
      x: Math.random() * VIEW_W, y: -30 - Math.random() * 260,
      vx: (Math.random() - 0.5) * 130, vy: 130 + Math.random() * 190,
      life: 2.6 + Math.random() * 1.6, maxLife: 4.2,
      color: ['#ff5d8f', '#ffd60a', '#2ec4b6', '#4cc9f0', '#c77dff'][i % 5],
      size: 9 + Math.random() * 9, rect: true, rot: Math.random() * 6,
    });
  }
}

function updatePlayer(dt) {
  const p = state.player;
  const input = playerInput();
  const seg = segmentAt(p.z);
  const ratio = p.speed / MAX_SPEED;
  state.steerVis += ((input.steer || 0) - state.steerVis) * Math.min(1, dt * 9);
  state.curveLean += (seg.curve * 0.16 - state.curveLean) * Math.min(1, dt * 3);

  const drifting = input.drift && Math.abs(input.steer) > 0.2 && p.speed > 2900 && p.spinT <= 0;
  if (p.spinT > 0) {
    p.speed = Math.max(1100, p.speed - 2600 * dt);
  } else {
    const steerRate = (drifting ? 2.55 : 1.85) * (0.35 + Math.min(1, ratio));
    p.x += input.steer * steerRate * dt;
    // Centrifugal push out of bends; crosswind shove for everyone.
    p.x -= seg.curve * ratio * ratio * dt * 0.21;
    if (state.crosswind.active) p.x += state.crosswind.dir * state.crosswind.strength * dt * 0.5;
    const onShortcut = seg.shortcut && p.x > 0.72;
    const offroad = Math.abs(p.x) > 1 && !onShortcut;
    let cap = p.boostT > 0 ? BOOST_SPEED : MAX_SPEED;
    if (p.slowT > 0) cap = Math.min(cap, 2700);
    if (offroad) cap = Math.min(cap, OFFROAD_CAP);
    if (input.accel) p.speed += ACCEL * dt * (p.boostT > 0 ? 1.5 : 1);
    else p.speed -= 1250 * dt;
    if (input.brake) p.speed -= BRAKE * dt;
    if (drifting) p.speed -= 420 * dt;
    if (p.speed > cap) p.speed = Math.max(cap, p.speed - 2100 * dt);
    p.speed = Math.max(input.brake ? -1250 : 0, Math.min(BOOST_SPEED, p.speed));
    p.x = Math.max(-1.65, Math.min(onShortcut ? 1.42 : 1.65, p.x));
  }

  // --- Sail Charge: drafting, tailwind lanes, tack-drifting ---
  state.drafting = p.spinT <= 0 && p.speed > 2200 ? draftTarget(p, state.racers) : null;
  let charging = 0;
  if (state.drafting) charging += DRAFT_CHARGE_RATE;
  if (seg.windLane && Math.abs(p.x - seg.windLane) < 0.24 && p.speed > 1800) {
    charging += LANE_CHARGE_RATE;
    p.speed = Math.min(BOOST_SPEED, p.speed + 260 * dt);
  }
  if (drifting) {
    charging += TACK_CHARGE_RATE;
    spawnSpray(3);
  }
  if (charging > 0 && p.boostT <= 0) {
    state.sail = Math.min(SAIL_MAX, state.sail + charging * dt);
    if (state.sail >= SAIL_MAX) {
      state.sail = 0;
      p.boostT = SAIL_SURGE_TIME;
      state.surges++;
      showBanner('⛵ SAIL SURGE!', '#ffd60a', 1.5);
      audio.blip('surge');
      spawnSpray(16, '#ffd60a');
    }
  }
  if (state.rouletteT > 0) {
    state.rouletteT -= dt;
    if (state.rouletteT <= 0) {
      state.item = drawItem(p.place);
      audio.blip('item');
    }
  }
  commonTrackEffects(p, dt);
  advanceRacer(p, dt);
}

function spawnSpray(n, color = 'rgba(255,243,230,0.9)') {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x: VIEW_W / 2 + state.player.x * 118 + (Math.random() - 0.5) * 230,
      y: VIEW_H - 60 + Math.random() * 30,
      vx: (Math.random() - 0.5) * 260, vy: -40 - Math.random() * 130,
      life: 0.5 + Math.random() * 0.4, maxLife: 0.9,
      color, size: 4 + Math.random() * 7,
    });
  }
}

function updateAI(racer, dt) {
  const ahead = segmentAt(racer.z + 2600);
  const seg = segmentAt(racer.z);
  const targetX = aiTargetX(racer, ahead, state.raceTime);
  if (racer.spinT <= 0) {
    const dx = targetX - racer.x;
    racer.x += Math.max(-1.25 * dt, Math.min(1.25 * dt, dx * dt * 2.2));
    racer.x -= seg.curve * (racer.speed / MAX_SPEED) ** 2 * dt * 0.11;
    if (state.crosswind.active) racer.x += state.crosswind.dir * state.crosswind.strength * dt * 0.34;
    racer.x = Math.max(-1.25, Math.min(seg.shortcut ? 1.3 : 1.25, racer.x));
  }
  racer.steerVis = Math.max(-1, Math.min(1, (targetX - racer.x) * 2));
  const curveSlow = 1 - Math.min(0.34, Math.abs(ahead.curve) * 0.05 * (1.25 - racer.def.brave * 0.45));
  let target = MAX_SPEED * racer.def.skill * rubberBand(racer, state.player.z) * curveSlow;
  if (racer.boostT > 0) target = BOOST_SPEED * 0.97;
  if (racer.slowT > 0) target = Math.min(target, 2600);
  if (racer.spinT > 0) target = 1200;
  if (Math.abs(racer.x) > 1 && !(seg.shortcut && racer.x > 0.72)) target = Math.min(target, OFFROAD_CAP);
  const rate = racer.speed < target ? 2050 : 3200;
  racer.speed += Math.max(-rate * dt, Math.min(rate * dt, target - racer.speed));
  // AI drafting: sit in a slipstream, then surge past.
  const draft = draftTarget(racer, state.racers);
  if (draft && racer.boostT <= 0) {
    racer.draftT = (racer.draftT || 0) + dt;
    if (racer.draftT > 2.3) { racer.boostT = 1.9; racer.draftT = 0; }
  } else racer.draftT = Math.max(0, (racer.draftT || 0) - dt);
  // AI item use.
  if (racer.item) {
    racer.itemT -= dt;
    if (racer.itemT <= 0) { const it = racer.item; racer.item = null; useItem(racer, it); }
  }
  commonTrackEffects(racer, dt);
  advanceRacer(racer, dt);
}

function updateProjectiles(dt) {
  for (const orb of state.orbs) {
    orb.life -= dt;
    orb.z += (MAX_SPEED + 3300) * dt;
    orb.x += (orb.target.x - orb.x) * Math.min(1, dt * 3.2);
    if (orb.z >= orb.target.z - 200) {
      hitRacer(orb.target, 'gust');
      orb.life = 0;
    }
  }
  state.orbs = state.orbs.filter((o) => o.life > 0);
  for (const a of state.anchors) {
    a.life -= dt;
    for (const r of state.racers) {
      if (r === a.owner || r.finished) continue;
      if (Math.abs(r.z - a.z) < 420 && Math.abs(r.x - a.x) < 0.36 && r.speed > 900) {
        hitRacer(r, 'spin');
        a.life = 0;
      }
    }
  }
  state.anchors = state.anchors.filter((a) => a.life > 0);
}

function updateCollisions(dt) {
  const racers = state.racers;
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i], b = racers[j];
      const gap = Math.abs(a.z - b.z);
      if (gap < 780 && Math.abs(a.x - b.x) < 0.44) {
        const push = (a.x <= b.x ? -1 : 1) * dt * 1.5;
        a.x += push; b.x -= push;
        const faster = a.speed > b.speed ? a : b;
        const slower = faster === a ? b : a;
        if ((a.z - b.z) * (a.speed - b.speed) < 0) faster.speed = Math.max(slower.speed, faster.speed - 900 * dt * 4);
        if ((a.isPlayer || b.isPlayer) && state.time > (state.bumpAt || 0)) {
          state.bumpAt = state.time + 0.4;
          audio.blip('bump');
          spawnSpray(5);
        }
      }
    }
  }
}

function updateRace(dt) {
  state.raceTime += dt;
  state.crosswind = crosswindAt(state.raceTime);
  for (const r of state.racers) {
    r.boostT = Math.max(0, r.boostT - dt);
    r.spinT = Math.max(0, r.spinT - dt);
    r.shieldT = Math.max(0, r.shieldT - dt);
    r.slowT = Math.max(0, r.slowT - dt);
    r.itemCd = Math.max(0, (r.itemCd || 0) - dt);
  }
  updatePlayer(dt);
  for (const r of state.racers) if (!r.isPlayer) updateAI(r, dt);
  updateProjectiles(dt);
  updateCollisions(dt);
  updatePlaces();
  if (state.finishCelebrationT > 0) {
    state.finishCelebrationT -= dt;
    if (state.finishCelebrationT <= 0) {
      // Project unfinished rivals' times so the table is complete.
      for (const r of state.racers) {
        if (!r.finished) {
          r.finishTime = state.raceTime + Math.max(0, (TOTAL_LAPS * LAP_LENGTH - r.z)) / 4700;
        }
      }
      state.results = [...state.racers].sort((a, b) => a.finishTime - b.finishTime);
      state.results.forEach((r, i) => { r.place = i + 1; });
      state.screen = 'results';
    }
  }
}

function updateParticles(dt) {
  for (const pt of state.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.rect) { pt.vy += 60 * dt; pt.rot += dt * 5; }
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
}

// ---------- screenshot staging (real renders, composed moments) ----------
function stageShot(kind) {
  resetRace(false);
  const p = state.player;
  const set = (r, z, x, speed = 5000) => { r.z = z; r.x = x; r.speed = speed; r.lap = lapOf(z); };
  if (kind === 'grid') {
    state.screen = 'countdown'; state.countdown = 1.45;
    state.raceTime = 0;
  } else if (kind === 'race') {
    state.screen = 'race';
    const base = LAP_LENGTH + LAP_LENGTH * 0.045;
    state.raceTime = 21.4;
    set(p, base, -0.18); p.lap = 2; p.bestLap = 19.8;
    const offs = [[2650, -0.2], [1950, 0.48], [1250, -0.62], [820, 0.6],
                  [-900, 0.3], [-2100, -0.45], [-3400, 0.1]];
    offs.forEach(([dz, x], i) => set(state.racers[i + 1], base + dz, x));
    state.sail = 72; state.item = 'gust';
    state.drafting = state.racers[3];
    showBanner('LAP 2!', '#7df0e0', 2.1);
  } else if (kind === 'action') {
    state.screen = 'race';
    const base = LAP_LENGTH * 2 + LAP_LENGTH * 0.52;
    state.raceTime = 43.7;
    set(p, base, 0.55, 6800); p.lap = 3; p.boostT = 2.0; p.bestLap = 18.9; p.shieldT = 5;
    const offs = [[2300, 0.85], [1500, 0.2], [700, -0.5], [-700, 0.15],
                  [-1700, -0.6], [-2900, 0.4], [-4100, -0.2]];
    offs.forEach(([dz, x], i) => set(state.racers[i + 1], base + dz, x));
    state.sail = 96; state.item = 'second';
    state.crosswind = { active: true, dir: 1, strength: 0.9, warning: false };
    state.orbs.push({ z: base + 1250, x: 0.3, owner: p, target: state.racers[1], life: 5 });
    showBanner('⛵ SAIL SURGE!', '#ffd60a', 2.1);
  } else if (kind === 'finish') {
    state.screen = 'race';
    const base = TOTAL_LAPS * LAP_LENGTH - 2900;
    state.raceTime = 57.3;
    set(p, base, -0.1, 6600); p.lap = 3; p.boostT = 1.6; p.bestLap = 18.4;
    const offs = [[-1500, 0.45], [-2400, -0.55], [-3600, 0.2], [-4800, -0.3],
                  [-6100, 0.6], [-7500, -0.15], [-9000, 0.35]];
    offs.forEach(([dz, x], i) => set(state.racers[i + 1], base + dz, x));
    state.sail = 44; state.item = 'tailwind';
    showBanner('🏁 FINAL STRETCH!', '#ff5d8f', 2.1);
    for (let i = 0; i < 70; i++) {
      state.particles.push({
        x: Math.random() * VIEW_W, y: Math.random() * 330,
        vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 120,
        life: 3, maxLife: 3,
        color: ['#ff5d8f', '#ffd60a', '#2ec4b6', '#4cc9f0', '#c77dff'][i % 5],
        size: 9 + Math.random() * 8, rect: true, rot: Math.random() * 6,
      });
    }
  }
  updatePlaces();
  if (kind === 'race') p.place = 5;
  if (kind === 'action') p.place = 4;
  if (kind === 'finish') p.place = 1;
}
if (state.shot) stageShot(state.shot);

// ---------- main loop ----------
let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  state.time += dt;
  state.bannerT = Math.max(0, state.bannerT - dt);
  if (!state.shot) {
    if (state.screen === 'countdown') {
      state.countdown -= dt;
      const beep = Math.ceil(state.countdown);
      if (beep !== state.lastCountBeep && beep >= 1 && beep <= 3) {
        state.lastCountBeep = beep; audio.blip('count');
      }
      // Revving on the grid: sails flap, karts creep against the brake.
      state.steerVis = Math.sin(state.time * 22) * 0.03;
      if (state.countdown <= 0) {
        state.screen = 'race';
        state.raceTime = 0;
        for (const r of state.racers) r.lapStart = 0;
        showBanner('GO! GO! GO!', '#2ee66b', 1.2);
        audio.blip('go');
      }
    } else if (state.screen === 'race' && !state.paused) {
      updateRace(dt);
    } else if (state.screen === 'results') {
      // Rivals cruise on behind the results panel.
      state.crosswind = crosswindAt(state.raceTime);
      for (const r of state.racers) if (!r.isPlayer) updateAI(r, dt * 0.6);
      updatePlaces();
    }
  }
  updateParticles(dt);
  renderer.draw(state);
  if (state.screen === 'title') drawTitle(ctx, state);
  else if (state.screen === 'countdown') { drawHud(ctx, state); drawCountdown(ctx, state); }
  else if (state.screen === 'results') { drawHud(ctx, state); drawResults(ctx, state); }
  else drawHud(ctx, state);
  const p = state.player;
  audio.update(dt, Math.min(1, p.speed / MAX_SPEED), !!state.drafting,
               state.screen === 'race' && !state.paused);
}
requestAnimationFrame(frame);

// Headless playtest hooks: live state + the lateral line a bot should aim
// for (racing line, crates when empty-handed, shortcut when brave).
window.__zephyr = {
  state,
  playerTarget() {
    const p = state.player;
    const ahead = segmentAt(p.z + 3000);
    let target = Math.max(-0.7, Math.min(0.7, -ahead.curve * 0.15));
    if (ahead.windLane) target = ahead.windLane;
    if (ahead.crateRow && !state.item && state.rouletteT <= 0) {
      target = ahead.crateRow.reduce((best, cx) =>
        Math.abs(cx - p.x) < Math.abs(best - p.x) ? cx : best, ahead.crateRow[0]);
    }
    if (ahead.puff !== null && Math.abs(ahead.puff - target) < 0.55) {
      target = ahead.puff > 0 ? ahead.puff - 0.9 : ahead.puff + 0.9;
    }
    if (ahead.shortcut) target = 0.95;
    return { x: target, curve: ahead.curve };
  },
  trackLength: LAP_LENGTH,
};
void segments; void SEG_LEN;
