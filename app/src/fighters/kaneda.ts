import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function grantForesightCount(ctx: CombatContext, self: FighterState, reason: string): void {
  if (self.flags.foresightCountedThisTurn) return;
  self.flags.foresightCountedThisTurn = true;
  self.counters.kanedaForesightCount = (self.counters.kanedaForesightCount ?? 0) + 1;
  ctx.log('skill', `【极限预读】${reason}（累计 ${self.counters.kanedaForesightCount}/4 次）`);
}

export const kanedaFighter: FighterDefinition = {
  id: 'kaneda',
  name: '金田 末吉',
  title: '强豪杀手',
  style: 'hybrid',
  baseAtk: 240,
  maxHp: 15,
  basePerception: 15,
  baseGrapple: 0,
  passives: [
    {
      name: '强豪杀手',
      flavor: '越是强敌，越容易受束缚',
      description: [
        '自身造成的所有伤害 -1。',
        '开场时，对手基础 ATK 每高于自身 5 点，自身基础 ATK +3。',
        '赛前调查另加 1d15 点基础 ATK。',
        '面对基础察觉高于自身的对手时，自身察觉同步至对手的基础察觉，面对基础察觉低于自身的对手时，自身察觉 +15。',
      ].join('\n'),
    },
    {
      name: '极限预读',
      flavor: '将军~',
      description: [
        '拼点前掷 1d100，若与任一方的拼点出目相差 ≤ 10，则预读成功。',
        '成功时本回合拼点自动胜利，所有伤害 +1。',
        '每回合最多累计 1 次【极限预读】成功次数。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'kaneda_heaven_earth',
      name: '红人流·天地反',
      flavor: '抓住了！胜利的契机！',
      category: 'throw',
      ct: 3,
      priority: 6,
      description: [
        '与对手进行察觉对拼：若自身察觉点数高于对手，则本回合拼点自动胜利且本回合自身造成的所有伤害 +2。',
        '若未高于对手，则自身受到 2 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const sCheck = ctx.rollPerceptionFor(self, 'normal');
        const oCheck = ctx.rollPerceptionFor(opponent, 'normal');
        ctx.log('skill', `【红人流·天地反】察觉对拼：${self.def.name}(${sCheck.total}) VS ${opponent.def.name}(${oCheck.total})`);
        if (sCheck.total > oCheck.total) {
          self.flags.autoWinClashThisTurn = true;
          self.flags.heavenEarthBonusThisTurn = true;
          ctx.log('skill', `${self.def.name} 借力投技奏效！本回合自动胜利，所有伤害 +2！`);
        } else {
          ctx.log('skill', `${self.def.name} 察觉落败，反受 2 点伤害！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            label: '天地反失误自伤',
          });
        }
      },
    },
    {
      id: 'kaneda_organ_breaker',
      name: '红人流·断延子',
      flavor: '你也该打够了吧！',
      category: 'throw',
      ct: 5,
      priority: 7,
      description: [
        '本回合获得 +100 额外 ATK。',
        '若本回合触发【极限预读】，则反判本回合拼点失败。',
        '若未触发【极限预读】，则本回合拼点必胜，并计为成功触发 1 次【极限预读】。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 100, '红人流·断延子');
        self.flags.organBreakerActiveThisTurn = true;
      },
    },
    {
      id: 'kaneda_low_sweep',
      name: '红人流·下弦扫腿',
      flavor: '突破！',
      category: 'strike',
      ct: 6,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥ 75 则释放失败。',
        '造成 4 点打击伤害。',
        '若本回合拼点胜利，则计为成功触发 1 次【极限预读】。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'kaneda_low_sweep', name: '红人流·下弦扫腿', category: 'strike' }, 75, '>=')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          label: '红人流·下弦扫腿',
        });
        self.flags.lowSweepPendingCount = true;
      },
    },
    {
      id: 'kaneda_cross_stance',
      name: '红人流·阴阳交叉构',
      flavor: '掌握了！你的一举一动！',
      category: 'status',
      phase: 'status',
      oncePerMatch: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '【极限预读】累计成功 4 次后可用。',
        '基础 ATK 永久 +30，此后造成的所有伤害 ×2。',
      ].join('\n'),
      canUse: (_ctx, self) => (self.counters.kanedaForesightCount ?? 0) >= 4,
      execute: (ctx, self) => {
        self.flags.kanedaCrossStance = true;
        self.baseAtk += 30;
        ctx.log('skill', `【红人流·阴阳交叉构】完全掌握！${self.def.name} 基础 ATK +30（当前 ${self.baseAtk}），此后所有伤害 ×2！`);
      },
    },
  ],
  hooks: {
    onBattleStart: (ctx, self, opponent) => {
      const gap = Math.max(0, opponent.baseAtk - self.baseAtk);
      const underdogBonus = Math.floor(gap / 5) * 3;
      const prepBonus = ctx.rng.d(15);
      self.baseAtk += underdogBonus + prepBonus;
      ctx.log(
        'info',
        `【强豪杀手 & 极限预读】战前情报调查！${self.def.name} 基础 ATK +${underdogBonus}（强豪差值）+${prepBonus}（赛前调查）→ ${self.baseAtk}`,
      );
    },
    onTurnStart: (_ctx, self) => {
      self.flags.foresightDmgBonusThisTurn = false;
      self.flags.heavenEarthBonusThisTurn = false;
      self.flags.organBreakerActiveThisTurn = false;
      self.flags.organBreakerFailedByForesight = false;
      self.flags.lowSweepPendingCount = false;
      self.flags.foresightCountedThisTurn = false;
    },
    getEffectiveStat: (_ctx, self, opponent, stat, currentValue, _reason, onTerm) => {
      if (stat === 'perception') {
        if (opponent.basePerception > self.basePerception) {
          const delta = opponent.basePerception - self.basePerception;
          onTerm?.(delta, '强豪杀手·同步察觉');
          return currentValue + delta;
        }
        if (opponent.basePerception < self.basePerception) {
          onTerm?.(15, '强豪杀手·压制察觉');
          return currentValue + 15;
        }
      }
      return currentValue;
    },
    onPredictClash: (ctx, self, _opp, rollA, rollB) => {
      const pred = ctx.rng.d(100);
      const hit = Math.abs(pred - rollA) <= 10 || Math.abs(pred - rollB) <= 10;
      if (!hit) return false;

      if (self.flags.organBreakerActiveThisTurn) {
        self.flags.organBreakerFailedByForesight = true;
        ctx.log('clash', `【极限预读】1d100(${pred}) 命中出目，触发【断延子】反制条件，本回合判负！`);
        return false;
      }

      self.flags.foresightDmgBonusThisTurn = true;
      grantForesightCount(ctx, self, `预读骰 ${pred} 命中出目（${rollA}/${rollB}）`);
      return true;
    },
    onAfterClashRoll: (ctx, self, _opp, selfTotal, oppTotal) => {
      if (self.flags.organBreakerActiveThisTurn) {
        if (self.flags.organBreakerFailedByForesight) {
          return { selfBonus: -999, oppBonus: 0 };
        }
        grantForesightCount(ctx, self, '【断延子】逆势制胜');
        if (selfTotal <= oppTotal) {
          return { selfBonus: oppTotal - selfTotal + 1, oppBonus: 0 };
        }
        return undefined;
      }
      if (self.flags.lowSweepPendingCount && selfTotal > oppTotal) {
        grantForesightCount(ctx, self, '【下弦扫腿】拼点胜利');
      }
      return undefined;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'attacker') return;
      modCtx.addReduction(1, '强豪杀手');
      if (self.flags.foresightDmgBonusThisTurn) {
        modCtx.addBonus(1, '极限预读');
      }
      if (self.flags.heavenEarthBonusThisTurn) {
        modCtx.addBonus(2, '红人流·天地反');
      }
      if (self.flags.kanedaCrossStance) {
        modCtx.addMultiplier(2, '阴阳交叉构');
      }
    },
  },
};
