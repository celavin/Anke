import type { FighterDefinition, GrappleSpec } from '../engine/types';

function createSabaoriSpec(): GrappleSpec {
  return {
    id: 'karo_sabaori',
    name: '鯖折',
    flavor: '绞杀大白鲨',
    duration: Infinity,
    escapeThreshold: 65,
    escapeCompare: '>=',
    damagePerTurn: 2,
    atkPenaltyPerTurn: 2,
    forcePerceptionEscapeOnly: true,
  };
}

export const karoFighter: FighterDefinition = {
  id: 'karo',
  name: '贺露 吉成',
  title: '日本的海坊主',
  style: 'hybrid',
  baseAtk: 250,
  maxHp: 24,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '日本的海坊主',
      flavor: '他不是日本海的大光头',
      description: [
        '最大 HP +4。',
        '自身造成的普通打击与打击技能伤害 +1（组技对抗按打击系选手处理）。',
      ].join('\n'),
    },
    {
      name: '捕鱼达人',
      flavor: '你有打过冰球吗？',
      description: [
        '自身免疫普通打击造成的眩晕。',
        '首次陷入其他来源的眩晕时，自身基础 ATK +10。',
      ].join('\n'),
    },
  ],
  customGrapples: {
    karo_sabaori: () => createSabaoriSpec(),
  },
  skills: [
    {
      id: 'karo_whale_burial',
      name: '鲸葬',
      flavor: '葬身鱼腹吧。',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '本回合获得 +50 额外 ATK，且本回合自身造成的伤害 ×2。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 50, '鲸葬');
        ctx.addTurnDamageMultiplier(self, 2, '鲸葬');
      },
    },
    {
      id: 'karo_ikejime',
      name: '活缔',
      flavor: '保持新鲜度',
      category: 'strike',
      ct: 5,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '造成 1+1d5 点打击伤害，若实际造成伤害 ≥ 3 点，则使对手陷入眩晕并造成面部轻度肢体破坏。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'karo_ikejime', name: '活缔', category: 'strike' }, 70, '>=')) {
          return;
        }
        const d5 = ctx.rng.d(5);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 1 + d5,
          source: 'strike_skill',
          label: `活缔(1+1d5:${d5})`,
        });
        if (!ctx.state.finished && dealt >= 3) {
          ctx.applyStun(opponent, 'skill');
          ctx.applyLimbBreak(opponent, 'face', 'minor');
        }
      },
    },
    {
      id: 'karo_sabaori',
      name: '鯖折',
      flavor: '绞杀大白鲨',
      category: 'grapple',
      ct: 8,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '场上已有组技时不可用。',
        '对手进行 1d100 察觉判定，≥ 65 则释放失败。',
        '首回合造成 4 点伤害，对手基础察觉 -3。',
        '随后每回合造成 2 点伤害，对手基础 ATK -2，持续至对手挣脱。',
        '对手只能通过每回合的察觉判定挣脱，判定值须 ≥ 65。',
      ].join('\n'),
      canUse: (ctx) => !ctx.state.activeGrapple,
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'karo_sabaori', name: '鯖折', category: 'grapple' }, 65, '>=')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'grapple_tick',
          label: '鯖折·初擒压迫',
        });
        if (!ctx.state.finished) {
          opponent.basePerception = Math.max(0, opponent.basePerception - 3);
          ctx.log('grapple', `【鯖折】锁住身躯，${opponent.def.name} 基础察觉 -3（当前 ${opponent.basePerception}）`);
          ctx.startGrapple(self, opponent, createSabaoriSpec());
        }
      },
    },
  ],
  hooks: {
    onStunApplied: (ctx, self, _opp, source) => {
      if (source === 'strike') {
        ctx.log('status', `【捕鱼达人】${self.def.name} 在摇晃冲击中稳住平衡，免疫打击眩晕！`);
        return false;
      }
      if (!self.flags.karoStunBuffUsed) {
        self.flags.karoStunBuffUsed = true;
        self.baseAtk += 10;
        ctx.log('info', `【捕鱼达人】首次陷入眩晕激发生存本能！${self.def.name} 基础 ATK +10（当前 ${self.baseAtk}）`);
      }
      return true;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (
        role === 'attacker' &&
        (modCtx.request.source === 'normal_strike' || modCtx.request.source === 'strike_skill')
      ) {
        modCtx.addBonus(1, '日本的海坊主');
      }
    },
  },
};
