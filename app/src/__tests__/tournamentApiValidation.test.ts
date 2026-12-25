import { describe, expect, it } from 'vitest';
import {
  simulateTournamentStateless,
} from '../engine/tournamentApi';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';

describe('stateless tournament API input validation', () => {
  it('rejects non-finite and fractional round limits instead of returning corrupt progress', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
      expect(() =>
        simulateTournamentStateless(
          { preset: 'kat32', seed: 'validation', upToRound: value },
          STARTER_FIGHTERS,
          FIGHTER_MAP,
        ),
      ).toThrow('upToRound必须为有限整数');
    }
  });

  it('rejects invalid requested round numbers', () => {
    expect(() =>
      simulateTournamentStateless(
        { preset: 'kat32', seed: 'validation', round: 0 },
        STARTER_FIGHTERS,
        FIGHTER_MAP,
      ),
    ).toThrow('round不能小于 1');

    expect(() =>
      simulateTournamentStateless(
        { preset: 'kat32', seed: 'validation', round: 2.25 },
        STARTER_FIGHTERS,
        FIGHTER_MAP,
      ),
    ).toThrow('round必须为有限整数');
  });

  it('keeps zero as a valid up-to-round value', () => {
    const result = simulateTournamentStateless(
      { preset: 'kat32', seed: 'validation', upToRound: 0 },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(result.completedRounds).toBe(0);
    expect(result.champion).toBeNull();
    expect(result.rounds).toHaveLength(1);
  });
});
