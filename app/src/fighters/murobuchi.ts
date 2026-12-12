import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createSelfTaughtGrapple(): GrappleSpec {
  return {
    id: 'murobuchi_self_taught_grapple',
    name: '自学组技',
    flavor: '什么都会一点才算得上是冠军',
    duration: 3,
    escapeThreshold: 40,
    atkPenaltyPerTurn: 2,
    onFinish: (ctx: CombatContext, _controller: FighterState, victim: FighterState) => {
      ctx.applyLimbBreak(victim);
    },
  };
}

function createArmbarGrapple(): GrappleSpec {
  return {
    id: 'murobuchi_armbar',
    name: '腕挫十字固',
    flavor: '简单易用',
    duration: 3,
    escapeThreshold: 45,
    atkPenaltyPerTurn: 3,
    onFinish: (ctx: CombatContext, _controller: FighterState, victim: FighterState) => {
      ctx.applyLimbBreak(victim, 'right_arm');
    },
  };
}

export const murobuchiFighter: FighterDefinition = {
  id: 'murobuchi',
  name: '室渊 刚三',
  title: '无法测定',
  style: 'hybrid',
  baseAtk: 245,
  maxHp: 20,
  basePerception: 0,
  baseGrapple: 30,
  passives: [
    {
      name: '无法测定',
      flavor: '不会被常理束缚的男人',
      description: [
        '自身受到伤害时，伤害判定出目 -1（在伤害表中上移 1 格，最低为 1）。',
        '自身造成伤害时，伤害判定出目 +1（在伤害表中下移 1 格，最高为 9）。',
        '均不影响出目 10 的大成功/大失败。',
      ].join('\n'),
    },
    {
      name: '超级·奥林匹克精神',
      flavor: '越战越勇',
      description: [
        '自身受到对手伤害后，记录本次实际受伤数值，并在下一次造成伤害时附加该数值。',
        '自身造成的大伤害视为释放组技【自学组技】。',
        '自身造成特大伤害后，自身下一次眩晕判定自动失败。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createSelfTaughtGrapple(),
  customGrapples: {
    murobuchi_self_taught_grapple: () => createSelfTaughtGrapple(),
  },
  skills: [
    {
      id: 'murobuchi_armbar',
      name: '腕挫十字固',
      flavor: '简单易用',
      category: 'grapple',
      ct: 1,
      oncePerMatch: true,
      priority: 2,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，> 30 则释放失败。',
        '成功时进入持续 3 回合的组技（对手挣脱要求 > 45），每回合使对手基础 ATK -3，完整终结时造成右臂肢体破坏。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'murobuchi_armbar', name: '腕挫十字固', category: 'grapple' },
          30,
          '>',
        );
        if (perceived) return;
        ctx.startGrapple(self, opponent, createArmbarGrapple());
      },
    },
    {
      id: 'murobuchi_flying_knee',
      name: '世界上最快的飞膝踢击',
      flavor: '速度就是力量',
      category: 'strike',
      ct: 4,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，> 80 则释放失败。',
        '造成 2d4 点打击技能伤害，并使本回合获得 +80 额外 ATK。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'murobuchi_flying_knee', name: '世界上最快的飞膝踢击', category: 'strike' },
          80,
          '>',
        );
        if (perceived) return;
        const roll = ctx.rng.rollDice(2, 4);
        ctx.log('skill', `【世界上最快的飞膝踢击】命中！伤害【2d4(${roll.rolls.join('+')})=${roll.total}】，额外 ATK +80`);
        ctx.addTurnBonusAtk(self, 80, '世界上最快的飞膝踢击');
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: roll.total,
          source: 'strike_skill',
          label: '世界上最快的飞膝踢击',
        });
      },
    },
    {
      id: 'murobuchi_self_taught_grapple',
      name: '自学组技',
      flavor: '什么都会一点才算得上是冠军',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 大伤害触发',
      description: [
        '持续 3 回合（对手察觉判定 > 40 可挣脱）：每回合使对手基础 ATK -2。',
        '完整终结时使对手陷入肢体破坏。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((slot) =>
        slot.kind === 'large'
          ? {
              ...slot,
              kind: 'custom_grapple',
              label: '自学组技',
              customId: 'murobuchi_self_taught_grapple',
              modifiedBy: '超级·奥林匹克精神',
            }
          : slot,
      );
    },
    onModifyDamageRoll: (_ctx, _self, _opp, roll, role) => {
      if (roll === 10) return 10;
      if (role === 'defender') {
        return Math.max(1, roll - 1);
      }
      return Math.min(9, roll + 1);
    },
    onBeforeDamageApply: (ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker' && (self.counters.storedDamage ?? 0) > 0) {
        const stored = self.counters.storedDamage;
        modCtx.addBonus(stored, '超级·奥林匹克精神');
        self.counters.storedDamage = 0;
        ctx.log('info', `【超级·奥林匹克精神】爆发，追加上次所受伤害 +${stored}！`);
      }
    },
    onAfterDamageApply: (_ctx, self, _opp, finalDamage, request, role) => {
      if (role === 'defender' && request.source !== 'self' && finalDamage > 0) {
        self.counters.storedDamage = finalDamage;
      }
    },
    onDamageTierResolved: (ctx, self, _opp, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'xlarge') {
        self.flags.autoFailNextStun = true;
        ctx.log('status', `【超级·奥林匹克精神】副作用：${self.def.name} 下一次眩晕判定将自动失败！`);
      }
    },
  },
};
