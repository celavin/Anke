import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { CANONICAL_KAT_32_IDS } from '../engine/tournament';
import { FIGHTER_MAP, retsuFighter, musashiFighter } from '../fighters';
import type { FighterDefinition, DamageRequest } from '../engine/types';

const dummy: FighterDefinition = {
  id: 'test',
  name: '陪练',
  baseAtk: 240,
  basePerception: 0,
  baseGrapple: 0,
  maxHp: 100,
  style: 'strike',
  passives: [],
  skills: [],
};
function setup(def: FighterDefinition, foe = dummy) {
  const e = new BattleEngine(def, foe, 42);
  const c = e.getContext();
  const { A: s, B: o } = e.state.fighters;
  const damage = (req: Partial<DamageRequest> = {}) =>
    c.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      label: '测试',
      source: 'normal_strike',
      amount: 5,
      ...req,
    });
  return { e, c, s, o, damage };
}

test('烈海王按次学习，多段命中从下一次施放起才减伤', () => {
  const results: number[] = [];
  const { e, s } = setup(retsuFighter, {
    ...dummy,
    baseAtk: 0,
    skills: [
      {
        id: 'multi',
        name: '连击',
        ct: 1,
        category: 'strike',
        description: '',
        execute(c) {
          for (let i = 0; i < 2; i++)
            results.push(
              c.dealDamage({
                attackerId: 'B',
                defenderId: 'A',
                amount: 4,
                source: 'strike_skill',
                label: '连击' + i,
              }),
            );
        },
      },
    ],
  });
  e.stepTurn();
  e.stepTurn();
  expect(results).toEqual([4, 4, 1, 1]);
  expect(s.baseAtk).toBe(270);
});
test('烈海王最多学习五种技能，察觉成功会缩短冷却', () => {
  const { s, c, o } = setup(retsuFighter);
  for (let i = 0; i < 7; i++)
    s.def.hooks!.onOpponentSkillCast!(c, s, o, { ...s.def.skills[0], id: String(i) });
  expect(s.baseAtk).toBe(290);
  s.skillCooldowns.retsu_lotus = 2;
  expect(c.checkSkillPerception(o, s, { id: 'probe', name: '测试', category: 'strike' }, 1, '>=')).toBe(
    true,
  );
  expect(s.skillCooldowns.retsu_lotus).toBe(1);
});
test.each([
  [20, 5],
  [21, 2],
  [70, 2],
  [71, 1],
  [90, 1],
  [91, 0],
])('消力边界 %i', (roll, expected) => {
  const { c, damage, s } = setup(retsuFighter);
  expect(damage({ tier: 'large' })).toBe(7);
  vi.spyOn(c.rng, 'd').mockReturnValueOnce(roll);
  expect(damage()).toBe(expected);
  expect(s.stats.counterAttacks).toBe(roll > 90 ? 1 : 0);
  expect(damage({ isTrueDamage: true })).toBe(5);
});
test('白林寺海王只在挣脱时获得加成并反击', () => {
  const { e, c, s, o } = setup(retsuFighter);
  c.startGrapple(o, s, { id: 'test', name: '测试', duration: 3, escapeThreshold: 49, damagePerTurn: 1 });
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  e.stepTurn();
  expect(s.stats.grappleEscapes).toBe(1);
  expect(s.stats.counterAttacks).toBe(1);
});
test('烈海王被眩晕时仍可发动一次解控，重置其他技能', () => {
  const { e, s } = setup(retsuFighter);
  s.stunned = true;
  s.flags.autoFailNextStun = true;
  s.bleedTurns = 3;
  s.skillCooldowns.retsu_victory = 0;
  s.skillCooldowns.retsu_lotus = 5;
  e.stepTurn();
  expect(s.stunned).toBe(false);
  expect(s.bleedTurns).toBe(0);
  expect(s.skillUseCounts.retsu_victory).toBe(1);
  expect(s.skillUseCounts.retsu_lotus).toBe(1);
});
test('幻象第三层清空并眩晕，自动胜利同样解除一层', () => {
  const { c, s, o } = setup(musashiFighter);
  o.counters.musashiIllusion = 2;
  expect(c.getStat(o, 'atk')).toBe(220);
  expect(c.getStat(o, 'perception')).toBe(-10);
  o.flags.autoWinClashThisTurn = true;
  c.runAtkClash();
  expect(o.counters.musashiIllusion).toBe(1);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  for (let i = 0; i < 2; i++) s.def.skills.find((x) => x.id === 'musashi_illusion')!.execute(c, s, o);
  expect(o.stunned).toBe(true);
  expect(o.counters.musashiIllusion).toBe(0);
});
test('兵法家看原始骰点，见切失败重投取高，首次落败加成封顶', () => {
  const { c, s, o } = setup(musashiFighter);
  o.counters.musashiIllusion = 0;
  o.baseAtk = 400;
  s.def.skills[0].execute(c, s, o);
  const dice = vi
    .spyOn(c.rng, 'd')
    .mockReturnValueOnce(12)
    .mockReturnValueOnce(90)
    .mockReturnValueOnce(33)
    .mockReturnValueOnce(23);
  c.runAtkClash();
  expect(s.stats.clashRerolls).toBe(2);
  expect(s.nextTurnAtkMod).toBe(50);
  s.flags.read = false;
  o.turnClashRollFloor = 95;
  dice.mockReturnValue(1);
  c.runAtkClash();
  expect(s.stats.clashRerolls).toBe(2);
  expect(s.nextTurnAtkMod).toBe(50);
});
test('认真及解除轻敌仅触发一次，认真后回避格按小伤害结算', () => {
  const { s, c, o, damage, e } = setup(musashiFighter);
  e.state.turn = 1;
  s.def.hooks!.onTurnStart!(c, s, o);
  expect(c.getStat(s, 'atk')).toBe(265);
  damage({ amount: 17, tier: 'large' });
  damage({ amount: 1, tier: 'xlarge' });
  expect(c.getStat(s, 'atk')).toBe(320);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  c.resolveStrikeAttack(o, s);
  expect(s.hp).toBe(8);
});
test('空保留正加成、穿甲、强制命中且不污染下一回合', () => {
  const { c, s, o } = setup(musashiFighter);
  c.addTurnBonusAtk(s, 10, '增益');
  c.addTurnBonusAtk(s, -30, '减益');
  s.def.skills.find((x) => x.id === 'musashi_void')!.execute(c, s, o);
  expect(s.turnBonusAtk).toBe(10);
  expect(c.runAtkClash()?.winner).toBe(s);
  o.armor = 9;
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  c.resolveStrikeAttack(s, o);
  expect(o.hp).toBe(95);
  expect(o.armor).toBe(9);
  s.def.hooks!.onTurnEnd!(c, s, o);
  c.resolveStrikeAttack(s, o);
  expect(o.stats.dodges).toBe(1);
});

test('空不会消耗肯和隆的回避反击次数', () => {
  for (const foe of [FIGHTER_MAP.ken, FIGHTER_MAP.ryu]) {
    const { c, s, o } = setup(musashiFighter, foe);
    s.def.skills.find((x) => x.id === 'musashi_void')!.execute(c, s, o);
    vi.spyOn(c.rng, 'd').mockReturnValue(1);
    expect(
      c.dealDamage({
        attackerId: 'A',
        defenderId: 'B',
        amount: 10,
        tier: 'large',
        source: 'normal_strike',
        label: '测试',
      }),
    ).toBe(14);
    expect(o.flags.saved || o.flags.ryuStanceUsed).toBeFalsy();
  }
});

test('打羽重掷反超才提供下回合加成', () => {
  const { c, s, o } = setup(retsuFighter);
  s.def.skills.find((x) => x.id === 'retsu_feather')!.execute(c, s, o);
  vi.spyOn(c.rng, 'd').mockReturnValueOnce(1).mockReturnValueOnce(80).mockReturnValueOnce(90);
  expect(c.runAtkClash()?.winner).toBe(s);
  expect(s.nextTurnAtkMod).toBe(15);
});

test('初见与已见察觉加成只在对应判定生效', () => {
  for (const def of [retsuFighter, musashiFighter]) {
    const { c, s, o } = setup(def);
    const rolls = vi.spyOn(c.rng, 'rollPerception');
    const skill = { id: 'probe', name: '测试', category: 'strike' as const };
    c.checkSkillPerception(o, s, skill, 101, '>=');
    c.checkSkillPerception(o, s, skill, 101, '>=');
    expect(rolls.mock.calls.map(([base]) => base)).toEqual(def === retsuFighter ? [30, 50] : [50, 35]);
  }
});

test('未叠满过幻象时，二天一流按当前层数判定第二段穿甲', () => {
  for (const layers of [0, 1]) {
    const { c, s, o } = setup(musashiFighter);
    o.counters.musashiIllusion = layers;
    o.armor = 12;
    vi.spyOn(c.rng, 'd').mockReturnValue(1);
    s.def.skills.find((x) => x.id === 'musashi_niten')!.execute(c, s, o);
    expect(o.hp).toBe(layers ? 95 : 100);
    expect(o.armor).toBe(layers ? 7 : 2);
  }
});

test('烈学习黑木的被动招式，同招不重复，连环拳在三种后增加一段', () => {
  const { c, s, o } = setup(retsuFighter, FIGHTER_MAP.kuroki);
  const chain = s.def.skills.find((x) => x.id === 'retsu_chain')!;
  const hit = vi.spyOn(c, 'dealDamage').mockReturnValue(3);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  const hooks = o.def.hooks!;
  hooks.onPredictClash!(c, o, s, 1, 2);
  hooks.onBeforeSkillCast!(c, s, o, chain);
  hooks.onBeforeSkillCast!(c, s, o, chain);
  expect(s.baseAtk).toBe(275);
  chain.execute(c, s, o);
  expect(hit).toHaveBeenCalledTimes(2);
  hooks.onDodge!(c, o, s, 'defender');
  expect(s.baseAtk).toBe(280);
  hit.mockClear();
  chain.execute(c, s, o);
  expect(hit).toHaveBeenCalledTimes(3);
  expect(hit.mock.calls.map(([req]) => req.isTrueDamage)).toEqual([false, false, true]);
});

test('连环拳前两段完全被护甲抵消时仍能打出第三段', () => {
  const { c, s, o } = setup(retsuFighter);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  o.armor = 10;
  s.counters.learned = 3;
  s.def.skills.find((x) => x.id === 'retsu_chain')!.execute(c, s, o);
  expect(o.armor).toBe(4);
  expect(o.hp).toBe(97);
});

test('黑木首次拆招失败后，同一次普通察觉不获得已见加成', () => {
  const bases: number[] = [];
  const { c, e } = setup(
    {
      ...dummy,
      basePerception: 80,
      skills: [
        {
          id: 'probe',
          name: '探招',
          description: '',
          category: 'strike',
          ct: 1,
          execute(ctx, self, defender) {
            ctx.checkSkillPerception(self, defender, self.def.skills[0], 99, '>=');
          },
        },
      ],
    },
    FIGHTER_MAP.kuroki,
  );
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  const original = c.rng.rollPerception.bind(c.rng);
  vi.spyOn(c.rng, 'rollPerception').mockImplementation((base) => {
    bases.push(base);
    return original(base);
  });
  e.stepTurn();
  expect(bases.slice(0, 2)).toEqual([30, 30]);
  bases.length = 0;
  e.stepTurn();
  expect(bases.slice(0, 2)).toEqual([50, 50]);
});

test.each(['kanoh', 'kanoh_wu', 'kanoh_martial'])('%s 不永久封印不可封锁技', (id) => {
  for (const target of [retsuFighter, musashiFighter]) {
    const { c, s, o } = setup(FIGHTER_MAP[id], target);
    o.sealedSkillIds = target.skills.filter((x) => !x.passiveOnly && !x.unblockable).map((x) => x.id);
    const before = [...o.sealedSkillIds];
    s.def.skills.find((x) => x.id.endsWith('_tailor_made'))!.execute(c, s, o);
    expect(o.sealedSkillIds).toEqual(before);
  }
});

test('拼点差值 30 起仅强化一次普通打击，保留护甲', () => {
  for (const gap of [29, 30]) {
    const { c, s, o } = setup(musashiFighter);
    o.armor = 10;
    s.def.hooks!.onClashResolved!(c, s, o, {
      won: true,
      selfTotal: 300 + gap,
      oppTotal: 300,
      overflow: gap,
      viaPredict: false,
    });
    const strike = () =>
      c.dealDamage({
        attackerId: s.side,
        defenderId: o.side,
        amount: 2,
        source: 'normal_strike',
        label: '普通打击',
      });
    expect(strike()).toBe(gap === 30 ? 4 : 0);
    expect(strike()).toBe(0);
    expect(o.armor).toBe(gap === 30 ? 8 : 6);
  }
});

test('幻象满层保留一次穿甲，二天一流被识破时不消耗', () => {
  const { c, s, o } = setup(musashiFighter);
  o.counters.musashiIllusion = 2;
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  s.def.skills.find((x) => x.id === 'musashi_illusion')!.execute(c, s, o);
  o.stunned = false;
  o.armor = 30;
  const cast = () => s.def.skills.find((x) => x.id === 'musashi_niten')!.execute(c, s, o);
  vi.spyOn(c, 'checkSkillPerception').mockReturnValueOnce(true);
  cast();
  expect(s.flags.illusionReady).toBe(true);
  cast();
  cast();
  expect(o.hp).toBe(95);
  expect(o.armor).toBe(15);
});

test.runIf(import.meta.env.VITE_BAKI_BENCH === '1')(
  '原著32强与联动对位',
  () => {
    const pool = CANONICAL_KAT_32_IDS.map((id) => FIGHTER_MAP[id]);
    for (const a of [retsuFighter, musashiFighter]) {
      let total = 0;
      for (const b of [...pool, FIGHTER_MAP.ryu, ...(a === retsuFighter ? [musashiFighter] : [])]) {
        let wins = 0,
          draws = 0;
        for (let i = 0; i < 2000; i++) {
          const swap = i % 2 === 1;
          const result = new BattleEngine(swap ? b : a, swap ? a : b, 24654 + i).runFullBattle(60);
          if (result.winner === (swap ? 'B' : 'A')) wins++;
          else if (result.winner === 'draw') draws++;
          else if (!result.winner) throw Error('未结算');
        }
        if (pool.includes(b)) total += wins;
        console.log(a.id, b.id, wins, draws);
      }
      console.log(a.id, '合计', total);
    }
  },
  300000,
);

test('勇次郎按实际损血发动鬼背，解除余裕、刷新冷却且不锁血', () => {
  const { c, s, damage } = setup(FIGHTER_MAP.yujiro);
  expect(c.getStat(s, 'atk')).toBe(260);
  expect(c.getStat(s, 'perception')).toBe(20);
  expect(c.applyStun(s, 'skill')).toBe(false);
  damage({ amount: 2 });
  expect(s.hp).toBe(34);
  damage({ amount: 7 });
  expect(s.flags.demonBack).toBeFalsy();
  damage({ amount: 8 });
  expect(c.getStat(s, 'atk')).toBe(330);
  expect(c.getStat(s, 'perception')).toBe(40);
  expect(s.skillCooldowns.yujiro_dress).toBe(0);
  damage({ amount: 6, isTrueDamage: true });
  expect(s.baseAtk).toBe(330);
  const lethal = setup(FIGHTER_MAP.yujiro);
  lethal.damage({ amount: 40, tier: 'xlarge' });
  expect(lethal.s.flags.demonBack).toBeFalsy();
});

test('武之极致初见不投骰，重见加察觉且同招只模仿一次', () => {
  const { c, s, o } = setup(FIGHTER_MAP.yujiro, { ...dummy, skills: retsuFighter.skills });
  const skill = o.def.skills[0];
  const roll = vi.spyOn(c.rng, 'rollPerception');
  vi.spyOn(c.rng, 'd').mockReturnValue(20);
  const check = () => c.checkSkillPerception(o, s, skill, 75, '>=');
  expect(check()).toBe(false);
  expect(roll).not.toHaveBeenCalled();
  expect(check()).toBe(true);
  expect(roll).toHaveBeenCalledWith(60);
  expect(check()).toBe(true);
  expect(o.hp).toBe(95);
  expect(o.stunned).toBe(true);
});

test.each([false, true])('握力压制两回合后断臂，鬼背=%s', (back) => {
  const { c, s, o, e, damage } = setup(FIGHTER_MAP.yujiro);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  if (back) damage({ tier: 'large' });
  s.def.skills.find((x) => x.id === 'yujiro_grip')!.execute(c, s, o);
  expect(c.state.activeGrapple?.spec.id).toBe('yujiro_grip');
  e.stepTurn();
  expect(o.hp).toBe(97);
  expect(o.baseAtk).toBe(235);
  expect(o.brokenLimbs).toHaveLength(0);
  e.stepTurn();
  expect(c.state.activeGrapple).toBeNull();
  expect(o.brokenLimbs).toEqual(back ? ['left_arm', 'right_arm'] : ['left_arm']);
});

test('入场反制用蛮力绞杀，挣脱则双掷取高并反击', () => {
  const { c, s, o } = setup(FIGHTER_MAP.yujiro);
  const dice = vi.spyOn(c.rng, 'd').mockReturnValue(1);
  const spec = { id: 'hold', name: '压制', duration: 2, escapeThreshold: 70 };
  c.startGrapple(o, s, spec);
  expect(c.state.activeGrapple?.spec.id).toBe('yujiro_choke');
  const duel = setup(FIGHTER_MAP.yujiro);
  dice.mockRestore();
  vi.spyOn(duel.c.rng, 'd').mockReturnValueOnce(1).mockReturnValueOnce(70);
  duel.c.startGrapple(duel.o, duel.s, spec, {
    skipEntryClash: true,
    resolveFirstTickImmediately: true,
  });
  expect(duel.c.state.activeGrapple).toBeNull();
  expect(duel.o.hp).toBe(90);
});

test('纯粹的暴力仅放大普攻，拼点落败后解除十点余裕惩罚', () => {
  const { c, s, o, damage } = setup(FIGHTER_MAP.yujiro, { ...dummy, baseAtk: 400 });
  s.def.skills.find(x => x.id === 'yujiro_power')!.execute(c, s, o);
  expect(c.getStat(s, 'perception')).toBe(0);
  expect(c.getStat(s, 'atk')).toBe(310);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  c.runAtkClash();
  expect(c.getStat(s, 'atk')).toBe(320);
  damage({ amount: 3 });
  expect(s.hp).toBe(31);
  damage({ amount: 3, source: 'strike_skill' });
  expect(s.hp).toBe(30);
  damage({ attackerId: 'A', defenderId: 'B', amount: 3 });
  expect(o.hp).toBe(90);
});

test('Dress 解锁后连投并重伤，替代本回合普攻', () => {
  const { c, s, o, damage } = setup(FIGHTER_MAP.yujiro);
  const dress = s.def.skills.find(x => x.id === 'yujiro_dress')!;
  expect(dress.canUse!(c, s, o)).toBe(false);
  damage({ tier: 'large' });
  expect(dress.canUse!(c, s, o)).toBe(true);
  vi.spyOn(c.rng, 'd').mockReturnValue(1);
  dress.execute(c, s, o);
  expect(o.hp).toBe(94);
  expect(o.severeInjuryCount).toBe(1);
  c.resolveStrikeAttack(s, o);
  expect(s.stats.normalAttacks).toBe(0);
});
