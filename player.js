// Motor de execução conduzida: o tempo da música segue os tempos (ictus) do regente.
//
// Cada ictus detectado dispara a semínima seguinte da partitura. O andamento é a média
// móvel dos intervalos entre ictus. Fermatas seguram o som até um novo gesto (cutoff).

import { parsePitch, ampToLevel, clamp } from "./music.js";
import { patternBeatAt, barAt } from "./scores.js";

const MIN_INTERVAL = 160; // ms: ignora ictus duplicados
const MIN_HOLD = 350; // ms: tempo mínimo de fermata antes de aceitar o corte

export class Player {
  constructor({ synth, getAmp, getHandHeld }) {
    this.synth = synth;
    this.getAmp = getAmp || (() => 0.4);
    this.getHandHeld = getHandHeld || (() => false);
    this.audioOn = true;
    this.piece = null;
    this.listeners = {};
    this.reset();
  }

  on(name, fn) {
    (this.listeners[name] ||= []).push(fn);
  }
  emit(name, arg) {
    for (const fn of this.listeners[name] || []) fn(arg);
  }

  load(piece) {
    this.piece = piece;
    this.events = [];
    if (piece) {
      for (const part of piece.parts) {
        for (const [name, start, dur] of part.notes) {
          const { midi } = parsePitch(name);
          const hold = piece.fermatas.find((f) => start <= f.at + 1e-9 && start + dur > f.at + 1e-9) || null;
          this.events.push({ part: part.id, inst: part.inst, section: part.section, midi, start, dur, hold });
        }
      }
      this.events.sort((a, b) => a.start - b.start);
    }
    this.reset();
  }

  reset() {
    this.state = "idle"; // idle | play | hold | ended
    this.nextBeat = 0;
    this.beatIdx = -1;
    this.tBeat = 0;
    this.lastBeatTime = null;
    this.afterHold = false;
    this.interval = this.piece ? 60000 / this.piece.tempo.def : 600;
    this.hold = null;
    this.held = [];
    this.live = [];
    this.frozenLevel = null;
    this.lastIctus = 0;
    this.endAt = 0;
  }

  get bpm() {
    return Math.round(60000 / this.interval);
  }

  // ---------- gesto ----------
  ictus(nowMs = performance.now()) {
    if (!this.piece) return false;
    if (this.state === "ended") return false;
    if (nowMs - this.lastIctus < MIN_INTERVAL) return false;
    this.lastIctus = nowMs;
    if (this.state === "hold") {
      if (nowMs - this.hold.t0 < MIN_HOLD) return false;
      this.release(nowMs);
      return true;
    }
    this.startBeat(this.nextBeat, nowMs);
    return true;
  }

  startBeat(k, now) {
    const piece = this.piece;
    if (this.state === "idle") this.state = "play";
    if (this.lastBeatTime != null && !this.afterHold) {
      const dt = now - this.lastBeatTime;
      if (dt > 160 && dt < 3000) {
        this.interval = clamp(this.interval * 0.55 + dt * 0.45, 200, 2500);
      }
    }
    this.afterHold = false;
    this.beatIdx = k;
    this.tBeat = now;
    this.lastBeatTime = now;
    const iv = this.interval;
    const level = this.currentLevel(now);
    const ctx = this.audioOn ? this.synth.ensure() : null;
    const aNow = ctx ? ctx.currentTime : 0;

    for (const ev of this.events) {
      if (ev.start < k - 1e-9) continue;
      if (ev.start >= k + 1 - 1e-9) break;
      const offMs = (ev.start - k) * iv;
      const tOnMs = now + offMs + 20;
      const rec = { section: ev.section, part: ev.part, tOn: tOnMs, tOff: Infinity, midi: ev.midi };
      let handle = null;
      if (ctx) {
        const when = aNow + (offMs + 20) / 1000;
        if (ev.hold) {
          handle = this.synth.note({ inst: ev.inst, midi: ev.midi, when, durSec: null });
        } else {
          const gate = ev.dur <= 0.5 ? 0.88 : 0.96;
          handle = this.synth.note({ inst: ev.inst, midi: ev.midi, when, durSec: ev.dur * (iv / 1000) * gate });
        }
      }
      if (ev.hold) this.held.push({ handle, rec, hold: ev.hold });
      else rec.tOff = tOnMs + ev.dur * iv * 0.95;
      this.live.push(rec);
    }
    this.prune(now);
    this.emit("beat", { beat: k, patternBeat: patternBeatAt(piece, k), bar: barAt(piece, k), bpm: this.bpm });

    const f = piece.fermatas.find((x) => Math.abs(x.at - k) < 1e-9);
    if (f) {
      this.state = "hold";
      this.hold = { f, t0: now };
      this.frozenLevel = level;
      this.nextBeat = f.end;
      this.emit("fermata", { f, phase: "hold" });
    } else {
      this.nextBeat = k + 1;
      if (this.nextBeat >= piece.totalBeats - 1e-9) {
        this.nextBeat = piece.totalBeats;
        this.endAt = now + iv * 1.2;
      }
    }
  }

  release(now) {
    const ctx = this.audioOn ? this.synth.ctx : null;
    const t = ctx ? ctx.currentTime + 0.03 : 0;
    for (const h of this.held) {
      if (h.handle) h.handle.stop(t);
      h.rec.tOff = now + 30;
    }
    this.held = [];
    const f = this.hold.f;
    this.hold = null;
    this.frozenLevel = null;
    this.afterHold = true;
    this.state = "play";
    this.emit("fermata", { f, phase: "release" });
    if (f.end >= this.piece.totalBeats - 1e-9) {
      this.state = "ended";
      this.emit("end", {});
    }
  }

  // ---------- consultas ----------
  currentLevel(now) {
    if (this.frozenLevel != null) return this.frozenLevel;
    return ampToLevel(this.getAmp());
  }

  // Posição em semínimas (contínua) para o cursor da partitura.
  getPos(now = performance.now()) {
    if (!this.piece) return 0;
    switch (this.state) {
      case "idle":
        return 0;
      case "hold":
        return this.hold.f.at;
      case "ended":
        return this.piece.totalBeats;
      default: {
        if (this.beatIdx < 0) return 0;
        const frac = clamp((now - this.tBeat) / this.interval, 0, 0.98);
        const pos = this.beatIdx + frac;
        return Math.min(pos, this.nextBeat >= this.piece.totalBeats ? this.piece.totalBeats - 0.01 : pos);
      }
    }
  }

  // Chamado a cada quadro de animação.
  update(now = performance.now()) {
    if (!this.piece) return;
    this.synth.setLevel(this.currentLevel(now));
    // Último tempo tocado e nada mais a fazer: encerra após uma pausa.
    if (this.state === "play" && this.endAt && now > this.endAt && this.nextBeat >= this.piece.totalBeats) {
      this.state = "ended";
      this.endAt = 0;
      this.emit("end", {});
    }
    this.prune(now);
  }

  prune(now) {
    this.live = this.live.filter((n) => n.tOff > now - 1500);
  }

  // Intensidade (0–1) de brilho de cada naipe, para o palco.
  sectionGlow(now = performance.now()) {
    const out = {};
    const level = this.currentLevel(now);
    const vol = 0.3 + 0.7 * level;
    for (const n of this.live) {
      if (now < n.tOn) continue;
      const sounding = now < n.tOff;
      const age = (now - n.tOn) / 1000;
      const pulse = Math.exp(-age / 0.22);
      const tail = sounding ? 0 : Math.exp(-(now - n.tOff) / 220);
      const v = (sounding ? 0.55 : 0.55 * tail) + 0.45 * pulse * (sounding ? 1 : tail);
      out[n.section] = Math.max(out[n.section] || 0, v * vol);
    }
    return out;
  }

  isHolding() {
    return this.state === "hold";
  }

  stopAll() {
    const ctx = this.synth.ctx;
    const t = ctx ? ctx.currentTime : 0;
    for (const h of this.held) if (h.handle) h.handle.stop(t);
    this.held = [];
  }
}
