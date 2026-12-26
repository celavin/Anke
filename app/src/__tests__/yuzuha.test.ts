import { describe, expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { CANONICAL_KAT_32_IDS } from '../engine/tournament';
import { FIGHTER_MAP, getFighterStatusItems, yuzuhaFighter } from '../fighters';
import type { DamageRequest, FighterDefinition } from '../engine/types';

function makeDummy(overrides: Partial<FighterDefinition> = {}): FighterDefinition {
  return {
    id: 'yuzuha_dummy',
    name: '陪练',
    style: 'strike',
    baseAtk: 240,
    maxHp: 30,
    basePerception: 0,
    baseGrapple: 0,
    passives: [],
    skills: [],
    ...overrides,
  };
}

function setup(foe: FighterDefinition = makeDummy(), seed = 42) {
  const engine = new BattleEngine(yuzuhaFighter, foe, seed);
  const ctx = engine.getContext();
  const self = engine.state.fighters.A;
  const opp = engine.state.fighters.B;
  const dealToSelf = (req: Partial<DamageRequest> = {}) =>
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      label: '测试攻击',
      source: 'normal_strike',
      amount: 3,
      ...req,
    });
  const dealToOpp = (req: Partial<DamageRequest> = {}) =>
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      label: '测试攻击',
      source: 'normal_strike',
      amount: 2,
      ...req,
    });
  return { engine, ctx, self, opp, dealToSelf, dealToOpp };
}

describe('李柚巴「爆发功夫少女」机制测试', () => {
  test('【珍意六合拳】小伤害+1、中伤害+2；大/特大伤害后对手下回合 ATK -15', () => {
    const { dealToOpp, opp } = setup(makeDummy({ maxHp: 50 }));
    expect(dealToOpp({ amount: 2, tier: 'small' })).toBe(3);
    expect(dealToOpp({ amount: 4, tier: 'medium' })).toBe(6);
    expect(opp.nextTurnAtkMod).toBe(0);

    expect(dealToOpp({ amount: 6, tier: 'large' })).toBe(6);
    expect(opp.nextTurnAtkMod).toBe(-15);

    expect(dealToOpp({ amount: 8, tier: 'xlarge' })).toBe(8);
    expect(opp.nextTurnAtkMod).toBe(-30);
  });

  test('【化劲】每回合首次打击伤害 -2，降至 0 时触发【铁山靠】并加下回合 ATK +10', () => {
    const { dealToSelf, self, opp } = setup(makeDummy({ maxHp: 30 }));
    // 2 点打击伤害被化劲减至 0，立即发动铁山靠（3 伤 + 下回合 ATK +10）
    expect(dealToSelf({ amount: 2, source: 'normal_strike' })).toBe(0);
    expect(opp.hp).toBe(27);
    expect(self.nextTurnAtkMod).toBe(10);

    // 同回合第二次受到打击伤害，化劲不再触发
    expect(dealToSelf({ amount: 2, source: 'strike_skill' })).toBe(2);
    expect(opp.hp).toBe(27);
  });

  test('【化劲】未降至 0、护甲吸收、真伤或腿部受损时不触发【铁山靠】', () => {
    // 1) 3 点打击伤害 -> 减至 1 点，不触发铁山靠
    {
      const { dealToSelf, opp } = setup(makeDummy({ maxHp: 30 }));
      expect(dealToSelf({ amount: 3, source: 'normal_strike' })).toBe(1);
      expect(opp.hp).toBe(30);
    }

    // 2) 3 点打击伤害 -> 化劲减至 1 点，再被护甲吸收，hp 损失为 0 但 absorbed=1，不触发铁山靠
    {
      const { dealToSelf, self, opp } = setup(makeDummy({ maxHp: 30 }));
      self.armor = 2;
      expect(dealToSelf({ amount: 3, source: 'normal_strike' })).toBe(0);
      expect(self.armor).toBe(1);
      expect(opp.hp).toBe(30);
    }

    // 3) 2 点真实打击伤害 -> 真实伤害无视减伤，不触发铁山靠
    {
      const { dealToSelf, opp } = setup(makeDummy({ maxHp: 30 }));
      expect(dealToSelf({ amount: 2, source: 'strike_skill', isTrueDamage: true })).toBe(2);
      expect(opp.hp).toBe(30);
    }

    // 4) 腿部肢体破坏后化劲完全失效（手臂/面部破坏不影响）
    {
      const { dealToSelf, self, opp } = setup(makeDummy({ maxHp: 30 }));
      self.brokenLimbs.push('left_arm');
      expect(dealToSelf({ amount: 2, source: 'normal_strike' })).toBe(0);
      expect(opp.hp).toBe(27);

      // 模拟新回合且左腿受损
      self.flags.yuzuhaHuajinUsedThisTurn = false;
      self.brokenLimbs.push('left_leg');
      expect(dealToSelf({ amount: 2, source: 'normal_strike' })).toBe(2);
      expect(opp.hp).toBe(27);
    }
  });

  test('【地下格斗女王】按对手最大 HP 差值阶梯加 ATK（上限+20）且受投/组技伤 +1', () => {
    const cases: Array<[number, number]> = [
      [17, 260],
      [21, 260],
      [22, 265],
      [27, 270],
      [32, 275],
      [37, 280],
      [50, 280],
    ];
    for (const [oppMaxHp, expectedAtk] of cases) {
      const { ctx, self } = setup(makeDummy({ maxHp: oppMaxHp }));
      expect(ctx.getStat(self, 'atk')).toBe(expectedAtk);
    }

    const { dealToSelf } = setup(makeDummy({ maxHp: 20 }));
    expect(dealToSelf({ amount: 3, source: 'throw_skill' })).toBe(4);
    expect(dealToSelf({ amount: 2, source: 'grapple_tick' })).toBe(3);
    expect(dealToSelf({ amount: 4, source: 'grapple_finish' })).toBe(5);
  });

  test('【震脚】造成 2 点伤害、下回合 ATK -20，1d4=4 触发腿部肢体破坏', () => {
    const { ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
    const skill = yuzuhaFighter.skills.find((s) => s.id === 'yuzuha_zhenjiao')!;

    // 察觉 roll 10 (未达 75), 1d4 = 4 (触发腿部破坏), 选腿 roll 1 (left_leg), 肢体破坏表 1d10 = 1
    vi.spyOn(ctx.rng, 'd')
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(4)
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(1);

    skill.execute(ctx, self, opp);
    expect(opp.hp).toBeLessThanOrEqual(38);
    expect(opp.nextTurnAtkMod).toBe(-20);
    expect(opp.brokenLimbs).toContain('left_leg');

    // 再触发一次 1d4 = 4 时优先破坏另一条完好的腿（right_leg）
    vi.spyOn(ctx.rng, 'd')
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(4)
      .mockReturnValueOnce(1);
    skill.execute(ctx, self, opp);
    expect(opp.brokenLimbs).toContain('right_leg');
  });

  test('【山突】两段分别察觉，全中眩晕，仅中一段不眩晕', () => {
    // 场景 1：两次察觉均失败 -> 两段全中 -> 6 伤 + 眩晕
    {
      const { ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
      const skill = yuzuhaFighter.skills.find((s) => s.id === 'yuzuha_shantu')!;
      vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(20).mockReturnValueOnce(30);
      skill.execute(ctx, self, opp);
      expect(opp.hp).toBe(34);
      expect(opp.stunned).toBe(true);
    }

    // 场景 2：第一段被察觉(>=70)，第二段命中 -> 3 伤，不眩晕
    {
      const { ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
      const skill = yuzuhaFighter.skills.find((s) => s.id === 'yuzuha_shantu')!;
      vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(75).mockReturnValueOnce(20);
      skill.execute(ctx, self, opp);
      expect(opp.hp).toBe(37);
      expect(opp.stunned).toBe(false);
    }
  });

  test('【发劲】常规造成 4+1d4，对手上回合拼点失败时伤害翻倍', () => {
    const skill = yuzuhaFighter.skills.find((s) => s.id === 'yuzuha_fajin')!;

    // 常规（无上回合拼点胜出记录）
    {
      const { engine, ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
      engine.state.turn = 2;
      vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(10).mockReturnValueOnce(3); // 4+3 = 7
      skill.execute(ctx, self, opp);
      expect(opp.hp).toBe(33);
    }

    // 第 2 回合拼点李柚巴胜出 -> 第 3 回合发劲伤害翻倍
    {
      const { engine, ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
      engine.state.turn = 2;
      yuzuhaFighter.hooks!.onClashOutcome!(ctx, self, opp, true);
      engine.state.turn = 3;
      vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(10).mockReturnValueOnce(3); // (4+3)*2 = 14
      skill.execute(ctx, self, opp);
      expect(opp.hp).toBe(26);
    }

    // 第 2 回合拼点胜出但第 3 回合未发，第 4 回合发劲不翻倍
    {
      const { engine, ctx, self, opp } = setup(makeDummy({ maxHp: 40, basePerception: 0 }));
      engine.state.turn = 2;
      yuzuhaFighter.hooks!.onClashOutcome!(ctx, self, opp, true);
      engine.state.turn = 4;
      vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(10).mockReturnValueOnce(3); // 4+3 = 7
      skill.execute(ctx, self, opp);
      expect(opp.hp).toBe(33);
    }
  });

  test('状态展示栏正确反映化劲与地下格斗女王', () => {
    const { self, opp } = setup(makeDummy({ maxHp: 27 }));
    const initial = getFighterStatusItems(self, opp);
    expect(initial.find((i) => i.key === 'yuzuha:huajin')?.label).toContain('就绪');
    expect(initial.find((i) => i.key === 'yuzuha:queen_atk')?.label).toBe('地下格斗女王 (+10 ATK)');

    self.flags.yuzuhaHuajinUsedThisTurn = true;
    expect(getFighterStatusItems(self, opp).find((i) => i.key === 'yuzuha:huajin')?.label).toContain(
      '本回合已用',
    );

    self.brokenLimbs.push('right_leg');
    expect(getFighterStatusItems(self, opp).find((i) => i.key === 'yuzuha:huajin')?.label).toContain(
      '已失效',
    );
  });

  test('对阵原著 32 强与镜像战可稳定完赛且同种子确定性一致', () => {
    for (const id of [...CANONICAL_KAT_32_IDS, 'yuzuha']) {
      const opp = FIGHTER_MAP[id];
      const e1 = new BattleEngine(yuzuhaFighter, opp, `yuzuha-vs-${id}`);
      const r1 = e1.runFullBattle(60);
      const e2 = new BattleEngine(yuzuhaFighter, opp, `yuzuha-vs-${id}`);
      const r2 = e2.runFullBattle(60);

      expect(r1.winner).toBe(r2.winner);
      expect(r1.turn).toBe(r2.turn);
      expect(r1.events.length).toBe(r2.events.length);
      expect(Number.isNaN(r1.fighters.A.hp)).toBe(false);
      expect(Number.isNaN(r1.fighters.B.hp)).toBe(false);
    }
  });
});
