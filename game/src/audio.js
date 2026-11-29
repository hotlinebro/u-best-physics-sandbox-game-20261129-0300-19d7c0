// audio.js — tiny synthesised sound effects (WebAudio, no audio files): a thud on
// hard impacts, a snap when a weld breaks, a boom for explosions, a chime for
// challenge clears. Silent until the player first interacts (browser policy).

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  blip(freq, dur, type = 'sine', gain = 0.12) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.5), ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + dur);
  }

  thud(strength = 1) { this.blip(90 + Math.random() * 40, 0.12, 'triangle', 0.08 * Math.min(1.5, strength)); }
  snap() { this.blip(420, 0.08, 'square', 0.06); this.blip(180, 0.1, 'sawtooth', 0.05); }
  boom() { this.blip(55, 0.6, 'sine', 0.3); this.blip(160, 0.25, 'sawtooth', 0.12); }
  chime() { this.blip(660, 0.18, 'sine', 0.1); setTimeout(() => this.blip(880, 0.25, 'sine', 0.1), 120); }
  place() { this.blip(300, 0.06, 'triangle', 0.07); }
}
