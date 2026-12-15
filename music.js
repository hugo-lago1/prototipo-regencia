// Utilidades musicais: alturas, frequências, nomes de dinâmica.

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "Bb4" -> { step: "B", acc: -1, oct: 4, midi: 70 }
export function parsePitch(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error("Altura inválida: " + name);
  const acc = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  const oct = parseInt(m[3], 10);
  return { step: m[1], acc, oct, midi: 12 * (oct + 1) + STEP[m[1]] + acc };
}

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// Mesmos limiares do rótulo "Dinâmica sugerida" do app (amplitude 0–1).
export function dynamicFromAmp(a) {
  if (a < 0.12) return { sym: "pp", name: "pianissimo" };
  if (a < 0.3) return { sym: "p", name: "piano" };
  if (a < 0.5) return { sym: "mf", name: "mezzo-forte" };
  if (a < 0.72) return { sym: "f", name: "forte" };
  return { sym: "ff", name: "fortissimo" };
}

// Amplitude do gesto (0–1) -> nível de dinâmica (0–1) e ganho.
export function ampToLevel(a) {
  return clamp((a - 0.05) / 0.7, 0, 1);
}
export function levelToGain(l) {
  return 0.06 + 0.94 * Math.pow(l, 1.5);
}
