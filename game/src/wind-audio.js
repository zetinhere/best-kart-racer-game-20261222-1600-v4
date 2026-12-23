// Procedural WebAudio: a breezy dawn arpeggio loop, sail-flap engine hum
// that rises with speed, and little synthesized race sounds. No assets,
// everything is oscillators and filtered noise, created on first input.

export class WindAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = 0;
    this.step = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: sawtooth through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    // Wind rush: looping filtered noise, gain follows speed + drafting.
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.windSrc = this.ctx.createBufferSource();
    this.windSrc.buffer = buf; this.windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 900; this.windFilter.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSrc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  blip(kind) {
    if (!this.ctx) return;
    if (kind === 'count') this.tone(440, 0.16, 'square', 0.12);
    if (kind === 'go') { this.tone(880, 0.4, 'square', 0.16); this.tone(1320, 0.4, 'sine', 0.12, null, 0.05); }
    if (kind === 'crate') { this.tone(990, 0.1, 'triangle', 0.18); this.tone(1480, 0.14, 'triangle', 0.18, null, 0.08); }
    if (kind === 'item') this.tone(660, 0.18, 'triangle', 0.2, 990);
    if (kind === 'surge') this.tone(520, 0.55, 'sawtooth', 0.14, 1560);
    if (kind === 'ring') { this.tone(1175, 0.2, 'sine', 0.2); this.tone(1760, 0.3, 'sine', 0.16, null, 0.07); }
    if (kind === 'spin') this.tone(700, 0.5, 'square', 0.13, 140);
    if (kind === 'bump') this.tone(150, 0.12, 'sine', 0.28, 70);
    if (kind === 'shield') this.tone(780, 0.3, 'sine', 0.16, 1180);
    if (kind === 'gust') this.tone(300, 0.45, 'sawtooth', 0.1, 90);
    if (kind === 'lap') { this.tone(784, 0.16, 'triangle', 0.2); this.tone(1047, 0.26, 'triangle', 0.2, null, 0.13); }
    if (kind === 'finish') [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.2, null, i * 0.16));
  }

  // Per-frame: engine + wind follow the kart; music steps an arpeggio
  // in D major pentatonic over a soft bass, faster-feeling at speed.
  update(dt, speedRatio, drafting, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + speedRatio * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(racing ? 0.035 + speedRatio * 0.05 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(racing ? speedRatio * 0.05 + (drafting ? 0.05 : 0) : 0, t, 0.15);
    if (!racing) return;
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      this.musicTimer = 0.19 - Math.min(0.04, speedRatio * 0.04); // tempo lifts with speed
      const scale = [587, 659, 740, 880, 988, 1175, 1319, 1480];
      const pattern = [0, 2, 4, 5, 4, 2, 3, 4, 0, 2, 4, 7, 5, 4, 2, 1];
      const note = scale[pattern[this.step % pattern.length] % scale.length];
      this.tone(note, 0.24, 'triangle', 0.055);
      if (this.step % 8 === 0) this.tone(147, 0.7, 'sine', 0.1);
      if (this.step % 8 === 4) this.tone(196, 0.7, 'sine', 0.09);
      this.step++;
    }
  }
}
