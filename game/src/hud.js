// Heads-up display and screens: position + lap, live standings, minimap,
// speed, Sail Charge (draft) meter, item slot, banners, countdown
// lights, title and results. Everything big and thumbnail-readable.

import { VIEW_W, VIEW_H } from './render-sky.js';
import { TOTAL_LAPS, minimapPoints, LAP_LENGTH } from './sky-track.js';
import { ITEMS, SAIL_MAX } from './drafting-items.js';

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

export function fmtTime(t) {
  if (t === null || t === undefined) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(22,20,56,${alpha})`;
  ctx.strokeStyle = 'rgba(255,243,224,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#fff3e0', align = 'left', weight = 900) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(18,16,48,0.55)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, state) {
  const p = state.player;
  // Position + lap, top-left, huge.
  panel(ctx, 18, 16, 252, 108);
  text(ctx, ORDINAL[p.place - 1], 38, 58, 62, p.place <= 3 ? '#ffd60a' : '#fff3e0');
  text(ctx, '/ 8', 168, 74, 30, 'rgba(255,243,224,0.75)');
  text(ctx, `LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 40, 104, 27, '#7df0e0');
  // Race clock + best lap, top-centre.
  panel(ctx, VIEW_W / 2 - 118, 16, 236, 58);
  text(ctx, fmtTime(state.raceTime), VIEW_W / 2, 38, 30, '#fff3e0', 'center');
  text(ctx, `BEST ${fmtTime(p.bestLap)}`, VIEW_W / 2, 62, 16, 'rgba(255,243,224,0.8)', 'center', 800);
  // Live standings, top-right.
  panel(ctx, VIEW_W - 226, 16, 208, 8 * 27 + 40);
  text(ctx, 'STANDINGS', VIEW_W - 122, 36, 17, '#ffd60a', 'center');
  state.standings.forEach((r, i) => {
    const y = 64 + i * 27;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,214,90,0.28)';
      ctx.beginPath(); ctx.roundRect(VIEW_W - 218, y - 12, 192, 24, 7); ctx.fill();
    }
    ctx.fillStyle = r.def.sail;
    ctx.beginPath(); ctx.arc(VIEW_W - 198, y, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${i + 1}  ${r.def.name}`, VIEW_W - 182, y + 1, 19,
         r.isPlayer ? '#ffd60a' : '#fff3e0', 'left', 800);
    if (r.finished) text(ctx, '🏁', VIEW_W - 44, y, 16, '#fff', 'center');
  });
  drawMinimap(ctx, state);
  drawMeters(ctx, state);
  if (state.banner && state.bannerT > 0) {
    const scale = 1 + Math.max(0, state.bannerT - 1.7) * 0.7;
    ctx.save();
    ctx.translate(VIEW_W / 2, 168);
    ctx.scale(scale, scale);
    text(ctx, state.banner, 0, 0, 54, state.bannerColor || '#ffd60a', 'center');
    ctx.restore();
  }
  if (state.drafting) {
    text(ctx, '💨 SLIPSTREAM! SAIL CHARGING', VIEW_W / 2, 222, 27, '#a0f0ff', 'center');
  }
  if (state.crosswind.warning) {
    text(ctx, '⚠ CROSSWIND INCOMING ⚠', VIEW_W / 2, 222, 27, '#ffb3a0', 'center');
  } else if (state.crosswind.active) {
    const arrow = state.crosswind.dir > 0 ? 'CROSSWIND ▶▶▶' : '◀◀◀ CROSSWIND';
    text(ctx, arrow, VIEW_W / 2, 222, 30, '#ffb3a0', 'center');
  }
  if (state.paused) {
    ctx.fillStyle = 'rgba(16,14,44,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 30, 72, '#fff3e0', 'center');
    text(ctx, 'P resume · R restart · M mute', VIEW_W / 2, VIEW_H / 2 + 34, 26, '#7df0e0', 'center', 800);
  }
  if (state.muted) text(ctx, '🔇 MUTED (M)', 36, VIEW_H - 24, 18, 'rgba(255,243,224,0.85)');
}

function drawMinimap(ctx, state) {
  const x = 18, y = VIEW_H - 196, w = 178, h = 150;
  panel(ctx, x, y, w, h, 0.55);
  text(ctx, 'SKY CIRCUIT', x + w / 2, y + 18, 14, '#ffd60a', 'center');
  const px = (pt) => x + 16 + pt.x * (w - 32);
  const py = (pt) => y + 32 + pt.y * (h - 46);
  ctx.strokeStyle = 'rgba(125,240,224,0.9)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  minimapPoints.forEach((pt, i) => (i === 0 ? ctx.moveTo(px(pt), py(pt)) : ctx.lineTo(px(pt), py(pt))));
  ctx.closePath(); ctx.stroke();
  // Start tick.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px(minimapPoints[0]) - 3, py(minimapPoints[0]) - 3, 6, 6);
  for (const r of state.racers) {
    const frac = (((r.z % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH) / LAP_LENGTH;
    const pt = minimapPoints[Math.floor(frac * minimapPoints.length) % minimapPoints.length];
    ctx.fillStyle = r.def.sail;
    ctx.strokeStyle = r.isPlayer ? '#ffffff' : 'rgba(20,18,50,0.7)';
    ctx.lineWidth = r.isPlayer ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(px(pt), py(pt), r.isPlayer ? 7 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawMeters(ctx, state) {
  const p = state.player;
  const x = VIEW_W - 330, y = VIEW_H - 132;
  panel(ctx, x, y, 312, 114);
  // Speed.
  const kmh = Math.round(p.speed * 0.032);
  text(ctx, `${kmh}`, x + 26, y + 40, 48, '#fff3e0');
  text(ctx, 'km/h', x + 118, y + 52, 19, 'rgba(255,243,224,0.75)', 'left', 800);
  // Item slot.
  const ix = x + 196, iy = y + 14;
  ctx.fillStyle = 'rgba(255,243,224,0.14)';
  ctx.strokeStyle = state.item ? ITEMS[state.item].color : 'rgba(255,243,224,0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(ix, iy, 98, 58, 12); ctx.fill(); ctx.stroke();
  if (state.rouletteT > 0) {
    const keys = Object.keys(ITEMS);
    const flick = keys[Math.floor(state.time * 14) % keys.length];
    text(ctx, ITEMS[flick].icon, ix + 49, iy + 30, 36, '#fff', 'center');
  } else if (state.item) {
    text(ctx, ITEMS[state.item].icon, ix + 49, iy + 26, 34, '#fff', 'center');
    text(ctx, 'SPACE!', ix + 49, iy + 50, 14, ITEMS[state.item].color, 'center');
  } else {
    text(ctx, 'ITEM', ix + 49, iy + 30, 17, 'rgba(255,243,224,0.55)', 'center', 800);
  }
  // Sail Charge meter: fills by drafting, tailwind lanes, tack-drifting.
  if (p.boostT > 0) text(ctx, '⛵ SAIL SURGE!', x + 26, y + 84, 17, '#ffd60a', 'left');
  else text(ctx, '⛵ SAIL CHARGE', x + 26, y + 84, 16, '#7df0e0', 'left', 800);
  const bx = x + 26, by = y + 94, bw = 260, bh = 13;
  ctx.fillStyle = 'rgba(255,243,224,0.18)';
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6); ctx.fill();
  const frac = Math.min(1, state.sail / SAIL_MAX);
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, '#2ec4b6'); g.addColorStop(0.7, '#ffd60a'); g.addColorStop(1, '#ff5d8f');
  ctx.fillStyle = g;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(bx, by, bw * frac, bh, 6); ctx.fill();
  }
  if (state.drafting) text(ctx, 'DRAFTING +', x + 286, y + 84, 15, '#a0f0ff', 'right');
}

export function drawCountdown(ctx, state) {
  // Start lights gantry.
  const cx = VIEW_W / 2, cy = 128;
  panel(ctx, cx - 190, cy - 52, 380, 104, 0.72);
  const lit = state.countdown > 2 ? 1 : state.countdown > 1 ? 2 : state.countdown > 0 ? 3 : 0;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = state.countdown <= 0 ? '#2ee66b' : i < lit ? '#ff4040' : 'rgba(255,255,255,0.18)';
    ctx.strokeStyle = 'rgba(255,243,224,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx - 92 + i * 92, cy - 8, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  text(ctx, state.countdown > 0 ? 'READY…' : 'GO! GO! GO!', cx, cy + 38, 26,
       state.countdown > 0 ? '#fff3e0' : '#2ee66b', 'center');
}

export function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(18,16,52,0.34)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'ZEPHYR SAIL GP', VIEW_W / 2, 104, 88, '#ffd60a', 'center');
  text(ctx, '⛵ Kite-sail kart racing above the clouds ⛵', VIEW_W / 2, 158, 30, '#fff3e0', 'center', 800);
  panel(ctx, VIEW_W / 2 - 430, 196, 860, 168, 0.66);
  const lines = [
    '8 racers · 3 laps · you start 8th — draft the pack to charge your sail!',
    '💨 Slipstream a rival, ride gold TAILWIND lanes, tack-drift (SHIFT) → SAIL SURGE',
    '🌀 Crates deal comebacks · ⚠ crosswinds shove everyone · lavender SKYBRIDGE shortcut',
    'Arrows / WASD drive · SPACE item · SHIFT drift · P pause · M mute · R restart',
  ];
  lines.forEach((line, i) => text(ctx, line, VIEW_W / 2, 232 + i * 38, 23,
    i === 0 ? '#7df0e0' : '#fff3e0', 'center', 800));
  const pulse = 1 + Math.sin(state.time * 4) * 0.04;
  ctx.save(); ctx.translate(VIEW_W / 2, 428); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63b2e';
  ctx.strokeStyle = '#fff3e0'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-210, -36, 420, 72, 18); ctx.fill(); ctx.stroke();
  text(ctx, '▶  START RACE  (ENTER)', 0, 2, 34, '#ffffff', 'center');
  ctx.restore();
}

export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(16,14,44,0.52)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const p = state.player;
  const title = p.place === 1 ? '🏆 YOU WIN THE DAWN GP!' : `🏁 FINISHED ${ORDINAL[p.place - 1]}`;
  text(ctx, title, VIEW_W / 2, 92, 58, p.place <= 3 ? '#ffd60a' : '#fff3e0', 'center');
  text(ctx, `Best lap ${fmtTime(p.bestLap)} · Crates ${state.cratesTaken} · Sail Surges ${state.surges}`,
       VIEW_W / 2, 140, 24, '#7df0e0', 'center', 800);
  panel(ctx, VIEW_W / 2 - 300, 168, 600, 8 * 44 + 30, 0.78);
  state.results.forEach((r, i) => {
    const y = 202 + i * 44;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,214,90,0.3)';
      ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - 284, y - 19, 568, 38, 9); ctx.fill();
    }
    ctx.fillStyle = r.def.sail;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 248, y, 13, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${ORDINAL[i]}`, VIEW_W / 2 - 214, y, 27, i === 0 ? '#ffd60a' : '#fff3e0');
    text(ctx, r.def.name, VIEW_W / 2 - 128, y, 27, r.isPlayer ? '#ffd60a' : '#fff3e0');
    text(ctx, r.finishTime !== null ? fmtTime(r.finishTime) : 'DNF', VIEW_W / 2 + 252, y, 25,
         'rgba(255,243,224,0.9)', 'right', 800);
  });
  text(ctx, 'ENTER / R — race again', VIEW_W / 2, 168 + 8 * 44 + 62, 28, '#fff3e0', 'center');
}
