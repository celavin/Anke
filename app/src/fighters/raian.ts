import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function endRemoval(ctx: CombatContext, self: FighterState, reason: string): void {
  if (!self.flags.removalActive) return;
  self.flags.removalActive = false;
  self.baseAtk = Math.max(1, self.baseAtk - 20);
  self.basePerception = Math.max(0, self.basePerception - 10);
  ctx.heal(self, 6, '百分百解放', { silent: true });
  ctx.log('status', `【百分百解放】因${reason}结束！${self.def.name} 恢复 6 点 HP（当前 ${self.hp}），移除解放增益。`);
}

export const raianFighter: FighterDefinition = {
  id: 'raian',
  name: '吴 雷庵',
  title: '魔人',
  style: 'strike',
  baseAtk: 265,
  maxHp: 28, // 26 (+2)
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '禁忌的末裔',
      flavor: '来跟魔人玩玩吧',
      description: [
        '自身单次受到的伤害上限为 5 点。',
        '自身造成的小伤害 +1。',
        '自身造成大伤害后，自身进行察觉判定，≥ 80 则对手下回合无法发动技能。',
        '自身造成特大伤害后，对手进行察觉判定，若 ≤ 70 则对手陷入【眩晕】。',
      ].join('\n'),
    },
    {
      name: '吴一族',
      flavor: '基因就是这么神奇',
      description: [
        '最大 HP +2（已计入面板）。',
        '自身受到的所有伤害 -1。',
        '自身造成的中伤害视为大伤害。',
        '自身免疫因肢体破坏直接败北。',
        '自身眩晕阈值不随 HP 减少而提高。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'raian_removal',
      name: '百分百解放',
      flavor: '如果可以解放脑力，他可能是下一个爱因斯坦',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      unblockable: true,
      priority: 10,
      description: [
        '一场比赛只能使用一次。',
        '无法被封锁/破解。',
        '自身受到 3 点非致命真实伤害。',
        '基础 ATK +20，基础察觉 +10，抗组技察觉额外 +20。',
        '造成的非流血伤害 ×2。',
        '第 9 回合开始时或自身 HP 即将归零时解除，恢复 6 点 HP 并移除解放加成。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 3,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '百分百解放代价',
        });
        self.flags.removalActive = true;
        self.baseAtk += 20;
        self.basePerception += 10;
        ctx.log('skill', `【百分百解放】发动！ATK +20(${self.baseAtk})，察觉 +10(${self.basePerception})，所有伤害 ×2！`);
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToLimbBreakKo = true;
      self.flags.flatStunThreshold = true;
    },
    onTurnStart: (ctx, self) => {
      if (self.flags.removalActive && ctx.state.turn >= 9) {
        endRemoval(ctx, self, '到达 T9 时限');
      }
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple' && self.flags.removalActive) {
        onTerm?.(20, '百分百解放·抗组技');
        return currentValue + 20;
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) =>
        s.kind === 'medium'
          ? { ...s, kind: 'large', label: '大伤害（吴一族）', modifiedBy: '吴一族' }
          : s,
      );
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'defender') {
        modCtx.addReduction(1, '吴一族·体魄');
        modCtx.setCap(5, '禁忌的末裔·单次上限');
      }
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small') {
          modCtx.addBonus(1, '禁忌的末裔·小伤加成');
        }
        if (self.flags.removalActive && modCtx.request.source !== 'bleed') {
          modCtx.addMultiplier(2, '百分百解放');
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'large') {
        const check = ctx.rollPerceptionFor(self, 'normal');
        ctx.log('info', `【禁忌的末裔】压制判定【${check.total}】`);
        if (check.total >= 80) {
          opponent.flags.skillsSealedNextTurn = true;
          ctx.log('status', `${opponent.def.name} 下回合无法发动技能！`);
        }
      } else if (tier === 'xlarge') {
        const oppCheck = ctx.rollPerceptionFor(opponent, 'anti_status');
        ctx.log('info', `【禁忌的末裔】眩晕判定：${opponent.def.name} 察觉【${oppCheck.total}】`);
        if (oppCheck.total <= 70) {
          ctx.applyStun(opponent, 'strike');
        }
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.removalActive) {
        self.hp = 0;
        endRemoval(ctx, self, 'HP 归零');
        return true;
      }
      return false;
    },
  },
};
