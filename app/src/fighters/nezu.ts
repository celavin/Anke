import type { FighterDefinition } from '../engine/types';

export const nezuFighter: FighterDefinition = {
  id: 'nezu',
  name: '根津 正巳',
  title: '昆沙门帝王',
  style: 'strike',
  baseAtk: 255,
  maxHp: 22,
  basePerception: 5,
  baseGrapple: 0,
  passives: [
    {
      name: '来自梦之国的男人',
      flavor: '怀念的不是梦，而是童年的自己',
      description: [
        '最大 HP +5。',
        '每次受到对手实际伤害后，自身基础 ATK +3。',
        '自身受到普通打击与打击技能伤害 -1。',
      ].join('\n'),
    },
    {
      name: '昆沙门帝王',
      flavor: '第三赛区的冠军',
      description: [
        '自身造成的小伤害视为特大伤害。',
        '自身造成的中伤害 +1。',
        '直接破解本场首次对自身发动的组技。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'nezu_electric_punch',
      name: '电力重拳',
      flavor: '这只老鼠不会喊皮卡皮卡',
      category: 'strike',
      ct: 3,
      priority: 5,
      description: '造成 2+2d2 点打击技能伤害，随后掷 1d100 进行判定，若出目 > 70 则使对手陷入眩晕。',
      execute: (ctx, self, opponent) => {
        const d1 = ctx.rng.d(2);
        const d2 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d1 + d2,
          source: 'strike_skill',
          label: `电力重拳(2+2d2:${d1}+${d2})`,
        });
        if (!ctx.state.finished) {
          const stunRoll = ctx.rng.d(100);
          ctx.log('status', `【电力重拳】眩晕判定【1d100：${stunRoll}】${stunRoll > 70 ? '＞70 命中！' : '≤70 未触发'}`);
          if (stunRoll > 70) {
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'nezu_high_kick',
      name: '高踢腿',
      flavor: '梦想……随着面具而破碎了。',
      category: 'strike',
      ct: 5,
      priority: 4,
      description: [
        '本回合获得 +25 额外 ATK，造成 4 点打击技能伤害。',
        '本回合自身造成的大伤害视为小伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 25, '高踢腿');
        self.flags.nezuHighKickThisTurn = true;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          label: '高踢腿',
        });
      },
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.flags.nezuHighKickThisTurn = false;
    },
    onBeforeGrappleStart: (ctx, self) => {
      if (!self.flags.nezuBrokeFirstGrapple) {
        self.flags.nezuBrokeFirstGrapple = true;
        ctx.log('grapple', `【昆沙门帝王】激活！${self.def.name} 直接破解本场首次组系技能！`);
        return 'block';
      }
      return null;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) => {
        if (s.kind === 'small') {
          return { ...s, kind: 'xlarge', label: '特大伤害（昆沙门）', modifiedBy: '昆沙门帝王' };
        }
        if (self.flags.nezuHighKickThisTurn && s.kind === 'large') {
          return { ...s, kind: 'small', label: '小伤害（高踢腿）', modifiedBy: '高踢腿' };
        }
        return s;
      });
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.tier === 'medium') {
        modCtx.addBonus(1, '昆沙门帝王');
      } else if (
        role === 'defender' &&
        (modCtx.request.source === 'normal_strike' || modCtx.request.source === 'strike_skill')
      ) {
        modCtx.addReduction(1, '来自梦之国的男人');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (role === 'defender' && finalDamage > 0 && request.source !== 'self' && request.source !== 'bleed') {
        self.baseAtk += 3;
        ctx.log('info', `【来自梦之国的男人】越战越勇，${self.def.name} 基础 ATK +3（当前 ${self.baseAtk}）`);
      }
    },
  },
};
