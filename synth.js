// Sintetizador simples em Web Audio (sem arquivos de som, nada para baixar).
// Cada naipe tem um timbre aproximado: vozes (serra + filtro), cordas, madeiras, metais e tímpanos.

import { midiToHz, ampToLevel, levelToGain, clamp } from "./music.js";

const PROFILE = {
  // tipo de onda, corte do filtro (Hz, relativo à frequência), ataque, soltura, ganho, vibrato (cents)
  voz: { type: "sawtooth", cutoff: 5.5, cutMin: 900, cutMax: 2600, attack: 0.05, release: 0.16, gain: 0.13, vib: 9 },
  cordas: { type: "sawtooth", cutoff: 6, cutMin: 1200, cutMax: 3800, attack: 0.018, release: 0.1, gain: 0.1, vib: 5 },
  clarinete: { type: "square", cutoff: 4, cutMin: 700, cutMax: 2200, attack: 0.02, release: 0.08, gain: 0.07, vib: 3 },
  fagote: { type: "sawtooth", cutoff: 3, cutMin: 400, cutMax: 1400, attack: 0.03, release: 0.1, gain: 0.1, vib: 3 },
  oboe: { type: "sawtooth", cutoff: 3.5, cutMin: 900, cutMax: 3000, attack: 0.02, release: 0.08, gain: 0.07, vib: 4 },
  flauta: { type: "triangle", cutoff: 5, cutMin: 1500, cutMax: 5000, attack: 0.03, release: 0.08, gain: 0.1, vib: 4 },
  trompa: { type: "sawtooth", cutoff: 2.5, cutMin: 500, cutMax: 1500, attack: 0.04, release: 0.12, gain: 0.1, vib: 2 },
  trompete: { type: "sawtooth", cutoff: 5, cutMin: 1200, cutMax: 4200, attack: 0.02, release: 0.1, gain: 0.08, vib: 2 },
};

export class Synth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dyn = null;
    this.level = 0.5;
    this.noiseBuf = null;
  }

  get ready() {
    return !!this.ctx;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    this.ctx = new Ctx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.dyn = this.ctx.createGain();
    this.dyn.gain.value = levelToGain(0.5);
    this.dyn.connect(comp).connect(this.master).connect(this.ctx.destination);
    // ruído para o ataque dos tímpanos
    const len = Math.floor(this.ctx.sampleRate * 0.2);
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ctx;
  }

  async resume() {
    const c = this.ensure();
    if (c && c.state === "suspended") {
      try { await c.resume(); } catch (_) { /* ignora */ }
    }
  }

  // Dinâmica global (volume do conjunto), 0–1, seguindo a amplitude do gesto.
  setLevel(level) {
    this.level = clamp(level, 0, 1);
    if (!this.ctx) return;
    this.dyn.gain.setTargetAtTime(levelToGain(this.level), this.ctx.currentTime, 0.07);
  }

  // Toca uma nota. when = tempo do AudioContext; durSec = duração (null = até chamar stop()).
  note({ inst, midi, when, durSec = null, vel = 1 }) {
    const ctx = this.ensure();
    if (!ctx) return null;
    const f = midiToHz(midi);
    if (inst === "timpano") return this.timpani(f, when, vel);
    const p = PROFILE[inst] || PROFILE.cordas;
    const osc = ctx.createOscillator();
    osc.type = p.type;
    osc.frequency.value = f;
    const osc2 = ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = f;
    osc2.detune.value = 6;
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.value = clamp(f * p.cutoff, p.cutMin, p.cutMax);
    filt.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0;
    // vibrato leve
    let lfo = null;
    if (p.vib > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = 5 + Math.random() * 0.8;
      const lg = ctx.createGain();
      lg.gain.value = p.vib;
      lfo.connect(lg);
      lg.connect(osc.detune);
      lg.connect(osc2.detune);
      lfo.start(when);
    }
    osc.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(this.dyn);
    const peak = p.gain * vel;
    const atk = durSec ? Math.min(p.attack, durSec * 0.3) : p.attack;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + atk);
    osc.start(when);
    osc2.start(when);
    let stopped = false;
    const finish = (tOff) => {
      if (stopped) return;
      stopped = true;
      const rel = p.release;
      const t0 = Math.max(tOff, when + atk);
      g.gain.cancelScheduledValues(t0);
      g.gain.setValueAtTime(peak, t0);
      g.gain.setTargetAtTime(0.0001, t0, rel / 3);
      const end = t0 + rel * 2.2;
      osc.stop(end);
      osc2.stop(end);
      if (lfo) lfo.stop(end);
    };
    if (durSec != null) finish(when + durSec);
    return { stop: (tOff) => finish(tOff ?? ctx.currentTime) };
  }

  timpani(f, when, vel) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f * 1.35, when);
    osc.frequency.exponentialRampToValueAtTime(f, when + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.4 * vel, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.1);
    osc.connect(g);
    g.connect(this.dyn);
    osc.start(when);
    osc.stop(when + 1.2);
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const nf = ctx.createBiquadFilter();
    nf.type = "lowpass";
    nf.frequency.value = 600;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.12 * vel, when);
    ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.08);
    n.connect(nf).connect(ng).connect(this.dyn);
    n.start(when);
    return { stop() { /* tímpano decai sozinho */ } };
  }
}
