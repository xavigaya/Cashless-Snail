/**
 * Colors i mides pensats per a voluntaris: botons grans i molt contrast.
 * Colors de la marca Cashless Snail: verd molt fosc (#0F2A22) i llima (#C8F03C).
 */
export const colors = {
  bg: '#0B1F19',
  surface: '#12302A',
  surfaceRaised: '#1B3F35',
  ink: '#F2F5EF',
  muted: '#A6B8AF',
  line: '#2A4A40',
  accent: '#C8F03C',
  accentInk: '#0F2A22',
  brand: '#0F2A22',
  ok: '#2E9E62',
  bad: '#D0473E',
  warn: '#E0A63A',
};

/** Pantalles de resultat: cal llegir-les d'un cop d'ull i a ple sol. Contrast mínim de 4,5:1, comprovat amb una prova. */
export const resultColors = {
  ok: { background: '#217547', ink: '#FFFFFF' },
  warn: { background: '#E0A63A', ink: '#0F2A22' },
  bad: { background: '#B8362E', ink: '#FFFFFF' },
};

export const sizes = {
  gap: 12,
  radius: 14,
  touch: 64, // alçada mínima d'un botó
  text: 18,
  title: 26,
  huge: 44,
};
