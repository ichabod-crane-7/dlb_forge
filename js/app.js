import { CUBE_FACES } from './data.js';
import { StorageManager } from './storage.js';
import {
  resolvePieceFromColors,
  generateDeterministicMnemonic,
  generateContextualMnemonic
} from './engine.js';
import { BldTimerController, generateScramble3x3, formatMs } from './timer.js';
import {
  Cube3DTracker,
  getSamePieceLetters,
  getPieceColorSignature
} from './cube3d.js';

const store = new StorageManager();

// Stato UI volatile — sequenze distinte per Angoli ('corners') e Spigoli ('edges')
let currentInputMode = 'letters'; // 'letters' | 'colors'
let phraseMode = 'deterministic'; // 'deterministic' | 'contextual'
let letterSequencesByType = {
  edges: '',
  corners: ''
};
let colorSequencesByType = {
  edges: [],
  corners: []
};

let selectedColors = [];
let lastResolvedPiece = null;
let currentWikiType = 'corners';
let editingModalContext = null;
let cubeTracker = null;
let duplicatePieceNotice = '';

// ==================== SERVICE WORKER & IOS PWA HELPERS ====================
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .then(() => updateNetworkIndicator())
        .catch((err) => console.warn('SW non registrato:', err));
    });
  }
}

function updateNetworkIndicator() {
  const pill = document.getElementById('offline-status-pill');
  const text = document.getElementById('offline-status-text');
  if (!pill || !text) return;
  if (navigator.onLine) {
    pill.classList.remove('offline');
    text.textContent = 'Offline Ready';
  } else {
    pill.classList.add('offline');
    text.textContent = 'Modalità Aereo';
  }
}

function setupIosInstallGuide() {
  const banner = document.getElementById('ios-install-banner');
  const helpBtn = document.getElementById('btn-ios-help');
  const closeBtn = document.getElementById('btn-close-ios-banner');
  if (!banner || !helpBtn || !closeBtn) return;

  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  if (isIos && !isStandalone && !localStorage.getItem('bld_ios_banner_dismissed')) {
    banner.classList.remove('hidden');
  }

  helpBtn.addEventListener('click', () => {
    banner.classList.toggle('hidden');
  });

  closeBtn.addEventListener('click', () => {
    banner.classList.add('hidden');
    localStorage.setItem('bld_ios_banner_dismissed', '1');
  });
}

// ==================== NAVIGAZIONE BOTTOM BAR ====================
function setupNavigation() {
  const navButtons = document.querySelectorAll('.nav-item');
  const views = document.querySelectorAll('.tab-view');

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.target;
      navButtons.forEach((b) => b.classList.remove('active'));
      views.forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      const targetView = document.getElementById(targetId);
      if (targetView) targetView.classList.add('active');
    });
  });
}

// ==================== TAB 1: GENERATORE & IMPOSTAZIONI ====================
function getActivePieceType() {
  if (currentInputMode === 'letters') {
    const checked = document.querySelector('input[name="letterPieceType"]:checked');
    return checked ? checked.value : 'corners';
  }
  const checked = document.querySelector('input[name="colorPieceType"]:checked');
  return checked ? checked.value : 'corners';
}

function getActiveColorLetters() {
  const checked = document.querySelector('input[name="colorPieceType"]:checked');
  const pieceType = checked ? checked.value : 'corners';
  return colorSequencesByType[pieceType] || [];
}

function getCurrentSequenceString() {
  const pieceType = getActivePieceType();
  if (currentInputMode === 'letters') {
    return letterSequencesByType[pieceType] || '';
  }
  return (colorSequencesByType[pieceType] || []).join(' ');
}

function updateColorBuiltDisplay() {
  const arr = getActiveColorLetters();
  const el = document.getElementById('color-built-sequence');
  if (el) {
    el.textContent = arr.length > 0 ? arr.join(' ') : '—';
  }
}

function setDuplicateNotice(msg = '') {
  duplicatePieceNotice = msg;
  let noticeEl = document.getElementById('duplicate-piece-notice');
  if (!noticeEl) {
    const genCard = document.querySelector('#tab-generator .card');
    if (!genCard) return;
    noticeEl = document.createElement('div');
    noticeEl.id = 'duplicate-piece-notice';
    noticeEl.className = 'resolver-feedback error';
    noticeEl.style.marginTop = '8px';
    genCard.appendChild(noticeEl);
  }
  if (duplicatePieceNotice) {
    noticeEl.textContent = duplicatePieceNotice;
    noticeEl.classList.remove('hidden');
  } else {
    noticeEl.classList.add('hidden');
  }
}

function sanitizeLettersAgainstVisitedPieces(rawText, pieceType, profile) {
  const dataset = pieceType === 'corners' ? profile.corners : profile.edges;
  const validSet = new Set(dataset.map((d) => d.letter));

  const visitedSignatures = new Map();
  const accepted = [];
  const blockedDetails = [];

  const upper = rawText.toUpperCase();
  for (const ch of upper) {
    if (!/[A-Z]/.test(ch)) {
      if (ch === ' ') accepted.push(' ');
      continue;
    }

    if (!validSet.has(ch)) {
      accepted.push(ch);
      continue;
    }

    const piece = dataset.find((d) => d.letter === ch);
    const sig = getPieceColorSignature(piece.colors);

    if (visitedSignatures.has(sig)) {
      const firstLetter = visitedSignatures.get(sig);
      const allLetters = [...getSamePieceLetters(ch, pieceType, profile)].join('/');
      blockedDetails.push(
        `Lettera ${ch} bloccata: sei già passato su questo pezzo (${allLetters}) con la lettera ${firstLetter}.`
      );
    } else {
      visitedSignatures.set(sig, ch);
      accepted.push(ch);
    }
  }

  return {
    sanitizedText: accepted.join('').replace(/\s{2,}/g, ' ').trimStart(),
    blockedNotice: blockedDetails[blockedDetails.length - 1] || ''
  };
}

function extractAlphaLetters(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .split('');
}

function syncCube3DState() {
  if (!cubeTracker) return;
  const profile = store.getActiveProfile();

  const cornerLetters = [
    ...extractAlphaLetters(letterSequencesByType.corners),
    ...colorSequencesByType.corners
  ];
  const edgeLetters = [
    ...extractAlphaLetters(letterSequencesByType.edges),
    ...colorSequencesByType.edges
  ];

  if (currentInputMode === 'colors' && lastResolvedPiece) {
    const checked = document.querySelector('input[name="colorPieceType"]:checked');
    const activeColorType = checked ? checked.value : 'corners';
    if (activeColorType === 'corners') {
      cornerLetters.push(lastResolvedPiece.letter);
    } else {
      edgeLetters.push(lastResolvedPiece.letter);
    }
  }

  cubeTracker.syncCombinedPieces({ cornerLetters, edgeLetters }, profile);
}

function refreshMnemonicOutput() {
  const seq = getCurrentSequenceString();
  const pieceType = getActivePieceType();
  const profile = store.getActiveProfile();
  const dict = store.getDictionary();
  const settings = store.getSettings();

  const result =
    phraseMode === 'contextual' && typeof generateContextualMnemonic === 'function'
      ? generateContextualMnemonic(seq, pieceType, profile, dict, settings)
      : generateDeterministicMnemonic(seq, pieceType, profile, dict, settings);

  const box = document.getElementById('mnemonic-sentence-box');
  const breakdown = document.getElementById('mnemonic-breakdown');

  syncCube3DState();

  if (!box || !breakdown) return;

  if (!result.sentence) {
    box.textContent = 'Inserisci una sequenza di lettere per generare la frase deterministica.';
    breakdown.innerHTML = '';
    return;
  }

  box.textContent = result.sentence;

  breakdown.innerHTML = result.tokens
    .map((token) => {
      const setupInfo = settings.showSetups
        ? token.pieces
            .map(
              (p) =>
                `${p.letter}: <code>${p.setup}</code> / <code>${p.antiSetup}</code>`
            )
            .join('<br/>')
        : '';

      return `
        <div class="token-row">
          <div>
            <span class="token-pair-badge mono">${token.code}</span>
            <span class="token-word">${token.word}</span>
          </div>
          ${settings.showSetups ? `<div class="token-setups mono">${setupInfo}</div>` : ''}
        </div>
      `;
    })
    .join('');

  if (result.invalidLetters.length > 0) {
    breakdown.innerHTML += `
      <div class="resolver-feedback error">
        Lettere non riconosciute ignorate: <strong>${result.invalidLetters.join(', ')}</strong>
      </div>
    `;
  }
}

function renderColorSlots() {
  const checked = document.querySelector('input[name="colorPieceType"]:checked');
  const pieceType = checked ? checked.value : 'corners';
  const maxSlots = pieceType === 'corners' ? 3 : 2;
  const slot3 = document.getElementById('slot-corner-3');
  if (slot3) {
    slot3.classList.toggle('hidden', pieceType !== 'corners');
  }

  const slotEls = document.querySelectorAll('.color-slot');
  slotEls.forEach((el, idx) => {
    if (idx >= maxSlots) return;
    if (selectedColors[idx]) {
      el.textContent = `${idx + 1}° ${selectedColors[idx].toUpperCase()}`;
      el.classList.add('filled');
    } else {
      el.textContent = idx === 0 ? '1° Buffer' : `${idx + 1}° Colore`;
      el.classList.remove('filled');
    }
  });

  const feedback = document.getElementById('color-resolver-feedback');
  const appendBtn = document.getElementById('btn-append-resolved');
  if (!feedback || !appendBtn) return;

  if (selectedColors.length < maxSlots) {
    lastResolvedPiece = null;
    appendBtn.disabled = true;
    feedback.className = 'resolver-feedback';
    feedback.textContent = `Seleziona ancora ${maxSlots - selectedColors.length} colore/i.`;
    refreshMnemonicOutput();
    return;
  }

  const profile = store.getActiveProfile();
  const res = resolvePieceFromColors(selectedColors, pieceType, profile);

  if (!res.ok) {
    lastResolvedPiece = null;
    appendBtn.disabled = true;
    feedback.className = 'resolver-feedback error';
    feedback.textContent = res.error;
    refreshMnemonicOutput();
    return;
  }

  const candidateSig = getPieceColorSignature(res.piece.colors);
  const dataset = pieceType === 'corners' ? profile.corners : profile.edges;
  const currentSeqArr = colorSequencesByType[pieceType] || [];

  const alreadyUsedLetter = currentSeqArr.find((existingLetter) => {
    const existingPiece = dataset.find((d) => d.letter === existingLetter);
    return existingPiece && getPieceColorSignature(existingPiece.colors) === candidateSig;
  });

  if (alreadyUsedLetter) {
    lastResolvedPiece = null;
    appendBtn.disabled = true;
    feedback.className = 'resolver-feedback error';
    feedback.textContent = `Sei già passato su questo pezzo (${res.piece.colorsLabel}) con la lettera "${alreadyUsedLetter}". Non puoi aggiungerlo di nuovo.`;
    setDuplicateNotice(
      `Pezzo già visitato (${pieceType === 'corners' ? 'Angoli' : 'Spigoli'}): combinazione ${selectedColors.join('-')} bloccata (già inserito come ${alreadyUsedLetter}).`
    );
    refreshMnemonicOutput();
    return;
  }

  lastResolvedPiece = res.piece;
  appendBtn.disabled = false;
  feedback.className = 'resolver-feedback valid';
  feedback.innerHTML = `
    Pezzo identificato: <strong>${res.piece.letter}</strong> (faccia ${res.piece.face}: ${res.piece.colorsLabel}) —
    Setup: <code class="mono">${res.piece.setup}</code>
  `;
  refreshMnemonicOutput();
}

function normalizeRoleTag(rawRole) {
  const r = String(rawRole || '').trim().toLowerCase();
  if (r.startsWith('sogg') || r === 's' || r === 'nome' || r === 'n') return 'sogg';
  if (r.startsWith('verb') || r === 'v') return 'verbo';
  if (r.startsWith('agg') || r === 'a' || r === 'adj') return 'agg';
  if (r.startsWith('ogg') || r === 'o' || r === 'obj') return 'ogg';
  return '';
}

function parseDictionaryTxt(content, mode = 'auto') {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));

  const imported = {};
  const structuredByKey = {}; // { A: [ { word, role }, ... ] }
  let count = 0;

  for (const line of lines) {
    const explicitMatch = line.match(/^([A-Za-z]{1,2})\s*(?:[=:\-;,|\t]|\s+)\s*(.+)$/);

    if (mode === 'auto' && explicitMatch) {
      const key = explicitMatch[1].toUpperCase();
      const rest = explicitMatch[2].trim();
      const [wordsPart, rolesPart] = rest.split('|');

      const words = (wordsPart || '')
        .split('/')
        .map((w) => w.replace(/\s*\([^)]*\)\s*/g, ' ').trim())
        .filter(Boolean);

      const roles = (rolesPart || '')
        .split('/')
        .map((r) => normalizeRoleTag(r));

      if (words.length > 0) {
        const items = words.map((word, idx) => ({
          word,
          role: roles[idx] || roles[0] || ''
        }));

        structuredByKey[key] = items;

        // Salva comunque una parola singola pulita per la modalità "Fisso"
        const preferred = items.find((it) => it.role === 'sogg') || items[0];
        imported[key] = preferred.word;
        count += items.length;
      }
      continue;
    }

    // Fallback per file con una parola per riga senza chiave o senza "|"
    const cleanWord = (rest = line.split('|')[0])
      .replace(/^[-*•\d.)\s]+/, '')
      .trim();

    const onlyLetters = cleanWord
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z]/g, '')
      .toUpperCase();

    if (!onlyLetters) continue;

    const targetKey = mode === 'first1' ? onlyLetters[0] : onlyLetters.slice(0, 2);
    if (!targetKey) continue;

    if (!structuredByKey[targetKey]) structuredByKey[targetKey] = [];
    structuredByKey[targetKey].push({ word: cleanWord, role: '' });

    if (!imported[targetKey]) {
      imported[targetKey] = cleanWord;
    }
    count++;
  }

  // Salva anche il dizionario grammaticale strutturato in localStorage per il motore contestuale
  try {
    localStorage.setItem('bld_forge_grammar_dict_v1', JSON.stringify(structuredByKey));
  } catch (e) {
    console.warn('Impossibile salvare dizionario grammaticale in localStorage:', e);
  }

  return { imported, count };
}

function renderCustomDictionaryList() {
  const dict = store.getDictionary();
  const container = document.getElementById('custom-dict-list');
  if (!container) return;

  const entries = Object.entries(dict).sort((a, b) => a[0].localeCompare(b[0]));

  container.innerHTML = entries
    .map(
      ([k, v]) => `
      <span class="dict-chip">
        <strong class="mono">${k}</strong> → ${v}
        <button type="button" data-del-dict="${k}" aria-label="Rimuovi ${k}">✕</button>
      </span>
    `
    )
    .join('');

  container.querySelectorAll('[data-del-dict]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.deleteDictionaryEntry(btn.dataset.delDict);
      renderCustomDictionaryList();
      refreshMnemonicOutput();
    });
  });
}

function setupGeneratorTab() {
  const stageEl = document.getElementById('cube3d-stage');
  const cubeEl = document.getElementById('cube3d-object');
  const counterEl = document.getElementById('cube-lit-counter');

  if (stageEl && cubeEl) {
    cubeTracker = new Cube3DTracker(stageEl, cubeEl, counterEl);
    document.querySelectorAll('[data-cube-view]').forEach((btn) => {
      btn.addEventListener('click', () => cubeTracker.setView(btn.dataset.cubeView));
    });
  }

  document.querySelectorAll('[data-input-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-input-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentInputMode = btn.dataset.inputMode;
      selectedColors = [];
      lastResolvedPiece = null;
      setDuplicateNotice('');

      const lettersPanel = document.getElementById('mode-letters-panel');
      const colorsPanel = document.getElementById('mode-colors-panel');
      if (lettersPanel) lettersPanel.classList.toggle('hidden', currentInputMode !== 'letters');
      if (colorsPanel) colorsPanel.classList.toggle('hidden', currentInputMode !== 'colors');

      if (currentInputMode === 'letters') {
        const checked = document.querySelector('input[name="letterPieceType"]:checked');
        const activeLetterType = checked ? checked.value : 'corners';
        const lettersInput = document.getElementById('letters-input');
        if (lettersInput) {
          lettersInput.value = letterSequencesByType[activeLetterType] || '';
        }
      } else {
        updateColorBuiltDisplay();
        renderColorSlots();
      }
      refreshMnemonicOutput();
    });
  });

  const lettersInput = document.getElementById('letters-input');
  if (lettersInput) {
    lettersInput.addEventListener('input', () => {
      const checked = document.querySelector('input[name="letterPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      const profile = store.getActiveProfile();
      const { sanitizedText, blockedNotice } = sanitizeLettersAgainstVisitedPieces(
        lettersInput.value,
        pieceType,
        profile
      );

      if (lettersInput.value !== sanitizedText) {
        lettersInput.value = sanitizedText;
      }
      letterSequencesByType[pieceType] = sanitizedText;
      setDuplicateNotice(blockedNotice);
      refreshMnemonicOutput();
    });
  }

  const clearLettersBtn = document.getElementById('btn-clear-letters');
  if (clearLettersBtn) {
    clearLettersBtn.addEventListener('click', () => {
      const checked = document.querySelector('input[name="letterPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      letterSequencesByType[pieceType] = '';
      if (lettersInput) lettersInput.value = '';
      setDuplicateNotice('');
      refreshMnemonicOutput();
    });
  }

  document.querySelectorAll('input[name="letterPieceType"]').forEach((r) => {
    r.addEventListener('change', () => {
      const checked = document.querySelector('input[name="letterPieceType"]:checked');
      const nextType = checked ? checked.value : 'corners';
      if (lettersInput) {
        lettersInput.value = letterSequencesByType[nextType] || '';
      }
      setDuplicateNotice('');
      refreshMnemonicOutput();
    });
  });

  document.querySelectorAll('input[name="colorPieceType"]').forEach((r) => {
    r.addEventListener('change', () => {
      selectedColors = [];
      lastResolvedPiece = null;
      setDuplicateNotice('');
      updateColorBuiltDisplay();
      renderColorSlots();
    });
  });

  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDuplicateNotice('');
      const checked = document.querySelector('input[name="colorPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      const maxSlots = pieceType === 'corners' ? 3 : 2;
      if (selectedColors.length >= maxSlots) {
        selectedColors = [];
      }
      selectedColors.push(btn.dataset.color);
      renderColorSlots();
    });
  });

  const resetColorBtn = document.getElementById('btn-reset-color-pick');
  if (resetColorBtn) {
    resetColorBtn.addEventListener('click', () => {
      selectedColors = [];
      lastResolvedPiece = null;
      setDuplicateNotice('');
      renderColorSlots();
    });
  }

  const appendResolvedBtn = document.getElementById('btn-append-resolved');
  if (appendResolvedBtn) {
    appendResolvedBtn.addEventListener('click', () => {
      if (!lastResolvedPiece) return;
      const checked = document.querySelector('input[name="colorPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      colorSequencesByType[pieceType].push(lastResolvedPiece.letter);
      setDuplicateNotice('');
      updateColorBuiltDisplay();
      selectedColors = [];
      lastResolvedPiece = null;
      renderColorSlots();
      refreshMnemonicOutput();
    });
  }

  const undoColorBtn = document.getElementById('btn-undo-color-letter');
  if (undoColorBtn) {
    undoColorBtn.addEventListener('click', () => {
      const checked = document.querySelector('input[name="colorPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      const arr = colorSequencesByType[pieceType];
      if (!arr || arr.length === 0) return;
      arr.pop();
      setDuplicateNotice('');
      updateColorBuiltDisplay();
      refreshMnemonicOutput();
    });
  }

  const clearColorSeqBtn = document.getElementById('btn-clear-color-sequence');
  if (clearColorSeqBtn) {
    clearColorSeqBtn.addEventListener('click', () => {
      const checked = document.querySelector('input[name="colorPieceType"]:checked');
      const pieceType = checked ? checked.value : 'corners';
      colorSequencesByType[pieceType] = [];
      selectedColors = [];
      lastResolvedPiece = null;
      setDuplicateNotice('');
      updateColorBuiltDisplay();
      renderColorSlots();
      refreshMnemonicOutput();
    });
  }

  const saveHistoryBtn = document.getElementById('btn-save-to-history');
  if (saveHistoryBtn) {
    saveHistoryBtn.addEventListener('click', () => {
      const seq = getCurrentSequenceString().trim();
      const box = document.getElementById('mnemonic-sentence-box');
      const sentence = box ? box.textContent : '';
      if (!seq) return;
      store.addHistoryEntry({
        type: 'Memo',
        sequence: seq.toUpperCase(),
        mnemonic: sentence
      });
      renderHistory();
      alert('Sequenza e frase salvate nello storico!');
    });
  }

  const settings = store.getSettings();
  const groupingSel = document.getElementById('set-grouping');
  const formatSel = document.getElementById('set-sentence-format');
  const sepSel = document.getElementById('set-separator');
  const showLettersChk = document.getElementById('set-show-letters');
  const showSetupsChk = document.getElementById('set-show-setups');
  const phraseModeSel = document.getElementById('set-phrase-mode');

  if (groupingSel) {
    groupingSel.value = settings.grouping;
    groupingSel.addEventListener('change', () => {
      store.updateSettings({ grouping: groupingSel.value });
      refreshMnemonicOutput();
    });
  }
  if (formatSel) {
    formatSel.value = settings.sentenceFormat;
    formatSel.addEventListener('change', () => {
      store.updateSettings({ sentenceFormat: formatSel.value });
      refreshMnemonicOutput();
    });
  }
  if (sepSel) {
    sepSel.value = settings.separator;
    sepSel.addEventListener('change', () => {
      store.updateSettings({ separator: sepSel.value });
      refreshMnemonicOutput();
    });
  }
  if (showLettersChk) {
    showLettersChk.checked = settings.showLetters;
    showLettersChk.addEventListener('change', () => {
      store.updateSettings({ showLetters: showLettersChk.checked });
      refreshMnemonicOutput();
    });
  }
  if (showSetupsChk) {
    showSetupsChk.checked = settings.showSetups;
    showSetupsChk.addEventListener('change', () => {
      store.updateSettings({ showSetups: showSetupsChk.checked });
      refreshMnemonicOutput();
    });
  }
  if (phraseModeSel) {
    phraseModeSel.value = phraseMode;
    phraseModeSel.addEventListener('change', () => {
      phraseMode = phraseModeSel.value;
      refreshMnemonicOutput();
    });
  }

  const toggleDictBtn = document.getElementById('btn-toggle-dict-editor');
  if (toggleDictBtn) {
    toggleDictBtn.addEventListener('click', () => {
      const panel = document.getElementById('dictionary-editor-panel');
      if (panel) panel.classList.toggle('hidden');
    });
  }

  const saveDictBtn = document.getElementById('btn-save-dict-entry');
  if (saveDictBtn) {
    saveDictBtn.addEventListener('click', () => {
      const keyEl = document.getElementById('dict-key-input');
      const valEl = document.getElementById('dict-val-input');
      if (!keyEl || !valEl || !keyEl.value.trim() || !valEl.value.trim()) return;
      store.setDictionaryEntry(keyEl.value, valEl.value);
      keyEl.value = '';
      valEl.value = '';
      renderCustomDictionaryList();
      refreshMnemonicOutput();
    });
  }

  const fileInput = document.getElementById('dict-file-input');
  const importFeedback = document.getElementById('dict-import-feedback');
  const importBtn = document.getElementById('btn-import-dict-txt');
  const exportBtn = document.getElementById('btn-export-dict-txt');

  if (importBtn && fileInput) {
    importBtn.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const text = await file.text();
      const modeEl = document.getElementById('dict-import-mode');
      const mode = modeEl ? modeEl.value : 'auto';
      const { imported, count } = parseDictionaryTxt(text, mode);

      if (count === 0) {
        if (importFeedback) {
          importFeedback.textContent = 'Nessuna parola valida trovata nel file .txt.';
        }
        return;
      }

      if (typeof store.bulkImportDictionary === 'function') {
        store.bulkImportDictionary(imported, false);
      } else {
        for (const [k, v] of Object.entries(imported)) {
          store.setDictionaryEntry(k, v);
        }
      }

      renderCustomDictionaryList();
      refreshMnemonicOutput();
      if (importFeedback) {
        importFeedback.textContent = `Importate ${count} associazioni dal file "${file.name}".`;
      }
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const txtContent =
        typeof store.exportDictionaryAsTxt === 'function'
          ? store.exportDictionaryAsTxt()
          : Object.entries(store.getDictionary())
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([k, v]) => `${k} ${v}`)
              .join('\n');

      const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dizionario-bld.txt';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  setDuplicateNotice('');
  updateColorBuiltDisplay();
  renderColorSlots();
  renderCustomDictionaryList();
}

// ==================== TAB 2: WIKI & LISTE PERSONALIZZATE ====================
function renderFacesReference() {
  const grid = document.getElementById('faces-reference-grid');
  if (!grid) return;
  grid.innerHTML = CUBE_FACES.map(
    (f) => `<div class="face-item"><strong class="mono">${f.code}</strong> = ${f.label}</div>`
  ).join('');
}

function renderWikiProfiles() {
  const select = document.getElementById('wiki-profile-select');
  if (!select) return;
  const profiles = store.getProfiles();
  const active = store.getActiveProfile();

  select.innerHTML = profiles
    .map(
      (p) =>
        `<option value="${p.id}" ${p.id === active.id ? 'selected' : ''}>${p.name}</option>`
    )
    .join('');

  const badge = document.getElementById('active-profile-badge');
  const jpermDisp = document.getElementById('jperm-display');
  const jpermInp = document.getElementById('jperm-input');
  const delBtn = document.getElementById('btn-delete-profile');

  if (badge) badge.textContent = active.name;
  if (jpermDisp) jpermDisp.textContent = active.jPerm;
  if (jpermInp) jpermInp.value = active.jPerm;
  if (delBtn) delBtn.classList.toggle('hidden', active.isDefault);
}

function renderWikiItems() {
  const container = document.getElementById('wiki-items-container');
  if (!container) return;

  const profile = store.getActiveProfile();
  const searchEl = document.getElementById('wiki-search-input');
  const query = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const list = currentWikiType === 'corners' ? profile.corners : profile.edges;

  const filtered = list.filter((item) => {
    if (!query) return true;
    return (
      item.letter.toLowerCase().includes(query) ||
      item.colorsLabel.toLowerCase().includes(query) ||
      item.setup.toLowerCase().includes(query) ||
      item.antiSetup.toLowerCase().includes(query)
    );
  });

  container.innerHTML = filtered
    .map(
      (item) => `
      <article class="wiki-card">
        <div class="wiki-card-top">
          <div class="wiki-letter-badge">
            <span class="letter-box mono">${item.letter}</span>
            <div>
              <strong>Faccia ${item.face}</strong>
              <div class="wiki-piece-info">${item.colorsLabel}</div>
            </div>
          </div>
          <button
            type="button"
            class="btn-secondary"
            data-edit-letter="${item.letter}"
          >
            Modifica
          </button>
        </div>
        <div class="wiki-moves-grid">
          <div class="move-pill-box">
            <span class="label-small">Setup</span>
            <span class="mono">${item.setup}</span>
          </div>
          <div class="move-pill-box">
            <span class="label-small">Anti-setup</span>
            <span class="mono">${item.antiSetup}</span>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  container.querySelectorAll('[data-edit-letter]').forEach((btn) => {
    btn.addEventListener('click', () => openEditLetterModal(btn.dataset.editLetter));
  });
}

function openEditLetterModal(letter) {
  const profile = store.getActiveProfile();
  const list = currentWikiType === 'corners' ? profile.corners : profile.edges;
  const item = list.find((i) => i.letter === letter);
  if (!item) return;

  editingModalContext = { pieceType: currentWikiType, letter };
  const titleEl = document.getElementById('modal-letter-title');
  const descEl = document.getElementById('modal-letter-desc');
  const setupInp = document.getElementById('modal-setup-input');
  const antiInp = document.getElementById('modal-antisetup-input');
  const modalEl = document.getElementById('edit-letter-modal');

  if (titleEl) {
    titleEl.textContent = `Lettera ${item.letter} (${
      currentWikiType === 'corners' ? 'Angolo' : 'Spigolo'
    })`;
  }
  if (descEl) descEl.textContent = `Faccia ${item.face}: ${item.colorsLabel}`;
  if (setupInp) setupInp.value = item.setup === '—' ? '' : item.setup;
  if (antiInp) antiInp.value = item.antiSetup === '—' ? '' : item.antiSetup;
  if (modalEl) modalEl.classList.remove('hidden');
}

function setupWikiTab() {
  renderFacesReference();
  renderWikiProfiles();
  renderWikiItems();

  const profileSelect = document.getElementById('wiki-profile-select');
  if (profileSelect) {
    profileSelect.addEventListener('change', (e) => {
      store.setActiveProfile(e.target.value);
      renderWikiProfiles();
      renderWikiItems();
      refreshMnemonicOutput();
    });
  }

  const newProfileBtn = document.getElementById('btn-new-profile');
  if (newProfileBtn) {
    newProfileBtn.addEventListener('click', () => {
      const name = prompt('Nome della nuova lista personalizzata:');
      if (!name) return;
      store.createCustomProfile(name);
      renderWikiProfiles();
      renderWikiItems();
      refreshMnemonicOutput();
    });
  }

  const resetProfileBtn = document.getElementById('btn-reset-profile');
  if (resetProfileBtn) {
    resetProfileBtn.addEventListener('click', () => {
      if (confirm('Ripristinare Setup, Anti-setup e J-perm predefiniti per questo profilo?')) {
        store.resetActiveProfileToDefaults();
        renderWikiProfiles();
        renderWikiItems();
        refreshMnemonicOutput();
      }
    });
  }

  const deleteProfileBtn = document.getElementById('btn-delete-profile');
  if (deleteProfileBtn) {
    deleteProfileBtn.addEventListener('click', () => {
      const active = store.getActiveProfile();
      if (confirm(`Eliminare la lista "${active.name}"?`)) {
        store.deleteProfile(active.id);
        renderWikiProfiles();
        renderWikiItems();
        refreshMnemonicOutput();
      }
    });
  }

  const editJpermBtn = document.getElementById('btn-edit-jperm');
  if (editJpermBtn) {
    editJpermBtn.addEventListener('click', () => {
      const row = document.getElementById('jperm-edit-row');
      if (row) row.classList.toggle('hidden');
    });
  }

  const saveJpermBtn = document.getElementById('btn-save-jperm');
  if (saveJpermBtn) {
    saveJpermBtn.addEventListener('click', () => {
      const valEl = document.getElementById('jperm-input');
      if (!valEl) return;
      store.updateActiveJPerm(valEl.value);
      const row = document.getElementById('jperm-edit-row');
      if (row) row.classList.add('hidden');
      renderWikiProfiles();
    });
  }

  document.querySelectorAll('[data-wiki-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-wiki-type]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentWikiType = btn.dataset.wikiType;
      renderWikiItems();
    });
  });

  const searchInp = document.getElementById('wiki-search-input');
  if (searchInp) {
    searchInp.addEventListener('input', renderWikiItems);
  }

  const closeModal = () => {
    const modalEl = document.getElementById('edit-letter-modal');
    if (modalEl) modalEl.classList.add('hidden');
    editingModalContext = null;
  };

  const closeModalBtn = document.getElementById('btn-close-modal');
  const cancelModalBtn = document.getElementById('btn-cancel-modal');
  const saveModalBtn = document.getElementById('btn-save-modal');

  if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);
  if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeModal);
  if (saveModalBtn) {
    saveModalBtn.addEventListener('click', () => {
      if (!editingModalContext) return;
      const setupInp = document.getElementById('modal-setup-input');
      const antiInp = document.getElementById('modal-antisetup-input');
      store.updatePieceMoves(
        editingModalContext.pieceType,
        editingModalContext.letter,
        setupInp ? setupInp.value : '',
        antiInp ? antiInp.value : ''
      );
      closeModal();
      renderWikiItems();
      refreshMnemonicOutput();
    });
  }
}

// ==================== TAB 3: TIMER BLD & STORICO ====================
function renderHistory() {
  const history = store.getHistory();
  const listEl = document.getElementById('history-list');
  const totalSolvesEl = document.getElementById('stat-total-solves');
  const bestTimeEl = document.getElementById('stat-best-time');
  const avgMemoEl = document.getElementById('stat-avg-memo');

  const timedSolves = history.filter((h) => h.type === 'Solve');
  if (totalSolvesEl) totalSolvesEl.textContent = timedSolves.length;

  if (timedSolves.length > 0) {
    const best = Math.min(...timedSolves.map((s) => s.totalMs));
    const avgMemo =
      timedSolves.reduce((acc, s) => acc + s.memoMs, 0) / timedSolves.length;
    if (bestTimeEl) bestTimeEl.textContent = formatMs(best);
    if (avgMemoEl) avgMemoEl.textContent = formatMs(avgMemo);
  } else {
    if (bestTimeEl) bestTimeEl.textContent = '—';
    if (avgMemoEl) avgMemoEl.textContent = '—';
  }

  if (!listEl) return;

  if (history.length === 0) {
    listEl.innerHTML = '<p class="helper-text">Nessuna sessione o frase salvata.</p>';
    return;
  }

  listEl.innerHTML = history
    .map((item) => {
      if (item.type === 'Solve') {
        return `
          <div class="history-item">
            <div class="history-top">
              <span class="mono">Totale: ${formatMs(item.totalMs)}</span>
              <span class="helper-text" style="margin:0">${item.createdAt}</span>
            </div>
            <div class="helper-text" style="margin:0">
              Memo: <strong class="mono">${formatMs(item.memoMs)}</strong> •
              Esecuzione: <strong class="mono">${formatMs(item.execMs)}</strong>
            </div>
            <div class="mono" style="font-size:11.5px; color:#94a3b8; margin-top:4px;">${item.scramble}</div>
          </div>
        `;
      }
      return `
        <div class="history-item">
          <div class="history-top">
            <span class="mono" style="color:#a5b4fc">${item.sequence}</span>
            <span class="helper-text" style="margin:0">${item.createdAt}</span>
          </div>
          <div>${item.mnemonic}</div>
        </div>
      `;
    })
    .join('');
}

function setupTrainerTab() {
  const scrambleEl = document.getElementById('scramble-text');
  const tapZone = document.getElementById('timer-tap-zone');
  const clockEl = document.getElementById('main-timer-clock');
  const memoEl = document.getElementById('split-memo-time');
  const execEl = document.getElementById('split-exec-time');
  const phaseBadge = document.getElementById('timer-phase-badge');
  const hintEl = document.getElementById('timer-instruction');
  const saveBtn = document.getElementById('btn-timer-save');

  let lastSnapshot = { phase: 'idle', totalMs: 0, memoMs: 0, execMs: 0 };

  const updateTimerUI = (snap) => {
    lastSnapshot = snap;
    if (clockEl) clockEl.textContent = formatMs(snap.totalMs);
    if (memoEl) memoEl.textContent = formatMs(snap.memoMs);
    if (execEl) execEl.textContent = formatMs(snap.execMs);

    if (tapZone) tapZone.classList.remove('phase-memo', 'phase-exec');
    if (snap.phase === 'idle') {
      if (phaseBadge) phaseBadge.textContent = 'Pronto';
      if (hintEl) hintEl.textContent = 'Tocca il riquadro per avviare la fase Memo';
      if (saveBtn) saveBtn.disabled = true;
    } else if (snap.phase === 'memo') {
      if (tapZone) tapZone.classList.add('phase-memo');
      if (phaseBadge) phaseBadge.textContent = 'MEMO IN CORSO';
      if (hintEl) hintEl.textContent = 'Tocca quando indossi la benda per passare a Esecuzione';
      if (saveBtn) saveBtn.disabled = true;
    } else if (snap.phase === 'exec') {
      if (tapZone) tapZone.classList.add('phase-exec');
      if (phaseBadge) phaseBadge.textContent = 'ESECUZIONE';
      if (hintEl) hintEl.textContent = 'Tocca a cubo risolto per fermare il timer';
      if (saveBtn) saveBtn.disabled = true;
    } else if (snap.phase === 'done') {
      if (phaseBadge) phaseBadge.textContent = 'Completato';
      if (hintEl) hintEl.textContent = 'Solve completata! Salva o tocca per riavviare';
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const timer = new BldTimerController(updateTimerUI);

  if (scrambleEl) scrambleEl.textContent = generateScramble3x3();

  const newScrambleBtn = document.getElementById('btn-new-scramble');
  if (newScrambleBtn && scrambleEl) {
    newScrambleBtn.addEventListener('click', () => {
      scrambleEl.textContent = generateScramble3x3();
    });
  }

  if (tapZone) {
    tapZone.addEventListener('click', () => {
      const snap = timer.handleTap();
      updateTimerUI(snap);
    });
  }

  const resetBtn = document.getElementById('btn-timer-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      updateTimerUI(timer.reset());
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      if (lastSnapshot.phase !== 'done') return;
      store.addHistoryEntry({
        type: 'Solve',
        totalMs: lastSnapshot.totalMs,
        memoMs: lastSnapshot.memoMs,
        execMs: lastSnapshot.execMs,
        scramble: scrambleEl ? scrambleEl.textContent : ''
      });
      saveBtn.disabled = true;
      if (scrambleEl) scrambleEl.textContent = generateScramble3x3();
      renderHistory();
    });
  }

  const clearHistoryBtn = document.getElementById('btn-clear-history');
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener('click', () => {
      if (confirm('Svuotare tutto lo storico di sessioni e frasi?')) {
        store.clearHistory();
        renderHistory();
      }
    });
  }

  renderHistory();
}

// ==================== BOOTSTRAP ====================
window.addEventListener('online', updateNetworkIndicator);
window.addEventListener('offline', updateNetworkIndicator);

registerServiceWorker();
setupIosInstallGuide();
setupNavigation();
setupGeneratorTab();
setupWikiTab();
setupTrainerTab();