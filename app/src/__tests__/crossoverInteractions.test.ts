import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { FIGHTER_MAP as roster } from '../fighters';

function duel(a: string, b: string) {
  const ctx = new BattleEngine(roster[a], roster[b], 701).getContext();
  ctx.state.turn = 1;
  const { A, B } = ctx.state.fighters;
  const cast = (id: string) => A.def.skills.find(k => k.id === id)!.execute(ctx, A, B);
  return { ctx, A, B, cast };
}

test('阳光普照期间不触发恐龙化，下回合开始补判低血量', () => {
  const { ctx, A, B, cast } = duel('orochi', 'diego');
  B.hp = 19;
  cast('orochi_sun');
  expect(B.hp).toBe(16);
  expect(B.flags.dinosaur).toBeFalsy();
  ctx.state.turn++;
  ctx.state.endTurnRequested = false;
  B.def.hooks!.onTurnStart!(ctx, B, A);
  expect(B.flags.dinosaur).toBe(true);
});

test('射杀的舞蹈首击触发承太郎时停，克里斯被眩晕后停止追击', () => {
  const { ctx, A, B, cast } = duel('chris', 'jotaro');
  B.hp = 8;
  B.counters.rage = 7;
  const dice = vi.spyOn(ctx.rng, 'd');
  for (const roll of [1, 7, 4, 4, 4, 4]) dice.mockReturnValueOnce(roll);
  cast('chris_shoot');
  expect(A.stunned).toBe(true);
  expect(B.hp).toBe(7);
  expect(A.flags.chrisUnavoidable).toBeFalsy();
});

test('勇次郎纯粹的暴力将感染后的最终察觉固定为零', () => {
  const { ctx, A, cast } = duel('yujiro', 'diego');
  A.counters.infection = 2;
  cast('yujiro_power');
  expect(ctx.getStat(A, 'perception')).toBe(0);
});

test('武藏胜出时第三层斩击幻象致晕，败方结算不得重新写回残影', () => {
  const { ctx, A, B } = duel('chris', 'musashi');
  A.counters.musashiIllusion = 2;
  A.nextClashRoll = 10;
  B.nextClashRoll = 90;
  vi.spyOn(ctx.rng, 'd').mockReturnValue(1);
  ctx.runAtkClash();
  expect(A.stunned).toBe(true);
  expect([A.counters.shadow, A.counters.secondShadow]).toEqual([undefined, undefined]);
});

test('狼回生不会抹去吸血已经扣除的 HP，溢出伤害不计入治疗', () => {
  const { ctx, A, B, cast } = duel('dio', 'sekiro');
  A.hp = 20;
  B.hp = 2;
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(4);
  cast('dio_drain');
  expect(B.hp).toBe(7);
  expect([A.hp, A.counters.worldSeconds, A.counters.blood]).toEqual([22, 6, 2]);
});

test('赌徒的直觉沿用草薙京的预掷骰，不重新取点', () => {
  const { ctx, A, B } = duel('reiji', 'kyo');
  A.counters.losses = 2;
  B.nextClashRoll = 70;
  const dice = vi.spyOn(ctx.rng, 'd').mockReturnValue(1);
  ctx.runAtkClash();
  expect(A.flags.trap).toBe(true);
  expect(dice).not.toHaveBeenCalled();
});

test('扭曲的舞步能锁定草薙京的零点预掷骰，方向转换可留下零点残影', () => {
  const { ctx, A, B, cast } = duel('chris', 'kyo');
  vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
  cast('chris_twist');
  for (const roll of [0, 95]) {
    A.nextClashRoll = 60;
    B.nextClashRoll = roll;
    ctx.runAtkClash();
    expect(A.counters.targetRoll).toBe(0);
    ctx.state.turn++;
  }
  expect(A.counters.shadow).toBe(0);
  expect(A.def.skills.find(k => k.id === 'chris_combo')!.canUse!(ctx, A, B)).toBe(true);
});

test('天才骑师能从零点预掷骰开始追踪', () => {
  const { ctx, A, B } = duel('diego', 'kyo');
  A.nextClashRoll = 70;
  B.nextClashRoll = 0;
  ctx.runAtkClash();
  A.nextClashRoll = 10;
  B.nextClashRoll = 10;
  expect(ctx.runAtkClash()?.winner.side).toBe('A');
  expect(A.flags.tracking).toBe(true);
});

test('赌徒的直觉按白银子弹取高，不把两枚骰相加', () => {
  const { ctx, A, B } = duel('reiji', 'diego');
  A.counters.losses = 2;
  B.turnClashDice = { count: 2, sides: 100, highest: true };
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(40).mockReturnValueOnce(45).mockReturnValue(90);
  ctx.runAtkClash();
  expect(A.stats.clashWins).toBe(1);
  expect(B.counters.lastRoll).toBe(90);
});

test('赌徒的直觉只公开八杰集实际选出的骰点', () => {
  const { ctx, A, B } = duel('reiji', 'orochi');
  A.counters.losses = 2;
  B.publicDice!.remaining = [15, 80];
  vi.spyOn(ctx.rng, 'd').mockReturnValue(40);
  ctx.runAtkClash();
  expect(A.flags.trap).toBe(true);
  expect(B.publicDice!.remaining).toEqual([15, 80]);
});

test('承太郎换牌逆转造成的状态技伤害不增加狼的躯干', () => {
  const { ctx, A, B, cast } = duel('jotaro', 'sekiro');
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(45).mockReturnValueOnce(40);
  cast('jotaro_card');
  A.nextClashRoll = 50;
  B.nextClashRoll = 70;
  expect(ctx.runAtkClash()?.winner).toBe(A);
  expect(B.hp).toBe(11);
  expect(B.counters.sekiroPosture).toBe(0);
});

test('钩爪被护甲全部吸收仍命中并附加流血与感染', () => {
  const { ctx, A, B, cast } = duel('diego', 'johnny');
  A.flags.dinosaur = true;
  B.armor = 5;
  vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
  cast('diego_claw');
  expect([B.armor, B.hp, B.bleedTurns, B.counters.infection]).toEqual([0, 26, 2, 1]);
});

test('山突被完全减免时不计命中，护甲吸收仍算命中', () => {
  for (const armor of [0, 6]) {
    const { ctx, B, cast } = duel('yuzuha', 'johnny');
    B.armor = armor;
    if (!armor) B.def = { ...B.def, hooks: {
      onBeforeDamageApply: (_, _s, _o, mod) => mod.addReduction(3, '测试减免'),
    } };
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
    cast('yuzuha_shantu');
    expect(B.hp).toBe(26);
    expect(B.stunned).toBe(armor > 0);
  }
});
