import type {
  DamageModifyContext,
  FighterDefinition,
  FighterState,
  LimbPart,
} from '../engine/types';

function hasIntactLegs(fighter: FighterState): boolean {
  return !fighter.brokenLimbs.some((part) => part.endsWith('_leg'));
}

function estimateIncomingBeforeHuajin(modCtx: DamageModifyContext): number {
  const sum = (items: { amount: number }[]) => items.reduce((acc, item) => acc + item.amount, 0);
  const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
  const stage1 = Math.max(
    0,
    raw + sum(modCtx.attackerBonusItems) - sum(modCtx.attackerReductionItems),
  );
  const outgoing = Math.max(0, Math.floor(stage1 * modCtx.multiplier));
  const afterHalf = modCtx.overrideHalf ? Math.ceil(outgoing / 2) : outgoing;
  return Math.max(
    0,
    afterHalf + sum(modCtx.defenderBonusItems) - sum(modCtx.defenderReductionItems),
  );
}

export const yuzuhaFighter: FighterDefinition = {
  id: 'yuzuha',
  name: '李柚巴',
  title: '爆发功夫少女',
  style: 'strike',
  baseAtk: 260,
  maxHp: 17,
  basePerception: 20,
  baseGrapple: 0,
  passives: [
    {
      name: '珍意六合拳',
      flavor: '中国功夫，可是很厉害的哦！',
      description:
        '自身造成的小伤害 +1，中伤害 +2。\n自身造成大伤害或特大伤害后，使对手下回合 ATK -15。',
    },
    {
      name: '化劲',
      flavor: '打中了又怎么样？',
      description:
        '自身每回合第一次受到打击伤害时，伤害 -2。\n若因此使伤害降至 0，则立即对对手发动【铁山靠】。\n自身受到腿部肢体破坏后，本特性失效。',
    },
    {
      name: '地下格斗女王',
      flavor: '奖金可要给我准备好啊！',
      description:
        '对手最大 HP 每高于自身 5 点，自身额外 ATK +5，最多 +20。\n自身受到投技伤害与组技伤害时，伤害 +1。',
    },
  ],
  skills: [
    {
      id: 'yuzuha_zhenjiao',
      name: '震脚',
      flavor: '踩到你的脚了，抱歉抱歉～',
      category: 'strike',
      ct: 3,
      priority: 4,
      description:
        '对手进行一次 1d100 察觉判定，≥75 则释放失败。\n对对手造成 2 点打击伤害，使对手下回合 ATK -20。\n掷出 1d4，若为 4，则对对手造成一次腿部肢体破坏。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'yuzuha_zhenjiao', name: '震脚', category: 'strike' },
          75,
          '>=',
        );
        if (perceived) return;

        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          label: '震脚',
          skillId: 'yuzuha_zhenjiao',
        });
        if (ctx.state.finished) return;

        ctx.addNextTurnAtkMod(opponent, -20, '震脚');
        const roll = ctx.rng.d(4);
        if (roll === 4) {
          ctx.log('skill', `【震脚】腿部破坏判定 1d4 = ${roll}，触发腿部肢体破坏！`);
          const legs: LimbPart[] = ['left_leg', 'right_leg'];
          const unbrokenLegs = legs.filter((part) => !opponent.brokenLimbs.includes(part));
          const targetLeg =
            unbrokenLegs.length === 1
              ? unbrokenLegs[0]
              : unbrokenLegs.length === 2
                ? unbrokenLegs[ctx.rng.d(2) - 1]
                : legs[ctx.rng.d(2) - 1];
          ctx.applyLimbBreak(opponent, targetLeg);
        } else {
          ctx.log('skill', `【震脚】腿部破坏判定 1d4 = ${roll}（未触发腿部肢体破坏）`);
        }
      },
    },
    {
      id: 'yuzuha_shantu',
      name: '山突',
      flavor: '你要防哪边呢？',
      category: 'strike',
      ct: 4,
      priority: 5,
      description:
        '对对手连续造成 2 次 3 点打击伤害。\n每次攻击前，对手分别进行一次 1d100 察觉判定，≥70 则回避该次攻击。\n若两次攻击均命中，使对手陷入眩晕。',
      execute: (ctx, self, opponent) => {
        let landedHits = 0;
        for (let i = 1; i <= 2 && !ctx.state.finished; i++) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'yuzuha_shantu', name: '山突', category: 'strike' },
            70,
            '>=',
          );
          if (perceived) continue;

          const dodgesBefore = opponent.stats.dodges;
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 3,
            source: 'strike_skill',
            label: `山突·第${i}击`,
            skillId: 'yuzuha_shantu',
          });
          if (opponent.stats.dodges === dodgesBefore) {
            landedHits += 1;
          }
        }
        if (landedHits === 2 && !ctx.state.finished) {
          ctx.log('skill', '【山突】两段攻击全部命中，震荡使对手陷入眩晕！');
          ctx.applyStun(opponent, 'skill');
        }
      },
    },
    {
      id: 'yuzuha_fajin',
      name: '发劲',
      flavor: '这么近的距离，已经来不及躲了哦',
      category: 'strike',
      ct: 6,
      priority: 6,
      description:
        '对手进行一次 1d100 察觉判定，≥80 则释放失败。\n对对手造成 4+1d4 点打击伤害。\n若对手上回合拼点失败，则本次伤害翻倍。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'yuzuha_fajin', name: '发劲', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;

        const roll = ctx.rng.d(4);
        const baseDmg = 4 + roll;
        const doubled =
          ctx.state.turn > 1 && (self.counters.yuzuhaOppLostClashTurn ?? 0) === ctx.state.turn - 1;
        ctx.log(
          'skill',
          `【发劲】伤害掷骰 4+1d4(${roll}) = ${baseDmg}${
            doubled ? '（对手上回合拼点失败，本次伤害翻倍！）' : ''
          }`,
        );
        self.flags.yuzuhaFajinDouble = doubled;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: baseDmg,
            source: 'strike_skill',
            label: '发劲',
            skillId: 'yuzuha_fajin',
          });
        } finally {
          self.flags.yuzuhaFajinDouble = false;
        }
      },
    },
    {
      id: 'yuzuha_tieshankao',
      name: '铁山靠',
      flavor: '借你的力用一下！',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '化劲减伤至 0',
      description: '对对手造成 3 点打击伤害。\n自身下回合 ATK +10。',
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.flags.yuzuhaHuajinUsedThisTurn = false;
      self.flags.yuzuhaHuajinTriggeredThisHit = false;
    },
    onTurnEnd: (_ctx, self) => {
      self.flags.yuzuhaHuajinTriggeredThisHit = false;
    },
    onClashOutcome: (ctx, self, _opponent, won) => {
      if (won) {
        self.counters.yuzuhaOppLostClashTurn = ctx.state.turn;
      } else if (self.counters.yuzuhaOppLostClashTurn === ctx.state.turn) {
        self.counters.yuzuhaOppLostClashTurn = 0;
      }
    },
    getEffectiveStat: (_ctx, self, opponent, stat, currentValue, _reason, onTerm) => {
      if (stat === 'atk') {
        const hpDiff = opponent.maxHp - self.maxHp;
        if (hpDiff >= 5) {
          const bonus = Math.min(20, Math.floor(hpDiff / 5) * 5);
          onTerm?.(bonus, '地下格斗女王');
          return currentValue + bonus;
        }
      }
      return currentValue;
    },
    onBeforeDamageApply: (_ctx, self, _opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small') {
          modCtx.addBonus(1, '珍意六合拳');
        } else if (modCtx.request.tier === 'medium') {
          modCtx.addBonus(2, '珍意六合拳');
        }
        if (self.flags.yuzuhaFajinDouble && modCtx.request.skillId === 'yuzuha_fajin') {
          modCtx.addMultiplier(2, '发劲·上回合拼点胜出');
        }
        return;
      }

      // role === 'defender'
      self.flags.yuzuhaHuajinTriggeredThisHit = false;
      const source = modCtx.request.source;

      if (source === 'throw_skill' || source === 'grapple_tick' || source === 'grapple_finish') {
        modCtx.addBonus(1, '地下格斗女王');
      }

      if (
        (source === 'normal_strike' || source === 'strike_skill') &&
        !self.flags.yuzuhaHuajinUsedThisTurn &&
        hasIntactLegs(self)
      ) {
        self.flags.yuzuhaHuajinUsedThisTurn = true;
        const incomingBefore = modCtx.request.isTrueDamage
          ? 0
          : estimateIncomingBeforeHuajin(modCtx);
        modCtx.addReduction(2, '化劲');
        if (!modCtx.request.isTrueDamage && incomingBefore > 0) {
          self.flags.yuzuhaHuajinTriggeredThisHit = true;
        }
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, _request, role, absorbed) => {
      if (role !== 'defender' || !self.flags.yuzuhaHuajinTriggeredThisHit) return;
      self.flags.yuzuhaHuajinTriggeredThisHit = false;
      if (finalDamage === 0 && absorbed === 0 && !ctx.state.finished) {
        ctx.observeSkill(self, 'yuzuha_tieshankao');
        ctx.log('skill', `${self.def.name}【化劲】化解了全部伤害，顺势发动【铁山靠】！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          label: '铁山靠',
          skillId: 'yuzuha_tieshankao',
        });
        if (!ctx.state.finished) {
          ctx.addNextTurnAtkMod(self, 10, '铁山靠');
        }
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealtDamage, role) => {
      if (role === 'attacker' && (tier === 'large' || tier === 'xlarge')) {
        ctx.addNextTurnAtkMod(opponent, -15, '珍意六合拳');
      }
    },
  },
};
