// Peças do protótipo. As notas vêm de score-data.js (gerado a partir de fontes verificadas);
// aqui ficam os metadados: partes, compassos, fermatas, entradas e o texto do coral.

import { BACH_DATA, BEETHOVEN_DATA } from "./score-data.js";

const sortNotes = (ns) => ns.slice().sort((a, b) => a[1] - b[1]);

function cut(partsObj, endBeat) {
  const out = {};
  for (const [k, ns] of Object.entries(partsObj)) out[k] = sortNotes(ns).filter((n) => n[1] < endBeat - 1e-9);
  return out;
}

// ---------- Bach ----------
const BACH_META = [
  { id: "S", label: "Soprano", abbr: "S", section: "S", clef: "treble", inst: "voz" },
  { id: "A", label: "Contralto", abbr: "A", section: "A", clef: "treble", inst: "voz" },
  { id: "T", label: "Tenor", abbr: "T", section: "T", clef: "bass", inst: "voz" },
  { id: "B", label: "Baixo", abbr: "B", section: "B", clef: "bass", inst: "voz" },
];

const BACH_LINES = [
  { from: 0, to: 8, text: "O Haupt voll Blut und Wunden," },
  { from: 8, to: 16, text: "voll Schmerz und voller Hohn," },
  { from: 16, to: 24, text: "o Haupt, zum Spott gebunden" },
  { from: 24, to: 32, text: "mit einer Dornenkron'," },
  { from: 32, to: 40, text: "o Haupt, sonst schön gezieret" },
  { from: 40, to: 48, text: "mit höchster Ehr und Zier;" },
  { from: 48, to: 56, text: "jetzt aber hoch schimpfieret:" },
  { from: 56, to: 64, text: "gegrüßet seist du mir!" },
];

function bachPiece(id, endBeat, title) {
  const parts = BACH_META.map((m) => ({ ...m, notes: sortNotes(BACH_DATA.parts[m.id]).filter((n) => n[1] < endBeat - 1e-9) }));
  const fermatas = BACH_DATA.fermatas.filter((f) => f.end <= endBeat + 1e-9);
  const entries = [];
  for (let at = 0; at < endBeat; at += 8) {
    entries.push({ at, parts: ["S", "A", "T", "B"], label: at === 0 ? "Início do coral: todas as vozes" : "Nova frase: todas as vozes" });
  }
  return {
    id,
    kind: "coral",
    layout: "coro",
    title,
    composer: "J. S. Bach",
    work: "Paixão segundo São Mateus, BWV 244, nº 54",
    meter: { beatsPerBar: 4, barOffset: 1, label: "4/4" },
    tempo: { def: 66, min: 36, max: 120, note: "Sugestão: ♩ ≈ 60–72" },
    key: "F",
    keyAcc: { B: -1 },
    keyLabel: "Ré menor → Fá maior",
    pattern: 4,
    parts,
    scoreOrder: ["S", "A", "T", "B"],
    fermatas,
    entries,
    lines: BACH_LINES.filter((l) => l.to <= endBeat + 1e-9),
    totalBeats: endBeat,
  };
}

// ---------- Beethoven ----------
const BEET_META = [
  { id: "fl", label: "Flautas", abbr: "Fl.", section: "fl", clef: "treble", inst: "flauta", score: false },
  { id: "ob", label: "Oboés", abbr: "Ob.", section: "ob", clef: "treble", inst: "oboe", score: true, scoreLabel: "Fl./Ob. (oboé)" },
  { id: "cl", label: "Clarinetes", abbr: "Cl.", section: "cl", clef: "treble", inst: "clarinete", score: true },
  { id: "fg", label: "Fagotes", abbr: "Fg.", section: "fg", clef: "bass", inst: "fagote", score: true },
  { id: "hn", label: "Trompas", abbr: "Tpa.", section: "hn", clef: "treble", inst: "trompa", score: false },
  { id: "tr", label: "Trompetes", abbr: "Tpt.", section: "tr", clef: "treble", inst: "trompete", score: true, scoreLabel: "Tpa./Tpt. (trompete)" },
  { id: "timp", label: "Tímpanos", abbr: "Tímp.", section: "timp", clef: "bass", inst: "timpano", score: true },
  { id: "vn1", label: "Violinos I", abbr: "Vn. I", section: "vn1", clef: "treble", inst: "cordas", score: true },
  { id: "vn2", label: "Violinos II", abbr: "Vn. II", section: "vn2", clef: "treble", inst: "cordas", score: true },
  { id: "va", label: "Violas", abbr: "Vla.", section: "va", clef: "alto", inst: "cordas", score: true },
  { id: "vc", label: "Violoncelos", abbr: "Vc.", section: "vc", clef: "bass", inst: "cordas", score: true },
  { id: "cb", label: "Contrabaixos", abbr: "Cb.", section: "cb", clef: "bass", inst: "cordas", score: true },
];

const STRINGS_CL = ["vn1", "vn2", "va", "vc", "cb", "cl"];
const TUTTI = ["fl", "ob", "cl", "fg", "hn", "tr", "timp", "vn1", "vn2", "va", "vc", "cb"];

function beethovenPiece() {
  const parts = BEET_META.map((m) => ({ ...m, notes: sortNotes(BEETHOVEN_DATA.parts[m.id]) }));
  return {
    id: "beethoven5",
    kind: "sinfonia",
    layout: "orquestra",
    title: "Sinfonia nº 5, 1º movimento (compassos 1–21)",
    composer: "L. van Beethoven",
    work: "Sinfonia nº 5 em Dó menor, op. 67 · Allegro con brio",
    meter: { beatsPerBar: 2, barOffset: 0, label: "2/4" },
    tempo: { def: 120, min: 60, max: 220, note: "Beethoven indicou mínima = 108 (muito rápido); para estudar, comece mais lento." },
    key: "Cm",
    keyAcc: { B: -1, E: -1, A: -1 },
    keyLabel: "Dó menor",
    pattern: 2,
    parts,
    scoreOrder: ["ob", "cl", "fg", "tr", "timp", "vn1", "vn2", "va", "vc", "cb"],
    fermatas: BEETHOVEN_DATA.fermatas,
    entries: [
      { at: 0, parts: STRINGS_CL, label: "Início: cordas e clarinetes em uníssono" },
      { at: 4, parts: STRINGS_CL, label: "Segunda frase do motivo (um tom abaixo)" },
      { at: 10, parts: ["vn2"], label: "Violinos II (c. 6)" },
      { at: 12, parts: ["va", "vc", "fg"], label: "Violas, violoncelos e fagotes (c. 7)" },
      { at: 14, parts: ["vn1"], label: "Violinos I (c. 8)" },
      { at: 18, parts: ["vn2"], label: "Violinos II (c. 10)" },
      { at: 20, parts: ["va"], label: "Violas (c. 11)" },
      { at: 22, parts: ["vn1"], label: "Violinos I (c. 12)" },
      { at: 34, parts: TUTTI, label: "Crescendo: entrada dos sopros (c. 18)" },
      { at: 36, parts: TUTTI, label: "Acorde forte: orquestra toda (c. 19)" },
    ],
    totalBeats: 42,
  };
}

export const PIECES = [
  bachPiece("bach-curto", 16, "Coral “O Haupt voll Blut und Wunden” (frases 1–2)"),
  bachPiece("bach-completo", 64, "Coral “O Haupt voll Blut und Wunden” (completo, 8 frases)"),
  beethovenPiece(),
];

export const pieceById = (id) => PIECES.find((p) => p.id === id) || null;

// Compasso (1, 2, …) em que a posição (em semínimas) se encontra; 0 = anacruse.
export function barAt(piece, pos) {
  const { beatsPerBar, barOffset } = piece.meter;
  if (pos < barOffset) return 0;
  return Math.floor((pos - barOffset) / beatsPerBar) + 1;
}

// Tempo do padrão (1..N) em que a posição se encontra.
export function patternBeatAt(piece, beatIndex) {
  const { beatsPerBar, barOffset } = piece.meter;
  const m = (((beatIndex - barOffset) % beatsPerBar) + beatsPerBar) % beatsPerBar;
  return m + 1;
}
