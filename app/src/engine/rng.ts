/**
 * Seeded pseudo-random number generator (Mulberry32) for deterministic
 * and reproducible Anke dice rolls.
 */
export interface DiceRollResult {
  rolls: number[];
  total: number;
}

export interface PerceptionRollResult {
  base: number;
  dieSides: number;
  roll: number;
  total: number;
}

function hashStringSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class SeededRng {
  private state: number;

  constructor(seed: number | string = Date.now()) {
    const numeric = typeof seed === 'string' ? hashStringSeed(seed) : seed >>> 0;
    this.state = numeric === 0 ? 0x6d2b79f5 : numeric;
  }

  /** Returns a float in [0, 1). */
  nextFloat(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Rolls a single 1..sides die. */
  d(sides: number): number {
    if (sides <= 1) return 1;
    return Math.floor(this.nextFloat() * sides) + 1;
  }

  /** Rolls `count` dice of `sides` sides and returns individual rolls + sum. */
  rollDice(count: number, sides: number): DiceRollResult {
    const rolls: number[] = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const r = this.d(sides);
      rolls.push(r);
      total += r;
    }
    return { rolls, total };
  }

  /**
   * Source perception roll formula:
   * - base >= 100 -> 100 (auto max)
   * - 0 < base < 100 -> base + 1d(100 - base)
   * - base <= 0 -> 1d100 + base (allows negative perception from e.g. 巨蛇绞杀)
   */
  rollPerception(basePerception: number): PerceptionRollResult {
    if (basePerception >= 100) {
      return { base: basePerception, dieSides: 0, roll: 0, total: 100 };
    }
    if (basePerception <= 0) {
      const roll = this.d(100);
      return {
        base: basePerception,
        dieSides: 100,
        roll,
        total: basePerception + roll,
      };
    }
    const dieSides = 100 - basePerception;
    const roll = this.d(dieSides);
    return {
      base: basePerception,
      dieSides,
      roll,
      total: basePerception + roll,
    };
  }
}
