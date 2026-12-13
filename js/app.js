import { CUBE_FACES } from './data.js';
import { StorageManager } from './storage.js';
import { resolvePieceFromColors, generateDeterministicMnemonic } from './engine.js';
import { BldTimerController, generateScramble3x3, formatMs } from './timer.js';
import {
  Cube3DTracker,
  getSamePieceLetters,
  getPieceColorSignature
} from './cube3d.js';
import {
  resolvePieceFromColors,
  generateDeterministicMnemonic,
  generateContextualMnemonic
} from './engine.js';

const store = new StorageManager();

// Stato UI volatile — sequenze distinte per Angoli ('corners') e Spigoli ('edges')
let currentInputMode = 'letters'; // 'letters' | 'colors'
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
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  if (isIos && !isStandalone && !localStorage.getItem('bld_ios_banner_dismissed')) {
    banner.classList.remove('hidden');
  }

  document.getElementById('btn-ios-help').addEventListener('click', () => {
    banner.classList.toggle('hidden');
  });

  document.getElementById('btn-close-ios-banner').addEventListener('click', () => {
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
      document.getElementById(targetId).classList.add('active');
    });
  });
}

// ==================== TAB 1: GENERATORE & IMPOSTAZIONI ====================
function getActivePieceType() {
  if (currentInputMode === 'letters') {
    return document.querySelector('input[name="letterPieceType"]:checked').value;
  }
  return document.querySelector('input[name="colorPieceType"]:checked').value;
}

function getActiveColorLetters() {
  const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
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
  el.textContent = arr.length > 0 ? arr.join(' ') : '—';
}

function setDuplicateNotice(msg = '') {
  duplicatePieceNotice = msg;
  let noticeEl = document.getElementById('duplicate-piece-notice');
  if (!noticeEl) {
    noticeEl = document.createElement('div');
    noticeEl.id = 'duplicate-piece-notice';
    noticeEl.className = 'resolver-feedback error';
    noticeEl.style.marginTop = '8px';
    const genCard = document.querySelector('#tab-generator .card');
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

  // Combina le lettere di Angoli e Spigoli (sia da Lettere sia da Colori Pezzo)
  const cornerLetters = [
    ...extractAlphaLetters(letterSequencesByType.corners),
    ...colorSequencesByType.corners
  ];
  const edgeLetters = [
    ...extractAlphaLetters(letterSequencesByType.edges),
    ...colorSequencesByType.edges
  ];

  // Anteprima live se in modalità colori è appena stato risolto un pezzo valido
  if (currentInputMode === 'colors' && lastResolvedPiece) {
    const activeColorType = document.querySelector('input[name="colorPieceType"]:checked').value;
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
  phraseMode === 'contextual'
    ? generateContextualMnemonic(seq, pieceType, profile, dict, settings)
    : generateDeterministicMnemonic(seq, pieceType, profile, dict, settings);
  const box = document.getElementById('mnemonic-sentence-box');
  const breakdown = document.getElementById('mnemonic-breakdown');

  syncCube3DState();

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
  const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
  const maxSlots = pieceType === 'corners' ? 3 : 2;
  const slot3 = document.getElementById('slot-corner-3');
  slot3.classList.toggle('hidden', pieceType !== 'corners');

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

function parseDictionaryTxt(content, mode = 'auto') {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));

  const imported = {};
  let count = 0;

  for (const line of lines) {
    // Supporta formati espliciti: "AD Adamo", "AD = Adamo", "AD: Adamo", "AD - Adamo", "AD;Adamo", "AD,Adamo"
    const explicitMatch = line.match(/^([A-Za-z]{1,2})\s*(?:[=:\-;,|\t]|\s+)\s*(.+)$/);

    if (mode === 'auto' && explicitMatch) {
      const key = explicitMatch[1].toUpperCase();
      const word = explicitMatch[2].trim();
      if (word) {
        imported[key] = word;
        count++;
      }
      continue;
    }

    // Altrimenti tratta la riga come parola semplice in ordine alfabetico
    const cleanWord = line.replace(/^[-*•\d.)\s]+/, '').trim();
    const onlyLetters = cleanWord
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z]/g, '')
      .toUpperCase();

    if (!onlyLetters) continue;

    if (mode === 'first1') {
      imported[onlyLetters[0]] = cleanWord;
      count++;
    } else if (onlyLetters.length >= 2) {
      imported[onlyLetters.slice(0, 2)] = cleanWord;
      count++;
    }
  }

  return { imported, count };
}

function renderCustomDictionaryList() {
  const dict = store.getDictionary();
  const container = document.getElementById('custom-dict-list');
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
  cubeTracker = new Cube3DTracker(
    document.getElementById('cube3d-stage'),
    document.getElementById('cube3d-object'),
    document.getElementById('cube-lit-counter')
  );

  document.querySelectorAll('[data-cube-view]').forEach((btn) => {
    btn.addEventListener('click', () => cubeTracker.setView(btn.dataset.cubeView));
  });

  document.querySelectorAll('[data-input-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-input-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentInputMode = btn.dataset.inputMode;
      selectedColors = [];
      lastResolvedPiece = null;
      setDuplicateNotice('');

      document.getElementById('mode-letters-panel').classList.toggle('hidden', currentInputMode !== 'letters');
      document.getElementById('mode-colors-panel').classList.toggle('hidden', currentInputMode !== 'colors');

      if (currentInputMode === 'letters') {
        const activeLetterType = document.querySelector('input[name="letterPieceType"]:checked').value;
        document.getElementById('letters-input').value = letterSequencesByType[activeLetterType] || '';
      } else {
        updateColorBuiltDisplay();
        renderColorSlots();
      }
      refreshMnemonicOutput();
    });
  });

  // Modalità Lettere: sequenze separate e persistenti per Angoli e Spigoli
  const lettersInput = document.getElementById('letters-input');
  lettersInput.addEventListener('input', () => {
    const pieceType = document.querySelector('input[name="letterPieceType"]:checked').value;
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

  document.getElementById('btn-clear-letters').addEventListener('click', () => {
    const pieceType = document.querySelector('input[name="letterPieceType"]:checked').value;
    letterSequencesByType[pieceType] = '';
    lettersInput.value = '';
    setDuplicateNotice('');
    refreshMnemonicOutput();
  });

  document.querySelectorAll('input[name="letterPieceType"]').forEach((r) => {
    r.addEventListener('change', () => {
      const nextType = document.querySelector('input[name="letterPieceType"]:checked').value;
      lettersInput.value = letterSequencesByType[nextType] || '';
      setDuplicateNotice('');
      refreshMnemonicOutput();
    });
  });

  // Modalità Colori: sequenze separate e persistenti per Angoli e Spigoli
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
      const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
      const maxSlots = pieceType === 'corners' ? 3 : 2;
      if (selectedColors.length >= maxSlots) {
        selectedColors = [];
      }
      selectedColors.push(btn.dataset.color);
      renderColorSlots();
    });
  });

  document.getElementById('btn-reset-color-pick').addEventListener('click', () => {
    selectedColors = [];
    lastResolvedPiece = null;
    setDuplicateNotice('');
    renderColorSlots();
  });

  document.getElementById('btn-append-resolved').addEventListener('click', () => {
    if (!lastResolvedPiece) return;
    const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
    colorSequencesByType[pieceType].push(lastResolvedPiece.letter);
    setDuplicateNotice('');
    updateColorBuiltDisplay();
    selectedColors = [];
    lastResolvedPiece = null;
    renderColorSlots();
    refreshMnemonicOutput();
  });

  document.getElementById('btn-undo-color-letter').addEventListener('click', () => {
    const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
    const arr = colorSequencesByType[pieceType];
    if (!arr || arr.length === 0) return;
    arr.pop();
    setDuplicateNotice('');
    updateColorBuiltDisplay();
    refreshMnemonicOutput();
  });

  document.getElementById('btn-clear-color-sequence').addEventListener('click', () => {
    const pieceType = document.querySelector('input[name="colorPieceType"]:checked').value;
    colorSequencesByType[pieceType] = [];
    selectedColors = [];
    lastResolvedPiece = null;
    setDuplicateNotice('');
    updateColorBuiltDisplay();
    renderColorSlots();
    refreshMnemonicOutput();
  });

  document.getElementById('btn-save-to-history').addEventListener('click', () => {
    const seq = getCurrentSequenceString().trim();
    const sentence = document.getElementById('mnemonic-sentence-box').textContent;
    if (!seq) return;
    store.addHistoryEntry({
      type: 'Memo',
      sequence: seq.toUpperCase(),
      mnemonic: sentence
    });
    renderHistory();
    alert('Sequenza e frase salvate nello storico!');
  });

  const settings = store.getSettings();
  const groupingSel = document.getElementById('set-grouping');
  const formatSel = document.getElementById('set-sentence-format');
  const sepSel = document.getElementById('set-separator');
  const showLettersChk = document.getElementById('set-show-letters');
  const showSetupsChk = document.getElementById('set-show-setups');

  groupingSel.value = settings.grouping;
  formatSel.value = settings.sentenceFormat;
  sepSel.value = settings.separator;
  showLettersChk.checked = settings.showLetters;
  showSetupsChk.checked = settings.showSetups;

  const phraseModeSel = document.getElementById('set-phrase-mode');
if (phraseModeSel) {
  phraseModeSel.value = phraseMode;
  phraseModeSel.addEventListener('change', () => {
    phraseMode = phraseModeSel.value;
    refreshMnemonicOutput();
  });
}

  groupingSel.addEventListener('change', () => {
    store.updateSettings({ grouping: groupingSel.value });
    refreshMnemonicOutput();
  });
  formatSel.addEventListener('change', () => {
    store.updateSettings({ sentenceFormat: formatSel.value });
    refreshMnemonicOutput();
  });
  sepSel.addEventListener('change', () => {
    store.updateSettings({ separator: sepSel.value });
    refreshMnemonicOutput();
  });
  showLettersChk.addEventListener('change', () => {
    store.updateSettings({ showLetters: showLettersChk.checked });
    refreshMnemonicOutput();
  });
  showSetupsChk.addEventListener('change', () => {
    store.updateSettings({ showSetups: showSetupsChk.checked });
    refreshMnemonicOutput();
  });

  document.getElementById('btn-toggle-dict-editor').addEventListener('click', () => {
    document.getElementById('dictionary-editor-panel').classList.toggle('hidden');
  });

  document.getElementById('btn-save-dict-entry').addEventListener('click', () => {
    const keyEl = document.getElementById('dict-key-input');
    const valEl = document.getElementById('dict-val-input');
    if (!keyEl.value.trim() || !valEl.value.trim()) return;
    store.setDictionaryEntry(keyEl.value, valEl.value);
    keyEl.value = '';
    valEl.value = '';
    renderCustomDictionaryList();
    refreshMnemonicOutput();
  });

  const fileInput = document.getElementById('dict-file-input');
  const importFeedback = document.getElementById('dict-import-feedback');

  document.getElementById('btn-import-dict-txt').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const mode = document.getElementById('dict-import-mode').value;
    const { imported, count } = parseDictionaryTxt(text, mode);

    if (count === 0) {
      importFeedback.textContent = 'Nessuna parola valida trovata nel file .txt.';
      return;
    }

    store.bulkImportDictionary(imported, false);
    renderCustomDictionaryList();
    refreshMnemonicOutput();
    importFeedback.textContent = `Importate ${count} associazioni dal file "${file.name}".`;
  });

  document.getElementById('btn-export-dict-txt').addEventListener('click', () => {
    const txtContent = store.exportDictionaryAsTxt();
    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dizionario-bld.txt';
    a.click();
    URL.revokeObjectURL(url);
  });

  setDuplicateNotice('');
  updateColorBuiltDisplay();
  renderColorSlots();
  renderCustomDictionaryList();
}

// ==================== TAB 2: WIKI & LISTE PERSONALIZZATE ====================
function renderFacesReference() {
  const grid = document.getElementById('faces-reference-grid');
  grid.innerHTML = CUBE_FACES.map(
    (f) => `<div class="face-item"><strong class="mono">${f.code}</strong> = ${f.label}</div>`
  ).join('');
}

function renderWikiProfiles() {
  const select = document.getElementById('wiki-profile-select');
  const profiles = store.getProfiles();
  const active = store.getActiveProfile();

  select.innerHTML = profiles
    .map(
      (p) =>
        `<option value="${p.id}" ${p.id === active.id ? 'selected' : ''}>${p.name}</option>`
    )
    .join('');

  document.getElementById('active-profile-badge').textContent = active.name;
  document.getElementById('jperm-display').textContent = active.jPerm;
  document.getElementById('jperm-input').value = active.jPerm;
  document.getElementById('btn-delete-profile').classList.toggle('hidden', active.isDefault);
}

function renderWikiItems() {
  const profile = store.getActiveProfile();
  const query = document.getElementById('wiki-search-input').value.trim().toLowerCase();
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

  const container = document.getElementById('wiki-items-container');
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
  document.getElementById('modal-letter-title').textContent = `Lettera ${item.letter} (${
    currentWikiType === 'corners' ? 'Angolo' : 'Spigolo'
  })`;
  document.getElementById('modal-letter-desc').textContent = `Faccia ${item.face}: ${item.colorsLabel}`;
  document.getElementById('modal-setup-input').value = item.setup === '—' ? '' : item.setup;
  document.getElementById('modal-antisetup-input').value = item.antiSetup === '—' ? '' : item.antiSetup;
  document.getElementById('edit-letter-modal').classList.remove('hidden');
}

function setupWikiTab() {
  renderFacesReference();
  renderWikiProfiles();
  renderWikiItems();

  document.getElementById('wiki-profile-select').addEventListener('change', (e) => {
    store.setActiveProfile(e.target.value);
    renderWikiProfiles();
    renderWikiItems();
    refreshMnemonicOutput();
  });

  document.getElementById('btn-new-profile').addEventListener('click', () => {
    const name = prompt('Nome della nuova lista personalizzata:');
    if (!name) return;
    store.createCustomProfile(name);
    renderWikiProfiles();
    renderWikiItems();
    refreshMnemonicOutput();
  });

  document.getElementById('btn-reset-profile').addEventListener('click', () => {
    if (confirm('Ripristinare Setup, Anti-setup e J-perm predefiniti per questo profilo?')) {
      store.resetActiveProfileToDefaults();
      renderWikiProfiles();
      renderWikiItems();
      refreshMnemonicOutput();
    }
  });

  document.getElementById('btn-delete-profile').addEventListener('click', () => {
    const active = store.getActiveProfile();
    if (confirm(`Eliminare la lista "${active.name}"?`)) {
      store.deleteProfile(active.id);
      renderWikiProfiles();
      renderWikiItems();
      refreshMnemonicOutput();
    }
  });

  document.getElementById('btn-edit-jperm').addEventListener('click', () => {
    document.getElementById('jperm-edit-row').classList.toggle('hidden');
  });

  document.getElementById('btn-save-jperm').addEventListener('click', () => {
    const val = document.getElementById('jperm-input').value;
    store.updateActiveJPerm(val);
    document.getElementById('jperm-edit-row').classList.add('hidden');
    renderWikiProfiles();
  });

  document.querySelectorAll('[data-wiki-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-wiki-type]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentWikiType = btn.dataset.wikiType;
      renderWikiItems();
    });
  });

  document.getElementById('wiki-search-input').addEventListener('input', renderWikiItems);

  const closeModal = () => {
    document.getElementById('edit-letter-modal').classList.add('hidden');
    editingModalContext = null;
  };

  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-modal').addEventListener('click', closeModal);
  document.getElementById('btn-save-modal').addEventListener('click', () => {
    if (!editingModalContext) return;
    const setupVal = document.getElementById('modal-setup-input').value;
    const antiVal = document.getElementById('modal-antisetup-input').value;
    store.updatePieceMoves(
      editingModalContext.pieceType,
      editingModalContext.letter,
      setupVal,
      antiVal
    );
    closeModal();
    renderWikiItems();
    refreshMnemonicOutput();
  });
}

// ==================== TAB 3: TIMER BLD & STORICO ====================
function renderHistory() {
  const history = store.getHistory();
  const listEl = document.getElementById('history-list');

  const timedSolves = history.filter((h) => h.type === 'Solve');
  document.getElementById('stat-total-solves').textContent = timedSolves.length;

  if (timedSolves.length > 0) {
    const best = Math.min(...timedSolves.map((s) => s.totalMs));
    const avgMemo =
      timedSolves.reduce((acc, s) => acc + s.memoMs, 0) / timedSolves.length;
    document.getElementById('stat-best-time').textContent = formatMs(best);
    document.getElementById('stat-avg-memo').textContent = formatMs(avgMemo);
  } else {
    document.getElementById('stat-best-time').textContent = '—';
    document.getElementById('stat-avg-memo').textContent = '—';
  }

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
    clockEl.textContent = formatMs(snap.totalMs);
    memoEl.textContent = formatMs(snap.memoMs);
    execEl.textContent = formatMs(snap.execMs);

    tapZone.classList.remove('phase-memo', 'phase-exec');
    if (snap.phase === 'idle') {
      phaseBadge.textContent = 'Pronto';
      hintEl.textContent = 'Tocca il riquadro per avviare la fase Memo';
      saveBtn.disabled = true;
    } else if (snap.phase === 'memo') {
      tapZone.classList.add('phase-memo');
      phaseBadge.textContent = 'MEMO IN CORSO';
      hintEl.textContent = 'Tocca quando indossi la benda per passare a Esecuzione';
      saveBtn.disabled = true;
    } else if (snap.phase === 'exec') {
      tapZone.classList.add('phase-exec');
      phaseBadge.textContent = 'ESECUZIONE';
      hintEl.textContent = 'Tocca a cubo risolto per fermare il timer';
      saveBtn.disabled = true;
    } else if (snap.phase === 'done') {
      phaseBadge.textContent = 'Completato';
      hintEl.textContent = 'Solve completata! Salva o tocca per riavviare';
      saveBtn.disabled = false;
    }
  };

  const timer = new BldTimerController(updateTimerUI);

  scrambleEl.textContent = generateScramble3x3();

  document.getElementById('btn-new-scramble').addEventListener('click', () => {
    scrambleEl.textContent = generateScramble3x3();
  });

  tapZone.addEventListener('click', () => {
    const snap = timer.handleTap();
    updateTimerUI(snap);
  });

  document.getElementById('btn-timer-reset').addEventListener('click', () => {
    updateTimerUI(timer.reset());
  });

  saveBtn.addEventListener('click', () => {
    if (lastSnapshot.phase !== 'done') return;
    store.addHistoryEntry({
      type: 'Solve',
      totalMs: lastSnapshot.totalMs,
      memoMs: lastSnapshot.memoMs,
      execMs: lastSnapshot.execMs,
      scramble: scrambleEl.textContent
    });
    saveBtn.disabled = true;
    scrambleEl.textContent = generateScramble3x3();
    renderHistory();
  });

  document.getElementById('btn-clear-history').addEventListener('click', () => {
    if (confirm('Svuotare tutto lo storico di sessioni e frasi?')) {
      store.clearHistory();
      renderHistory();
    }
  });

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