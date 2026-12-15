// Verificações básicas dos dados das peças. Rodar com:  node tests/scores.test.mjs
import assert from "node:assert/strict";
import { PIECES, barAt, patternBeatAt } from "../scores.js";
import { parsePitch } from "../music.js";

globalThis.window = {};
const { buildAbc } = await import("../score-view.js");

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

for (const p of PIECES) {
  // 1) cada parte: sem sobreposição em linhas monofônicas (acordes têm o mesmo início), dentro do trecho
  for (const part of p.parts) {
    let end = 0;
    for (const [name, s, d] of part.notes) {
      parsePitch(name);
      ok(s >= -1e-9 && s + d <= p.totalBeats + 1e-9, p.id + "/" + part.id + ": nota fora do trecho " + name + "@" + s);
      ok(d > 0, "duração positiva");
    }
    const starts = [...new Set(part.notes.map((n) => n[1]))].sort((a, b) => a - b);
    for (let i = 1; i < starts.length; i++) {
      const prev = part.notes.filter((n) => n[1] === starts[i - 1]);
      const maxEnd = Math.max(...prev.map((n) => n[1] + n[2]));
      ok(maxEnd <= starts[i] + 1e-9, p.id + "/" + part.id + ": sobreposição em " + starts[i]);
    }
  }
  // 2) fermatas dentro do trecho e ordenadas
  for (const f of p.fermatas) ok(f.at < f.end && f.end <= p.totalBeats, "fermata válida");
  // 3) ABC gera sem erro e contém as fermatas
  const abc = buildAbc(p);
  const nf = (abc.match(/!fermata!/g) || []).length;
  ok(nf >= p.fermatas.length, p.id + ": fermatas no ABC");
  // 4) compasso e tempo do padrão
  ok(patternBeatAt(p, p.meter.barOffset) === 1, "tempo 1 no início do compasso");
  ok(barAt(p, p.totalBeats - 0.01) >= 1, "compasso final");
}

// Bach: vozes preenchem todo o trecho sem lacunas e somam 64 / 16 semínimas
for (const id of ["bach-curto", "bach-completo"]) {
  const p = PIECES.find((x) => x.id === id);
  for (const part of p.parts) {
    let t = 0;
    for (const [, s, d] of part.notes) { ok(Math.abs(s - t) < 1e-6, id + "/" + part.id + ": lacuna em " + t); t = s + d; }
    ok(Math.abs(t - p.totalBeats) < 1e-6, id + "/" + part.id + ": comprimento " + t);
  }
}
// Bach: soprano começa em Lá4 (anacruse) e termina em Lá4 (frase 8, fermata)
const bach = PIECES.find((x) => x.id === "bach-completo");
const s = bach.parts.find((x) => x.id === "S").notes;
ok(s[0][0] === "A4" && s[s.length - 1][0] === "A4", "soprano: A4 ... A4");
ok(bach.fermatas.length === 8, "8 fermatas no coral completo");
// Beethoven: motivo G G G Eb / F F F D e fermatas nos compassos 2, 5 e 21
const bt = PIECES.find((x) => x.id === "beethoven5");
const v1 = bt.parts.find((x) => x.id === "vn1").notes;
ok(v1.slice(0, 4).map((n) => n[0]).join() === "G4,G4,G4,Eb4", "motivo 1");
ok(v1.slice(4, 8).map((n) => n[0]).join() === "F4,F4,F4,D4", "motivo 2");
ok(bt.fermatas.map((f) => f.at).join() === "2,8,40", "fermatas");
ok(barAt(bt, 2) === 2 && barAt(bt, 8) === 5 && barAt(bt, 40) === 21, "compassos das fermatas = 2, 5, 21");

console.log("ok: " + checks + " verificações");
