// Protótipo de Regência — rastreamento da mão com MediaPipe Tasks Vision.
// Site estático: HTML + CSS + JS, sem backend.

import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/vision_bundle.mjs";

import { conductor, isPointing } from "./conductor.js";
import { BeatDetector, pickHands } from "./beat-detector.js";

const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// ---------- Elementos ----------
const $ = (id) => document.getElementById(id);
const video = $("video");
const overlay = $("overlay");
const octx = overlay.getContext("2d");
const stage = $("stage");
const chart = $("chart");
const cctx = chart.getContext("2d");
const btnCamera = $("btnCamera");
const btnSwap = $("btnSwap");
const btnRetry = $("btnRetry");
const chkSound = $("chkSound");
const placeholder = $("placeholder");
const message = $("message");
const messageText = $("messageText");
const statusEl = $("status");
const handBadge = $("handBadge");
const activeSectionEl = $("activeSection");
const sizeLabel = $("sizeLabel");
const dynLabel = $("dynLabel");
const bpmLabel = $("bpmLabel");
const handsInfo = $("handsInfo");
const quadrantsLayer = document.querySelector(".quadrants");
const quadrantEls = {};
document.querySelectorAll(".quadrant").forEach((el) => {
  quadrantEls[el.dataset.section] = el;
});

// ---------- Naipes ----------
// Disposição na tela (como o usuário vê, imagem espelhada):
//   Cordas   | Madeiras
//   ---------+---------
//   Metais   | Percussão
const SECTIONS = {
  cordas: { name: "Cordas", color: "#f2b84b", freq: 196.0 }, // Sol3
  madeiras: { name: "Madeiras", color: "#4fd1a5", freq: 293.66 }, // Ré4
  metais: { name: "Metais", color: "#ff7a59", freq: 233.08 }, // Sib3
  percussao: { name: "Percussão", color: "#b08cff", freq: 146.83 }, // Ré3
};

// Conexões entre os 21 pontos da mão (padrão MediaPipe).
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

// ---------- Estado ----------
const state = {
  stream: null,
  running: false,
  facing: "user", // "user" = frontal (espelhada), "environment" = traseira
  landmarker: null,
  landmarkerPromise: null,
  modelReady: false,
  lastVideoTime: -1,
  rafId: 0,
  videoRect: { x: 0, y: 0, w: 0, h: 0 }, // área do vídeo dentro do palco (com letterbox)
  // trajetória do ponto de regência (ponta do indicador), em coordenadas do vídeo exibido (0–1)
  trail: [],
  history: [], // amostras de amplitude para o gráfico: { t, value, size }
  lastSeen: 0,
  smoothAmp: 0,
  smoothSize: 0,
  activeSections: new Set(),
  beats: [], // instantes de "ictus" (mudança de direção vertical)
  lastVy: 0,
  lastBeatTime: 0,
  // ajustes do gesto
  sensitivity: 5,
  toleranceMs: 300,
  leftHanded: false,
  zoomCaps: null, // capacidades de zoom da câmera atual (se o navegador oferecer)
};

// Detector de ictus (sensibilidade + tolerância a falhas)
const detector = new BeatDetector({ sensitivity: 5, toleranceMs: 300 });

// ---------- Preferências salvas ----------
const PREFS_KEY = "ictus.prefs.v1";
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    if (typeof p.sensitivity === "number") state.sensitivity = clamp(p.sensitivity, 1, 10);
    if (typeof p.toleranceMs === "number") state.toleranceMs = clamp(p.toleranceMs, 0, 600);
    if (typeof p.leftHanded === "boolean") state.leftHanded = p.leftHanded;
  } catch (_) {}
  detector.setSensitivity(state.sensitivity);
  detector.setTolerance(state.toleranceMs);
}
function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ sensitivity: state.sensitivity, toleranceMs: state.toleranceMs, leftHanded: state.leftHanded }));
  } catch (_) {}
}

const CHART_WINDOW_MS = 8000;
const SIZE_WINDOW_MS = 900;
const TRAIL_MS = 1200;

// ---------- Utilidades ----------
function setStatus(text) {
  statusEl.textContent = text;
}

function showMessage(text, { retry = false } = {}) {
  messageText.textContent = text;
  btnRetry.hidden = !retry;
  message.hidden = false;
}

function hideMessage() {
  message.hidden = true;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// ---------- Modelo MediaPipe ----------
async function loadLandmarker() {
  if (state.landmarker) return state.landmarker;
  if (!state.landmarkerPromise) {
    state.landmarkerPromise = (async () => {
      setStatus("Carregando modelo de rastreamento…");
      const vision = await FilesetResolver.forVisionTasks(MP_WASM);
      const options = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "VIDEO",
        numHands: 2, // até duas mãos: a do tempo e a das entradas/dinâmica
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      let lm;
      try {
        lm = await HandLandmarker.createFromOptions(vision, options("GPU"));
      } catch (err) {
        console.warn("GPU indisponível, usando CPU:", err);
        lm = await HandLandmarker.createFromOptions(vision, options("CPU"));
      }
      state.landmarker = lm;
      state.modelReady = true;
      return lm;
    })().catch((err) => {
      state.landmarkerPromise = null;
      throw err;
    });
  }
  return state.landmarkerPromise;
}

// ---------- Câmera ----------
function cameraErrorMessage(err) {
  const name = err && err.name;
  if (!window.isSecureContext) {
    return "A câmera só funciona em conexões seguras (HTTPS) ou em localhost.";
  }
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Permissão da câmera negada. Libere o acesso à câmera nas configurações do navegador e tente novamente.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "Nenhuma câmera foi encontrada neste dispositivo.";
    case "NotReadableError":
    case "AbortError":
      return "Não foi possível acessar a câmera. Ela pode estar sendo usada por outro aplicativo.";
    default:
      return "Não foi possível iniciar a câmera. Tente novamente.";
  }
}

async function startCamera() {
  hideMessage();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showMessage(
      window.isSecureContext
        ? "Este navegador não oferece acesso à câmera. Tente usar o Chrome, o Safari ou o Edge atualizados."
        : "A câmera só funciona em conexões seguras (HTTPS) ou em localhost."
    );
    return;
  }

  btnCamera.disabled = true;
  setStatus("Solicitando acesso à câmera…");

  try {
    stopStream();
    const stream = await openWidestCamera(state.facing);
    state.stream = stream;
    video.srcObject = stream;
    await video.play();
    await waitForVideoSize();

    // Espelha apenas a câmera frontal (efeito "espelho"); a traseira fica normal.
    video.classList.toggle("no-mirror", state.facing !== "user");
    placeholder.hidden = true;
    btnCamera.textContent = "Parar câmera";
    btnSwap.disabled = false;

    updateLayout();
    resetAnalysis();
    await applyWidestZoom(stream);

    setStatus("Carregando modelo de rastreamento…");
    await loadLandmarker();

    state.running = true;
    conductor.setCamera(true);
    state.lastVideoTime = -1;
    setStatus("Procurando a mão…");
    loop();
  } catch (err) {
    console.warn("Falha ao iniciar:", err && err.name, err && err.message);
    if (state.stream && state.modelReady === false && video.readyState >= 2) {
      // A câmera abriu, mas o modelo não carregou (ex.: sem internet para o CDN).
      showMessage(
        "A câmera foi aberta, mas não foi possível carregar o modelo de rastreamento da mão. Verifique sua conexão com a internet e tente novamente.",
        { retry: true }
      );
      setStatus("Modelo não carregado");
    } else {
      showMessage(cameraErrorMessage(err), { retry: true });
      setStatus("Câmera desligada");
      stopStream();
      placeholder.hidden = false;
    }
  } finally {
    btnCamera.disabled = false;
  }
}

// Pede a câmera com a visão mais aberta possível: proporção 4:3 (os sensores de celular são 4:3;
// pedir 16:9 costuma cortar a parte de cima e de baixo) e, se houver, o menor zoom.
async function openWidestCamera(facing) {
  const tries = [
    { facingMode: facing, aspectRatio: { ideal: 4 / 3 }, width: { ideal: 1280 }, height: { ideal: 960 }, resizeMode: "none" },
    { facingMode: facing, aspectRatio: { ideal: 4 / 3 }, width: { ideal: 1280 }, height: { ideal: 960 } },
    { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    { facingMode: facing },
  ];
  let lastErr = null;
  for (const video of tries) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: false, video });
    } catch (err) {
      lastErr = err;
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError" || err.name === "NotReadableError")) throw err;
    }
  }
  throw lastErr;
}

async function applyWidestZoom(stream) {
  const item = $("zoomItem");
  const note = $("zoomNote");
  state.zoomCaps = null;
  if (item) item.hidden = true;
  const track = stream && stream.getVideoTracks()[0];
  if (!track) return;
  let caps = null;
  try { caps = track.getCapabilities ? track.getCapabilities() : null; } catch (_) {}
  const z = caps && caps.zoom;
  const settings = (() => { try { return track.getSettings(); } catch (_) { return {}; } })();
  const res = settings.width && settings.height ? settings.width + "×" + settings.height : "";
  if (res) $("camInfo").textContent = res;
  if (z && typeof z.min === "number" && typeof z.max === "number" && z.max > z.min) {
    try {
      await track.applyConstraints({ advanced: [{ zoom: z.min }] });
      state.zoomCaps = z;
      const zr = $("zoomRange");
      zr.min = String(z.min);
      zr.max = String(z.max);
      zr.step = String(z.step || 0.1);
      zr.value = String(z.min);
      $("zoomValue").textContent = z.min.toFixed(1) + "×";
      if (item) item.hidden = false;
      if (note) note.textContent = "Zoom ajustado para o mínimo (" + z.min + "×), a visão mais aberta que a câmera oferece.";
      return;
    } catch (err) {
      console.warn("Não foi possível ajustar o zoom:", err);
    }
  }
  if (note) {
    note.textContent =
      "Este navegador não permite controlar o zoom da câmera; foi pedida a proporção 4:3, que costuma mostrar mais área. Para ampliar a visão, afaste um pouco o celular ou apoie-o.";
  }
}

function waitForVideoSize() {
  return new Promise((resolve) => {
    if (video.videoWidth > 0) return resolve();
    const onMeta = () => {
      video.removeEventListener("loadedmetadata", onMeta);
      resolve();
    };
    video.addEventListener("loadedmetadata", onMeta);
  });
}

function stopStream() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  video.srcObject = null;
}

function stopCamera() {
  state.running = false;
  conductor.setCamera(false);
  cancelAnimationFrame(state.rafId);
  stopStream();
  btnCamera.textContent = "Iniciar câmera";
  btnSwap.disabled = true;
  placeholder.hidden = false;
  handBadge.hidden = true;
  $("edgeHint").hidden = true;
  $("zoomItem").hidden = true;
  $("camInfo").textContent = "";
  $("zoomNote").textContent = "";
  state.zoomCaps = null;
  handsInfo.textContent = "";
  octx.clearRect(0, 0, overlay.width, overlay.height);
  setActiveSections(new Set());
  resetAnalysis();
  setStatus("Câmera desligada");
}

async function swapCamera() {
  state.facing = state.facing === "user" ? "environment" : "user";
  if (state.stream) {
    state.running = false;
    cancelAnimationFrame(state.rafId);
    await startCamera();
  }
}

// ---------- Layout: área real do vídeo (object-fit: contain) ----------
// Encaixa a câmera na área disponível (.cam-area), mantendo a proporção do vídeo.
// Só mexe no tamanho exibido; a detecção continua usando a área real do vídeo.
function fitStage() {
  const wrap = stage.parentElement;
  if (!wrap) return;
  const aw = wrap.clientWidth;
  const ah = wrap.clientHeight;
  if (aw < 2) return;
  const vw = video.videoWidth || 4;
  const vh = video.videoHeight || 3;
  let w = aw;
  let h = (w * vh) / vw;
  if (ah >= 2 && h > ah) {
    h = ah;
    w = (h * vw) / vh;
  }
  stage.style.width = Math.floor(w) + "px";
  stage.style.height = Math.floor(h) + "px";
}

function updateLayout() {
  fitStage();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  overlay.width = Math.round(sw * dpr);
  overlay.height = Math.round(sh * dpr);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const vw = video.videoWidth || 4;
  const vh = video.videoHeight || 3;
  const scale = Math.min(sw / vw, sh / vh);
  const w = vw * scale;
  const h = vh * scale;
  state.videoRect = { x: (sw - w) / 2, y: (sh - h) / 2, w, h };

  // Os quadrantes acompanham exatamente a área do vídeo (mesmo com faixas pretas).
  const q = state.videoRect;
  quadrantsLayer.style.left = `${q.x}px`;
  quadrantsLayer.style.top = `${q.y}px`;
  quadrantsLayer.style.width = `${q.w}px`;
  quadrantsLayer.style.height = `${q.h}px`;
  quadrantsLayer.style.right = "auto";
  quadrantsLayer.style.bottom = "auto";

  // Ajusta a proporção do palco à do vídeo para evitar faixas pretas.
  if (video.videoWidth > 0) {
    stage.style.aspectRatio = `${vw} / ${vh}`;
  }

  const cw = chart.clientWidth;
  const ch = chart.clientHeight;
  chart.width = Math.round(cw * dpr);
  chart.height = Math.round(ch * dpr);
  cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// Converte um ponto normalizado do vídeo (0–1, já no sentido exibido) para pixels do palco.
function toStage(nx, ny) {
  const r = state.videoRect;
  return { x: r.x + nx * r.w, y: r.y + ny * r.h };
}

// Espelhamento: a imagem da câmera frontal é exibida espelhada.
function displayX(x) {
  return state.facing === "user" ? 1 - x : x;
}

// ---------- Quadrantes ----------
function sectionAt(nx, ny, mirror = false) {
  const left = (mirror ? 1 - nx : nx) < 0.5;
  const top = ny < 0.5;
  if (top) return left ? "cordas" : "madeiras";
  return left ? "metais" : "percussao";
}

function setActiveSections(set) {
  state.activeSections = set;
  // No modo canhoto os naipes trocam de lado: o destaque aparece no quadrante onde o naipe está desenhado.
  const swap = { cordas: "madeiras", madeiras: "cordas", metais: "percussao", percussao: "metais" };
  const shown = new Set([...set].map((k) => (state.leftHanded ? swap[k] : k)));
  for (const key of Object.keys(quadrantEls)) {
    quadrantEls[key].classList.toggle("active", shown.has(key));
  }
  if (set.size === 0) {
    activeSectionEl.dataset.section = "none";
    activeSectionEl.textContent = "Nenhum";
  } else {
    const keys = [...set];
    activeSectionEl.dataset.section = keys[0];
    activeSectionEl.textContent = keys.map((k) => SECTIONS[k].name).join(" + ");
  }
}

// ---------- Análise do movimento ----------
function resetAnalysis() {
  state.trail = [];
  state.history = [];
  state.smoothAmp = 0;
  state.smoothSize = 0;
  state.beats = [];
  state.lastVy = 0;
  state.lastBeatTime = 0;
  detector.reset();
  sizeLabel.textContent = "—";
  dynLabel.textContent = "—";
  bpmLabel.textContent = "—";
}

// point: { x, y, t } em coordenadas normalizadas do vídeo exibido; escala em "alturas de vídeo".
function analyzeMotion(point, now) {
  const trail = state.trail;
  trail.push(point);
  while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();

  // Aspecto: normaliza x pela proporção do vídeo para medir distâncias de forma isotrópica.
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;

  // 1) Velocidade (alturas de vídeo por segundo)
  let speed = 0;
  if (trail.length >= 2) {
    const a = trail[trail.length - 2];
    const b = trail[trail.length - 1];
    const dt = (b.t - a.t) / 1000;
    if (dt > 0) {
      const dx = (b.x - a.x) * aspect;
      const dy = b.y - a.y;
      speed = Math.hypot(dx, dy) / dt;
    }
  }

  // 2) Tamanho do gesto: diagonal da caixa que envolve a trajetória recente
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of trail) {
    if (now - p.t > SIZE_WINDOW_MS) continue;
    minX = Math.min(minX, p.x * aspect);
    maxX = Math.max(maxX, p.x * aspect);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const size = isFinite(minX) ? Math.hypot(maxX - minX, maxY - minY) : 0;

  // 3) Amplitude combinada (0–1): velocidade + tamanho do gesto
  const speedN = clamp(speed / 2.2, 0, 1); // ~2,2 alturas/s = gesto muito rápido
  const sizeN = clamp(size / 0.6, 0, 1); // ~0,6 da altura = gesto muito amplo
  const amp = clamp(0.5 * speedN + 0.5 * sizeN, 0, 1);

  // Suavização exponencial
  state.smoothAmp += (amp - state.smoothAmp) * 0.25;
  state.smoothSize += (size - state.smoothSize) * 0.2;

  state.history.push({ t: now, value: state.smoothAmp, size: state.smoothSize });
  trimHistory(now);
  updateLabels(true);
}

function noHandFrame(now) {
  // Decai suavemente quando a mão some.
  state.smoothAmp *= 0.9;
  state.smoothSize *= 0.9;
  state.trail = [];
  const last = state.history[state.history.length - 1];
  if (!last || now - last.t > 60) {
    state.history.push({ t: now, value: state.smoothAmp, size: state.smoothSize });
  }
  trimHistory(now);
  if (now - state.lastSeen > 800) updateLabels(false);
}

function trimHistory(now) {
  while (state.history.length && now - state.history[0].t > CHART_WINDOW_MS) state.history.shift();
}

function updateLabels(hasHand) {
  if (!hasHand) {
    sizeLabel.textContent = "—";
    dynLabel.textContent = "—";
    bpmLabel.textContent = "—";
    return;
  }
  const s = state.smoothSize;
  sizeLabel.textContent = s < 0.12 ? "gesto pequeno" : s < 0.32 ? "gesto médio" : "gesto grande";

  const a = state.smoothAmp;
  // Dinâmica sugerida: piano → forte, com símbolos musicais.
  let dyn;
  if (a < 0.12) dyn = "pp · pianissimo";
  else if (a < 0.3) dyn = "p · piano";
  else if (a < 0.5) dyn = "mf · mezzo-forte";
  else if (a < 0.72) dyn = "f · forte";
  else dyn = "ff · fortissimo";
  dynLabel.textContent = dyn;

  const bpm = estimateBpm(performance.now());
  bpmLabel.textContent = bpm ? `≈ ${bpm} BPM` : "—";
}

function estimateBpm(now) {
  const beats = state.beats.filter((t) => now - t <= 6000);
  if (beats.length < 3) return null;
  if (now - beats[beats.length - 1] > 2000) return null; // parou de marcar
  const intervals = [];
  for (let i = 1; i < beats.length; i++) intervals.push(beats[i] - beats[i - 1]);
  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)];
  if (!median) return null;
  const bpm = 60000 / median;
  if (bpm < 30 || bpm > 240) return null;
  return Math.round(bpm);
}

// ---------- Desenho: pontos da mão ----------
function drawHands(hands, others = []) {
  octx.clearRect(0, 0, overlay.width, overlay.height);
  const r = state.videoRect;
  const base = Math.max(2, Math.min(r.w, r.h) / 160);

  // a outra mão (entradas/dinâmica) aparece em tom mais suave
  for (const lms of others) {
    const pts = lms.map((p) => toStage(displayX(p.x), p.y));
    octx.lineWidth = base * 1.2;
    octx.strokeStyle = "rgba(242, 184, 75, 0.7)";
    octx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      octx.moveTo(pts[a].x, pts[a].y);
      octx.lineTo(pts[b].x, pts[b].y);
    }
    octx.stroke();
  }
  for (const lms of hands) {
    const pts = lms.map((p) => toStage(displayX(p.x), p.y));

    octx.lineWidth = base * 1.4;
    octx.strokeStyle = "rgba(124, 156, 255, 0.9)";
    octx.lineCap = "round";
    octx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      octx.moveTo(pts[a].x, pts[a].y);
      octx.lineTo(pts[b].x, pts[b].y);
    }
    octx.stroke();

    for (let i = 0; i < pts.length; i++) {
      octx.beginPath();
      octx.fillStyle = i === 8 ? "#ffffff" : "#c9d6ff";
      octx.arc(pts[i].x, pts[i].y, i === 8 ? base * 2.4 : base * 1.5, 0, Math.PI * 2);
      octx.fill();
    }
  }

  // Guia do padrão de regência da peça escolhida (discreto, no canto)
  conductor.drawOverlay(octx, r);

  // Rastro do gesto
  const trail = state.trail;
  if (trail.length > 1) {
    const now = performance.now();
    for (let i = 1; i < trail.length; i++) {
      const a = toStage(trail[i - 1].x, trail[i - 1].y);
      const b = toStage(trail[i].x, trail[i].y);
      const alpha = clamp(1 - (now - trail[i].t) / TRAIL_MS, 0, 1) * 0.7;
      octx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      octx.lineWidth = base * 1.6;
      octx.beginPath();
      octx.moveTo(a.x, a.y);
      octx.lineTo(b.x, b.y);
      octx.stroke();
    }
  }
}

// ---------- Desenho: gráfico de amplitude ----------
function drawChart() {
  const w = chart.clientWidth;
  const h = chart.clientHeight;
  cctx.clearRect(0, 0, w, h);

  const padL = 30, padR = 8, padT = 10, padB = 20;
  const gw = w - padL - padR;
  const gh = h - padT - padB;

  // Faixas de referência: pequeno / médio / grande
  const bands = [
    { from: 0, to: 0.33, color: "rgba(124, 156, 255, 0.05)" },
    { from: 0.33, to: 0.66, color: "rgba(124, 156, 255, 0.09)" },
    { from: 0.66, to: 1, color: "rgba(124, 156, 255, 0.14)" },
  ];
  for (const b of bands) {
    const y1 = padT + gh * (1 - b.to);
    const y2 = padT + gh * (1 - b.from);
    cctx.fillStyle = b.color;
    cctx.fillRect(padL, y1, gw, y2 - y1);
  }

  // Grade horizontal
  cctx.strokeStyle = "rgba(255,255,255,0.08)";
  cctx.fillStyle = "#9aa3b5";
  cctx.font = "11px system-ui, sans-serif";
  cctx.lineWidth = 1;
  cctx.textAlign = "right";
  cctx.textBaseline = "middle";
  for (const v of [0, 0.5, 1]) {
    const y = padT + gh * (1 - v);
    cctx.beginPath();
    cctx.moveTo(padL, y);
    cctx.lineTo(padL + gw, y);
    cctx.stroke();
    cctx.fillText(v === 0 ? "0" : v === 1 ? "máx." : "0,5", padL - 6, y);
  }

  // Eixo do tempo
  cctx.textAlign = "left";
  cctx.textBaseline = "alphabetic";
  cctx.fillText("−8 s", padL, h - 5);

  // Legenda
  cctx.font = "10px system-ui, sans-serif";
  const lx = padL + 34;
  cctx.strokeStyle = "#9fb6ff";
  cctx.lineWidth = 2;
  cctx.beginPath(); cctx.moveTo(lx, h - 9); cctx.lineTo(lx + 16, h - 9); cctx.stroke();
  cctx.fillStyle = "#9aa3b5";
  cctx.textAlign = "left";
  cctx.fillText("amplitude", lx + 20, h - 5);
  const lx2 = lx + 78;
  cctx.setLineDash([4, 3]);
  cctx.strokeStyle = "rgba(242, 184, 75, 0.9)";
  cctx.lineWidth = 1.5;
  cctx.beginPath(); cctx.moveTo(lx2, h - 9); cctx.lineTo(lx2 + 16, h - 9); cctx.stroke();
  cctx.setLineDash([]);
  cctx.fillText("tamanho", lx2 + 20, h - 5);
  cctx.textAlign = "right";
  cctx.fillText("agora", padL + gw, h - 5);

  const hist = state.history;
  if (hist.length < 2) return;
  const now = performance.now();
  const xOf = (t) => padL + gw * (1 - (now - t) / CHART_WINDOW_MS);
  const yOf = (v) => padT + gh * (1 - clamp(v, 0, 1));

  // Área
  const grad = cctx.createLinearGradient(0, padT, 0, padT + gh);
  grad.addColorStop(0, "rgba(124, 156, 255, 0.55)");
  grad.addColorStop(1, "rgba(124, 156, 255, 0.02)");
  cctx.beginPath();
  cctx.moveTo(xOf(hist[0].t), padT + gh);
  for (const p of hist) cctx.lineTo(xOf(p.t), yOf(p.value));
  cctx.lineTo(xOf(hist[hist.length - 1].t), padT + gh);
  cctx.closePath();
  cctx.fillStyle = grad;
  cctx.fill();

  // Linha da amplitude
  cctx.beginPath();
  hist.forEach((p, i) => (i ? cctx.lineTo(xOf(p.t), yOf(p.value)) : cctx.moveTo(xOf(p.t), yOf(p.value))));
  cctx.strokeStyle = "#9fb6ff";
  cctx.lineWidth = 2;
  cctx.stroke();

  // Linha do tamanho do gesto (tracejada)
  cctx.beginPath();
  hist.forEach((p, i) => {
    const v = clamp(p.size / 0.6, 0, 1);
    i ? cctx.lineTo(xOf(p.t), yOf(v)) : cctx.moveTo(xOf(p.t), yOf(v));
  });
  cctx.setLineDash([4, 4]);
  cctx.strokeStyle = "rgba(242, 184, 75, 0.8)";
  cctx.lineWidth = 1.5;
  cctx.stroke();
  cctx.setLineDash([]);
}

// ---------- Loop principal ----------
function loop() {
  if (!state.running) return;
  state.rafId = requestAnimationFrame(loop);
  const now = performance.now();

  if (video.readyState < 2 || !state.landmarker) return;
  if (video.currentTime === state.lastVideoTime) {
    drawChart();
    updateAudio();
    return;
  }
  state.lastVideoTime = video.currentTime;

  let result;
  try {
    result = state.landmarker.detectForVideo(video, now);
  } catch (err) {
    console.error("Erro na detecção:", err);
    return;
  }

  const lmsList = (result && result.landmarks) || [];
  const handed = (result && (result.handedness || result.handednesses)) || [];
  const allHands = lmsList.map((lms, i) => ({
    lms,
    label: handed[i] && handed[i][0] ? handed[i][0].categoryName : null,
  }));
  const picked = pickHands(allHands, { leftHanded: state.leftHanded, facing: state.facing });
  const hands = picked.beat ? [picked.beat.lms] : [];
  drawHands(hands, picked.other ? [picked.other.lms] : []);
  updateEdgeHint(picked.beat ? picked.beat.lms : null);

  if (hands.length > 0) {
    state.lastSeen = now;
    const rawText = picked.other ? "Mão do tempo + outra mão" : state.leftHanded ? "Mão detectada (canhoto)" : "Mão detectada";
    // Em telas estreitas, o selo sobre o vídeo cobriria os rótulos dos naipes; mostra no painel.
    if (stage.clientWidth < 520) {
      handBadge.hidden = true;
      handsInfo.textContent = rawText;
    } else {
      handBadge.hidden = false;
      handBadge.textContent = rawText;
      handsInfo.textContent = "";
    }
    setStatus("Rastreando a mão");

    // Ponto de regência: ponta do indicador (landmark 8).
    const active = new Set();
    let primary = null;
    for (const lms of hands) {
      const tip = lms[8] || lms[0];
      const nx = displayX(tip.x);
      const ny = tip.y;
      active.add(sectionAt(nx, ny, state.leftHanded));
      if (!primary) {
        primary = { x: nx, y: ny, t: now };
        // Entradas: com duas mãos visíveis, valem os gestos da outra mão; com uma só, a própria mão do tempo.
        const cueLms = picked.other ? picked.other.lms : lms;
        const cueTip = cueLms[8] || cueLms[0];
        conductor.onHand({ x: displayX(cueTip.x), y: cueTip.y, t: now, pointing: isPointing(cueLms) });
        handleBeatEvents(detector.observe({ x: nx, y: ny, t: now, size: handSize(lms) }));
      }
    }
    setActiveSections(active);
    analyzeMotion(primary, now);
    if (picked.other) analyzeOtherHand(picked.other.lms, now);
  } else {
    handBadge.hidden = true;
    handsInfo.textContent = "";
    conductor.onNoHand();
    handleBeatEvents(detector.noHand(now));
    const keeping = detector.lostAt != null && now - detector.lostAt <= state.toleranceMs && detector.beats.length >= 3;
    setStatus(keeping ? "Mão fora do quadro · mantendo o andamento" : "Procurando a mão…");
    if (now - state.lastSeen > 500) setActiveSections(new Set());
    noHandFrame(now);
  }

  drawChart();
  updateAudio();
}

// ---------- Áudio (Web Audio), desligado por padrão ----------
const audio = {
  ctx: null,
  voices: {}, // section -> { osc, gain, filter }
  enabled: false,
};

function ensureAudio() {
  if (audio.ctx) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio.ctx = new Ctx();
  const master = audio.ctx.createGain();
  master.gain.value = 0.9;
  master.connect(audio.ctx.destination);
  audio.master = master;

  for (const [key, s] of Object.entries(SECTIONS)) {
    const osc = audio.ctx.createOscillator();
    osc.type = key === "percussao" ? "triangle" : "sine";
    osc.frequency.value = s.freq;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1200;
    const gain = audio.ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(master);
    osc.start();
    audio.voices[key] = { osc, gain };
  }
}

function updateAudio() {
  if (!audio.ctx) return;
  if (conductor.active) {
    // com uma peça escolhida, quem toca é o motor da peça; os tons dos quadrantes ficam mudos
    const t0 = audio.ctx.currentTime;
    for (const v of Object.values(audio.voices)) v.gain.gain.setTargetAtTime(0, t0, 0.05);
    return;
  }
  if (!audio.enabled) return;
  const t = audio.ctx.currentTime;
  const level = 0.02 + 0.16 * state.smoothAmp; // volume segue a energia
  for (const [key, v] of Object.entries(audio.voices)) {
    const target = state.activeSections.has(key) ? level : 0;
    v.gain.gain.setTargetAtTime(target, t, 0.08);
  }
}

async function toggleSound(on) {
  audio.enabled = on;
  if (on) {
    ensureAudio();
    if (audio.ctx && audio.ctx.state === "suspended") {
      try { await audio.ctx.resume(); } catch (_) {}
    }
  } else if (audio.ctx) {
    const t = audio.ctx.currentTime;
    for (const v of Object.values(audio.voices)) v.gain.gain.setTargetAtTime(0, t, 0.05);
  }
}

// ---------- Eventos ----------
btnCamera.addEventListener("click", () => {
  if (state.stream) stopCamera();
  else startCamera();
});
btnRetry.addEventListener("click", () => {
  hideMessage();
  startCamera();
});
btnSwap.addEventListener("click", swapCamera);
chkSound.addEventListener("change", (e) => toggleSound(e.target.checked));

if ("ResizeObserver" in window) {
  new ResizeObserver(() => {
    updateLayout();
    drawChart();
  }).observe(stage);
  new ResizeObserver(() => {
    updateLayout();
  }).observe(stage.parentElement);
}

window.addEventListener("resize", () => {
  updateLayout();
  drawChart();
});
window.addEventListener("orientationchange", () => setTimeout(updateLayout, 250));

document.addEventListener("visibilitychange", () => {
  if (document.hidden && audio.ctx) audio.ctx.suspend().catch(() => {});
  else if (!document.hidden && audio.ctx && audio.enabled) audio.ctx.resume().catch(() => {});
});

// ---------- Painel de ajustes (gaveta) ----------
// Fechado por padrão; o estado aberto/fechado fica salvo no navegador.
const SETTINGS_KEY = "ictus.settings.open.v1";
function setupSettingsPanel() {
  const btn = $("btnSettings");
  const closeBtn = $("btnSettingsClose");
  const panel = $("settingsPanel");
  const backdrop = $("settingsBackdrop");
  if (!btn || !panel) return;
  let open = false;
  try { open = localStorage.getItem(SETTINGS_KEY) === "1"; } catch (_) {}
  const apply = (on, { save = true, focus = false } = {}) => {
    open = !!on;
    panel.hidden = !open;
    if (backdrop) backdrop.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.classList.toggle("settings-open", open);
    if (save) { try { localStorage.setItem(SETTINGS_KEY, open ? "1" : "0"); } catch (_) {} }
    if (focus) {
      const target = open ? closeBtn : btn;
      if (target) target.focus({ preventScroll: true });
    }
  };
  apply(open, { save: false });
  btn.addEventListener("click", () => apply(!open, { focus: !open }));
  if (closeBtn) closeBtn.addEventListener("click", () => apply(false, { focus: true }));
  if (backdrop) backdrop.addEventListener("click", () => apply(false));
  // Esc fecha o painel (não interfere nos atalhos de demonstração: espaço, C, 1–5, R)
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && open) apply(false, { focus: true });
  });
}

// Inicialização
setupControls();
setupSettingsPanel();
conductor.setAmpSource(() => state.smoothAmp);
conductor.init();
updateLayout();
drawChart();

// Pré-carrega o modelo em segundo plano para a câmera iniciar mais rápido.
if ("requestIdleCallback" in window) {
  requestIdleCallback(() => loadLandmarker().then(() => {
    if (!state.stream) setStatus("Câmera desligada · modelo pronto");
  }).catch(() => {}));
}

// Exposto apenas para testes automatizados.
window.__regencia = { state, sectionAt, estimateBpm, audio, conductor, detector };

// ---------- Ictus detectado / previsto ----------
function handleBeatEvents(evs) {
  for (const ev of evs) {
    // tempo previsto durante uma fermata cortaria o som sustentado: ignora
    if (ev.kind === "previsto" && conductor.player && conductor.player.state === "hold") continue;
    state.beats.push(ev.t);
    state.lastBeatTime = ev.t;
    conductor.onIctus(ev.t);
  }
  while (state.beats.length && performance.now() - state.beats[0] > 6000) state.beats.shift();
}

// Tamanho da mão: distância pulso → base do dedo médio, em alturas de quadro.
function handSize(lms) {
  if (!lms || !lms[0] || !lms[9]) return 0;
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
  return Math.hypot((lms[9].x - lms[0].x) * aspect, lms[9].y - lms[0].y);
}

// Dinâmica pela outra mão, quando as duas estão visíveis.
const otherTrail = [];
function analyzeOtherHand(lms, now) {
  const tip = lms[8] || lms[0];
  otherTrail.push({ x: displayX(tip.x), y: tip.y, t: now });
  while (otherTrail.length && now - otherTrail[0].t > SIZE_WINDOW_MS) otherTrail.shift();
  if (otherTrail.length < 2) return;
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, speed = 0;
  for (const p of otherTrail) {
    minX = Math.min(minX, p.x * aspect); maxX = Math.max(maxX, p.x * aspect);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const a = otherTrail[otherTrail.length - 2], b = otherTrail[otherTrail.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt > 0) speed = Math.hypot((b.x - a.x) * aspect, b.y - a.y) / dt;
  const size = Math.hypot(maxX - minX, maxY - minY);
  const amp = clamp(0.5 * clamp(speed / 2.2, 0, 1) + 0.5 * clamp(size / 0.6, 0, 1), 0, 1);
  state.smoothAmp += (amp - state.smoothAmp) * 0.25;
  state.smoothSize += (size - state.smoothSize) * 0.2;
}

function updateEdgeHint(lms) {
  const el = $("edgeHint");
  if (!lms) { el.hidden = true; return; }
  let near = false;
  let side = "";
  for (const p of lms) {
    const x = displayX(p.x);
    if (x < 0.06 || x > 0.94) { near = true; side = "lateral"; }
    if (p.y < 0.05 && !side) { near = true; side = "de cima"; }
    if (p.y > 0.95 && !side) { near = true; side = "de baixo"; }
    if (p.y < 0.05 || p.y > 0.95) near = true;
  }
  el.hidden = !near;
  if (near) el.textContent = "Mão perto da borda" + (side ? " " + side : "");
}

// ---------- Controles de ajuste ----------
function sensLabel(v) {
  const n = v <= 3 ? "baixa" : v <= 7 ? "média" : "alta";
  return v + " · " + n;
}
function setupControls() {
  loadPrefs();
  const sens = $("sensRange"), tol = $("tolRange"), left = $("chkLeft"), zoom = $("zoomRange");
  sens.value = String(state.sensitivity);
  tol.value = String(state.toleranceMs);
  left.checked = state.leftHanded;
  const refresh = () => {
    $("sensValue").textContent = sensLabel(state.sensitivity);
    $("tolValue").textContent = state.toleranceMs + " ms";
  };
  refresh();
  applyLeftHanded();
  sens.addEventListener("input", () => {
    state.sensitivity = parseInt(sens.value, 10);
    detector.setSensitivity(state.sensitivity);
    refresh();
    savePrefs();
  });
  tol.addEventListener("input", () => {
    state.toleranceMs = parseInt(tol.value, 10);
    detector.setTolerance(state.toleranceMs);
    refresh();
    savePrefs();
  });
  left.addEventListener("change", () => {
    state.leftHanded = left.checked;
    applyLeftHanded();
    savePrefs();
  });
  zoom.addEventListener("input", async () => {
    const track = state.stream && state.stream.getVideoTracks()[0];
    if (!track || !state.zoomCaps) return;
    const v = parseFloat(zoom.value);
    $("zoomValue").textContent = v.toFixed(1) + "×";
    try { await track.applyConstraints({ advanced: [{ zoom: v }] }); } catch (err) { console.warn("Zoom:", err); }
  });
  // depois de ajustar, tira o foco do controle para as teclas de demonstração continuarem funcionando
  for (const r of [sens, tol, zoom]) r.addEventListener("change", () => r.blur());
}

function applyLeftHanded() {
  document.body.classList.toggle("left-handed", state.leftHanded);
  conductor.setLeftHanded(state.leftHanded);
  // rótulos dos quadrantes espelhados esquerda ↔ direita
  const map = state.leftHanded
    ? { cordas: "madeiras", madeiras: "cordas", metais: "percussao", percussao: "metais" }
    : { cordas: "cordas", madeiras: "madeiras", metais: "metais", percussao: "percussao" };
  for (const [pos, sec] of Object.entries(map)) {
    const el = quadrantEls[pos];
    if (!el) continue;
    el.querySelector(".q-label").textContent = SECTIONS[sec].name;
    el.style.setProperty("--c", "var(--" + sec + ")");
  }
  setActiveSections(new Set());
}
