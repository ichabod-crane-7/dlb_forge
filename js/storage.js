import {
  DEFAULT_CORNERS,
  DEFAULT_EDGES,
  DEFAULT_J_PERM,
  INITIAL_CUSTOM_DICTIONARY
} from './data.js';

const STORAGE_KEY = 'bld_forge_state_v1';

function createDefaultWikiProfile() {
  return {
    id: 'default',
    name: 'Default 3x3 (Speffz/Custom)',
    isDefault: true,
    jPerm: DEFAULT_J_PERM,
    corners: structuredClone(DEFAULT_CORNERS),
    edges: structuredClone(DEFAULT_EDGES)
  };
}

function getInitialState() {
  return {
    settings: {
      grouping: 'pairs',          // 'pairs' | 'single'
      sentenceFormat: 'narrative', // 'narrative' | 'chain'
      separator: ' • ',
      showLetters: true,
      showSetups: true
    },
    dictionary: { ...INITIAL_CUSTOM_DICTIONARY },
    activeProfileId: 'default',
    profiles: [createDefaultWikiProfile()],
    history: []
  };
}

export class StorageManager {
  constructor() {
    this.state = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getInitialState();
      const parsed = JSON.parse(raw);
      return {
        ...getInitialState(),
        ...parsed,
        settings: { ...getInitialState().settings, ...(parsed.settings || {}) }
      };
    } catch (e) {
      console.warn('Errore lettura localStorage, ripristino stato iniziale:', e);
      return getInitialState();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (e) {
      console.error('Errore salvataggio localStorage:', e);
    }
  }

  getSettings() {
    return this.state.settings;
  }

  updateSettings(partial) {
    this.state.settings = { ...this.state.settings, ...partial };
    this.save();
  }

  getDictionary() {
    return this.state.dictionary;
  }

  setDictionaryEntry(key, word) {
    const cleanKey = key.trim().toUpperCase();
    const cleanWord = word.trim();
    if (!cleanKey || !cleanWord) return;
    this.state.dictionary[cleanKey] = cleanWord;
    this.save();
  }

  deleteDictionaryEntry(key) {
    delete this.state.dictionary[key];
    this.save();
  }
  
  bulkImportDictionary(entriesObj, replaceAll = false) {
    if (replaceAll) {
      this.state.dictionary = {};
    }
    for (const [k, v] of Object.entries(entriesObj)) {
      const cleanKey = k.trim().toUpperCase();
      const cleanWord = v.trim();
      if (cleanKey && cleanWord) {
        this.state.dictionary[cleanKey] = cleanWord;
      }
    }
    this.save();
  }

  exportDictionaryAsTxt() {
    return Object.entries(this.state.dictionary)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k} ${v}`)
      .join('\n');
  }

  getProfiles() {
    return this.state.profiles;
  }

  getActiveProfile() {
    return (
      this.state.profiles.find((p) => p.id === this.state.activeProfileId) ||
      this.state.profiles[0]
    );
  }

  setActiveProfile(id) {
    if (this.state.profiles.some((p) => p.id === id)) {
      this.state.activeProfileId = id;
      this.save();
    }
  }

  createCustomProfile(name) {
    const base = this.getActiveProfile();
    const newProfile = {
      id: 'prof_' + Date.now(),
      name: name.trim() || 'Lista Personalizzata',
      isDefault: false,
      jPerm: base.jPerm,
      corners: structuredClone(base.corners),
      edges: structuredClone(base.edges)
    };
    this.state.profiles.push(newProfile);
    this.state.activeProfileId = newProfile.id;
    this.save();
    return newProfile;
  }

  deleteProfile(id) {
    if (id === 'default') return;
    this.state.profiles = this.state.profiles.filter((p) => p.id !== id);
    if (this.state.activeProfileId === id) {
      this.state.activeProfileId = 'default';
    }
    this.save();
  }

  resetActiveProfileToDefaults() {
    const prof = this.getActiveProfile();
    prof.jPerm = DEFAULT_J_PERM;
    prof.corners = structuredClone(DEFAULT_CORNERS);
    prof.edges = structuredClone(DEFAULT_EDGES);
    this.save();
  }

  updateActiveJPerm(newAlg) {
    const prof = this.getActiveProfile();
    prof.jPerm = newAlg.trim() || DEFAULT_J_PERM;
    this.save();
  }

  updatePieceMoves(pieceType, letter, setup, antiSetup) {
    const prof = this.getActiveProfile();
    const list = pieceType === 'corners' ? prof.corners : prof.edges;
    const target = list.find((item) => item.letter === letter);
    if (target) {
      target.setup = setup.trim() || '—';
      target.antiSetup = antiSetup.trim() || '—';
      this.save();
    }
  }

  getHistory() {
    return this.state.history;
  }

  addHistoryEntry(entry) {
    this.state.history.unshift({
      id: 'hist_' + Date.now(),
      createdAt: new Date().toLocaleString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      ...entry
    });
    if (this.state.history.length > 100) {
      this.state.history.length = 100;
    }
    this.save();
  }

  clearHistory() {
    this.state.history = [];
    this.save();
  }
}