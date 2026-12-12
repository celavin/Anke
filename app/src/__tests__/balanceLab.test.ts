import { expect, test } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { CANONICAL_KAT_32_IDS } from '../engine/tournament';
import { FIGHTER_MAP } from '../fighters';

const samples = [FIGHTER_MAP.ken, FIGHTER_MAP.chunli, FIGHTER_MAP.bison];

test('肯的疾驱最多叠加 30，落败只扣除疾驱加成', () => {
  const engine = new BattleEngine(FIGHTER_MAP.ken, FIGHTER_MAP.adam);
  const { A, B } = engine.state.fighters;
  A.baseAtk += 5;
  const clash = (won: boolean) =>
    A.def.hooks!.onClashResolved!(engine.getContext(), A, B, {
      won, selfTotal: 300, oppTotal: won ? 299 : 301, overflow: 1, viaPredict: false,
    });
  for (let i = 0; i < 4; i++) clash(true);
  expect(A.baseAtk).toBe(300);
  clash(false);
  expect(A.baseAtk).toBe(270);
});

test('春丽仅反转差值 15 以内的败局，腿部破坏后失效', () => {
  const engine = new BattleEngine(FIGHTER_MAP.chunli, FIGHTER_MAP.adam);
  const { A, B } = engine.state.fighters;
  const clash = (gap: number) =>
    A.def.hooks!.onAfterClashRoll!(engine.getContext(), A, B, 300, 300 + gap);
  expect(clash(15)).toEqual({ selfBonus: 16, oppBonus: 0 });
  expect(clash(16)).toBeUndefined();
  A.brokenLimbs.push('right_leg');
  expect(clash(1)).toBeUndefined();
});

test('维加重复附加炸弹时结算旧炸弹，遭受重击后解除新炸弹', () => {
  const engine = new BattleEngine(FIGHTER_MAP.bison, FIGHTER_MAP.adam);
  const { A, B } = engine.state.fighters;
  const ctx = engine.getContext();
  const mark = () => A.def.hooks!.onDamageTierResolved!(ctx, A, B, 'medium', 3, 'attacker');
  const hp = B.hp;
  mark();
  expect(B.hp).toBe(hp);
  mark();
  expect(B.hp).toBe(hp - 7);
  expect(A.counters.timer).toBe(3);
  ctx.dealDamage({
    attackerId: 'B', defenderId: 'A', amount: 5, tier: 'large', source: 'normal_strike', label: '大伤害',
  });
  expect(A.counters.timer).toBe(0);
  expect(A.hp).toBe(21);
});

test('街霸联动角色换边对局可复现', () => {
  for (const a of samples) {
    expect(CANONICAL_KAT_32_IDS).not.toContain(a.id);
    for (const b of samples.filter((x) => x !== a)) {
      const simulate = () => new BattleEngine(a, b, 100).runFullBattle(60);
      expect(simulate()).toEqual(simulate());
    }
  }
});

// 在 app 目录运行 $env:VITE_BALANCE_LAB='1'; npx.cmd vitest run src/__tests__/balanceLab.test.ts -t 胜率
test.runIf(import.meta.env.VITE_BALANCE_LAB === '1')(
  '胜率',
  () => {
    const pool = CANONICAL_KAT_32_IDS.map((id) => FIGHTER_MAP[id]);
    expect(pool).toHaveLength(32);
    const n = 2000;
    for (const [i, a] of samples.entries()) {
      let total = 0,
        draws = 0;
      for (const b of [...pool, FIGHTER_MAP.ryu, FIGHTER_MAP.mai, ...samples.slice(i + 1)]) {
        let wins = 0,
          draw = 0;
        for (let j = 0; j < n; j++) {
          const swap = j % 2 === 1;
          const seed = 24654 + j;
          const result = new BattleEngine(swap ? b : a, swap ? a : b, seed).runFullBattle(60);
          if (result.winner === (swap ? 'B' : 'A')) wins++;
          else if (result.winner === 'draw') draw++;
          else expect(result.winner).toBe(swap ? 'A' : 'B');
        }
        if (pool.includes(b)) {
          total += wins;
          draws += draw;
        }
        console.log(a.name, b.name, wins, draw);
      }
      console.log(a.name, '合计', total, draws, (total / (32 * n)) * 100);
    }
  },
  300000,
);
