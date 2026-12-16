// Cola tudo: peça escolhida, motor de execução, partitura, palco, padrão de regência,
// entradas (sinais de entrada) e modo demonstração (sem câmera).

import { PIECES, pieceById, barAt, patternBeatAt } from "./scores.js";
import { Synth } from "./synth.js";
import { Player } from "./player.js";
import { ScoreView } from "./score-view.js";
import { OrchestraStage, drawPattern, PATTERNS, sideOfParts } from "./stage.js";
import { clamp, dynamicFromAmp, ampToLevel } from "./music.js";

const $ = (id) => document.getElementById(id);

// Pose de "apontar": indicador esticado, outros dedos recolhidos (independe da orientação da mão).
export function isPointing(lms) {
  if (!lms || lms.length < 21) return false;
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = lms[0];
  const indexOut = d(lms[8], w) > d(lms[6], w) * 1.15;
  const midCurl = d(lms[12], w) < d(lms[10], w) * 1.08;
  const ringCurl = d(lms[16], w) < d(lms[14], w) * 1.08;
  return indexOut && midCurl && ringCurl;
}

class Conductor {
  constructor() {
    this.synth = new Synth();
    this.player = new Player({
      synth: this.synth,
      getAmp: () => this.currentAmp(),
      getHandHeld: () => this.handHeld(),
    });
    this.piece = null;
    this.demoMode = false;
    this.demoAmp = 0.45;
    this.cameraOn = false;
    this.ampSource = () => 0;
    this.samples = [];
    this.cueOk = {};
    this.entryResult = {};
    this.auto = null;
    this.lastUi = 0;
    this.lastLine = -1;
    this.ready = false;
  }

  get active() {
    return !!this.piece;
  }

  init() {
    this.el = {
      select: $("pieceSelect"),
      demo: $("chkDemo"),
      btnBeat: $("btnBeat"),
      btnCue: $("btnCue"),
      btnAuto: $("btnAuto"),
      btnReset: $("btnReset"),
      demoAmp: $("demoAmp"),
      demoBox: $("demoBox"),
      pieceCard: $("pieceCard"),
      pieceTitle: $("pieceTitle"),
      pieceMeta: $("pieceMeta"),
      tempo: $("tempoNow"),
      bar: $("barNow"),
      dyn: $("dynNow"),
      beatBig: $("beatBig"),
      beatDots: $("beatDots"),
      playState: $("playState"),
      patternCanvas: $("patternCanvas"),
      patternTitle: $("patternTitle"),
      stageCanvas: $("stageCanvas"),
      stageTitle: $("stageTitle"),
      entryNext: $("entryNext"),
      entryList: $("entryList"),
      lines: $("linesList"),
      scoreHost: $("scoreHost"),
      scoreMode: $("scoreMode"),
      scoreCard: $("scoreCard"),
      chkSound: $("chkSound"),
      hint: $("pieceHint"),
    };
    const e = this.el;
    for (const p of PIECES) {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = (p.kind === "coral" ? "Bach · " : "Beethoven · ") + p.title;
      e.select.appendChild(o);
    }
    this.stage = new OrchestraStage(e.stageCanvas);
    this.pcx = e.patternCanvas.getContext("2d");
    this.score = new ScoreView(e.scoreHost);
    e.select.addEventListener("change", () => {
      this.select(e.select.value);
      e.select.blur();
    });
    e.demo.addEventListener("change", () => this.setDemo(e.demo.checked));
    e.btnBeat.addEventListener("click", () => this.demoBeat());
    e.btnCue.addEventListener("click", () => this.demoCue());
    e.btnAuto.addEventListener("click", () => (this.auto ? this.stopAuto() : this.startAuto()));
    e.btnReset.addEventListener("click", () => this.restart());
    e.demoAmp.addEventListener("input", () => (this.demoAmp = parseFloat(e.demoAmp.value)));
    e.scoreMode.addEventListener("change", () => this.score.setMode(e.scoreMode.value));
    e.chkSound.addEventListener("change", () => this.onSoundToggle());
    window.addEventListener("keydown", (ev) => this.onKey(ev));
    window.addEventListener("keyup", (ev) => {
      if (this.piece && this.demoMode && ev.code === "Space") {
        const tag = (ev.target && ev.target.tagName) || "";
        if (tag !== "SELECT" && tag !== "TEXTAREA") ev.preventDefault();
      }
    });
    window.addEventListener("resize", () => {
      this.stage.resize();
      this.resizePattern();
    });
    if ("ResizeObserver" in window) {
      new ResizeObserver(() => {
        this.stage.resize();
        this.resizePattern();
      }).observe(e.stageCanvas);
    }
    this.resizePattern();
    this.player.on("beat", (b) => this.onBeatEvent(b));
    this.player.on("fermata", (f) => this.onFermataEvent(f));
    this.player.on("end", () => this.onEnd());
    this.ready = true;
    this.showNone();
    requestAnimationFrame((t) => this.frame(t));
  }

  resizePattern() {
    const c = this.el.patternCanvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth || 200;
    const h = c.clientHeight || 160;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    this.pcx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pw = w;
    this.ph = h;
  }

  setLeftHanded(on) {
    this.leftHanded = !!on;
  }

  setCamera(on) {
    this.cameraOn = on;
  }
  setAmpSource(fn) {
    this.ampSource = fn;
  }

  currentAmp() {
    if (this.demoMode || !this.cameraOn) return this.demoAmp;
    return this.ampSource();
  }

  // ---------- seleção da peça ----------
  showNone() {
    const e = this.el;
    e.pieceCard.dataset.empty = "1";
    e.pieceTitle.textContent = "Modo livre (quadrantes)";
    e.pieceMeta.textContent = "Escolha uma peça para estudar com partitura, som e guias de regência.";
    e.playState.textContent = "";
    e.scoreCard.hidden = true;
    e.demoBox.hidden = true;
    this.stage.setLayout("orquestra");
    document.body.classList.remove("piece-mode");
  }

  async select(id) {
    this.stopAuto();
    this.player.stopAll();
    const piece = id ? pieceById(id) : null;
    const e = this.el;
    if (!piece) {
      this.piece = null;
      this.player.load(null);
      this.showNone();
      return;
    }
    this.piece = piece;
    document.body.classList.add("piece-mode");
    e.pieceCard.dataset.empty = "0";
    e.scoreCard.hidden = false;
    e.demoBox.hidden = false;
    e.pieceTitle.textContent = piece.title;
    e.pieceMeta.textContent = piece.composer + " · " + piece.work + " · compasso " + piece.meter.label + " · " + piece.keyLabel + " · " + piece.tempo.note;
    e.patternTitle.textContent = PATTERNS[piece.pattern].name;
    e.stageTitle.textContent = piece.layout === "coro" ? "Coro (S · A · T · B)" : "Orquestra (vista de cima)";
    this.stage.setLayout(piece.layout);
    this.stage.resize();
    this.resizePattern();
    this.player.load(piece);
    this.player.audioOn = e.chkSound.checked;
    this.buildDots();
    this.buildEntries();
    this.buildLines();
    this.resetCues();
    // som ligado por padrão ao escolher uma peça (clique do usuário libera o áudio)
    if (!e.chkSound.checked) {
      e.chkSound.checked = true;
      this.onSoundToggle();
    } else {
      this.synth.resume();
    }
    if (!this.cameraOn && !this.demoMode) this.setDemo(true);
    e.hint.textContent = this.demoMode
      ? "Modo demonstração: toque em “Marcar tempo” ou use a barra de espaço para dar cada tempo (ictus). Tecla C = sinal de entrada, 1–5 = dinâmica."
      : "Reja diante da câmera: cada ictus (mão que desce e sobe) dá um tempo.";
    this.score.setMode(e.scoreMode.value);
    await this.score.render(piece);
  }

  restart() {
    this.stopAuto();
    this.player.stopAll();
    this.player.reset();
    this.resetCues();
    if (this.score.ready) this.score.setPos(0, true);
  }

  resetCues() {
    this.cueOk = {};
    this.entryResult = {};
    this.refreshEntryChips();
  }

  // ---------- áudio ----------
  async onSoundToggle() {
    const on = this.el.chkSound.checked;
    this.player.audioOn = on;
    if (on) await this.synth.resume();
    else this.player.stopAll();
  }

  // ---------- demonstração ----------
  setDemo(on) {
    this.demoMode = on;
    this.el.demo.checked = on;
    this.el.demoBox.classList.toggle("on", on);
    this.el.btnBeat.disabled = !on;
    this.el.btnCue.disabled = !on;
    this.el.btnAuto.disabled = !on;
    this.el.demoAmp.disabled = !on;
    if (!on) this.stopAuto();
  }

  demoBeat() {
    if (!this.piece) return;
    this.synth.resume();
    this.player.ictus(performance.now());
  }

  demoCue() {
    if (!this.piece) return;
    const pos = this.player.getPos();
    const idx = this.piece.entries.findIndex((en, i) => !this.entryResult[i] && (this.player.state === "idle" ? en.at === 0 : pos >= en.at - 2.2 && pos < en.at + 0.5));
    if (idx >= 0) this.cueOk[idx] = true;
    else {
      // sinal antecipado: vale para a próxima entrada ainda sem resultado
      const nxt = this.piece.entries.findIndex((en, i) => !this.entryResult[i] && en.at >= pos);
      if (nxt >= 0) this.cueOk[nxt] = true;
    }
  }

  onKey(ev) {
    if (!this.piece || !this.demoMode) return;
    const tgt = ev.target || {};
    const tag = tgt.tagName || "";
    if (tag === "SELECT" || tag === "TEXTAREA" || (tag === "INPUT" && tgt.type === "text")) return;
    if (ev.repeat) return;
    if (ev.code === "Space") {
      ev.preventDefault();
      this.demoBeat();
    } else if (ev.key === "c" || ev.key === "C") {
      this.demoCue();
    } else if (/^[1-5]$/.test(ev.key)) {
      const v = [0.08, 0.2, 0.4, 0.62, 0.85][parseInt(ev.key, 10) - 1];
      this.demoAmp = v;
      this.el.demoAmp.value = String(v);
    } else if (ev.key === "r" || ev.key === "R") {
      this.restart();
    }
  }

  startAuto() {
    if (!this.piece) return;
    this.synth.resume();
    this.auto = { timer: 0 };
    this.el.btnAuto.textContent = "Parar regência automática";
    if (this.player.state === "ended") this.restart();
    const step = () => {
      if (!this.auto) return;
      const p = this.player;
      if (p.state === "ended") {
        this.stopAuto();
        return;
      }
      this.demoCue();
      this.demoAmp = this.autoAmp(p.getPos());
      this.el.demoAmp.value = String(this.demoAmp);
      p.ictus(performance.now());
      const wait = p.state === "hold" ? (this.autoHold || 1500) : 60000 / (this.autoBpm || this.piece.tempo.def);
      if (this.auto) this.auto.timer = setTimeout(step, wait);
    };
    step();
  }

  stopAuto() {
    if (this.auto) clearTimeout(this.auto.timer);
    this.auto = null;
    if (this.el && this.el.btnAuto) this.el.btnAuto.textContent = "Regência automática (demo)";
  }

  autoAmp(pos) {
    if (!this.piece) return 0.4;
    if (this.piece.id === "beethoven5") {
      if (pos < 10) return 0.78;
      if (pos < 34) return 0.2 + ((pos - 10) / 24) * 0.12;
      return 0.34 + ((pos - 34) / 8) * 0.5;
    }
    return 0.34 + 0.16 * Math.sin(pos / 5);
  }

  // ---------- gestos da câmera ----------
  onIctus(now) {
    if (!this.piece) return;
    this.player.ictus(now);
  }

  onHand(sample) {
    // sample: { x, y, t, pointing } em coordenadas exibidas (0–1)
    this.samples.push(sample);
    while (this.samples.length && sample.t - this.samples[0].t > 1500) this.samples.shift();
    if (!this.piece) return;
    this.checkCue(sample);
  }

  onNoHand() {
    this.samples = [];
  }

  handHeld() {
    const s = this.samples;
    if (s.length < 4) return false;
    const now = s[s.length - 1].t;
    const recent = s.filter((p) => now - p.t <= 400);
    if (recent.length < 3 || now - recent[0].t < 250) return false;
    const xs = recent.map((p) => p.x);
    const ys = recent.map((p) => p.y);
    return Math.max(...xs) - Math.min(...xs) < 0.04 && Math.max(...ys) - Math.min(...ys) < 0.04;
  }

  // Sinal de entrada: gesto de preparação (ponta do dedo/mão para cima ou apontando) para o lado do naipe.
  checkCue(sample) {
    const piece = this.piece;
    const pos = this.player.getPos(sample.t);
    for (let i = 0; i < piece.entries.length; i++) {
      const en = piece.entries[i];
      if (this.entryResult[i]) continue;
      const inWin = this.player.state === "idle" ? en.at === 0 : pos >= en.at - 2.2 && pos < en.at + 0.5;
      if (!inWin) continue;
      const side = sideOfParts(piece.layout, en.parts);
      const x = sample.x;
      const sideOk = side === "centro" ? x > 0.2 && x < 0.8 : side === "esquerda" ? x < 0.5 : x > 0.5;
      const recent = this.samples.filter((p) => sample.t - p.t <= 350);
      let rising = false;
      if (recent.length >= 2) {
        const a = recent[0];
        const dt = (sample.t - a.t) / 1000;
        rising = dt > 0.05 && (a.y - sample.y) / dt > 0.22;
      }
      const high = sample.y < 0.42;
      if (sideOk && (sample.pointing || rising || high)) this.cueOk[i] = true;
    }
  }

  // ---------- eventos do motor ----------
  onBeatEvent(b) {
    this.lastBeat = b;
  }
  onFermataEvent(f) {
    this.fermata = f;
  }
  onEnd() {
    this.stopAuto();
  }

  // ---------- interface ----------
  buildDots() {
    const n = this.piece.pattern;
    const c = this.el.beatDots;
    c.innerHTML = "";
    for (let i = 1; i <= n; i++) {
      const s = document.createElement("span");
      s.className = "dot";
      s.textContent = String(i);
      s.dataset.beat = String(i);
      c.appendChild(s);
    }
  }

  buildEntries() {
    const c = this.el.entryList;
    c.innerHTML = "";
    this.piece.entries.forEach((en, i) => {
      const li = document.createElement("li");
      li.dataset.idx = String(i);
      const bar = barAt(this.piece, en.at);
      li.innerHTML = '<span class="chip" data-state="wait"></span><span class="en-text"></span>';
      li.querySelector(".en-text").textContent = (en.at === 0 ? "Início" : "Compasso " + Math.max(1, bar)) + " · " + en.label;
      c.appendChild(li);
    });
  }

  buildLines() {
    const c = this.el.lines;
    c.innerHTML = "";
    const box = c.closest(".lines-box");
    if (!this.piece.lines) {
      if (box) box.hidden = true;
      return;
    }
    if (box) box.hidden = false;
    this.piece.lines.forEach((l, i) => {
      const li = document.createElement("li");
      li.textContent = l.text;
      li.dataset.i = String(i);
      c.appendChild(li);
    });
    this.lastLine = -1;
  }

  refreshEntryChips() {
    if (!this.piece) return;
    this.el.entryList.querySelectorAll("li").forEach((li) => {
      const i = parseInt(li.dataset.idx, 10);
      const r = this.entryResult[i];
      const chip = li.querySelector(".chip");
      chip.dataset.state = r || "wait";
      chip.textContent = r === "ok" ? "✓ sinal visto" : r === "miss" ? "sem sinal" : "";
    });
  }

  // Entradas ativas (janela de preparação) e resultados pendentes
  entryStatus(pos) {
    const piece = this.piece;
    const idle = this.player.state === "idle";
    const prepare = {};
    let next = null;
    for (let i = 0; i < piece.entries.length; i++) {
      const en = piece.entries[i];
      const evalAt = idle ? Infinity : en.at + 0.5;
      if (!this.entryResult[i] && !idle && pos >= evalAt) {
        this.entryResult[i] = this.cueOk[i] ? "ok" : "miss";
      }
      if (this.entryResult[i]) continue;
      const inPrep = idle ? en.at === 0 : pos >= en.at - 2.2 && pos < en.at + 0.5;
      if (inPrep && pos < en.at + 0.001 + (idle ? 1 : 0)) {
        if (!next) next = { en, i };
        en.parts.forEach((id) => (prepare[id] = true));
      }
      if (!next && !inPrep && en.at > pos) next = { en, i, later: true };
    }
    return { prepare, next };
  }

  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    if (!this.piece) return;
    const now = performance.now();
    const p = this.player;
    p.update(now);
    const pos = p.getPos(now);
    this.score.setPos(pos);
    const piece = this.piece;
    const { prepare, next } = this.entryStatus(pos);
    // foco: partes da vez = tocando agora + entrando em breve
    if (this.score.mode === "foco") this.score.setFocus(this.focusParts(pos, next));
    const glow = p.sectionGlow(now);
    const present = new Set(piece.parts.map((x) => x.section));
    const results = {};
    this.stage.draw({ glow, prepare: p.state === "ended" ? {} : prepare, result: results, present, now });
    this.drawPatternCard(now);
    if (now - this.lastUi > 90) {
      this.lastUi = now;
      this.updateText(pos, next, prepare);
      this.refreshEntryChips();
    }
  }

  focusParts(pos, next) {
    const ids = new Set();
    for (const part of this.piece.parts) {
      for (const [, s, d] of part.notes) {
        if (s <= pos + 0.001 && pos < s + d) ids.add(part.id);
        else if (s > pos && s - pos <= 1.5) ids.add(part.id);
      }
    }
    if (next && next.en) next.en.parts.forEach((id) => ids.add(id));
    return [...ids];
  }

  drawPatternCard(now) {
    const ctx = this.pcx;
    ctx.clearRect(0, 0, this.pw, this.ph);
    const p = this.player;
    const piece = this.piece;
    const cur = p.state === "idle" ? 0 : patternBeatAt(piece, p.state === "hold" ? p.hold.f.at : p.beatIdx);
    const frac = p.state === "play" ? clamp((now - p.tBeat) / p.interval, 0, 1) : 0;
    drawPattern(ctx, 0, 0, this.pw, this.ph, piece.pattern, cur, { frac, mirror: !!this.leftHanded });
  }

  // Sobreposição na câmera: padrão esperado, discreto, no canto direito.
  drawOverlay(octx, rect) {
    if (!this.piece) return;
    const p = this.player;
    const piece = this.piece;
    const w = rect.w * 0.34;
    const h = w * 0.85;
    const x0 = rect.x + rect.w - w - rect.w * 0.02;
    const y0 = rect.y + rect.h * 0.1;
    const cur = p.state === "idle" ? 0 : patternBeatAt(piece, p.state === "hold" ? p.hold.f.at : p.beatIdx);
    const frac = p.state === "play" ? clamp((performance.now() - p.tBeat) / p.interval, 0, 1) : 0;
    octx.save();
    octx.fillStyle = "rgba(8,10,16,0.35)";
    octx.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
    octx.restore();
    drawPattern(octx, x0, y0, w, h, piece.pattern, cur, { alpha: 0.9, frac, mirror: !!this.leftHanded });
  }

  updateText(pos, next, prepare) {
    const e = this.el;
    const p = this.player;
    const piece = this.piece;
    const idle = p.state === "idle";
    e.tempo.textContent = idle ? "♩ = " + piece.tempo.def + " (sugerido)" : "♩ = " + p.bpm;
    const bar = barAt(piece, Math.min(pos, piece.totalBeats - 0.01));
    e.bar.textContent = idle ? "—" : bar === 0 ? "anacruse" : String(bar);
    const lvl = ampToLevel(this.currentAmp());
    const dyn = dynamicFromAmp(p.frozenLevel != null ? p.frozenLevel * 0.7 + 0.05 : this.currentAmp());
    e.dyn.textContent = dyn.sym + " · " + dyn.name;
    const pb = idle ? 0 : patternBeatAt(piece, p.state === "hold" ? p.hold.f.at : p.beatIdx);
    e.beatBig.textContent = idle ? "—" : String(pb);
    e.beatDots.querySelectorAll(".dot").forEach((d) => d.classList.toggle("on", parseInt(d.dataset.beat, 10) === pb));
    let msg;
    const now = performance.now();
    if (p.state === "idle") msg = "Pronto. O primeiro ictus (mão descendo e subindo) começa a peça.";
    else if (p.state === "hold") {
      const held = this.handHeld();
      msg = held ? "Fermata: mão parada, som sustentado. Faça o gesto de corte para soltar." : "Fermata: sustente o som. Pare a mão e depois corte com um gesto.";
    } else if (p.state === "ended") msg = "Fim do trecho. Toque em “Reiniciar” para repetir.";
    else if (now - p.tBeat > p.interval * 2.4) msg = "Aguardando o próximo tempo…";
    else msg = "Tocando, seguindo o seu andamento.";
    e.playState.textContent = msg;
    e.playState.dataset.state = p.state;
    if (next && next.en) {
      const en = next.en;
      const side = sideOfParts(piece.layout, en.parts);
      const lado = side === "centro" ? "" : " (gesto para " + (side === "esquerda" ? "a esquerda" : "a direita") + ")";
      e.entryNext.textContent = (next.later ? "Próxima entrada: " : "Prepare a entrada: ") + en.label + lado;
      e.entryNext.dataset.active = next.later ? "0" : "1";
    } else {
      e.entryNext.textContent = "Sem mais entradas neste trecho.";
      e.entryNext.dataset.active = "0";
    }
    if (piece.lines) {
      const li = piece.lines.findIndex((l) => pos >= l.from && pos < l.to);
      if (li !== this.lastLine) {
        this.lastLine = li;
        e.lines.querySelectorAll("li").forEach((n, i) => n.classList.toggle("on", i === li));
      }
    }
  }
}

export const conductor = new Conductor();
