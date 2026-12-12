import { describe, expect, it } from 'vitest';
import { BattleEngine } from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS, getFighterStatusItems } from '../fighters';

describe('E2 Fighter Status Display Module', () => {
  it('tracks one-time safeguards across initial, triggered, and reset states', () => {
    const engine = new BattleEngine(FIGHTER_MAP.kuroki, FIGHTER_MAP.ken, 'e2-safeguard');
    const initKuroki = getFighterStatusItems(engine.state.fighters.A, engine.state.fighters.B);
    expect(initKuroki).toContainEqual(
      expect.objectContaining({
        key: 'kuroki:survived',
        kind: 'safeguard',
        available: true,
        tone: 'avail',
      }),
    );

    const initKen = getFighterStatusItems(engine.state.fighters.B, engine.state.fighters.A);
    expect(initKen).toContainEqual(
      expect.objectContaining({
        key: 'ken:saved',
        kind: 'safeguard',
        available: true,
        tone: 'avail',
      }),
    );

    // Simulate trigger
    engine.state.fighters.A.flags.kurokiSurvived = true;
    engine.state.fighters.B.flags.saved = true;

    const spentKuroki = getFighterStatusItems(engine.state.fighters.A, engine.state.fighters.B);
    expect(spentKuroki).toContainEqual(
      expect.objectContaining({
        key: 'kuroki:survived',
        available: false,
        tone: 'spent',
      }),
    );

    const spentKen = getFighterStatusItems(engine.state.fighters.B, engine.state.fighters.A);
    expect(spentKen).toContainEqual(
      expect.objectContaining({
        key: 'ken:saved',
        available: false,
        tone: 'spent',
      }),
    );

    // Reset via fresh engine
    const resetEngine = new BattleEngine(FIGHTER_MAP.kuroki, FIGHTER_MAP.ken, 'e2-safeguard');
    const resetKuroki = getFighterStatusItems(resetEngine.state.fighters.A, resetEngine.state.fighters.B);
    expect(resetKuroki.find((i) => i.key === 'kuroki:survived')?.available).toBe(true);
  });

  it('tracks accumulating resources and separates zero-value display from hidden items', () => {
    const engine = new BattleEngine(FIGHTER_MAP.kaneda, FIGHTER_MAP.mai, 'e2-resource');
    // Kaneda shows 0/4 explicitly at start
    const kanedaInit = getFighterStatusItems(engine.state.fighters.A, engine.state.fighters.B);
    expect(kanedaInit.find((i) => i.key === 'kaneda:foresight')).toMatchObject({
      value: 0,
      max: 4,
      available: false,
      tone: 'spent',
    });

    // Mai hides flame when 0
    const maiInit = getFighterStatusItems(engine.state.fighters.B, engine.state.fighters.A);
    expect(maiInit.find((i) => i.key === 'mai:flame')).toBeUndefined();

    // Advance resources
    engine.state.fighters.A.counters.kanedaForesightCount = 4;
    engine.state.fighters.A.flags.kanedaCrossStance = true;
    engine.state.fighters.B.counters.flame = 3;

    const kanedaReady = getFighterStatusItems(engine.state.fighters.A, engine.state.fighters.B);
    expect(kanedaReady.find((i) => i.key === 'kaneda:foresight')).toMatchObject({
      value: 4,
      max: 4,
      available: true,
      tone: 'avail',
    });
    expect(kanedaReady.find((i) => i.key === 'kaneda:cross_stance')?.placement).toBe('pill');

    const maiActive = getFighterStatusItems(engine.state.fighters.B, engine.state.fighters.A);
    expect(maiActive.find((i) => i.key === 'mai:flame')).toMatchObject({
      value: 3,
      placement: 'pill',
    });

    // Resource back to zero hides Mai flame again
    engine.state.fighters.B.counters.flame = 0;
    expect(
      getFighterStatusItems(engine.state.fighters.B, engine.state.fighters.A).find(
        (i) => i.key === 'mai:flame',
      ),
    ).toBeUndefined();
  });

  it('tracks conditional forms across active, disabled, recovered, and side-swapped states', () => {
    const engineAB = new BattleEngine(FIGHTER_MAP.gojo, FIGHTER_MAP.sukuna, 'e2-cond');
    const engineBA = new BattleEngine(FIGHTER_MAP.sukuna, FIGHTER_MAP.gojo, 'e2-cond');

    const gojoAsA = getFighterStatusItems(engineAB.state.fighters.A, engineAB.state.fighters.B);
    const gojoAsB = getFighterStatusItems(engineBA.state.fighters.B, engineBA.state.fighters.A);
    expect(gojoAsA).toEqual(gojoAsB);
    expect(gojoAsA.find((i) => i.key === 'gojo:infinity_pill')).toBeDefined();
    expect(gojoAsA.find((i) => i.key === 'gojo:infinity_tracker')?.available).toBe(true);

    // Opponent opens domain -> infinity disabled
    engineAB.state.fighters.B.counters.domainTurns = 2;
    const disabled = getFighterStatusItems(engineAB.state.fighters.A, engineAB.state.fighters.B);
    expect(disabled.find((i) => i.key === 'gojo:infinity_pill')).toBeUndefined();
    expect(disabled.find((i) => i.key === 'gojo:infinity_tracker')).toMatchObject({
      available: false,
      label: '不可侵：失效',
    });

    // Opponent domain ends -> infinity recovers
    engineAB.state.fighters.B.counters.domainTurns = 0;
    const recovered = getFighterStatusItems(engineAB.state.fighters.A, engineAB.state.fighters.B);
    expect(recovered.find((i) => i.key === 'gojo:infinity_pill')).toBeDefined();
    expect(recovered.find((i) => i.key === 'gojo:infinity_tracker')?.available).toBe(true);
  });

  it('is strictly read-only and produces valid unique non-empty items for all fighters', () => {
    for (const fighterDef of STARTER_FIGHTERS) {
      const engine = new BattleEngine(fighterDef, FIGHTER_MAP.ohma, `e2-ro-${fighterDef.id}`);
      const snapA = JSON.stringify({
        hp: engine.state.fighters.A.hp,
        flags: engine.state.fighters.A.flags,
        counters: engine.state.fighters.A.counters,
      });
      const snapB = JSON.stringify({
        hp: engine.state.fighters.B.hp,
        flags: engine.state.fighters.B.flags,
        counters: engine.state.fighters.B.counters,
      });

      const items = getFighterStatusItems(engine.state.fighters.A, engine.state.fighters.B);
      const keys = new Set<string>();
      for (const item of items) {
        expect(item.key.length).toBeGreaterThan(0);
        expect(item.label.trim().length).toBeGreaterThan(0);
        expect(keys.has(item.key)).toBe(false);
        keys.add(item.key);
      }

      // Verify zero state mutation
      expect(
        JSON.stringify({
          hp: engine.state.fighters.A.hp,
          flags: engine.state.fighters.A.flags,
          counters: engine.state.fighters.A.counters,
        }),
      ).toBe(snapA);
      expect(
        JSON.stringify({
          hp: engine.state.fighters.B.hp,
          flags: engine.state.fighters.B.flags,
          counters: engine.state.fighters.B.counters,
        }),
      ).toBe(snapB);
    }
  });
});
