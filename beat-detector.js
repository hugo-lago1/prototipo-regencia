// Detector de ictus (tempo marcado pela mão) com sensibilidade ajustável e tolerância a falhas.
// Módulo puro (sem DOM): usado pelo app.js e testado em tests/beat.test.mjs.
//
// Coordenadas: y normalizado (0 = topo, 1 = base do quadro), "iso" = x multiplicado pela proporção
// do vídeo para que distâncias horizontais e verticais fiquem na mesma escala.
// As velocidades e amplitudes são medidas em "tamanhos de mão" por segundo / tamanhos de mão,
// de modo que o mesmo gesto seja reconhecido perto ou longe da câmera.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Sensibilidade 1 (baixa) … 10 (alta). Padrão 5.
export function thresholdsFor(sensitivity) {
  const s = clamp(Number(sensitivity) || 5, 1, 10);
  // fator: 1 na sensibilidade 5; ~2,3 na 1 (exige gesto forte); ~0,3 na 10 (aceita gesto pequeno)
  const f = Math.pow(1.55, (5 - s) / 2.5) * (s === 5 ? 1 : 1);
  return {
    // velocidade mínima para considerar que a mão está descendo (tamanhos de mão/s)
    downVel: 0.55 * f,
    // velocidade mínima para considerar que voltou a subir
    upVel: 0.3 * f,
    // descida mínima acumulada antes de aceitar o ictus (tamanhos de mão)
    minDrop: 0.22 * f,
    // subida mínima a partir do ponto mais baixo (tamanhos de mão)
    minRise: 0.07 * f,
    factor: f,
  };
}

export class BeatDetector {
  constructor({ sensitivity = 5, toleranceMs = 300, onBeat = null } = {}) {
    this.onBeat = onBeat;
    this.setSensitivity(sensitivity);
    this.setTolerance(toleranceMs);
    this.reset();
  }

  setSensitivity(s) {
    this.sensitivity = clamp(Number(s) || 5, 1, 10);
    this.th = thresholdsFor(this.sensitivity);
  }

  setTolerance(ms) {
    this.toleranceMs = clamp(Number(ms) || 0, 0, 600);
  }

  reset() {
    this.hist = []; // { y, t, x }
    this.phase = "idle"; // idle | down | up
    this.downStartY = null;
    this.bottomY = null;
    this.bottomT = 0;
    this.lastSeen = null; // último quadro com mão
    this.lastSample = null;
    this.lastVy = 0;
    this.lostAt = null;
    this.exitBeatDone = false;
    this.beats = []; // ictus reais (detectados ou por saída da borda)
    this.allBeats = []; // reais + previstos
    this.lastBeatTime = -Infinity;
    this.lastPredicted = null;
    this.realSincePredict = true;
    this.handSize = 0.12; // estimativa suavizada do tamanho da mão (alturas de quadro)
    this.events = [];
  }

  get interval() {
    // mediana dos intervalos recentes entre ictus reais
    const b = this.beats.slice(-6);
    if (b.length < 3) return null;
    const iv = [];
    for (let i = 1; i < b.length; i++) iv.push(b[i] - b[i - 1]);
    iv.sort((a, c) => a - c);
    const m = iv[Math.floor(iv.length / 2)];
    return m >= 200 && m <= 2500 ? m : null;
  }

  emit(t, kind) {
    const minGap = Math.max(220, this.interval ? this.interval * 0.45 : 0);
    if (t - this.lastBeatTime < minGap) return false;
    this.lastBeatTime = t;
    this.allBeats.push(t);
    if (kind !== "previsto") this.beats.push(t);
    while (this.beats.length > 12) this.beats.shift();
    while (this.allBeats.length && t - this.allBeats[0] > 8000) this.allBeats.shift();
    const ev = { t, kind };
    this.events.push(ev);
    if (this.onBeat) this.onBeat(ev);
    return true;
  }

  // sample: { y, x, t, size } — size = tamanho da mão em alturas de quadro (opcional)
  observe(sample) {
    const { t } = sample;
    if (sample.size && sample.size > 0.01) {
      this.handSize += (clamp(sample.size, 0.03, 0.6) - this.handSize) * 0.15;
    }
    const gap = this.lastSeen == null ? Infinity : t - this.lastSeen;
    if (this.lostAt != null) {
      const lost = t - this.lostAt;
      if (lost > this.toleranceMs) {
        // falha longa: recomeça o estado do gesto (mantém o andamento aprendido)
        this.phase = "idle";
        this.hist = [];
      } else if (this.lastPredicted != null && !this.realSincePredict) {
        // volta depois de um tempo previsto: evita contar duas vezes o mesmo tempo
      }
      this.lostAt = null;
      this.exitBeatDone = false;
      // não calcula velocidade atravessando a falha
      this.hist = [];
    } else if (gap > 250) {
      this.hist = [];
    }
    this.lastSeen = t;
    this.hist.push({ y: sample.y, x: sample.x, t });
    while (this.hist.length > 2 && t - this.hist[0].t > 140) this.hist.shift();

    let vy = 0;
    if (this.hist.length >= 2) {
      const a = this.hist[0];
      const b = this.hist[this.hist.length - 1];
      const dt = (b.t - a.t) / 1000;
      if (dt > 0.005) vy = (b.y - a.y) / dt / this.handSize; // tamanhos de mão/s, positivo = descendo
    }
    this.lastVy = vy;
    this.lastSample = { y: sample.y, x: sample.x, t };
    this.updateStroke(sample.y, vy, t);
    return this.drain();
  }

  updateStroke(y, vy, t) {
    const th = this.th;
    const hs = this.handSize;
    if (this.phase !== "down") {
      if (vy > th.downVel) {
        this.phase = "down";
        // início da descida: ponto mais alto recente
        this.downStartY = Math.min(...this.hist.map((p) => p.y));
        this.bottomY = y;
        this.bottomT = t;
      }
      return;
    }
    // em descida
    if (y > this.bottomY) {
      this.bottomY = y;
      this.bottomT = t;
    }
    const drop = (this.bottomY - this.downStartY) / hs;
    const rise = (this.bottomY - y) / hs;
    const turned = vy < -th.upVel || rise >= Math.max(th.minRise * 2.2, 0.12);
    if (turned && drop >= th.minDrop && rise >= th.minRise) {
      this.phase = "up";
      // o ictus é o ponto mais baixo; usa o instante dele (pequena compensação do atraso de detecção)
      const bt = this.bottomT || t;
      if (this.lastPredicted != null && !this.realSincePredict && bt - this.lastPredicted < Math.max(220, (this.interval || 500) * 0.45)) {
        // já houve tempo previsto correspondente
        this.realSincePredict = true;
        this.beats.push(bt);
        return;
      }
      if (this.emit(bt, "real")) this.realSincePredict = true;
    } else if (turned && drop < th.minDrop) {
      // movimento pequeno demais: não é ictus, volta a esperar
      this.phase = "up";
    }
  }

  // Chamado em cada quadro sem mão.
  noHand(t, info = {}) {
    if (this.lastSeen == null) return this.drain();
    if (this.lostAt == null) {
      this.lostAt = t;
      // mão saiu pela borda de baixo logo depois de uma descida → conta como ictus
      const s = this.lastSample;
      if (this.toleranceMs > 0 && this.phase === "down" && s && s.y > 0.86) {
        const drop = (this.bottomY - this.downStartY) / this.handSize;
        if (drop >= this.th.minDrop * 0.6) {
          if (this.emit(s.t, "borda")) this.realSincePredict = true;
          this.exitBeatDone = true;
          this.phase = "up";
        }
      }
    }
    const lost = t - this.lostAt;
    if (lost > this.toleranceMs) {
      if (this.phase !== "idle" && lost > this.toleranceMs) {
        // fora da tolerância: esquece o gesto em andamento
        this.phase = "idle";
        this.hist = [];
      }
      return this.drain();
    }
    // dentro da tolerância: mantém o estado e prevê o próximo tempo pelo andamento recente
    const iv = this.interval;
    if (iv && this.beats.length >= 3 && this.allBeats.length) {
      const last = this.allBeats[this.allBeats.length - 1];
      const expected = last + iv;
      // só prevê se o tempo esperado cai dentro da janela de tolerância após a perda
      if (t >= expected && expected >= this.lostAt - iv * 0.15 && expected <= this.lostAt + this.toleranceMs + 40) {
        if (this.emit(expected, "previsto")) {
          this.lastPredicted = expected;
          this.realSincePredict = false;
        }
      }
    }
    return this.drain();
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }
}

// Escolhe a mão que marca o tempo e a outra mão (entradas/dinâmica), a partir da lateralidade do MediaPipe.
// hands: [{ lms, label }] label = "Left" | "Right" como o MediaPipe devolve.
// O MediaPipe supõe imagem espelhada (câmera frontal). Na câmera traseira os rótulos se invertem.
export function userHandLabel(mpLabel, facing) {
  if (!mpLabel) return null;
  if (facing === "user") return mpLabel;
  return mpLabel === "Left" ? "Right" : "Left";
}

export function pickHands(hands, { leftHanded = false, facing = "user" } = {}) {
  if (!hands.length) return { beat: null, other: null, beatLabel: null };
  const want = leftHanded ? "Left" : "Right";
  const labeled = hands.map((h) => ({ ...h, user: userHandLabel(h.label, facing) }));
  if (labeled.length === 1) return { beat: labeled[0], other: null, beatLabel: labeled[0].user };
  const beat = labeled.find((h) => h.user === want) || labeled[0];
  const other = labeled.find((h) => h !== beat) || null;
  return { beat, other, beatLabel: beat.user };
}
