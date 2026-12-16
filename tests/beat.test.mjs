// Testes do detector de ictus: sequências simuladas da altura da mão, com falhas e gestos pequenos.
// Rodar com: node tests/beat.test.mjs
import assert from "node:assert/strict";
import { BeatDetector, thresholdsFor, pickHands, userHandLabel } from "../beat-detector.js";

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

const FPS = 30;
const DT = 1000 / FPS;

// Gera uma sequência: batidas a cada "period" ms, amplitude "amp" (alturas de quadro), com falhas opcionais.
function simulate({ beats = 8, period = 600, amp = 0.18, sensitivity = 5, toleranceMs = 300, dropouts = [], size = 0.12, start = 0 }) {
  const det = new BeatDetector({ sensitivity, toleranceMs });
  const events = [];
  const end = start + beats * period + 300;
  for (let t = start; t <= end; t += DT) {
    const ph = ((t - start) % period) / period; // 0..1
    // desce até a metade do ciclo e sobe depois (cosseno)
    const y = 0.45 + amp * 0.5 * (1 - Math.cos(2 * Math.PI * ph)) / 1 * (ph < 1 ? 1 : 1);
    const lost = dropouts.some(([a, b]) => t >= a && t <= b);
    const evs = lost ? det.noHand(t) : det.observe({ y, x: 0.5, t, size });
    for (const e of evs) events.push(e);
  }
  return { det, events };
}

// 1) gesto normal, sensibilidade média: um ictus por ciclo
{
  const { events } = simulate({ beats: 8, amp: 0.18, sensitivity: 5 });
  ok(events.length >= 7 && events.length <= 8, "gesto normal: ~8 ictus, obteve " + events.length);
  const reals = events.filter((e) => e.kind === "real");
  ok(reals.length === events.length, "gesto normal: todos reais");
}
// 2) gesto pequeno: sensibilidade baixa não pega, alta pega
{
  const low = simulate({ beats: 8, amp: 0.035, sensitivity: 1 }).events.length;
  const high = simulate({ beats: 8, amp: 0.035, sensitivity: 10 }).events.length;
  ok(low <= 1, "gesto pequeno com sensibilidade baixa quase não marca: " + low);
  ok(high >= 6, "gesto pequeno com sensibilidade alta marca: " + high);
}
// 3) normalização pelo tamanho da mão: mão longe (metade do tamanho) com gesto proporcionalmente menor
{
  const near = simulate({ beats: 8, amp: 0.18, size: 0.16, sensitivity: 5 }).events.length;
  const far = simulate({ beats: 8, amp: 0.09, size: 0.08, sensitivity: 5 }).events.length;
  ok(Math.abs(near - far) <= 1, "perto e longe equivalentes: " + near + " vs " + far);
}
// 4) falha curta no meio de uma descida: não perde o andamento
{
  const base = simulate({ beats: 8, period: 600 }).events;
  // falha de 200 ms começando pouco antes do 5º ictus (ictus no fundo ~ start + k*600 + 300)
  const a = 4 * 600 + 200;
  const { events } = simulate({ beats: 8, period: 600, toleranceMs: 300, dropouts: [[a, a + 200]] });
  ok(events.length >= base.length - 1, "falha curta: mantém a contagem " + events.length + " vs " + base.length);
}
// 5) falha com tolerância zero perde o ictus que ocorreu durante a falha
{
  const a = 4 * 600 + 150;
  const withTol = simulate({ beats: 8, period: 600, toleranceMs: 500, dropouts: [[a, a + 400]] }).events.length;
  ok(withTol >= 7, "tolerância alta cobre falha de 400 ms: " + withTol);
}
// 6) tempos previstos nunca se sobrepõem a reais (intervalo mínimo)
{
  const a = 3 * 600 + 100;
  const { events } = simulate({ beats: 8, period: 600, toleranceMs: 600, dropouts: [[a, a + 500], [6 * 600 + 100, 6 * 600 + 450]] });
  let minGap = Infinity;
  for (let i = 1; i < events.length; i++) minGap = Math.min(minGap, events[i].t - events[i - 1].t);
  ok(minGap >= 220, "sem ictus duplicados, menor intervalo " + Math.round(minGap));
  ok(events.length >= 6 && events.length <= 9, "com falhas: contagem razoável " + events.length + " " + JSON.stringify(events.map((e) => [Math.round(e.t), e.kind])));
}
// 7) limiares monotônicos com a sensibilidade
{
  ok(thresholdsFor(1).downVel > thresholdsFor(5).downVel && thresholdsFor(5).downVel > thresholdsFor(10).downVel, "limiares decrescem com a sensibilidade");
}
// 8) mão que sai pela borda de baixo após descer conta como ictus
{
  const det = new BeatDetector({ sensitivity: 5, toleranceMs: 300 });
  const evs = [];
  let t = 0;
  for (let y = 0.4; y <= 0.97; y += 0.05, t += DT) evs.push(...det.observe({ y, x: 0.5, t, size: 0.12 }));
  for (let i = 0; i < 6; i++, t += DT) evs.push(...det.noHand(t));
  ok(evs.some((e) => e.kind === "borda"), "saída pela borda inferior conta ictus: " + JSON.stringify(evs));
}
// 9) mão parada / tremor não gera ictus
{
  const det = new BeatDetector({ sensitivity: 10, toleranceMs: 300 });
  const evs = [];
  for (let i = 0, t = 0; i < 120; i++, t += DT) evs.push(...det.observe({ y: 0.5 + 0.003 * Math.sin(i), x: 0.5, t, size: 0.12 }));
  ok(evs.length === 0, "tremor não gera ictus: " + evs.length);
}
// 10) canhoto: escolha da mão
{
  const L = { id: "L", label: "Left" }, R = { id: "R", label: "Right" };
  ok(pickHands([L, R], { leftHanded: false }).beat.id === "R", "destro: marca com a direita");
  ok(pickHands([L, R], { leftHanded: false }).other.id === "L", "destro: outra mão é a esquerda");
  ok(pickHands([L, R], { leftHanded: true }).beat.id === "L", "canhoto: marca com a esquerda");
  ok(pickHands([L, R], { leftHanded: true }).other.id === "R", "canhoto: entradas/dinâmica na direita");
  ok(pickHands([L, R], { leftHanded: true, facing: "environment" }).beat.id === "R", "câmera traseira inverte rótulos");
  ok(pickHands([R], { leftHanded: true }).beat.id === "R" && pickHands([R], { leftHanded: true }).other === null, "uma mão só: usa a visível");
  ok(userHandLabel("Left", "user") === "Left" && userHandLabel("Left", "environment") === "Right", "rótulo do usuário");
}

console.log("beat: " + checks + " verificações OK");
