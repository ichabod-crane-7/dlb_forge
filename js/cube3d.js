const STICKER_COLORS = {
  bianco: '#f8fafc',
  blu: '#3b82f6',
  arancione: '#f97316',
  verde: '#22c55e',
  rosso: '#ef4444',
  giallo: '#eab308'
};

// Coordinate di ogni lettera sulla griglia 3x3 di ciascuna faccia
const LETTER_COORDS = {
  corners: {
    A: { face: 'U', r: 0, c: 0 },
    B: { face: 'U', r: 0, c: 2 },
    C: { face: 'U', r: 2, c: 2 },
    D: { face: 'U', r: 2, c: 0 },

    E: { face: 'L', r: 0, c: 0 },
    F: { face: 'L', r: 0, c: 2 },
    G: { face: 'L', r: 2, c: 2 },
    H: { face: 'L', r: 2, c: 0 },

    I: { face: 'F', r: 0, c: 0 },
    J: { face: 'F', r: 0, c: 2 },
    K: { face: 'F', r: 2, c: 2 },
    L: { face: 'F', r: 2, c: 0 },

    M: { face: 'R', r: 0, c: 0 },
    N: { face: 'R', r: 0, c: 2 },
    O: { face: 'R', r: 2, c: 2 },
    P: { face: 'R', r: 2, c: 0 },

    Q: { face: 'B', r: 0, c: 0 },
    R: { face: 'B', r: 0, c: 2 },
    S: { face: 'B', r: 2, c: 2 },
    T: { face: 'B', r: 2, c: 0 },

    U: { face: 'D', r: 0, c: 0 },
    V: { face: 'D', r: 0, c: 2 },
    Z: { face: 'D', r: 2, c: 2 },
    X: { face: 'D', r: 2, c: 0 }
  },
  edges: {
    A: { face: 'U', r: 0, c: 1 },
    B: { face: 'U', r: 1, c: 2 },
    C: { face: 'U', r: 2, c: 1 },
    D: { face: 'U', r: 1, c: 0 },

    E: { face: 'L', r: 0, c: 1 },
    F: { face: 'L', r: 1, c: 2 },
    G: { face: 'L', r: 2, c: 1 },
    H: { face: 'L', r: 1, c: 0 },

    I: { face: 'F', r: 0, c: 1 },
    J: { face: 'F', r: 1, c: 2 },
    K: { face: 'F', r: 2, c: 1 },
    L: { face: 'F', r: 1, c: 0 },

    M: { face: 'R', r: 0, c: 1 },
    N: { face: 'R', r: 1, c: 2 },
    O: { face: 'R', r: 2, c: 1 },
    P: { face: 'R', r: 1, c: 0 },

    Q: { face: 'B', r: 0, c: 1 },
    R: { face: 'B', r: 1, c: 2 },
    S: { face: 'B', r: 2, c: 1 },
    T: { face: 'B', r: 1, c: 0 },

    U: { face: 'D', r: 0, c: 1 },
    V: { face: 'D', r: 1, c: 2 },
    Z: { face: 'D', r: 2, c: 1 },
    X: { face: 'D', r: 1, c: 0 }
  }
};

/**
 * Restituisce l'insieme di lettere che condividono lo stesso pezzo fisico (stesso set di colori)
 * rispetto alla lettera indicata.
 */
export function getSamePieceLetters(letter, pieceType, profile) {
  const ch = String(letter || '').toUpperCase();
  const dataset = pieceType === 'corners' ? profile.corners : profile.edges;
  const targetPiece = dataset.find((p) => p.letter === ch);
  if (!targetPiece) return new Set([ch]);

  const targetSortedKey = [...targetPiece.colors].sort().join('|');
  const group = new Set();

  for (const item of dataset) {
    const itemSortedKey = [...item.colors].sort().join('|');
    if (itemSortedKey === targetSortedKey) {
      group.add(item.letter);
    }
  }
  return group;
}

/**
 * Restituisce la chiave canonica di un pezzo fisico dato un array di colori.
 */
export function getPieceColorSignature(colors) {
  return [...colors].map((c) => c.trim().toLowerCase()).sort().join('|');
}

export class Cube3DTracker {
  constructor(stageEl, cubeEl, counterEl) {
    this.stageEl = stageEl;
    this.cubeEl = cubeEl;
    this.counterEl = counterEl;

    this.rotX = -24;
    this.rotY = 34;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    this.cells = new Map();
    this.buildFaces();
    this.bindRotation();
    this.applyTransform();
  }

  buildFaces() {
    const faces = ['U', 'R', 'F', 'D', 'L', 'B'];
    this.cubeEl.innerHTML = '';

    for (const face of faces) {
      const faceDiv = document.createElement('div');
      faceDiv.className = `cube3d-face face-${face}`;

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const cell = document.createElement('div');
          cell.className = 'cube3d-cell unlit';
          cell.dataset.coord = `${face}-${r}-${c}`;

          if (r === 1 && c === 1) {
            cell.classList.add('center-cell');
            cell.textContent = face;
          }

          faceDiv.appendChild(cell);
          this.cells.set(`${face}-${r}-${c}`, cell);
        }
      }

      this.cubeEl.appendChild(faceDiv);
    }
  }

  applyTransform() {
    this.cubeEl.style.transform = `rotateX(${this.rotX}deg) rotateY(${this.rotY}deg)`;
  }

  setView(preset) {
    if (preset === 'front') {
      this.rotX = -12;
      this.rotY = 0;
    } else if (preset === 'top') {
      this.rotX = -82;
      this.rotY = 0;
    } else if (preset === 'back') {
      this.rotX = -12;
      this.rotY = 180;
    } else {
      this.rotX = -24;
      this.rotY = 34;
    }
    this.applyTransform();
  }

  bindRotation() {
    const onPointerDown = (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.stageEl.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      this.rotY += dx * 0.65;
      this.rotX -= dy * 0.65;
      this.rotX = Math.max(-88, Math.min(88, this.rotX));
      this.applyTransform();
    };

    const onPointerUp = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (this.stageEl.hasPointerCapture(e.pointerId)) {
        this.stageEl.releasePointerCapture(e.pointerId);
      }
    };

    this.stageEl.addEventListener('pointerdown', onPointerDown);
    this.stageEl.addEventListener('pointermove', onPointerMove);
    this.stageEl.addEventListener('pointerup', onPointerUp);
    this.stageEl.addEventListener('pointercancel', onPointerUp);
  }

  /**
   * Illumina TUTTE le facce/sticker appartenenti ai pezzi fisici inseriti.
   * Ogni sticker viene colorato con il proprio colore reale (es. bianco su U, blu su L, rosso su R).
   */
  syncLetters(letters, pieceType, profile) {
    for (const cell of this.cells.values()) {
      cell.classList.remove('lit');
      cell.classList.add('unlit');
      cell.style.backgroundColor = '';
      cell.style.color = '';
      cell.style.boxShadow = '';
    }

    const dataset = pieceType === 'corners' ? profile.corners : profile.edges;
    const coordTable = LETTER_COORDS[pieceType] || LETTER_COORDS.corners;

    // Mappa firma-colore -> { face: letter } per assegnare a ciascuno sticker il proprio colore reale
    const signatureToFaceLetterMap = new Map();
    for (const item of dataset) {
      const sig = getPieceColorSignature(item.colors);
      if (!signatureToFaceLetterMap.has(sig)) {
        signatureToFaceLetterMap.set(sig, new Map());
      }
      signatureToFaceLetterMap.get(sig).set(item.face, item.letter);
    }

    const visitedPieceSignatures = new Set();

    for (const raw of letters) {
      const ch = String(raw || '').toUpperCase();
      const piece = dataset.find((p) => p.letter === ch);
      if (!piece) continue;

      const sig = getPieceColorSignature(piece.colors);
      visitedPieceSignatures.add(sig);

      const faceLetterMap = signatureToFaceLetterMap.get(sig);
      if (!faceLetterMap) continue;

      // Illumina tutti gli sticker di questo pezzo fisico
      for (const [faceCode, stickerLetter] of faceLetterMap.entries()) {
        const coord = coordTable[stickerLetter];
        const stickerPiece = dataset.find((p) => p.letter === stickerLetter);
        if (!coord || !stickerPiece) continue;

        const cell = this.cells.get(`${coord.face}-${coord.r}-${coord.c}`);
        if (!cell) continue;

        const stickerColorName = stickerPiece.colors[0];
        const hex = STICKER_COLORS[stickerColorName] || '#818cf8';

        cell.classList.remove('unlit');
        cell.classList.add('lit');
        cell.style.backgroundColor = hex;
        cell.style.color =
          stickerColorName === 'bianco' || stickerColorName === 'giallo'
            ? '#0f172a'
            : '#ffffff';
        cell.style.boxShadow = `0 0 10px ${hex}88`;
        cell.textContent = stickerLetter;
      }
    }

    // Ripristina testi celle non illuminate
    for (const [key, cell] of this.cells.entries()) {
      if (cell.classList.contains('center-cell') && !cell.classList.contains('lit')) {
        cell.textContent = key.split('-')[0];
      } else if (!cell.classList.contains('lit') && !cell.classList.contains('center-cell')) {
        cell.textContent = '';
      }
    }

    const totalPieces = pieceType === 'corners' ? 8 : 12;
    if (this.counterEl) {
      this.counterEl.textContent = `${visitedPieceSignatures.size} / ${totalPieces} pezzi`;
    }
  }
}