// Partitura na tela (abcjs): o ABC é gerado a partir dos mesmos dados de notas que tocam,
// então a partitura e o som sempre coincidem. O cursor segue a posição conduzida.

import { parsePitch } from "./music.js";

const ABCJS_URL = "https://cdn.jsdelivr.net/npm/abcjs@6.4.4/dist/abcjs-basic-min.js";
const ALLOWED = [16, 12, 8, 6, 4, 3, 2, 1]; // durações permitidas, em semicolcheias

let abcjsPromise = null;
export function loadAbcjs() {
  if (window.ABCJS) return Promise.resolve(window.ABCJS);
  if (!abcjsPromise) {
    abcjsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = ABCJS_URL;
      s.async = true;
      s.onload = () => (window.ABCJS ? resolve(window.ABCJS) : reject(new Error("abcjs ausente")));
      s.onerror = () => reject(new Error("Não foi possível carregar o abcjs."));
      document.head.appendChild(s);
    }).catch((e) => {
      abcjsPromise = null;
      throw e;
    });
  }
  return abcjsPromise;
}

// ---------- geração de ABC ----------
function abcPitch(p, accState) {
  // estado por letra (vale para qualquer oitava): sempre seguro, no máximo repete um acidente
  const cur = accState.get(p.step) ?? 0;
  let pre = "";
  if (cur !== p.acc) {
    pre = p.acc === 1 ? "^" : p.acc === -1 ? "_" : "=";
    accState.set(p.step, p.acc);
  }
  let letter;
  if (p.oct >= 5) {
    letter = p.step.toLowerCase() + "'".repeat(p.oct - 5);
  } else {
    letter = p.step + ",".repeat(4 - p.oct);
  }
  return pre + letter;
}

// Quebra uma duração (em semicolcheias) em figuras permitidas que não cruzam a barra de compasso.
function splitSegments(startU, durU, barU, offsetU) {
  const segs = [];
  let pos = startU;
  let left = durU;
  while (left > 0) {
    const toBar = barU - ((((pos - offsetU) % barU) + barU) % barU);
    let seg = Math.min(left, toBar);
    while (seg > 0) {
      const a = ALLOWED.find((x) => x <= seg);
      segs.push([pos, a]);
      pos += a;
      left -= a;
      seg -= a;
    }
  }
  return segs;
}

// Constrói a voz ABC de uma parte. Retorna o texto (sem o cabeçalho "V:").
function buildVoice(piece, part, totalU, barU, offsetU, startPadU) {
  const keyAcc = piece.keyAcc;
  // agrupa notas simultâneas (acordes)
  const groups = [];
  for (const [name, start, dur] of part.notes) {
    const su = Math.round(start * 4);
    const du = Math.max(1, Math.round(dur * 4));
    const last = groups[groups.length - 1];
    const p = parsePitch(name);
    if (last && last.su === su && last.du === du) last.pitches.push(p);
    else if (last && last.su === su) last.pitches.push(p); // duração diferente: usa a do primeiro
    else groups.push({ su, du, pitches: [p] });
  }
  // sequência de itens: notas e pausas
  const items = [];
  let cursor = 0;
  for (const g of groups) {
    if (g.su > cursor) items.push({ rest: true, su: cursor, du: g.su - cursor });
    items.push({ rest: false, su: g.su, du: g.du, pitches: g.pitches });
    cursor = g.su + g.du;
  }
  if (cursor < totalU) items.push({ rest: true, su: cursor, du: totalU - cursor });

  // segmentos
  const segs = [];
  for (const it of items) {
    const parts = splitSegments(it.su, it.du, barU, offsetU);
    parts.forEach(([pos, len], i) => {
      segs.push({ ...it, su: pos, du: len, tieNext: !it.rest && i < parts.length - 1, first: i === 0 });
    });
  }

  const fer = piece.fermatas;
  let out = "";
  let accState = new Map(Object.entries(keyAcc || {}));
  const keyBase = new Map(accState);
  let barIdx = Math.floor((segs[0].su - offsetU) / barU);
  // barras de compasso: antes da anacruse (offset), entre compassos
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const thisBar = Math.floor((s.su - offsetU) / barU);
    if (thisBar !== barIdx) {
      out += "| ";
      accState = new Map(keyBase);
      barIdx = thisBar;
    }
    if (s.rest) {
      // compasso inteiro de pausa -> Z
      out += "z" + s.du + " ";
      continue;
    }
    const hasFermata = fer.some((f) => s.su / 4 <= f.at + 1e-9 && f.at < (s.su + s.du) / 4 - 1e-9);
    const fermata = hasFermata ? "!fermata!" : "";
    const ps = s.pitches.slice().sort((a, b) => a.midi - b.midi);
    const txt = ps.map((p) => abcPitch(p, accState)).join("");
    const body = ps.length > 1 ? "[" + txt + "]" : txt;
    const tie = s.tieNext ? "-" : "";
    out += fermata + body + s.du + tie;
    // espaço (fim de grupo de colcheias) ou junção
    const nxt = segs[i + 1];
    const sameBeat = nxt && !nxt.rest && s.du < 4 && nxt.du < 4 && Math.floor(s.su / 4) === Math.floor(nxt.su / 4) && Math.floor((nxt.su - offsetU) / barU) === thisBar;
    out += sameBeat ? "" : " ";
  }
  return out.trim() + " |]";
}

export function buildAbc(piece, { ids } = {}) {
  const order = ids || piece.scoreOrder;
  const parts = order.map((id) => piece.parts.find((p) => p.id === id)).filter(Boolean);
  const bpb = piece.meter.beatsPerBar;
  const barU = bpb * 4;
  const offsetU = piece.meter.barOffset * 4;
  const totalU = Math.round(piece.totalBeats * 4);
  const head = [
    "X:1",
    "T:",
    "M:" + piece.meter.label,
    "L:1/16",
    "Q:1/4=60",
    "K:" + piece.key + " clef=treble",
    "%%staffsep 34",
    "%%linesep 18",
    "%%score " + parts.map((p) => p.id).join(" "),
  ];
  for (const p of parts) {
    const nm = p.scoreLabel || p.label;
    head.push('V:' + p.id + ' clef=' + p.clef + ' name="' + nm + '" snm="' + p.abbr + '"');
  }
  const body = [];
  for (const p of parts) {
    body.push("[V:" + p.id + "] " + buildVoice(piece, p, totalU, barU, offsetU));
  }
  return head.join("\n") + "\n" + body.join("\n") + "\n";
}

// ---------- visualização ----------
export class ScoreView {
  constructor(container, { onStatus } = {}) {
    this.root = container;
    this.onStatus = onStatus || (() => {});
    this.piece = null;
    this.events = [];
    this.svg = null;
    this.cursor = null;
    this.lastIdx = -2;
    this.mode = "todas"; // "todas" | "foco"
    this.focusIds = null;
    this.voiceIndex = {};
    this.ready = false;
  }

  async render(piece) {
    this.piece = piece;
    this.ready = false;
    this.root.innerHTML = "";
    this.events = [];
    this.lastIdx = -2;
    if (!piece) return;
    let ABCJS;
    try {
      ABCJS = await loadAbcjs();
    } catch (e) {
      this.root.innerHTML = '<p class="score-fallback">Não foi possível carregar a partitura na tela (biblioteca abcjs). Verifique a conexão e recarregue a página. O som e os gestos continuam funcionando.</p>';
      this.onStatus("erro");
      return;
    }
    const abc = buildAbc(piece);
    this.abc = abc;
    const holder = document.createElement("div");
    holder.className = "score-paper";
    this.root.appendChild(holder);
    const w = Math.max(320, this.root.clientWidth - 8);
    const vis = ABCJS.renderAbc(holder, abc, {
      add_classes: true,
      responsive: "resize",
      staffwidth: Math.min(w, 1100),
      paddingleft: 6,
      paddingright: 6,
      paddingtop: 6,
      paddingbottom: 6,
      scale: 1,
      wrap: { minSpacing: 1.6, maxSpacing: 2.8, preferredMeasuresPerLine: piece.id === "beethoven5" ? 5 : piece.id === "bach-curto" ? 5 : 4 },
    })[0];
    if (!vis) return;
    const timing = vis.setTiming ? vis.setTiming(60) : null;
    const nt = vis.noteTimings || [];
    // posição em semínimas = milissegundos / 1000 (Q:1/4=60)
    this.events = nt
      .filter((e) => e.type === "event" && e.left != null)
      .map((e) => ({ beat: e.milliseconds / 1000, left: e.left, top: e.top, height: e.height, width: e.width, els: (e.elements || []).flat() }));
    this.events.sort((a, b) => a.beat - b.beat);
    this.svg = holder.querySelector("svg");
    if (this.svg) {
      const ns = "http://www.w3.org/2000/svg";
      this.cursor = document.createElementNS(ns, "rect");
      this.cursor.setAttribute("class", "score-cursor");
      this.cursor.setAttribute("width", "3");
      this.cursor.setAttribute("rx", "1.5");
      this.cursor.style.display = "none";
      this.svg.appendChild(this.cursor);
    }
    // índice de cada voz (classe abcjs-v<N>) na ordem do ABC
    this.voiceIndex = {};
    piece.scoreOrder.forEach((id, i) => (this.voiceIndex[id] = i));
    this.ready = true;
    this.onStatus("pronto");
    this.setPos(0, true);
  }

  setMode(mode) {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.applyFocus(true);
  }

  // Define quais partes estão "da vez" (modo foco): ids de partes.
  setFocus(ids) {
    const key = ids ? ids.slice().sort().join(",") : "";
    if (key === this.focusKey) return;
    this.focusKey = key;
    this.focusIds = ids;
    this.applyFocus(true);
  }

  applyFocus() {
    if (!this.svg || !this.piece) return;
    const focus = this.mode === "foco" && this.focusIds && this.focusIds.length ? new Set(this.focusIds) : null;
    for (const id of this.piece.scoreOrder) {
      const n = this.voiceIndex[id];
      const dim = !!focus && !focus.has(id);
      this.svg.querySelectorAll(".abcjs-v" + n).forEach((el) => el.classList.toggle("dim", dim));
    }
  }

  // Move o cursor para a posição (em semínimas). force = redesenhar mesmo sem mudança.
  setPos(pos, force = false) {
    if (!this.ready || !this.events.length) return;
    // último evento com beat <= pos (com folga para erros de arredondamento)
    let lo = 0;
    let hi = this.events.length - 1;
    let idx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid].beat <= pos + 1e-6) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (idx === this.lastIdx && !force) return;
    if (this.lastIdx >= 0 && this.events[this.lastIdx]) {
      for (const el of this.events[this.lastIdx].els) el.classList.remove("now");
    }
    this.lastIdx = idx;
    const ev = this.events[idx];
    for (const el of ev.els) el.classList.add("now");
    if (this.cursor) {
      this.cursor.style.display = "";
      this.cursor.setAttribute("x", String(ev.left - 3));
      this.cursor.setAttribute("y", String(ev.top));
      this.cursor.setAttribute("height", String(ev.height));
      this.scrollTo(ev);
    }
  }

  scrollTo(ev) {
    const box = this.root;
    if (!this.svg || !box.scrollHeight || box.scrollHeight <= box.clientHeight + 4) return;
    const vb = this.svg.viewBox && this.svg.viewBox.baseVal;
    const scale = vb && vb.height ? this.svg.getBoundingClientRect().height / vb.height : 1;
    const y = ev.top * scale;
    const h = ev.height * scale;
    if (y < box.scrollTop + 8 || y + h > box.scrollTop + box.clientHeight - 8) {
      box.scrollTo({ top: Math.max(0, y - 20), behavior: "smooth" });
    }
  }
}
