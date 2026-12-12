import type { FighterDefinition } from '../engine/types';

export const adamFighter: FighterDefinition = {
  id: 'adam',
  name: '亚当·达多利',
  title: '皇帝',
  style: 'strike',
  baseAtk: 250,
  maxHp: 24,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '冰球小子',
      flavor: '平衡感完美的冰上的打架王',
      description: '不会被打击所产生的眩晕判定所影响，对抗负面状态时基础察觉值+10。',
    },
    {
      name: '皇帝',
      flavor: '德克萨斯地下格斗帝皇',
      description: [
        '自身受到小伤害时，使其伤害-1。',
        '自身造成特大伤害时，使其伤害+2。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'adam_american_punch',
      name: '美式重拳！',
      flavor: '自由的重拳!!!!',
      category: 'strike',
      ct: 4,
      priority: 1,
      description: [
        '造成 1d6 点打击伤害。',
        '回合结束时，若本回合累计造成了至少 6 点伤害，则使对手眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const dmg = ctx.rng.d(6);
        ctx.log('skill', `【美式重拳！】掷出【1d6：${dmg}】`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '美式重拳！',
        });
        self.flags.americanPunchStunCheck = true;
      },
    },
    {
      id: 'adam_relentless_flurry',
      name: '无情连打',
      flavor: '对待没有还手之力的对手无情痛殴',
      category: 'strike',
      ct: 5,
      priority: 2,
      description: [
        '本回合自身获得 50 点额外 ATK。',
        '回合结束时，若本回合造成了伤害，则追加一次普通打击。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 50, '无情连打');
        self.flags.relentlessFlurry = true;
        ctx.log('skill', `${self.def.name} 获得 +50 本回合额外 ATK（若造成伤害将追加一次打击）`);
      },
    },
    {
      id: 'adam_death_scythe',
      name: '死神镰刀',
      flavor: '一般而言，对手的后脑都会凹陷',
      category: 'strike',
      ct: 7,
      priority: 3,
      description: [
        '本回合自身获得 100 点额外 ATK，本回合自身造成的所有伤害视为特大伤害且伤害 ×2，对手闪避时视为对手大成功。',
        '回合结束时若本回合造成了伤害，则使对手眩晕。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 100, '死神镰刀');
        ctx.addTurnDamageMultiplier(self, 2, '死神镰刀');
        self.turnForcedDamageTier = 'xlarge';
        self.flags.dodgeCountsAsOpponentCrit = true;
        self.flags.deathScytheStun = true;
        ctx.log('skill', `${self.def.name} 获得 +100 额外 ATK，所有伤害视为特大伤害×2！`);
      },
    },
  ],
  hooks: {
    getEffectiveStat: (_ctx, _self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_status') {
        onTerm?.(10, '冰球小子');
        return currentValue + 10;
      }
      return currentValue;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender' && modCtx.request.tier === 'small') {
        modCtx.addReduction(1, '皇帝·小伤减免');
      }
      if (role === 'attacker' && modCtx.request.tier === 'xlarge') {
        modCtx.addBonus(2, '皇帝·特大加伤');
      }
    },
    onStunApplied: (ctx, self, _opp, source) => {
      if (source === 'strike') {
        ctx.log('status', `${self.def.name}【冰球小子】生效，免疫打击产生的眩晕！`);
        return false;
      }
      return true;
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.americanPunchStunCheck && self.turnDamageDealt >= 6 && !opponent.stunned) {
        ctx.log('skill', `本回合造成 ${self.turnDamageDealt} 点伤害（≥6），【美式重拳！】触发眩晕！`);
        ctx.applyStun(opponent, 'strike');
      }
      if (self.flags.relentlessFlurry && self.turnDamageDealt > 0 && !ctx.state.finished) {
        ctx.log('skill', `【无情连打】触发，${self.def.name} 追加一次打击！`);
        self.flags.relentlessFlurry = false;
        ctx.resolveStrikeAttack(self, opponent, { isExtraAttack: true });
      }
      if (self.flags.deathScytheStun && self.turnDamageDealt > 0 && !opponent.stunned && !ctx.state.finished) {
        ctx.log('skill', `【死神镰刀】造成伤害，使 ${opponent.def.name} 眩晕！`);
        ctx.applyStun(opponent, 'strike');
      }
      self.flags.americanPunchStunCheck = false;
      self.flags.relentlessFlurry = false;
      self.flags.dodgeCountsAsOpponentCrit = false;
      self.flags.deathScytheStun = false;
    },
  },
};
