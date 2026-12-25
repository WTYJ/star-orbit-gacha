export interface RandomSource {
  next(): number;
}

/** 可复现、可序列化的 Mulberry32 伪随机数发生器。 */
export class SeededRng implements RandomSource {
  private state: number;

  constructor(seed: number | string) {
    this.state = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }
}

export class MathRandomSource implements RandomSource {
  next(): number {
    return Math.random();
  }
}

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function weightedIndex(weights: number[], rng: RandomSource): number {
  const sanitized = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const total = sanitized.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;
  let cursor = rng.next() * total;
  for (let i = 0; i < sanitized.length; i += 1) {
    cursor -= sanitized[i];
    if (cursor < 0) return i;
  }
  return sanitized.length - 1;
}
