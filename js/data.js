export const CUBE_FACES = [
  { code: 'U', label: 'bianca (su)', color: 'bianco' },
  { code: 'L', label: 'blu (sinistra)', color: 'blu' },
  { code: 'F', label: 'arancio (frontale)', color: 'arancione' },
  { code: 'R', label: 'verde (destra)', color: 'verde' },
  { code: 'B', label: 'rossa (dietro)', color: 'rosso' },
  { code: 'D', label: 'gialla (sotto)', color: 'giallo' },
  { code: 'M', label: 'ghiera tra L e R', color: null },
  { code: 'N', label: 'ghiera tra U e D', color: null }
];

export const DEFAULT_J_PERM = "R U2 R' U' R U2 L' U R' U' L";

// Normalizza varianti grammaticali (es. rossa->rosso, bianca->bianco, arancio->arancione, gialla->giallo)
export function normalizeColor(raw) {
  const c = raw.trim().toLowerCase();
  if (c.startsWith('bianc')) return 'bianco';
  if (c.startsWith('blu')) return 'blu';
  if (c.startsWith('aranci')) return 'arancione';
  if (c.startsWith('verd')) return 'verde';
  if (c.startsWith('ross')) return 'rosso';
  if (c.startsWith('giall')) return 'giallo';
  return c;
}

export const DEFAULT_CORNERS = [
  { letter: 'A', face: 'U', colorsLabel: 'bianca-blu-rossa', colors: ['bianco', 'blu', 'rosso'], setup: 'B2 D B2', antiSetup: "B2 D' B2" },
  { letter: 'B', face: 'U', colorsLabel: 'bianca-rossa-verde', colors: ['bianco', 'rosso', 'verde'], setup: '—', antiSetup: '—' },
  { letter: 'C', face: 'U', colorsLabel: 'bianca-verde-arancione', colors: ['bianco', 'verde', 'arancione'], setup: '—', antiSetup: '—' },
  { letter: 'D', face: 'U', colorsLabel: 'bianca-arancione-blu', colors: ['bianco', 'arancione', 'blu'], setup: 'L2 B2', antiSetup: 'B2 L2' },

  { letter: 'E', face: 'L', colorsLabel: 'blu-rossa-bianca', colors: ['blu', 'rosso', 'bianco'], setup: "B'", antiSetup: 'B' },
  { letter: 'F', face: 'L', colorsLabel: 'blu-bianca-arancione', colors: ['blu', 'bianco', 'arancione'], setup: "L' B'", antiSetup: 'B L' },
  { letter: 'G', face: 'L', colorsLabel: 'blu-arancione-gialla', colors: ['blu', 'arancione', 'giallo'], setup: "L2 B'", antiSetup: 'B L2' },
  { letter: 'H', face: 'L', colorsLabel: 'blu-gialla-rossa', colors: ['blu', 'giallo', 'rosso'], setup: "L B'", antiSetup: "B L'" },

  { letter: 'I', face: 'F', colorsLabel: 'arancione-blu-bianca', colors: ['arancione', 'blu', 'bianco'], setup: "L D' B2", antiSetup: "B2 D L'" },
  { letter: 'J', face: 'F', colorsLabel: 'arancione-bianca-verde', colors: ['arancione', 'bianco', 'verde'], setup: '—', antiSetup: '—' },
  { letter: 'K', face: 'F', colorsLabel: 'arancione-verde-gialla', colors: ['arancione', 'verde', 'giallo'], setup: 'D B', antiSetup: "B' D'" },
  { letter: 'L', face: 'F', colorsLabel: 'arancione-gialla-blu', colors: ['arancione', 'giallo', 'blu'], setup: 'L B2', antiSetup: "B2 L'" },

  { letter: 'M', face: 'R', colorsLabel: 'verde-arancione-bianco', colors: ['verde', 'arancione', 'bianco'], setup: '—', antiSetup: '—' },
  { letter: 'N', face: 'R', colorsLabel: 'verde-bianco-rosso', colors: ['verde', 'bianco', 'rosso'], setup: "B' D B2", antiSetup: "B2 D' B" },
  { letter: 'O', face: 'R', colorsLabel: 'verde-rosso-giallo', colors: ['verde', 'rosso', 'giallo'], setup: 'B', antiSetup: "B'" },
  { letter: 'P', face: 'R', colorsLabel: 'verde-giallo-arancione', colors: ['verde', 'giallo', 'arancione'], setup: "D' L B2", antiSetup: "B2 L' D" },

  { letter: 'Q', face: 'B', colorsLabel: 'rosso-verde-bianco', colors: ['rosso', 'verde', 'bianco'], setup: "B L' B2", antiSetup: "B2 L B'" },
  { letter: 'R', face: 'B', colorsLabel: 'rosso-bianco-blu', colors: ['rosso', 'bianco', 'blu'], setup: "L' B2", antiSetup: 'B2 L' },
  { letter: 'S', face: 'B', colorsLabel: 'rosso-blu-giallo', colors: ['rosso', 'blu', 'giallo'], setup: "D' B", antiSetup: "B' D" },
  { letter: 'T', face: 'B', colorsLabel: 'rosso-giallo-verde', colors: ['rosso', 'giallo', 'verde'], setup: "B' D' B", antiSetup: "B' D B" },

  { letter: 'U', face: 'D', colorsLabel: 'giallo-blu-arancio', colors: ['giallo', 'blu', 'arancione'], setup: "D' B2", antiSetup: 'B2 D' },
  { letter: 'V', face: 'D', colorsLabel: 'giallo-arancione-verde', colors: ['giallo', 'arancione', 'verde'], setup: 'D2 B2', antiSetup: 'B2 D2' },
  { letter: 'Z', face: 'D', colorsLabel: 'giallo-verde-rosso', colors: ['giallo', 'verde', 'rosso'], setup: 'D B2', antiSetup: "B2 D'" },
  { letter: 'X', face: 'D', colorsLabel: 'giallo-rosso-blu', colors: ['giallo', 'rosso', 'blu'], setup: 'B2', antiSetup: 'B2' }
];

export const DEFAULT_EDGES = [
  { letter: 'A', face: 'U', colorsLabel: 'bianco-rosso', colors: ['bianco', 'rosso'], setup: "M' D2 M'", antiSetup: 'M D2 M' },
  { letter: 'B', face: 'U', colorsLabel: 'bianco-verde', colors: ['bianco', 'verde'], setup: '—', antiSetup: '—' },
  { letter: 'C', face: 'U', colorsLabel: 'bianco-arancio', colors: ['bianco', 'arancione'], setup: '—', antiSetup: '—' },
  { letter: 'D', face: 'U', colorsLabel: 'bianco-blu', colors: ['bianco', 'blu'], setup: "L' B' M", antiSetup: "M' B L" },

  { letter: 'E', face: 'L', colorsLabel: 'blu-bianco', colors: ['blu', 'bianco'], setup: "L2 D M'", antiSetup: "M D' L2" },
  { letter: 'F', face: 'L', colorsLabel: 'blu-arancio', colors: ['blu', 'arancione'], setup: "L D M'", antiSetup: "M D' L'" },
  { letter: 'G', face: 'L', colorsLabel: 'blu-giallo', colors: ['blu', 'giallo'], setup: "D M'", antiSetup: "M D'" },
  { letter: 'H', face: 'L', colorsLabel: 'blu-rosso', colors: ['blu', 'rosso'], setup: "L' D M'", antiSetup: "M D' L" },

  { letter: 'I', face: 'F', colorsLabel: 'arancione-bianco', colors: ['arancione', 'bianco'], setup: 'M D2 M2', antiSetup: "M2 D2 M'" },
  { letter: 'J', face: 'F', colorsLabel: 'arancione-verde', colors: ['arancione', 'verde'], setup: "N L D M'", antiSetup: "M D' L' N'" },
  { letter: 'K', face: 'F', colorsLabel: 'arancione-giallo', colors: ['arancione', 'giallo'], setup: "M'", antiSetup: 'M' },
  { letter: 'L', face: 'F', colorsLabel: 'arancione-blu', colors: ['arancione', 'blu'], setup: "L D' M2", antiSetup: "M2 D L'" },

  { letter: 'M', face: 'R', colorsLabel: 'verde-bianco', colors: ['verde', 'bianco'], setup: '—', antiSetup: '—' },
  { letter: 'N', face: 'R', colorsLabel: 'verde-rosso', colors: ['verde', 'rosso'], setup: "N2 L D M'", antiSetup: "M D' L' N2" },
  { letter: 'O', face: 'R', colorsLabel: 'verde-giallo', colors: ['verde', 'giallo'], setup: "D' M'", antiSetup: 'M D' },
  { letter: 'P', face: 'R', colorsLabel: 'verde-arancione', colors: ['verde', 'arancione'], setup: "N' B M", antiSetup: "M' B' N" },

  { letter: 'Q', face: 'B', colorsLabel: 'rosso-bianco', colors: ['rosso', 'bianco'], setup: 'M', antiSetup: "M'" },
  { letter: 'R', face: 'B', colorsLabel: 'rosso-blu', colors: ['rosso', 'blu'], setup: "B' M", antiSetup: "M' B" },
  { letter: 'S', face: 'B', colorsLabel: 'rosso-giallo', colors: ['rosso', 'giallo'], setup: "D2 M'", antiSetup: 'M D2' },
  { letter: 'T', face: 'B', colorsLabel: 'rosso-verde', colors: ['rosso', 'verde'], setup: 'B M', antiSetup: "M' B'" },

  { letter: 'U', face: 'D', colorsLabel: 'giallo-arancione', colors: ['giallo', 'arancione'], setup: 'D2 M2', antiSetup: 'M2 D2' },
  { letter: 'V', face: 'D', colorsLabel: 'giallo-verde', colors: ['giallo', 'verde'], setup: "D' M2", antiSetup: 'M2 D' },
  { letter: 'Z', face: 'D', colorsLabel: 'giallo-rosso', colors: ['giallo', 'rosso'], setup: 'M2', antiSetup: 'M2' },
  { letter: 'X', face: 'D', colorsLabel: 'giallo-blu', colors: ['giallo', 'blu'], setup: "D M2", antiSetup: "M2 D'" }
];

// Dizionario base deterministico di esempio (completamente sovrascrivibile dall'utente)
export const INITIAL_CUSTOM_DICTIONARY = {
  A: 'Ancora',
  B: 'Barca',
  C: 'Cane',
  D: 'Dado',
  E: 'Edera',
  F: 'Faro',
  G: 'Gatto',
  H: 'Hotel',
  I: 'Isola',
  J: 'Jolly',
  K: 'Koala',
  L: 'Lupo',
  M: 'Muro',
  N: 'Nave',
  O: 'Orso',
  P: 'Ponte',
  Q: 'Quadro',
  R: 'Ruota',
  S: 'Sole',
  T: 'Treno',
  U: 'Uva',
  V: 'Vela',
  Z: 'Zaino',
  X: 'Xilofono',
  AD: 'Adamo',
  FG: 'Fango',
  QR: 'Quercia',
  UV: 'Uovo'
};