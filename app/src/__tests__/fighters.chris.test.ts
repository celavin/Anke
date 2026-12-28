import { describe, expect, it, vi } from 'vitest';
import { BattleEngine } from '../engine';
import { chrisFighter } from '../fighters';

function setup() {
  const dummy = { ...chrisFighter, id: 'dummy', name: '测试对手', maxHp: 40, hooks: {}, skills: [] };
  const engine = new BattleEngine(chrisFighter, dummy, 777);
  const ctx = engine.getContext();
  const { A: a, B: b } = engine.state.fighters;
  const skill = (name: string) => chrisFighter.skills.find(s => s.name === name)!.execute(ctx, a, b);
  const clash = (mine: number, target: number) => {
    a.nextClashRoll = mine;
    b.nextClashRoll = target;
    const result = ctx.runAtkClash()!;
    ctx.resolveStrikeAttack(result.winner, result.loser);
    return result.winner.side;
  };
  return { engine, ctx, a, b, skill, clash };
}

describe('表克里斯', () => {
  it('骰点穿过残影时胜方打两次，端点相等时只打一次', () => {
    const { a, ctx, clash } = setup();
    vi.spyOn(ctx.rng, 'd').mockReturnValue(3);
    a.counters.shadow = 20;
    clash(90, 60);
    expect(a.stats.normalAttacks).toBe(2);
    expect(a.counters.shadow).toBe(90);
    clash(98, 90);
    expect(a.stats.normalAttacks).toBe(3);
  });

  it('原始骰点不受保底修正影响，败方反踢保留败绩，下回合换骰', () => {
    const { engine, a, b, ctx } = setup();
    a.counters.shadow = 100;
    a.nextClashRoll = 10;
    b.nextClashRoll = 80;
    b.turnClashRollFloor = 110;
    const r = ctx.runAtkClash()!;
    ctx.resolveStrikeAttack(r.winner, r.loser);
    expect(a.stats.clashWins).toBe(0);
    expect(a.hp).toBe(17);
    expect(b.hp).toBe(34);
    engine.stepTurn();
    expect(a.turnClashDice?.sides).toBe(120);
  });

  it('双残影额外反踢，眩晕清空两道残影', () => {
    const { a, b, skill, clash, ctx } = setup();
    skill('月亮的空气');
    a.counters.shadow = 95;
    a.counters.secondShadow = 100;
    clash(10, 50);
    expect(b.hp).toBe(34);
    ctx.applyStun(a, 'skill');
    expect([a.counters.shadow, a.counters.secondShadow]).toEqual([undefined, undefined]);
  });

  it.each([
    [85, 23, 91, 12, true], [35, 72, 88, 4, false], [12, 36, 49, 0, false],
  ] as const)('连续滑触轨迹 10 → %i → %i → %i', (x,y,z,damage,stun) => {
    const { ctx, a, b, skill } = setup();
    a.counters.shadow = 10;
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
    vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(x).mockReturnValueOnce(y).mockReturnValueOnce(z).mockReturnValueOnce(50);
    skill('连续滑触');
    expect(b.hp).toBe(40 - damage);
    expect(b.stunned).toBe(stun);
    expect(a.counters.shadow).toBe(z);
  });

  it('连胜后交换记录，下一回合只交换基础 ATK', () => {
    const { engine, a, b, ctx } = setup();
    vi.spyOn(ctx.rng, 'd').mockReturnValue(3);
    b.baseAtk = 290;
    a.flags.reactiveSkillsOnly = true;
    for (let i = 0; i < 2; i++) {
      a.nextClashRoll = 90;
      b.nextClashRoll = 20;
      engine.stepTurn();
    }
    expect(a.counters.shadow).toBe(20);
    a.nextClashRoll = 40;
    b.nextClashRoll = 50;
    engine.stepTurn();
    expect(a.stats.clashWins).toBe(3);
    expect([a.baseAtk, b.baseAtk]).toEqual([250, 290]);
  });

  it('舞步锁定目标，未穿梭承受双倍，穿梭追加真伤', () => {
    const { ctx, a, b, clash, skill } = setup();
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
    vi.spyOn(ctx.rng, 'd').mockReturnValue(3);
    skill('扭曲的舞步');
    a.counters.shadow = 10;
    clash(20, 60);
    expect(a.hp).toBe(15);
    clash(90, 99);
    expect(a.counters.targetRoll).toBe(60);
    expect(b.hp).toBe(30);
  });

  it('残血追击全中后仅下一次普通打击必中，回避格转为小伤害后升档', () => {
    const { ctx, a, b, clash } = setup();
    b.hp = 10;
    a.counters.shadow = 90;
    clash(10, 60);
    expect(b.hp).toBe(4);
    expect(a.flags.chrisUnavoidable).toBe(true);
    vi.spyOn(ctx.rng, 'd').mockReturnValue(1);
    ctx.resolveStrikeAttack(a, b);
    expect(b.hp).toBe(0);
    expect(a.flags.chrisUnavoidable).toBe(false);
  });
});
