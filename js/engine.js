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

function getExpectedRoleForPosition(index) {
  const pattern = ['sogg', 'verbo', 'agg', 'ogg'];
  return pattern[index % pattern.length];
}

function loadGrammarEntries(dictionary) {
  let parsed = null;
  try {
    const raw = localStorage.getItem('bld_forge_grammar_dict_v1');
    if (raw) parsed = JSON.parse(raw);
  } catch (_) {
    parsed = null;
  }

  const allEntries = [];

  if (parsed && typeof parsed === 'object') {
    for (const [key, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && item.word) {
          allEntries.push({
            key: String(key).toUpperCase(),
            word: String(item.word).trim(),
            role: String(item.role || '').trim().toLowerCase()
          });
        }
      }
    }
  }

  if (allEntries.length === 0 && dictionary && typeof dictionary === 'object') {
    for (const [key, val] of Object.entries(dictionary)) {
      const [wordsPart, rolesPart] = String(val || '').split('|');
      const words = (wordsPart || '').split('/').map((s) => s.trim()).filter(Boolean);
      const roles = (rolesPart || '').split('/').map((s) => s.trim().toLowerCase());
      words.forEach((word, idx) => {
        allEntries.push({
          key: String(key).toUpperCase(),
          word,
          role: roles[idx] || roles[0] || ''
        });
      });
    }
  }

  return allEntries;
}

/**
 * Cerca nel dizionario grammaticale/pool una singola parola compatibile con la lettera
 * e il ruolo atteso in base alla posizione nella sequenza.
 */
function pickContextualWord(code, index, allCodes, dictionary, fallbackWord) {
  const cleanCode = normalizeForMatch(code).replace(/[^A-Z]/g, '');
  const cleanFallback = String(fallbackWord || '').split('/')[0].split('|')[0].trim() || fallbackWord;
  if (!cleanCode) return cleanFallback;

  const expectedRole = getExpectedRoleForPosition(index);
  const allEntries = loadGrammarEntries(dictionary);

  const exactKeyEntries = allEntries.filter((e) => e.key === cleanCode);
  const exactRoleMatches = exactKeyEntries.filter((e) => e.role === expectedRole);

  const startsWithEntries = allEntries.filter((e) =>
    normalizeForMatch(e.word).startsWith(cleanCode[0])
  );
  const startsWithRoleMatches = startsWithEntries.filter((e) => e.role === expectedRole);

  let pool = [];
  if (exactRoleMatches.length > 0) {
    pool = exactRoleMatches;
  } else if (startsWithRoleMatches.length > 0) {
    pool = startsWithRoleMatches;
  } else if (exactKeyEntries.length > 0) {
    pool = exactKeyEntries;
  } else if (startsWithEntries.length > 0) {
    pool = startsWithEntries;
  }

  if (pool.length === 0) {
    return cleanFallback;
  }

  const prevCode = allCodes[index - 1] || '';
  const nextCode = allCodes[index + 1] || '';
  const seed = `${cleanCode}|pos:${index}|role:${expectedRole}|prev:${prevCode}|next:${nextCode}|len:${allCodes.length}`;
  const chosen = pool[hashString(seed) % pool.length];

  return chosen.word;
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