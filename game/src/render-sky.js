// Chase-camera renderer: projects the floating sky-ribbon segment by
// segment over a dawn cloud sea, then draws kite-sail karts, crates,
// storm puffs, rainbow gates, islands and balloons far-to-near so the
// pack reads big and clear even at thumbnail size.

import { segments, SEG_LEN, SEG_COUNT, LAP_LENGTH, heightAt, sceneryFor } from './sky-track.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const ROAD_HALF = 2050;       // world half-width of the ribbon
const CAM_HEIGHT = 1080;
const CAM_DEPTH = 0.86;
const DRAW_SEGS = 92;
const HORIZON = 318;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class SkyRenderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.segScreen = new Map(); // lap segment index -> projected p1/p2
  }

  draw(state) {
    const { ctx } = this;
    const { player, raceTime } = state;
    this.drawSky(state);
    this.drawCloudSea(state);
    const camZ = player.z - 1250;
    const camY = CAM_HEIGHT + heightAt(camZ);
    const camX = player.x * ROAD_HALF * 0.68;
    const baseIndex = Math.floor((((camZ % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH) / SEG_LEN);
    const basePercent = ((((camZ % SEG_LEN) + SEG_LEN) % SEG_LEN)) / SEG_LEN;
    let x = 0, dx = -(segments[baseIndex].curve * basePercent);
    let maxY = VIEW_H;
    this.segScreen.clear();
    const projected = [];
    for (let n = 0; n < DRAW_SEGS; n++) {
      const seg = segments[(baseIndex + n) % SEG_COUNT];
      const looped = baseIndex + n >= SEG_COUNT;
      const z1 = (baseIndex + n) * SEG_LEN + (looped ? 0 : 0);
      const worldZ1 = n * SEG_LEN - basePercent * SEG_LEN;
      const p1 = this.project(x, seg.y1, worldZ1, camX, camY);
      const p2 = this.project(x + dx, seg.y2, worldZ1 + SEG_LEN, camX, camY);
      x += dx; dx += seg.curve;
      if (p1.camZ <= CAM_DEPTH || p2.screenY >= p1.screenY || p2.screenY >= maxY) {
        if (p1.camZ > CAM_DEPTH) this.segScreen.set(seg.index, { p1, p2, seg });
        continue;
      }
      this.segScreen.set(seg.index, { p1, p2, seg });
      projected.push({ seg, p1, p2, n });
      maxY = p1.screenY;
    }
    // Paint far-to-near so each segment's floating underside tucks
    // behind the ribbon in front of it instead of flooding it purple.
    for (let i = projected.length - 1; i >= 0; i--) {
      const { seg, p1, p2 } = projected[i];
      this.drawSegment(state, seg, p1, p2);
    }
    // Entities far-to-near.
    const sprites = [];
    for (const { seg, p1 } of projected) {
      const sc = sceneryFor(seg.index);
      if (sc) sprites.push({ z: p1.camZ, kind: sc.kind, seg, p: p1, x: sc.side * sc.off, scale: sc.scale });
      if (seg.arch) sprites.push({ z: p1.camZ, kind: 'arch', seg, p: p1, x: 0 });
      if (seg.banner) sprites.push({ z: p1.camZ, kind: 'banner', seg, p: p1, x: -1.55, text: seg.banner });
      if (seg.crateRow) seg.crateRow.forEach((cx) => sprites.push({ z: p1.camZ, kind: 'crate', seg, p: p1, x: cx }));
      if (seg.puff !== null) sprites.push({ z: p1.camZ, kind: 'puff', seg, p: p1, x: seg.puff });
      if (seg.ring) sprites.push({ z: p1.camZ, kind: 'ring', seg, p: p1, x: 0 });
    }
    for (const r of state.racers) {
      if (r.isPlayer) continue;
      const rel = r.z - player.z;
      if (rel < 140 || rel > DRAW_SEGS * SEG_LEN) continue;
      const pos = this.screenPosFor(r.z, r.x, player);
      if (pos) sprites.push({ z: pos.camZ, kind: 'kart', racer: r, pos });
    }
    for (const orb of state.orbs) {
      const pos = this.screenPosFor(orb.z, orb.x, player);
      if (pos) sprites.push({ z: pos.camZ, kind: 'orb', pos });
    }
    for (const a of state.anchors) {
      const pos = this.screenPosFor(a.z, a.x, player);
      if (pos) sprites.push({ z: pos.camZ, kind: 'anchor', pos });
    }
    sprites.sort((a, b) => b.z - a.z);
    for (const s of sprites) {
      // Gates/rings/crates loom absurdly when the camera is inside them.
      if (s.z < 1150 && s.kind !== 'kart' && s.kind !== 'orb') continue;
      this.drawSprite(state, s);
    }
    if (state.drafting) this.drawSlipstream(state);
    this.drawPlayerKart(state);
    this.drawParticles(state);
    if (state.crosswind.active) this.drawGustStreaks(state);
    void raceTime;
  }

  project(worldX, worldY, camZ, camX, camY) {
    const scale = CAM_DEPTH / Math.max(1, camZ);
    return {
      camZ, scale,
      screenX: VIEW_W / 2 + scale * (worldX - camX) * (VIEW_W / 2),
      screenY: HORIZON - scale * (worldY - camY) * (VIEW_H / 2),
      screenW: scale * ROAD_HALF * (VIEW_W / 2),
    };
  }

  // Screen position of a world (z, lateral x) using the segment table
  // built this frame; null when off the drawn ribbon.
  screenPosFor(z, lateralX, player) {
    const wrapped = ((z % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH;
    const idx = Math.floor(wrapped / SEG_LEN);
    const entry = this.segScreen.get(idx);
    if (!entry) return null;
    const t = (wrapped % SEG_LEN) / SEG_LEN;
    const { p1, p2 } = entry;
    const scale = lerp(p1.scale, p2.scale, t);
    return {
      camZ: lerp(p1.camZ, p2.camZ, t),
      scale,
      x: lerp(p1.screenX, p2.screenX, t) + lateralX * lerp(p1.screenW, p2.screenW, t),
      y: lerp(p1.screenY, p2.screenY, t),
      w: lerp(p1.screenW, p2.screenW, t),
    };
  }

  drawSky(state) {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 130);
    g.addColorStop(0, '#232a63');
    g.addColorStop(0.42, '#6a4a9e');
    g.addColorStop(0.72, '#e87a7a');
    g.addColorStop(1, '#ffd9a0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Fading stars up top.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 70; i++) {
      const sx = (i * 173.3) % VIEW_W, sy = (i * 97.7) % 170;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(state.time * 1.4 + i));
      ctx.globalAlpha = tw * (1 - sy / 200);
      ctx.fillRect(sx, sy, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
    // Dawn sun, low and huge, drifting against the curves.
    const sunX = VIEW_W * 0.72 - state.player.x * 60 - state.curveLean * 130;
    const sunY = HORIZON - 58;
    const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 300);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.25, 'rgba(255,190,120,0.55)');
    glow.addColorStop(1, 'rgba(255,160,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 320, sunY - 320, 640, 640);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(sunX, sunY, 54, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath(); ctx.arc(sunX, sunY + 16, 54, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
    // Birds riding the dawn thermals.
    ctx.strokeStyle = 'rgba(35,30,80,0.8)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 7; i++) {
      const bx = ((i * 211 + state.time * (14 + i * 3)) % (VIEW_W + 120)) - 60;
      const by = 92 + (i % 3) * 34 + Math.sin(state.time * 2 + i * 2) * 6;
      const flap = Math.sin(state.time * 7 + i * 1.8) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 13, by + flap);
      ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
      ctx.stroke();
    }
  }

  drawCloudSea(state) {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, HORIZON - 30, 0, VIEW_H);
    g.addColorStop(0, '#ffe3c2');
    g.addColorStop(0.35, '#f7c8d8');
    g.addColorStop(1, '#8d7fc4');
    ctx.fillStyle = g;
    ctx.fillRect(0, HORIZON - 6, VIEW_W, VIEW_H - HORIZON + 6);
    // Layered cloud puffs scrolling with race distance; nearer = bigger.
    const scroll = state.player.z * 0.012;
    for (let layer = 0; layer < 4; layer++) {
      const baseY = HORIZON + 16 + layer * 92;
      const size = 46 + layer * 58;
      const speed = 0.25 + layer * 0.55;
      ctx.fillStyle = ['rgba(255,240,225,0.85)', 'rgba(255,225,230,0.8)',
                       'rgba(240,215,245,0.75)', 'rgba(215,200,245,0.7)'][layer];
      for (let i = -2; i < 12; i++) {
        const seed = i * 37.7 + layer * 91.3;
        const cx = ((i * 173 - (scroll * speed + state.curveLean * 90 * (layer + 1))) % (VIEW_W + 360) + VIEW_W + 360) % (VIEW_W + 360) - 180;
        const cy = baseY + Math.sin(seed) * 16;
        this.cloudPuff(cx, cy, size * (0.8 + 0.35 * Math.abs(Math.sin(seed * 2.1))));
      }
    }
  }

  cloudPuff(cx, cy, r) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.7, r * 0.52, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - r * 0.8, cy + r * 0.1, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.85, cy + r * 0.08, r * 1.0, r * 0.44, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.1, cy - r * 0.3, r * 1.05, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  poly(points, color) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath(); ctx.fill();
  }

  drawSegment(state, seg, p1, p2) {
    const band = Math.floor(seg.index / 3) % 2 === 0;
    const x1 = p1.screenX, y1 = p1.screenY, w1 = p1.screenW;
    const x2 = p2.screenX, y2 = p2.screenY, w2 = p2.screenW;
    // Ribbon underside: the floating island slab beneath the track.
    const thick1 = Math.max(2, w1 * 0.1), thick2 = Math.max(1, w2 * 0.1);
    this.poly([[x1 - w1 * 1.04, y1], [x1 + w1 * 1.04, y1],
               [x1 + w1 * 0.86, y1 + thick1], [x1 - w1 * 0.86, y1 + thick1]],
              band ? '#5b4a8a' : '#52427e');
    // Edge stripes: cream and coral, alternating by band.
    const edge = band ? '#fff3e0' : '#ff6b5e';
    this.poly([[x1 - w1 * 1.08, y1], [x1 - w1 * 0.94, y1], [x2 - w2 * 0.94, y2], [x2 - w2 * 1.08, y2]], edge);
    this.poly([[x1 + w1 * 0.94, y1], [x1 + w1 * 1.08, y1], [x2 + w2 * 1.08, y2], [x2 + w2 * 0.94, y2]], edge);
    // Main ribbon: dawn teal, banded for speed sensation.
    this.poly([[x1 - w1, y1], [x1 + w1, y1], [x2 + w2, y2], [x2 - w2, y2]],
              band ? '#14b8a6' : '#0da08e');
    // Skybridge shortcut: a lavender side ribbon peeling off right.
    if (seg.shortcut) {
      this.poly([[x1 + w1 * 0.78, y1], [x1 + w1 * 1.34, y1 - w1 * 0.05],
                 [x2 + w2 * 1.34, y2 - w2 * 0.05], [x2 + w2 * 0.78, y2]],
                band ? '#c77dff' : '#b565e8');
      this.poly([[x1 + w1 * 1.28, y1 - w1 * 0.05], [x1 + w1 * 1.38, y1 - w1 * 0.05],
                 [x2 + w2 * 1.38, y2 - w2 * 0.05], [x2 + w2 * 1.28, y2 - w2 * 0.05]], '#fff3e0');
    }
    // Tailwind lane: glowing gold strip with chevrons.
    if (seg.windLane) {
      const c = seg.windLane;
      this.poly([[x1 + (c - 0.2) * w1, y1], [x1 + (c + 0.2) * w1, y1],
                 [x2 + (c + 0.2) * w2, y2], [x2 + (c - 0.2) * w2, y2]],
                'rgba(255,209,102,0.55)');
      if (seg.index % 3 === 0 && w1 > 26) {
        this.poly([[x1 + (c - 0.15) * w1, y1], [x1 + c * w1, y1 - w1 * 0.07],
                   [x1 + (c + 0.15) * w1, y1], [x1 + c * w1, y1 + w1 * 0.025]],
                  'rgba(255,243,224,0.95)');
      }
    }
    // Centre dashes.
    if (band) {
      this.poly([[x1 - w1 * 0.022, y1], [x1 + w1 * 0.022, y1],
                 [x2 + w2 * 0.022, y2], [x2 - w2 * 0.022, y2]], 'rgba(255,255,255,0.75)');
    }
    // Start / finish checkers.
    if (seg.index < 2) {
      const cols = 8;
      for (let c = 0; c < cols; c++) {
        const a = -1 + (c / cols) * 2, b = -1 + ((c + 1) / cols) * 2;
        this.poly([[x1 + a * w1, y1], [x1 + b * w1, y1], [x2 + b * w2, y2], [x2 + a * w2, y2]],
                  (c + seg.index) % 2 ? '#23233a' : '#ffffff');
      }
    }
    void state;
  }

  drawSprite(state, s) {
    const { ctx } = this;
    if (s.kind === 'kart') {
      const r = s.racer;
      const w = clamp(s.pos.scale * 880 * (VIEW_W / 2), 8, 340);
      this.drawKart(s.pos.x, s.pos.y, w, r.def, {
        lean: clamp(-r.steerVis || 0, -1, 1), spin: r.spinT > 0 ? (1.1 - r.spinT) * 9 : 0,
        shield: r.shieldT > 0, boost: r.boostT > 0, time: state.time + r.index,
        name: w > 62 ? r.def.name : null, place: r.place,
      });
      return;
    }
    const p = s.p || s.pos;
    const scale = p.scale;
    const sx = (s.pos ? s.pos.x : p.screenX + s.x * p.screenW);
    const sy = s.pos ? s.pos.y : p.screenY;
    const unit = scale * (VIEW_W / 2); // pixels per world unit
    if (s.kind === 'crate') {
      const bob = Math.sin(state.time * 3.4 + s.seg.index) * unit * 55;
      const w = clamp(unit * 430, 3, 120);
      const y = sy - unit * 330 + bob;
      ctx.save(); ctx.translate(sx, y); ctx.rotate(Math.sin(state.time * 2 + s.seg.index) * 0.16);
      const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
      g.addColorStop(0, '#ffe66d'); g.addColorStop(1, '#ff9f1c');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#fff3e0'; ctx.lineWidth = Math.max(1.5, w * 0.07);
      ctx.beginPath(); ctx.roundRect(-w / 2, -w / 2, w, w, w * 0.18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7b2d8b';
      ctx.font = `900 ${w * 0.72}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, w * 0.04);
      ctx.restore();
      // Glow halo so crates read before you reach them.
      ctx.fillStyle = 'rgba(255,214,90,0.22)';
      ctx.beginPath(); ctx.arc(sx, y, w * 0.85, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'puff') {
      const w = clamp(unit * 760, 4, 210);
      ctx.fillStyle = 'rgba(38,34,72,0.92)';
      this.cloudPuff(sx, sy - w * 0.22, w * 0.42);
      ctx.fillStyle = '#ffd60a';
      const bolt = w * 0.16;
      ctx.beginPath();
      ctx.moveTo(sx + bolt * 0.4, sy - w * 0.42);
      ctx.lineTo(sx - bolt * 0.5, sy - w * 0.05);
      ctx.lineTo(sx + bolt * 0.05, sy - w * 0.05);
      ctx.lineTo(sx - bolt * 0.4, sy + w * 0.3);
      ctx.lineTo(sx + bolt * 0.7, sy - w * 0.14);
      ctx.lineTo(sx + bolt * 0.15, sy - w * 0.14);
      ctx.closePath(); ctx.fill();
    } else if (s.kind === 'ring') {
      const w = p.screenW * 0.92, h = w * 0.62;
      ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = clamp(unit * 90, 2, 16);
      ctx.beginPath(); ctx.ellipse(p.screenX, sy - h * 0.72, w, h, 0, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,243,224,0.9)'; ctx.lineWidth = clamp(unit * 34, 1, 6);
      ctx.beginPath(); ctx.ellipse(p.screenX, sy - h * 0.72, w * 0.94, h * 0.94, 0, Math.PI, Math.PI * 2); ctx.stroke();
    } else if (s.kind === 'arch') {
      const w = p.screenW * 1.18, h = w * 0.78;
      const colors = ['#ff5d5d', '#ff9f1c', '#ffd60a', '#2ec4b6', '#4cc9f0', '#c77dff'];
      colors.forEach((c, i) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = clamp(unit * 95, 2, 20);
        ctx.beginPath();
        ctx.ellipse(p.screenX, sy, w - i * unit * 95, h - i * unit * 62, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      });
      // Clouds anchoring the rainbow feet.
      ctx.fillStyle = 'rgba(255,243,230,0.95)';
      this.cloudPuff(p.screenX - w, sy, clamp(unit * 330, 3, 90));
      this.cloudPuff(p.screenX + w, sy, clamp(unit * 330, 3, 90));
    } else if (s.kind === 'banner') {
      const w = clamp(unit * 1500, 6, 330);
      if (w < 40) return;
      const y = sy - unit * 980;
      ctx.fillStyle = '#5b4a8a';
      ctx.fillRect(sx - w * 0.02, y, w * 0.045, unit * 980);
      ctx.fillStyle = '#fff3e0';
      ctx.strokeStyle = '#e63b2e'; ctx.lineWidth = Math.max(2, w * 0.02);
      ctx.beginPath(); ctx.roundRect(sx - w / 2, y - w * 0.17, w, w * 0.34, w * 0.05); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#232a63';
      ctx.font = `900 ${w * 0.115}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.text, sx, y);
    } else if (s.kind === 'island' || s.kind === 'lighthouse') {
      const w = clamp(unit * 1950 * s.scale, 6, 330);
      const y = sy + unit * 260 + Math.sin(state.time * 0.5 + s.seg.index) * unit * 40;
      // Floating island: grassy top, rocky cone beneath.
      this.poly([[sx - w / 2, y], [sx + w / 2, y], [sx + w * 0.12, y + w * 0.52], [sx - w * 0.16, y + w * 0.4]], '#7a5c48');
      ctx.fillStyle = '#3fae6a';
      ctx.beginPath(); ctx.ellipse(sx, y, w / 2, w * 0.13, 0, 0, Math.PI * 2); ctx.fill();
      if (s.kind === 'lighthouse') {
        const tw = w * 0.16, th = w * 0.62;
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i % 2 ? '#ffffff' : '#e63b2e';
          ctx.fillRect(sx - tw / 2, y - th + (th / 4) * i, tw, th / 4);
        }
        ctx.fillStyle = '#ffd60a';
        ctx.beginPath(); ctx.arc(sx, y - th - tw * 0.3, tw * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,214,90,0.25)';
        ctx.beginPath();
        ctx.moveTo(sx, y - th - tw * 0.3);
        ctx.lineTo(sx + w * (0.9 + 0.3 * Math.sin(state.time * 0.8)), y - th - w * 0.24);
        ctx.lineTo(sx + w * (0.9 + 0.3 * Math.sin(state.time * 0.8)), y - th + w * 0.1);
        ctx.closePath(); ctx.fill();
      } else {
        // Round dawn trees.
        for (const [ox, s2] of [[-0.24, 0.2], [0.05, 0.27], [0.3, 0.17]]) {
          ctx.fillStyle = '#6b4a2f';
          ctx.fillRect(sx + ox * w - w * 0.018, y - w * s2 * 0.8, w * 0.036, w * s2 * 0.8);
          ctx.fillStyle = '#2f9e5f';
          ctx.beginPath(); ctx.arc(sx + ox * w, y - w * s2, w * s2 * 0.62, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff9fbe';
          ctx.beginPath(); ctx.arc(sx + ox * w - w * s2 * 0.3, y - w * s2 * 1.18, w * s2 * 0.3, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (s.kind === 'balloon') {
      const w = clamp(unit * 1500 * s.scale, 5, 250);
      const y = sy - unit * 1500 + Math.sin(state.time * 0.7 + s.seg.index * 2) * unit * 90;
      const stripes = ['#ff5d8f', '#ffd60a', '#2ec4b6', '#4cc9f0'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = stripes[i];
        ctx.beginPath();
        ctx.ellipse(sx, y, w * 0.5 * (1 - Math.abs(i - 1.5) * 0.34), w * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(60,40,30,0.8)'; ctx.lineWidth = Math.max(1, w * 0.02);
      ctx.beginPath();
      ctx.moveTo(sx - w * 0.3, y + w * 0.45); ctx.lineTo(sx - w * 0.16, y + w * 0.78);
      ctx.moveTo(sx + w * 0.3, y + w * 0.45); ctx.lineTo(sx + w * 0.16, y + w * 0.78);
      ctx.stroke();
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(sx - w * 0.17, y + w * 0.78, w * 0.34, w * 0.26);
    } else if (s.kind === 'orb') {
      const w = clamp(unit * 520, 4, 110);
      const y = sy - unit * 420;
      ctx.strokeStyle = '#4cc9f0'; ctx.lineWidth = Math.max(2, w * 0.09);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(sx, y, w * (0.5 - i * 0.13), state.time * 9 + i * 2.1, state.time * 9 + i * 2.1 + 4.2);
        ctx.stroke();
      }
      ctx.fillStyle = '#e0f6ff';
      ctx.beginPath(); ctx.arc(sx, y, w * 0.16, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'anchor') {
      const w = clamp(unit * 620, 4, 130);
      ctx.fillStyle = 'rgba(38,34,72,0.9)';
      this.cloudPuff(sx, sy - w * 0.1, w * 0.36);
      ctx.fillStyle = '#ffd60a';
      ctx.font = `900 ${w * 0.8}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚓', sx, sy - w * 0.28);
    }
  }

  // A kite-sail kart seen from behind: boat hull, fat wheels, helmeted
  // driver and the big triangular sail that is the game's silhouette.
  drawKart(x, y, w, def, opts = {}) {
    const { ctx } = this;
    const h = w * 1.18;
    ctx.save();
    ctx.translate(x, y);
    if (opts.spin) ctx.rotate(Math.sin(opts.spin) * 0.9);
    ctx.rotate((opts.lean || 0) * 0.14);
    // Shadow on the ribbon.
    ctx.fillStyle = 'rgba(20,30,70,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -w * 0.02, w * 0.52, w * 0.11, 0, 0, Math.PI * 2); ctx.fill();
    if (opts.boost) {
      const flick = 0.8 + 0.35 * Math.sin((opts.time || 0) * 40);
      for (const side of [-1, 1]) {
        const g = ctx.createLinearGradient(0, 0, 0, w * 0.55 * flick);
        g.addColorStop(0, 'rgba(255,214,90,0.95)');
        g.addColorStop(0.5, 'rgba(255,120,60,0.75)');
        g.addColorStop(1, 'rgba(255,80,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(side * w * 0.3 - w * 0.09, -w * 0.06);
        ctx.lineTo(side * w * 0.3 + w * 0.09, -w * 0.06);
        ctx.lineTo(side * w * 0.3, w * 0.55 * flick);
        ctx.closePath(); ctx.fill();
      }
    }
    // Wheels.
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#23233a';
      ctx.beginPath(); ctx.roundRect(side * w * 0.42 - w * 0.11, -w * 0.3, w * 0.22, w * 0.32, w * 0.07); ctx.fill();
      ctx.fillStyle = def.trim;
      ctx.beginPath(); ctx.arc(side * w * 0.42, -w * 0.14, w * 0.055, 0, Math.PI * 2); ctx.fill();
    }
    // Hull: a little sky-boat body.
    ctx.fillStyle = def.hull;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -w * 0.08);
    ctx.quadraticCurveTo(-w * 0.5, -w * 0.42, -w * 0.3, -w * 0.46);
    ctx.lineTo(w * 0.3, -w * 0.46);
    ctx.quadraticCurveTo(w * 0.5, -w * 0.42, w * 0.46, -w * 0.08);
    ctx.quadraticCurveTo(0, w * 0.06, -w * 0.46, -w * 0.08);
    ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.fillRect(-w * 0.34, -w * 0.5, w * 0.68, w * 0.09);
    // Driver: shoulders + helmet, offset left of the mast so the
    // sail never hides them.
    ctx.fillStyle = def.sail;
    ctx.beginPath(); ctx.ellipse(-w * 0.16, -w * 0.52, w * 0.2, w * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.beginPath(); ctx.arc(-w * 0.16, -w * 0.72, w * 0.155, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = def.hull;
    ctx.beginPath(); ctx.arc(-w * 0.16, -w * 0.72, w * 0.155, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    ctx.fillStyle = '#23233a';
    ctx.fillRect(-w * 0.29, -w * 0.76, w * 0.26, w * 0.055);
    // Mast + kite sail: the big readable triangle, bellied by wind.
    const mastTop = -h;
    const belly = Math.sin((opts.time || 0) * 5) * w * 0.03 + (opts.boost ? w * 0.06 : 0);
    ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = Math.max(2, w * 0.035);
    ctx.beginPath(); ctx.moveTo(0, -w * 0.4); ctx.lineTo(0, mastTop); ctx.stroke();
    const sailGrad = ctx.createLinearGradient(0, mastTop, 0, -w * 0.35);
    sailGrad.addColorStop(0, def.sail);
    sailGrad.addColorStop(1, def.trim);
    ctx.fillStyle = sailGrad;
    ctx.beginPath();
    ctx.moveTo(0, mastTop);
    ctx.quadraticCurveTo(w * 0.62 + belly, -h * 0.62, w * 0.52, -w * 0.38);
    ctx.quadraticCurveTo(w * 0.2, -w * 0.3, 0, -w * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(35,35,58,0.35)'; ctx.lineWidth = Math.max(1.2, w * 0.014);
    ctx.stroke();
    // Sail stripes + emblem.
    ctx.save(); ctx.clip();
    ctx.fillStyle = def.hull;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.82); ctx.lineTo(w * 0.6, -h * 0.66); ctx.lineTo(w * 0.6, -h * 0.52); ctx.lineTo(0, -h * 0.64);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(w * 0.2, -h * 0.78, w * 0.085, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Pennant flag streaming from the masthead.
    ctx.fillStyle = def.hull;
    const wave = Math.sin((opts.time || 0) * 9) * w * 0.04;
    ctx.beginPath();
    ctx.moveTo(0, mastTop);
    ctx.quadraticCurveTo(w * 0.2, mastTop + wave, w * 0.34, mastTop + w * 0.05 + wave);
    ctx.quadraticCurveTo(w * 0.16, mastTop + w * 0.09, 0, mastTop + w * 0.11);
    ctx.closePath(); ctx.fill();
    if (opts.shield) {
      ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      ctx.lineWidth = Math.max(2, w * 0.03);
      ctx.fillStyle = 'rgba(255,209,102,0.14)';
      ctx.beginPath(); ctx.ellipse(0, -h * 0.52, w * 0.66, h * 0.56, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    if (opts.name) {
      ctx.font = `800 ${clamp(w * 0.17, 11, 26)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      const label = `${opts.place ? opts.place + ' ' : ''}${opts.name}`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(24,22,58,0.72)';
      ctx.beginPath(); ctx.roundRect(x - tw / 2 - 8, y - h - clamp(w * 0.3, 20, 46), tw + 16, clamp(w * 0.24, 18, 34), 8); ctx.fill();
      ctx.fillStyle = '#fff3e0';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y - h - clamp(w * 0.3, 20, 46) + clamp(w * 0.24, 18, 34) / 2 + 1);
    }
  }

  drawPlayerKart(state) {
    const p = state.player;
    const bounce = Math.abs(Math.sin(state.time * 9)) * (p.speed > 400 ? 4 : 1.5);
    const x = VIEW_W / 2 + p.x * 118 - state.steerVis * 26;
    const y = VIEW_H - 44 - bounce + (state.screen === 'title' ? 6 : 0);
    this.drawKart(x, y, 288, p.def, {
      lean: state.steerVis, spin: p.spinT > 0 ? (1.1 - p.spinT) * 9 : 0,
      shield: p.shieldT > 0, boost: p.boostT > 0, time: state.time,
    });
    // Cloud spray when riding off the ribbon edge.
    if (Math.abs(p.x) > 1 && p.speed > 800) {
      this.ctx.fillStyle = 'rgba(255,243,230,0.8)';
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI;
        this.cloudPuff(x + Math.cos(a) * 150, y - Math.sin(a) * 26, 26 + (i % 3) * 10);
      }
    }
  }

  drawSlipstream(state) {
    const { ctx } = this;
    const target = state.drafting;
    const pos = this.screenPosFor(target.z, target.x, state.player);
    if (!pos) return;
    ctx.strokeStyle = 'rgba(160,240,255,0.75)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -state.time * 260;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(pos.x + side * pos.w * 0.16, pos.y - pos.w * 0.24);
      ctx.quadraticCurveTo(VIEW_W / 2 + side * 190, (pos.y + VIEW_H) / 2,
                           VIEW_W / 2 + side * 150, VIEW_H - 190);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  drawGustStreaks(state) {
    const { ctx } = this;
    const dir = state.crosswind.dir;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const y = 150 + ((i * 67 + state.time * 40) % 430);
      const x = ((i * 239 + state.time * 900 * dir) % (VIEW_W + 300) + VIEW_W + 300) % (VIEW_W + 300) - 150;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dir * (70 + (i % 4) * 26), y + 8);
      ctx.stroke();
    }
  }

  drawParticles(state) {
    const { ctx } = this;
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      if (pt.rect) {
        ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot || 0);
        ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
