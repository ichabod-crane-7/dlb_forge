export function generateScramble3x3(length = 20) {
  const faces = ['U', 'D', 'L', 'R', 'F', 'B'];
  const axisMap = { U: 0, D: 0, L: 1, R: 1, F: 2, B: 2 };
  const modifiers = ['', "'", '2'];

  const moves = [];
  let lastFace = null;
  let secondLastFace = null;

  while (moves.length < length) {
    const face = faces[Math.floor(Math.random() * faces.length)];
    if (face === lastFace) continue;
    if (
      secondLastFace &&
      axisMap[face] === axisMap[lastFace] &&
      axisMap[face] === axisMap[secondLastFace]
    ) {
      continue;
    }

    const mod = modifiers[Math.floor(Math.random() * modifiers.length)];
    moves.push(face + mod);
    secondLastFace = lastFace;
    lastFace = face;
  }

  return moves.join(' ');
}

export function formatMs(ms) {
  if (!ms || ms < 0) return '00:00.00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const centis = Math.floor((ms % 1000) / 10);

  return (
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0') +
    '.' +
    String(centis).padStart(2, '0')
  );
}

export class BldTimerController {
  constructor(onTick) {
    this.onTick = onTick;
    this.phase = 'idle'; // 'idle' | 'memo' | 'exec' | 'done'
    this.startTime = 0;
    this.memoEndTime = 0;
    this.finalEndTime = 0;
    this.rafId = null;
  }

  handleTap() {
    const now = performance.now();

    if (this.phase === 'idle' || this.phase === 'done') {
      this.phase = 'memo';
      this.startTime = now;
      this.memoEndTime = 0;
      this.finalEndTime = 0;
      this.startLoop();
      return this.getSnapshot(now);
    }

    if (this.phase === 'memo') {
      this.phase = 'exec';
      this.memoEndTime = now;
      return this.getSnapshot(now);
    }

    if (this.phase === 'exec') {
      this.phase = 'done';
      this.finalEndTime = now;
      this.stopLoop();
      return this.getSnapshot(now);
    }
  }

  reset() {
    this.stopLoop();
    this.phase = 'idle';
    this.startTime = 0;
    this.memoEndTime = 0;
    this.finalEndTime = 0;
    return this.getSnapshot(0);
  }

  startLoop() {
    const loop = (now) => {
      if (this.phase === 'memo' || this.phase === 'exec') {
        this.onTick(this.getSnapshot(now));
        this.rafId = requestAnimationFrame(loop);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  getSnapshot(now = performance.now()) {
    if (this.phase === 'idle') {
      return { phase: 'idle', totalMs: 0, memoMs: 0, execMs: 0 };
    }
    if (this.phase === 'memo') {
      const elapsed = now - this.startTime;
      return { phase: 'memo', totalMs: elapsed, memoMs: elapsed, execMs: 0 };
    }
    if (this.phase === 'exec') {
      const memoMs = this.memoEndTime - this.startTime;
      const execMs = now - this.memoEndTime;
      return { phase: 'exec', totalMs: now - this.startTime, memoMs, execMs };
    }
    const memoMs = this.memoEndTime - this.startTime;
    const execMs = this.finalEndTime - this.memoEndTime;
    return {
      phase: 'done',
      totalMs: this.finalEndTime - this.startTime,
      memoMs,
      execMs
    };
  }
}