// Palco animado (vista de cima) e guias do padrão de regência.

import { clamp } from "./music.js";

// Disposição moderna ("americana"). Coordenadas normalizadas: x 0–1 (esquerda→direita, vista do regente
// que está embaixo, de frente para a orquestra), y 0–1 (0 = fundo, 1 = frente).
export const LAYOUTS = {
  orquestra: {
    conductor: { x: 0.5, y: 0.93 },
    sections: {
      vn1: { label: "Violinos I", x: 0.16, y: 0.68, w: 0.2, h: 0.16, color: "#f2b84b" },
      vn2: { label: "Violinos II", x: 0.34, y: 0.56, w: 0.19, h: 0.14, color: "#f0c36a" },
      va: { label: "Violas", x: 0.66, y: 0.56, w: 0.19, h: 0.14, color: "#e8a23c" },
      vc: { label: "Violoncelos", x: 0.84, y: 0.68, w: 0.2, h: 0.16, color: "#d98f2b" },
      cb: { label: "Contrabaixos", x: 0.92, y: 0.4, w: 0.14, h: 0.15, color: "#c47a1f" },
      fl: { label: "Flautas", x: 0.4, y: 0.42, w: 0.12, h: 0.08, color: "#4fd1a5" },
      ob: { label: "Oboés", x: 0.52, y: 0.42, w: 0.11, h: 0.08, color: "#3fc29a" },
      cl: { label: "Clarinetes", x: 0.64, y: 0.42, w: 0.12, h: 0.08, color: "#34b28b" },
      fg: { label: "Fagotes", x: 0.76, y: 0.42, w: 0.1, h: 0.08, color: "#2aa17c" },
      hn: { label: "Trompas", x: 0.34, y: 0.27, w: 0.15, h: 0.09, color: "#ff7a59" },
      tr: { label: "Trompetes", x: 0.56, y: 0.26, w: 0.17, h: 0.09, color: "#ff9a59" },
      timp: { label: "Tímpanos", x: 0.5, y: 0.1, w: 0.16, h: 0.09, color: "#b08cff" },
    },
  },
  coro: {
    conductor: { x: 0.5, y: 0.93 },
    sections: {
      S: { label: "Soprano", x: 0.15, y: 0.5, w: 0.2, h: 0.4, color: "#ff8fb1" },
      A: { label: "Contralto", x: 0.38, y: 0.5, w: 0.2, h: 0.4, color: "#f2b84b" },
      T: { label: "Tenor", x: 0.62, y: 0.5, w: 0.2, h: 0.4, color: "#4fd1a5" },
      B: { label: "Baixo", x: 0.85, y: 0.5, w: 0.2, h: 0.4, color: "#7c9cff" },
    },
  },
};

// Lado da tela (a câmera espelhada mostra o regente como no espelho: esquerda = esquerda do palco)
export function sideOfParts(layoutName, ids) {
  const L = LAYOUTS[layoutName];
  if (!L || !ids || !ids.length) return "centro";
  const xs = ids.map((i) => L.sections[i]).filter(Boolean).map((s) => s.x);
  if (!xs.length || ids.length > 4) return "centro";
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  const spread = Math.max(...xs) - Math.min(...xs);
  if (spread > 0.45) return "centro";
  return avg < 0.4 ? "esquerda" : avg > 0.6 ? "direita" : "centro";
}

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class OrchestraStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.layoutName = "orquestra";
    this.resize();
  }

  setLayout(name) {
    this.layoutName = LAYOUTS[name] ? name : "orquestra";
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || 320;
    const h = this.canvas.clientHeight || 200;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
  }

  // glow: {id: 0–1}; prepare: {id: true}; results: {id: "ok"|"miss"}; active: ids que tocam nesta peça
  draw({ glow = {}, prepare = {}, result = {}, present = null, now = performance.now() } = {}) {
    const ctx = this.ctx;
    const L = LAYOUTS[this.layoutName];
    const W = this.w;
    const H = this.h;
    ctx.clearRect(0, 0, W, H);
    // piso do palco
    const g = ctx.createRadialGradient(W / 2, H * 1.0, H * 0.1, W / 2, H * 0.9, H * 1.1);
    g.addColorStop(0, "#1b2132");
    g.addColorStop(1, "#0e1118");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // arcos do palco
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (const r of [0.28, 0.5, 0.72, 0.94]) {
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.96, W * r * 0.62, H * r * 0.95, 0, Math.PI, 2 * Math.PI);
      ctx.stroke();
    }
    const pulse = 0.5 + 0.5 * Math.sin(now / 160);

    for (const [id, s] of Object.entries(L.sections)) {
      const cx = s.x * W;
      const cy = s.y * H;
      const sw = s.w * W;
      const sh = Math.max(s.h * H, 18);
      const inPiece = !present || present.has(id);
      const v = clamp(glow[id] || 0, 0, 1);
      const [r, gg, b] = hexToRgb(s.color);
      // halo
      if (v > 0.02) {
        const rad = Math.max(sw, sh) * (0.65 + 0.7 * v);
        const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        rg.addColorStop(0, "rgba(" + r + "," + gg + "," + b + "," + (0.55 * v + 0.1) + ")");
        rg.addColorStop(1, "rgba(" + r + "," + gg + "," + b + ",0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // corpo do naipe
      roundRect(ctx, cx - sw / 2, cy - sh / 2, sw, sh, Math.min(sh, sw) * 0.3);
      const base = inPiece ? 0.16 : 0.05;
      ctx.fillStyle = "rgba(" + r + "," + gg + "," + b + "," + (base + 0.7 * v) + ")";
      ctx.fill();
      ctx.lineWidth = 1 + 2 * v;
      ctx.strokeStyle = "rgba(" + r + "," + gg + "," + b + "," + (inPiece ? 0.45 + 0.55 * v : 0.2) + ")";
      ctx.stroke();
      // anel "prepare a entrada"
      if (prepare[id]) {
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = "rgba(255,225,120," + (0.55 + 0.45 * pulse) + ")";
        roundRect(ctx, cx - sw / 2 - 5, cy - sh / 2 - 5, sw + 10, sh + 10, Math.min(sh, sw) * 0.36);
        ctx.stroke();
        ctx.restore();
      }
      // resultado do sinal de entrada
      if (result[id]) {
        ctx.font = "700 " + Math.round(Math.min(18, H * 0.07)) + "px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = result[id] === "ok" ? "#6ee7a8" : "#ff9c8a";
        ctx.fillText(result[id] === "ok" ? "✓" : "•", cx + sw / 2 - 6, cy - sh / 2 - 2);
      }
      // rótulo
      const fs = Math.max(7, Math.min(13, sw / (s.label.length * 0.62)));
      ctx.font = "600 " + fs + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = inPiece ? "rgba(255,255,255," + (0.78 + 0.22 * v) + ")" : "rgba(255,255,255,0.3)";
      ctx.fillText(s.label, cx, cy);
    }
    // regente
    const c = L.conductor;
    ctx.beginPath();
    ctx.arc(c.x * W, c.y * H, Math.max(6, H * 0.035), 0, Math.PI * 2);
    ctx.fillStyle = "#e8eaf0";
    ctx.fill();
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.textAlign = "center";
    ctx.fillText("regente", c.x * W, c.y * H + Math.max(14, H * 0.07));
  }
}

// ---------- Padrões de regência ----------
// Pontos do ictus de cada tempo (x, y em 0–1, como o regente vê, mão direita) e trajeto.
export const PATTERNS = {
  4: {
    name: "Padrão de 4 tempos",
    // ictus 1 (baixo), 2 (para a esquerda), 3 (para a direita), 4 (para cima e volta ao topo)
    beats: [
      { x: 0.5, y: 0.72 },
      { x: 0.26, y: 0.52 },
      { x: 0.76, y: 0.52 },
      { x: 0.62, y: 0.26 },
    ],
    top: { x: 0.5, y: 0.1 },
    ctl: [
      // pontos de controle das curvas: topo→1, 1→2, 2→3, 3→4, 4→topo
      [{ x: 0.5, y: 0.35 }],
      [{ x: 0.36, y: 0.72 }],
      [{ x: 0.5, y: 0.44 }],
      [{ x: 0.76, y: 0.34 }],
      [{ x: 0.58, y: 0.14 }],
    ],
  },
  2: {
    name: "Padrão de 2 tempos",
    beats: [
      { x: 0.4, y: 0.74 },
      { x: 0.66, y: 0.36 },
    ],
    top: { x: 0.52, y: 0.1 },
    ctl: [[{ x: 0.4, y: 0.36 }], [{ x: 0.72, y: 0.72 }], [{ x: 0.64, y: 0.12 }]],
  },
};

function bez(p0, c, p1, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

// Desenha o padrão em (x0,y0,w,h). cur = tempo atual (1..N) ou 0; frac = 0–1 progresso até o próximo tempo.
export function drawPattern(ctx, x0, y0, w, h, n, cur, { alpha = 1, labels = true, frac = 0, accent = "#7c9cff", mirror = false } = {}) {
  const pat = PATTERNS[n];
  if (!pat) return;
  // mirror = modo canhoto: espelha o desenho na horizontal (os traços laterais vão para o lado oposto)
  const P = (p) => ({ x: x0 + (mirror ? 1 - p.x : p.x) * w, y: y0 + p.y * h });
  const pts = [pat.top, ...pat.beats, pat.top].map(P);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // trajeto
  ctx.lineWidth = Math.max(2, w * 0.012);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const c = P(pat.ctl[i][0]);
    ctx.quadraticCurveTo(c.x, c.y, pts[i + 1].x, pts[i + 1].y);
    segs.push([pts[i], c, pts[i + 1]]);
  }
  ctx.stroke();
  // seta ao longo do trajeto no segmento atual
  if (cur >= 1) {
    const idx = cur - 1; // segmento que parte do tempo atual
    const seg = segs[Math.min(idx + 1, segs.length - 1)];
    const pt = bez(seg[0], seg[1], seg[2], clamp(frac, 0, 1));
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(3, w * 0.018), 0, Math.PI * 2);
    ctx.fill();
  }
  // pontos de cada tempo
  const r = Math.max(9, w * 0.055);
  pat.beats.forEach((b, i) => {
    const p = P(b);
    const on = cur === i + 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (on ? 1.25 : 1), 0, Math.PI * 2);
    ctx.fillStyle = on ? accent : "rgba(20,24,34,0.85)";
    ctx.fill();
    ctx.lineWidth = on ? 3 : 1.5;
    ctx.strokeStyle = on ? "#ffffff" : "rgba(255,255,255,0.55)";
    ctx.stroke();
    if (labels) {
      ctx.fillStyle = on ? "#0b0d12" : "#ffffff";
      ctx.font = "700 " + Math.round(r * 1.05) + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), p.x, p.y + 1);
    }
  });
  ctx.restore();
}
