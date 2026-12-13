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
function normalizeForMatch(word) {
  return String(word || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Cerca nel dizionario/pool tutte le parole compatibili con una lettera o coppia,
 * variando la scelta in base all'indice del token e alle lettere circostanti.
 */
function sanitizeSingleWord(entry) {
  const withoutPipe = String(entry || '').split('|')[0].trim();
  const candidates = withoutPipe
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  return candidates.length > 0 ? candidates : [withoutPipe].filter(Boolean);
}

function pickContextualWord(code, index, allCodes, dictionary, fallbackWord) {
  const cleanCode = normalizeForMatch(code).replace(/[^A-Z]/g, '');
  if (!cleanCode) return sanitizeSingleWord(fallbackWord)[0] || fallbackWord;

  const allWords = Object.values(dictionary || {})
    .flatMap((val) => sanitizeSingleWord(val));

  let candidates = allWords.filter((w) =>
    normalizeForMatch(w).startsWith(cleanCode)
  );

  if (candidates.length === 0 && cleanCode.length > 1) {
    candidates = allWords.filter((w) =>
      normalizeForMatch(w).startsWith(cleanCode[0])
    );
  }

  if (candidates.length === 0) {
    const direct = sanitizeSingleWord(dictionary[cleanCode] || fallbackWord);
    return direct[0] || fallbackWord;
  }

  const prevCode = allCodes[index - 1] || '';
  const nextCode = allCodes[index + 1] || '';
  const contextSeed = `${cleanCode}|pos:${index}|prev:${prevCode}|next:${nextCode}|len:${allCodes.length}`;
  const slot = index % 3;

  let roleFiltered = candidates;
  if (slot === 1) {
    const verbLike = candidates.filter((w) => /(?:are|ere|ire|arsi|ersi|irsi|ando|endo)$/i.test(w.trim()));
    if (verbLike.length > 0) roleFiltered = verbLike;
  } else if (slot === 0) {
    const nounLike = candidates.filter((w) => !/(?:are|ere|ire|arsi|ersi|irsi|ando|endo)$/i.test(w.trim()));
    if (nounLike.length > 0) roleFiltered = nounLike;
  }

  const pool = roleFiltered.length > 0 ? roleFiltered : candidates;
  const idx = hashString(contextSeed) % pool.length;
  return pool[idx];
}

export function generateContextualMnemonic(rawSequence, pieceType, profile, dictionary, settings) {
  const base = generateDeterministicMnemonic(rawSequence, pieceType, profile, dictionary, settings);
  if (!base.tokens || base.tokens.length === 0) {
    return base;
  }

  const allCodes = base.tokens.map((t) => t.code);
  const updatedTokens = base.tokens.map((tok, idx) => {
    const contextualWord = pickContextualWord(tok.code, idx, allCodes, dictionary, tok.word);
    return {
      ...tok,
      word: contextualWord
    };
  });

  const sep = settings.separator || ' • ';
  let sentence = '';

  if (settings.sentenceFormat === 'narrative') {
    const parts = updatedTokens.map((t) =>
      settings.showLetters ? `${t.word} (${t.code})` : t.word
    );
    sentence = parts.join(' ');
    if (sentence) {
      sentence = sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
    }
  } else {
    sentence = updatedTokens
      .map((t) => (settings.showLetters ? `[${t.code}] ${t.word}` : t.word))
      .join(sep);
  }

  return {
    ...base,
    tokens: updatedTokens,
    sentence
  };
}