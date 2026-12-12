import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castExecutionCombo(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  ctx.addTurnBonusAtk(self, 20, '处刑连打');
  const isBleeding = opponent.bleedTurns > 0;
  const dmg = isBleeding ? 7 : ctx.rng.d(2) + 2 + ctx.rng.d(3);
  ctx.log(
    'skill',
    `【处刑连打】获得 +20 额外 ATK，${isBleeding ? '对手流血打满全额' : '随机连击'}造成 ${dmg} 点伤害！`,
  );
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: dmg,
    source: 'strike_skill',
    label: '处刑连打',
  });
}

export const akoyaFighter: FighterDefinition = {
  id: 'akoya',
  hasThrowResistance: true,
  name: '阿古谷 清秋',
  title: '处刑人',
  style: 'strike',
  baseAtk: 260,
  maxHp: 22,
  basePerception: 10,
  baseGrapple: 0,
  passives: [
    {
      name: '处刑人',
      flavor: '所有邪恶，都将受到残忍的折磨',
      description: [
        '自身造成中伤害时附加 1 回合流血。',
        '自身造成大伤害时进行 1d100 判定，> 30 则触发小型肢体破坏。',
        '自身 HP ≥ 8 时，受到的小伤害与技能伤害（打击技/投技）均 -1。',
        '第 8 回合开始时或自身 HP ≤ 8 时进入【杀戮模式】。',
        '进入时基础 ATK -15，自身造成的所有伤害 +2，并重置 1 次【Ripper】的使用次数与冷却。',
      ].join('\n'),
    },
    {
      name: '极限反应',
      flavor: '人体极限的反应速度',
      description: [
        '自身受到的 1 个小伤害格与 1 个特大伤害格均视为回避。',
        '回合 ATK 拼点低于对手时，可重掷一次 1d100 拼点骰。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'akoya_ripper',
      name: 'Ripper',
      flavor: '旋转切割的艺术',
      category: 'strike',
      ct: 2,
      oncePerMatch: true,
      priority: 3,
      description: [
        '一场限一次（进入【杀戮模式】时重置 1 次）。',
        '对手进行 1d100 察觉判定，> 75 则释放失败。',
        '造成 2 点打击伤害并附加 2 回合流血。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'akoya_ripper', name: 'Ripper', category: 'strike' },
          75,
          '>',
        );
        if (perceived) return;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          label: 'Ripper',
        });
        if (!ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      },
    },
    {
      id: 'akoya_execution_combo',
      name: '处刑连打',
      flavor: '不可能会有无辜者',
      category: 'strike',
      ct: 3,
      priority: 4,
      description: [
        '本回合自身获得 20 点额外 ATK，造成 1d2+2+1d3 点打击伤害。',
        '若对手处于流血状态，则直接造成满额 7 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        castExecutionCombo(ctx, self, opponent);
      },
    },
    {
      id: 'akoya_weakpoint',
      name: '弱点击打',
      flavor: '正义的双眼早已看透了一切',
      category: 'strike',
      ct: 5,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，> 70 则释放失败。',
        '成功则本回合自身拼点自动胜利，并在回合结束时使对手眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'akoya_weakpoint', name: '弱点击打', category: 'strike' },
          70,
          '>',
        );
        if (perceived) return;
        self.flags.autoWinClashThisTurn = true;
        ctx.log('skill', `【弱点击打】成功，本回合攻击自动胜利，回合末将使 ${opponent.def.name} 眩晕！`);
        self.flags.weakpointStunPending = true;
      },
    },
    {
      id: 'akoya_justice',
      name: '正义执行！',
      flavor: '正义是不灭的！',
      category: 'strike',
      ct: 8,
      priority: 8,
      description: [
        '对手进行 1d100 察觉判定，> 60 则释放失败。',
        '若对手当前 HP ≤ 5 则造成 5 点真实伤害，否则造成 2 点打击伤害并追加释放一次【处刑连打】。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'akoya_justice', name: '正义执行！', category: 'strike' },
          60,
          '>',
        );
        if (perceived) return;
        if (opponent.hp <= 5) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 5,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '正义执行！',
          });
        } else {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'strike_skill',
            label: '正义执行！',
          });
          if (!ctx.state.finished) {
            castExecutionCombo(ctx, self, opponent);
          }
        }
      },
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      if (!self.flags.akoyaKillingMode && (ctx.state.turn >= 8 || self.hp <= 8)) {
        self.flags.akoyaKillingMode = true;
        self.baseAtk = Math.max(1, self.baseAtk - 15);
        self.skillUseCounts.akoya_ripper = 0;
        self.skillCooldowns.akoya_ripper = 0;
        ctx.log('status', `${self.def.name} 进入【杀戮模式】！基础 ATK -15（${self.baseAtk}），伤害 +2，重置【Ripper】！`);
      }
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'defender') return slots;
      const updated = slots.map((s) => ({ ...s }));
      const sIdx = updated.findIndex((s) => s.kind === 'small');
      if (sIdx >= 0) {
        updated[sIdx] = { ...updated[sIdx], kind: 'dodge', label: '回避（极限反应）', modifiedBy: '极限反应' };
      }
      const xlIdx = updated.findIndex((s) => s.kind === 'xlarge');
      if (xlIdx >= 0) {
        updated[xlIdx] = { ...updated[xlIdx], kind: 'dodge', label: '回避（极限反应）', modifiedBy: '极限反应' };
      }
      return updated;
    },
    onRerollClash: (ctx, self) => {
      const reroll = ctx.rng.d(100);
      ctx.log('clash', `${self.def.name}【极限反应】重掷 ATK 骰【1d100：${reroll}】！`);
      return reroll;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker' && self.flags.akoyaKillingMode) {
        modCtx.addBonus(2, '处刑人·杀戮模式');
      }
      if (
        role === 'defender' &&
        self.hp >= 8 &&
        (modCtx.request.tier === 'small' ||
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill')
      ) {
        modCtx.addReduction(1, '处刑人·防御姿态');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _dmg, _req, role) => {
      if (role === 'defender' && !self.flags.akoyaKillingMode && self.hp <= 8 && self.hp > 0) {
        self.flags.akoyaKillingMode = true;
        self.baseAtk = Math.max(1, self.baseAtk - 15);
        self.skillUseCounts.akoya_ripper = 0;
        self.skillCooldowns.akoya_ripper = 0;
        ctx.log('status', `${self.def.name} HP ≤ 8，立刻进入【杀戮模式】！ATK -15，伤害 +2，重置【Ripper】！`);
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'medium') {
        ctx.applyBleed(opponent, 1, self);
      } else if (tier === 'large') {
        const limbRoll = ctx.rng.d(100);
        ctx.log('info', `【处刑人】肢体破坏判定【1d100：${limbRoll}】`);
        if (limbRoll > 30) {
          ctx.applyLimbBreak(opponent, undefined, 'minor');
        }
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.weakpointStunPending && !ctx.state.finished) {
        ctx.applyStun(opponent, 'strike');
      }
      self.flags.weakpointStunPending = false;
    },
  },
};
