import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function tryAwakenIndra(ctx: CombatContext, self: FighterState): void {
  if (self.flags.indraAwakened || self.hp <= 0 || self.hp > 5) return;
  self.flags.indraAwakened = true;
  self.armor += 2;
  self.baseAtk += 10;
  self.skillCooldowns.haruo_bear_slayer = 0;
  ctx.log(
    'status',
    `【因陀罗】觉醒！${self.def.name} 获得 +2 护甲、基础 ATK +10（当前 ${self.baseAtk}）、全伤害+1，【杀熊拳】升级且冷却重置！`,
  );
}

export const haruoFighter: FighterDefinition = {
  id: 'haruo',
  name: '河野 春男',
  title: '破坏神',
  style: 'strike',
  baseAtk: 245,
  maxHp: 26,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '破坏神',
      flavor: '这里指的是输掉游戏后对死物发泄的破坏神',
      description: [
        '最大 HP +2（已计入面板）。',
        '自身造成的小伤害 +1、中伤害 +1、特大伤害 -1。',
      ].join('\n'),
    },
    {
      name: '因陀罗',
      flavor: '真正的“哈虏”觉醒了……',
      description: [
        '免疫组技造成的肢体破坏。',
        '受伤后若仍存活且 HP ≤ 5，立即觉醒。',
        '觉醒时获得 2 点护甲，基础 ATK 永久 +10，造成的所有伤害 +1。',
        '升级【杀熊拳】并重置冷却，解锁【狂躁压制】。',
        '觉醒后首次受到致命伤害时保留 1 点 HP。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'haruo_bear_slayer',
      name: '杀熊拳',
      flavor: '人可不会傻站着让你打啊',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '常态：对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '造成 2+2d2 点打击伤害并使对手眩晕。',
        '【因陀罗】觉醒后：察觉失败阈值提升至 ≥ 75，造成 3+2d3 点打击伤害并使对手眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const awakened = Boolean(self.flags.indraAwakened);
        const thresh = awakened ? 75 : 70;
        if (ctx.checkSkillPerception(self, opponent, { id: 'haruo_bear_slayer', name: awakened ? '杀熊拳·觉醒' : '杀熊拳', category: 'strike' }, thresh, '>=')) {
          return;
        }
        const dmg = awakened
          ? 3 + ctx.rng.d(3) + ctx.rng.d(3)
          : 2 + ctx.rng.d(2) + ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: awakened ? `杀熊拳·觉醒(${dmg})` : `杀熊拳(${dmg})`,
        });
        if (!ctx.state.finished) {
          ctx.applyStun(opponent, 'skill');
        }
      },
    },
    {
      id: 'haruo_frenzy',
      name: '狂躁压制',
      flavor: '比起破坏死物，不如破坏对手吧',
      category: 'status',
      phase: 'status',
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '【因陀罗】觉醒后或第 8 回合起可用。',
        '本回合额外 ATK +30，造成的伤害 ×2。',
      ].join('\n'),
      canUse: (ctx, self) => Boolean(self.flags.indraAwakened) || ctx.state.turn >= 8,
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 30, '狂躁压制');
        ctx.addTurnDamageMultiplier(self, 2, '狂躁压制');
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToGrappleLimbBreak = true;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'attacker') return;
      if (modCtx.request.tier === 'small') {
        modCtx.addBonus(1, '破坏神·小伤');
      } else if (modCtx.request.tier === 'medium') {
        modCtx.addBonus(1, '破坏神·中伤');
      } else if (modCtx.request.tier === 'xlarge') {
        modCtx.addReduction(1, '破坏神·特大伤');
      }
      if (self.flags.indraAwakened) {
        modCtx.addBonus(1, '因陀罗');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (role === 'defender' && finalDamage > 0 && request.source !== 'self') {
        tryAwakenIndra(ctx, self);
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.indraAwakened && !self.flags.indraBlockUsed) {
        self.flags.indraBlockUsed = true;
        self.hp = 1;
        ctx.log('status', `【因陀罗】觉醒守护！${self.def.name} 硬生生格挡了致命伤害，锁定 1 HP！`);
        return true;
      }
      return false;
    },
  },
};
