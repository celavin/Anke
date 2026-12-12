import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castRandomSawadaSkill(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  const count = self.counters.sawadaRandomCastsThisTurn ?? 0;
  if (count >= 1) return;
  self.counters.sawadaRandomCastsThisTurn = count + 1;

  const available = [1, 2, 3, 4].filter((idx) => {
    if (idx === 1) return (self.skillUseCounts.sawada_2g ?? 0) === 0;
    if (idx === 2) return (self.skillUseCounts.sawada_spin ?? 0) === 0;
    if (idx === 3) return (self.skillUseCounts.sawada_dark_bird ?? 0) === 0;
    return true;
  });
  const pick = available[ctx.rng.d(available.length) - 1];
  if (pick === 1) {
    self.skillUseCounts.sawada_2g = 1;
    ctx.log('skill', `【暗黑鸟/芭蕾舞者】连携飞舞 → 【2G飞踢！】`);
    ctx.addTurnBonusAtk(self, 30, '2G飞踢');
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 4,
      source: 'strike_skill',
      label: '2G飞踢',
    });
  } else if (pick === 2) {
    self.skillUseCounts.sawada_spin = 1;
    ctx.log('skill', `【暗黑鸟/芭蕾舞者】连携飞舞 → 【旋转加速飞踢！】`);
    const dmg = 1 + ctx.rng.d(2) + ctx.rng.d(2) + ctx.rng.d(2);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: dmg,
      source: 'strike_skill',
      label: `旋转加速飞踢(${dmg})`,
    });
    if (!ctx.state.finished) {
      ctx.applyStun(opponent, 'skill');
    }
  } else if (pick === 3) {
    self.skillUseCounts.sawada_dark_bird = 1;
    ctx.log('skill', `【暗黑鸟/芭蕾舞者】被动急袭 → 【暗黑·飞鸟展翅】！`);
    const d4 = ctx.rng.d(4);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 8 - d4,
      source: 'strike_skill',
      label: `暗黑·飞鸟展翅(8-1d4:${d4})`,
    });
  } else {
    ctx.log('skill', `【暗黑鸟/芭蕾舞者】连携飞舞 → 【致命加速回旋踢】`);
    if (ctx.checkSkillPerception(self, opponent, { id: 'sawada_fatal_kick', name: '致命加速回旋踢', category: 'strike' }, 70, '>=')) {
      return;
    }
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 2,
      source: 'strike_skill',
      label: '致命加速回旋踢·初段',
    });
    if (!ctx.state.finished) {
      const check2 = ctx.rollPerceptionFor(opponent, 'anti_skill');
      if (check2.total < 70) {
        const d6 = ctx.rng.d(6);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 1 + d6,
          source: 'strike_skill',
          label: `致命加速回旋踢·二段(1+1d6:${d6})`,
        });
      }
    }
  }
}

export const sawadaFighter: FighterDefinition = {
  id: 'sawada',
  name: '泽田 庆三郎',
  title: '暗黑鸟',
  style: 'strike',
  baseAtk: 245,
  maxHp: 18,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '暗黑鸟',
      flavor: '飞舞的辫子就像是鸟的翅膀',
      description: '自身造成的特大伤害替换为随机释放 1 个可用技能（每回合通过被动最多随机释放 1 次）。',
    },
    {
      name: '芭蕾舞者',
      flavor: '千万千万千万别和芭蕾舞者战斗',
      description: [
        '自身造成的打击系技能伤害 +1。',
        '自身回避对手攻击后，随机释放 1 个可用技能（每回合通过被动最多随机释放 1 次）。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'sawada_2g',
      name: '2G飞踢！',
      flavor: '兼具力量与美感',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 6,
      description: [
        '一场比赛只能使用一次。',
        '本回合获得 +30 额外 ATK，并造成 4 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 30, '2G飞踢');
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          label: '2G飞踢',
        });
      },
    },
    {
      id: 'sawada_spin',
      name: '旋转加速飞踢！',
      flavor: '陀螺王',
      category: 'strike',
      ct: 2,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '造成 1+3d2 点打击伤害并使对手陷入【眩晕】。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const r1 = ctx.rng.d(2);
        const r2 = ctx.rng.d(2);
        const r3 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 1 + r1 + r2 + r3,
          source: 'strike_skill',
          label: `旋转加速飞踢(1+3d2:${r1}+${r2}+${r3})`,
        });
        if (!ctx.state.finished) {
          ctx.applyStun(opponent, 'skill');
        }
      },
    },
    {
      id: 'sawada_dark_bird',
      name: '暗黑·飞鸟展翅',
      flavor: '自下而上，平地而起',
      category: 'strike',
      ct: 4,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '主动施放时进入反击姿态。下次因对手攻击损失 HP 时反击，流血不触发。',
        '被动随机发动时立即反击。',
        '反击造成 8-1d4 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.flags.sawadaCounterReady = true;
        ctx.log('skill', `${self.def.name} 蓄力【暗黑·飞鸟展翅】，待敌近身一击制敌！`);
      },
    },
    {
      id: 'sawada_fatal_kick',
      name: '致命加速回旋踢',
      flavor: '该给你上理科课了！',
      category: 'strike',
      ct: 5,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '造成 2 点打击伤害，随后对手再次进行 1d100 察觉判定，若 < 70 则追加造成 1+1d6 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'sawada_fatal_kick', name: '致命加速回旋踢', category: 'strike' }, 70, '>=')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          label: '致命加速回旋踢·初段',
        });
        if (!ctx.state.finished) {
          const check2 = ctx.rollPerceptionFor(opponent, 'anti_skill');
          ctx.log('skill', `${opponent.def.name} 二段察觉判定【${check2.total}】${check2.total >= 70 ? '≥70 成功躲开二段' : '<70 命中二段！'}`);
          if (check2.total < 70) {
            const d6 = ctx.rng.d(6);
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: 1 + d6,
              source: 'strike_skill',
              label: `致命加速回旋踢·二段(1+1d6:${d6})`,
            });
          }
        }
      },
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.counters.sawadaRandomCastsThisTurn = 0;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) =>
        s.kind === 'xlarge'
          ? {
              ...s,
              kind: 'custom_skill',
              label: '随机技能（暗黑鸟）',
              customId: 'sawada_random',
              modifiedBy: '暗黑鸟',
            }
          : s,
      );
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'sawada_random') {
        castRandomSawadaSkill(ctx, self, opponent);
      }
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role === 'defender') {
        castRandomSawadaSkill(ctx, self, opponent);
      }
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.source === 'strike_skill') {
        modCtx.addBonus(1, '芭蕾舞者');
      }
    },
    // 反击姿态要求实际扣血，护甲完全吸收、流血及自伤不触发。
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (
        role === 'defender' &&
        self.flags.sawadaCounterReady &&
        finalDamage > 0 &&
        request.source !== 'self' &&
        request.source !== 'bleed'
      ) {
        self.flags.sawadaCounterReady = false;
        const d4 = ctx.rng.d(4);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 8 - d4,
          source: 'strike_skill',
          label: `暗黑·飞鸟展翅(8-1d4:${d4})`,
        });
      }
    },
  },
};
