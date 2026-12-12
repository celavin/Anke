import { expect, test } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { FIGHTER_MAP, jurotaFighter } from '../fighters';

test('触肤投只读取投技减伤标记和基础体力，不依赖技能名或特性描述', () => {
  for (const [maxHp, resistant, expected] of [[27, false, 3], [28, false, 2], [27, true, 2]] as const) {
    const foe = {
      ...FIGHTER_MAP.adam, maxHp, hasThrowResistance: resistant, hooks: {},
      passives: [{ name: '测试', description: resistant ? '' : '投技伤害 -2' }],
    };
    const engine = new BattleEngine(jurotaFighter, foe);
    const ctx = engine.getContext();
    const { A, B } = engine.state.fighters;
    jurotaFighter.hooks!.onCustomSlotTriggered!(ctx, A, B, 'jurota_light_swing');
    expect(B.hp).toBe(maxHp - expected);
    const hit = { attackerId: A.side, defenderId: B.side, source: 'throw_skill' as const, amount: 2 };
    expect(ctx.dealDamage({ ...hit, skillId: 'jurota_light_swing', label: '改名' })).toBe(expected);
    expect(ctx.dealDamage({ ...hit, skillId: 'another', label: '触肤投' })).toBe(3);
  }
});

test('保留先前具有投技减伤的角色范围', () => {
  expect(Object.values(FIGHTER_MAP).filter(f => f.hasThrowResistance).map(f => f.id).sort()).toEqual([
    'akoya', 'fei', 'hatsumi', 'jurota', 'kanoh', 'kanoh_martial', 'kanoh_wu', 'kiryu',
    'kuroki', 'meguro', 'niko', 'ohma',
  ]);
});
