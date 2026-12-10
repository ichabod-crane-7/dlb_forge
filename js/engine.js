import { normalizeColor } from './data.js';

/**
 * Risolve una combinazione di colori nella lettera corrispondente.
 * Regola fondamentale:
 * - colors[0] è SEMPRE il colore sullo sticker del buffer (determina la faccia).
 * - colors[1] (e colors[2] per gli angoli) identificano gli altri sticker del pezzo
 *   indipendentemente dall'ordine in cui vengono inseriti.
 */
export function resolvePieceFromColors(rawColors, pieceType, profile) {
  const colors = rawColors.map(normalizeColor).filter(Boolean);
  const expectedLen = pieceType === 'corners' ? 3 : 2;

  if (colors.length !== expectedLen) {
    return {
      ok: false,
      error: `Inserisci esattamente ${expectedLen} colori (${pieceType === 'corners' ? 'Angolo' : 'Spigolo'}).`
    };
  }

  // Controllo colori duplicati o opposti sullo stesso pezzo
  const uniqueSet = new Set(colors);
  if (uniqueSet.size !== expectedLen) {
    return {
      ok: false,
      error: 'Combinazione non valida: hai inserito lo stesso colore più volte.'
    };
  }

  const bufferColor = colors[0];
  const otherColorsSorted = colors.slice(1).sort();

  const dataset = pieceType === 'corners' ? profile.corners : profile.edges;

  const matches = dataset.filter((item) => {
    const itemBufferColor = normalizeColor(item.colors[0]);
    if (itemBufferColor !== bufferColor) return false;

    const itemOthersSorted = item.colors
      .slice(1)
      .map(normalizeColor)
      .sort();

    return (
      itemOthersSorted.length === otherColorsSorted.length &&
      itemOthersSorted.every((val, idx) => val === otherColorsSorted[idx])
    );
  });

  if (matches.length === 0) {
    return {
      ok: false,
      error: `Nessun pezzo ${pieceType === 'corners' ? 'angolo' : 'spigolo'} esistente con buffer "${bufferColor}" e colori [${colors.slice(1).join(', ')}] (controlla colori opposti).`
    };
  }

  if (matches.length > 1) {
    return {
      ok: false,
      error: `Combinazione ambigua (${matches.map((m) => m.letter).join(', ')}).`
    };
  }

  return {
    ok: true,
    piece: matches[0]
  };
}

/**
 * Genera una sillaba fonetica 100% deterministica da 1 o 2 lettere
 * qualora la coppia non sia presente nel dizionario personalizzato dell'utente.
 */
function deterministicPhoneticFallback(token) {
  const vowelMap = {
    A: 'A', E: 'E', I: 'I', O: 'O', U: 'U',
    B: 'Ba', C: 'Ca', D: 'Da', F: 'Fa', G: 'Ga',
    H: 'Ha', J: 'Ja', K: 'Ka', L: 'La', M: 'Ma',
    N: 'Na', P: 'Pa', Q: 'Qua', R: 'Ra', S: 'Sa',
    T: 'Ta', V: 'Va', Z: 'Za', X: 'Xa'
  };

  if (token.length === 1) {
    return `[${vowelMap[token] || token}]`;
  }

  const first = vowelMap[token[0]] || token[0];
  const second = (vowelMap[token[1]] || token[1]).toLowerCase();
  return `[${first}${second}]`;
}

/**
 * Trasforma una stringa di lettere BLD in un output deterministico, prevedibile e riproducibile.
 */
export function generateDeterministicMnemonic(rawInput, pieceType, profile, dictionary, settings) {
  const dataset = pieceType === 'corners' ? profile.corners : profile.edges;
  const pieceMap = new Map(dataset.map((item) => [item.letter, item]));

  // Estrae solo lettere alfabetiche valide
  const cleanLetters = rawInput
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('');

  const validLetters = [];
  const invalidLetters = [];

  for (const ch of cleanLetters) {
    if (pieceMap.has(ch)) {
      validLetters.push(ch);
    } else {
      invalidLetters.push(ch);
    }
  }

  if (validLetters.length === 0) {
    return {
      sentence: '',
      tokens: [],
      invalidLetters
    };
  }

  // Raggruppamento deterministico: coppie o singole
  const groups = [];
  if (settings.grouping === 'pairs') {
    for (let i = 0; i < validLetters.length; i += 2) {
      groups.push(validLetters.slice(i, i + 2).join(''));
    }
  } else {
    for (const ch of validLetters) {
      groups.push(ch);
    }
  }

  // Mappatura deterministica parola + setup
  const tokens = groups.map((group) => {
    const word =
      dictionary[group] ||
      (group.length === 2 && dictionary[group[0]] && dictionary[group[1]]
        ? `${dictionary[group[0]]}-${dictionary[group[1]]}`
        : deterministicPhoneticFallback(group));

    const pieces = group.split('').map((l) => pieceMap.get(l));

    return {
      code: group,
      word,
      isCustom: Boolean(dictionary[group]),
      pieces
    };
  });

  // Costruzione della frase strutturata deterministica
  let sentence = '';
  const formattedParts = tokens.map((t) =>
    settings.showLetters ? `${t.word} (${t.code})` : t.word
  );

  if (settings.sentenceFormat === 'narrative' && tokens.length >= 2) {
    // Struttura narrativa prevedibile a blocchi di 3 (Soggetto -> Azione/Luogo -> Oggetto)
    const chunks = [];
    for (let i = 0; i < formattedParts.length; i += 3) {
      const slice = formattedParts.slice(i, i + 3);
      if (slice.length === 3) {
        chunks.push(`${slice[0]} con ${slice[1]} su ${slice[2]}`);
      } else if (slice.length === 2) {
        chunks.push(`${slice[0]} con ${slice[1]}`);
      } else {
        chunks.push(slice[0]);
      }
    }
    sentence = chunks.join(settings.separator);
  } else {
    sentence = formattedParts.join(settings.separator);
  }

  return {
    sentence,
    tokens,
    invalidLetters
  };
}