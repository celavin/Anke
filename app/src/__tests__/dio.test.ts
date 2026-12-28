import { describe, expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import type { FighterDefinition } from '../engine/types';
import { dioFighter, jotaroFighter } from '../fighters';
import { yumigahamaFighter } from '../fighters/yumigahama';

const dummy: FighterDefinition = {
  id: 'test', name: '陪练', style: 'strike', baseAtk: 280, maxHp: 100,
  basePerception: 0, baseGrapple: 0, passives: [], skills: [],
};

function setup(foe = dummy) {
  const ctx = new BattleEngine(dioFighter, foe, 77).getContext();
  ctx.state.turn = 1;
  const { A: s, B: o } = ctx.state.fighters;
  const hooks = dioFighter.hooks!;
  const dice = vi.spyOn(ctx.rng, 'd');
  const rolls = (...values: number[]) => values.forEach(n => dice.mockReturnValueOnce(n));
  const cast = (id: string) => dioFighter.skills.find(k => k.id === 'dio_' + id)!.execute(ctx, s, o);
  const strike = () => ctx.dealDamage({ attackerId: 'B', defenderId: 'A', source: 'strike_skill', amount: 1, label: '进攻' });
  return { ctx, s, o, hooks, dice, rolls, cast, strike };
}

describe('世界', () => {
  test('肢破附伤不触发时停，破魔流拳法直击前可时停击倒对手', () => {
    const { ctx, s, o, rolls } = setup(yumigahamaFighter);
    rolls(9);
    ctx.applyLimbBreak(s, 'left_arm');
    expect(s.counters.worldUses).toBe(0);
    const hp = s.hp;
    o.hp = 1;
    rolls(7, 1, 1, 10);
    o.def.hooks!.onTurnStart!(ctx, o, s);
    expect(s.counters.worldUses).toBe(1);
    expect(o.hp).toBeLessThanOrEqual(0);
    expect(s.hp).toBe(hp);
  });

  test('抢先一步被回避时，反将一军和接续时停的特大伤害不算抢先命中', () => {
    const { ctx, s, o, rolls } = setup(jotaroFighter);
    const skill = s.def.skills.find(k => k.id === 'dio_freeze')!;
    o.def.hooks!.onOpponentSkillResolved!(ctx, o, s, skill);
    rolls(1, 1, 1, 1, 1, 1, 1, 1, 1, 10, 2, 2, 2, 2, 1);
    const allowed = o.def.hooks!.onBeforeSkillCast!(ctx, s, o, skill);
    expect(s.hp).toBe(22);
    expect(s.stats.dodges).toBe(1);
    expect(allowed).toBe(true);
  });

  test('首次攻击前时停，压路机剩余秒数不含当前秒，四回合后重新发动', () => {
    const { ctx, s, o, hooks, rolls, strike } = setup();
    rolls(1, 1, 10, 1, 1, 10);
    strike();
    strike();
    expect(s.hp).toBe(28);
    expect(o.hp).toBe(87);
    for (let turn = 2; turn <= 5; turn++) {
      ctx.state.turn = turn;
      hooks.onTurnStart!(ctx, s, o);
      expect(s.counters.worldUses).toBe(turn === 5 ? 2 : 1);
    }
    expect(o.hp).toBe(74);
  });

  test('首个受击表判定前击倒攻击者，原攻击不再结算', () => {
    const { ctx, s, o, rolls } = setup();
    o.hp = 1;
    rolls(1, 1, 10);
    ctx.resolveStrikeAttack(o, s);
    expect(ctx.state.finished).toBe(true);
    expect(s.hp).toBe(30);
  });

  test('假迹象误判为静止，强制重拳；真实迹象识破时保留此前攻击', () => {
    const { rolls, cast, o } = setup();
    rolls(10, 10, 1, 1, 7, 1, 1, 1, 1, 75);
    cast('world');
    expect(o.hp).toBe(91);
  });

  test('再确认一次提前发现第五秒，避免反击', () => {
    const { rolls, cast, o, s, dice } = setup();
    rolls(10, 1, 5, 1, 1, 1, 1, 1, 2);
    cast('world');
    expect(o.hp).toBe(96);
    expect(s.stunned).toBe(false);
    expect(dice).toHaveBeenCalledTimes(9);
  });

  test('反将一军取消近身攻击，飞刀翻倍后保留并施加流血', () => {
    const { rolls, cast, s, o } = setup();
    rolls(10, 1, 5, 1, 3, 4, 1, 9, 1, 1, 1, 1);
    cast('world');
    expect(o.hp).toBe(93);
    expect(o.bleedTurns).toBe(3);
    expect(s.hp).toBe(26);
    expect(s.stunned).toBe(true);
  });

  test('承太郎第五秒接续时停，第二次提前到第四秒，冷却中不能重复接续', () => {
    const { rolls, cast, s, o } = setup(jotaroFighter);
    rolls(1, 5, 1, 1, 1, 1, 1, 1, 1, 10, 2, 2, 2, 2);
    cast('world');
    expect(s.hp).toBe(22);
    expect(o.hp).toBe(24);
    expect(o.counters.timeStopRest).toBe(2);
    rolls(1, 1, 1, 1, 1, 1, 1);
    cast('world');
    expect(s.hp).toBe(18);
  });

  test('第 5 秒恢复行动，中档察觉强制投刀，下一秒压路机进入对拼', () => {
    const { s, o, rolls, cast } = setup();
    s.counters.worldSeconds = 6;
    rolls(10, 1, 1, 1, 1, 1, 1, 1, 1, 30, 1, 10,
      90, 1, 1, 1, 1, 25, 25, 25, 25, 25, 1);
    cast('world');
    expect(o.hp).toBe(90);
  });

  test('压路机失败与平局分别结算', () => {
    const { s, o, rolls, cast, ctx } = setup();
    s.counters.worldUses = 1;
    s.flags.mobileFoe = true;
    s.counters.remaining = 2;
    const broken = vi.spyOn(ctx, 'applyLimbBreak').mockImplementation(() => {});
    rolls(...Array(5).fill(1), ...Array(5).fill(2), 2, ...Array(10).fill(80));
    cast('roller');
    expect(s.hp).toBe(20);
    expect(broken).toHaveBeenCalledWith(s, 'right_leg');
    cast('roller');
    expect([s.hp, o.hp]).toEqual([12, 92]);
  });

  test('镜像接续只发动一次，不递归套用首次时停', () => {
    const { s, o, rolls, cast } = setup(dioFighter);
    rolls(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 10);
    cast('world');
    expect([s.counters.worldUses, o.counters.worldUses]).toEqual([1, 1]);
    expect(s.hp).toBe(13);
  });
});

test('吸血每回合一次，过量治疗不算融合，满血也延长时停', () => {
  const { ctx, s, o, rolls, cast } = setup();
  rolls(4, 4, 4, 2);
  cast('drain');
  cast('drain');
  expect(o.hp).toBe(96);
  expect(s.counters.worldSeconds).toBe(6);
  expect(s.counters.blood).toBe(0);
  s.hp = 10;
  for (let i = 0; i < 3; i++) {
    ctx.state.turn++;
    cast('drain');
  }
  expect(s.counters.blood).toBe(10);
  expect(s.baseAtk).toBe(300);
  expect(s.counters.worldSeconds).toBe(9);
});

test('只恢复肢破导致的 ATK 损失，面部破坏抑制三回合并触发 HIGH 弱点', () => {
  const { ctx, s, o, rolls, hooks } = setup();
  s.hp = 20;
  rolls(1, 1, 1, 3);
  ctx.applyLimbBreak(s, 'left_arm');
  s.baseAtk -= 6;
  ctx.heal(s, 5);
  expect(s.baseAtk).toBe(274);
  expect(s.brokenLimbs).toEqual([]);
  s.flags.high = true;
  ctx.applyLimbBreak(s, 'face');
  expect(s.hp).toBe(20);
  for (let i = 0; i < 3; i++) hooks.onTurnEnd!(ctx, s, o);
  expect(s.hp).toBe(20);
  hooks.onTurnEnd!(ctx, s, o);
  expect(s.hp).toBe(24);
});

test('近差落败连续两次回避，第三次承受特大伤害', () => {
  const { ctx, s, o, rolls } = setup();
  s.counters.worldUses = 1;
  for (let i = 0; i < 3; i++) {
    rolls(50, 70, 4);
    expect(ctx.runAtkClash()?.winner).toBe(o);
    ctx.resolveStrikeAttack(o, s);
    expect(s.hp).toBe(i === 2 ? 26 : 30);
  }
  expect(o.nextTurnAtkMod).toBe(-30);
});

test('冻结按主动技能次数结算，破坏对应手臂解除冻结', () => {
  const { ctx, s, o, rolls, cast } = setup({ ...dummy, skills: [{
    id: 'punch', name: '拳', category: 'strike', description: '', execute: () => {},
  }] });
  rolls(1, 1, 1);
  cast('freeze');
  ctx.runSkillPhaseFor(o, s, 'main');
  expect(o.hp).toBe(98);
  ctx.applyLimbBreak(o, 'left_arm');
  expect(o.hp).toBe(94);
  expect(s.counters.freezeUntil).toBeUndefined();
});

test('无駄按排序结果比较，五胜追加吸血；眼刺命中可破坏面部', () => {
  const { rolls, cast, o } = setup();
  rolls(2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 4, 1, 5, 1);
  cast('muda');
  expect(o.hp).toBe(86);
  cast('laser');
  expect(o.hp).toBe(81);
  expect(o.brokenLimbs).toContain('face');
});
