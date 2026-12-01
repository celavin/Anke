import type { FighterDefinition } from '../engine/types';

export const kogaFighter: FighterDefinition = {
  id: 'koga',
  name: '成岛 光我',
  title: '拳眼',
  style: 'hybrid',
  baseAtk: 260,
  maxHp: 22,
  basePerception: 25,
  baseGrapple: 35,
  passives: [
    {
      name: '拳眼',
      flavor: '我看清你的动作了！',
      description:
        '自身受到的 1 个小伤害、1 个大伤害视为回避；对本场已经见过一次的对手技能，自身察觉额外 +20；成功识破对手技能或回避对手攻击后，下回合获得 +15 额外 ATK 并获得 1 点护甲（上限 3 点）；自身 HP > 8 且本回合拼点暂时落后时，可进行 1d100 察觉判定，≥ 60 则重掷拼点（每回合限 1 次）。',
    },
    {
      name: '杂食成长·新星',
      flavor: '哪怕只有一点点，我也在变强',
      description:
        '每回合结束时（未处于眩晕或组技压制），基础 ATK 永久 +2（本场最多 +16）；造成小伤害时伤害 +1 且下回合 ATK +10；造成中伤害时获得 1 点护甲（上限 3 点）；造成大伤害时使对手下回合 ATK -10；造成特大伤害时追加 3 点打击伤害（铁碎）。',
    },
  ],
  skills: [
    {
      id: 'koga_crescent_kick',
      name: '三日月蹴',
      flavor: '瞄准肝脏，击穿下盘防线',
      category: 'strike',
      ct: 3,
      priority: 5,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 75 则释放失败；成功造成 3+1d2 点打击伤害并使对手下回合 ATK -15；若对手本场已吃过【三日月蹴】，额外造成 1 点真实伤害。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'koga_crescent_kick', name: '三日月蹴', category: 'strike' },
          75,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(2);
        const raw = 3 + r;
        const alreadyHit = Boolean(self.flags.kogaCrescentHitOnce);
        ctx.log('skill', `${self.def.name} 施放【三日月蹴】命中肝脏！【3+1d2(${r})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '三日月蹴',
        });
        if (dealt > 0 && !ctx.state.finished) {
          self.flags.kogaCrescentHitOnce = true;
          ctx.addNextTurnAtkMod(opponent, -15, '三日月蹴·肝击');
          ctx.log('status', `${opponent.def.name} 受到肝击震荡，下回合 ATK -15！`);
          if (alreadyHit) {
            ctx.log('skill', `【三日月蹴】旧伤重击，额外造成 1 点真实伤害！`);
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: 1,
              source: 'other',
              isTrueDamage: true,
              label: '三日月蹴（旧伤真伤）',
            });
          }
        }
      },
    },
    {
      id: 'koga_brazilian_kick',
      name: '巴西踢',
      flavor: '变轨突袭，防不胜防',
      category: 'strike',
      ct: 4,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 则释放失败；成功时本回合自身获得 +20 额外 ATK，且本回合自身造成的小伤害、中伤害均视为大伤害。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'koga_brazilian_kick', name: '巴西踢', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 20, '巴西踢');
        self.flags.kogaBrazilKickThisTurn = true;
        ctx.log('skill', `${self.def.name}【巴西踢】变轨压制！本回合 ATK +20，小/中伤害均视为大伤害！`);
      },
    },
    {
      id: 'koga_weeping_willow',
      name: '二虎流·操流型·柳',
      flavor: '顺势卸力，以柔化刚',
      category: 'status',
      phase: 'status',
      ct: 4,
      priority: 7,
      description:
        '本回合自身获得 1 点护甲且受到敌方非流血伤害 -2；若本回合拼点失败，回合末借力反摔对手造成 3 点投技伤害，并使自身下回合获得 +15 额外 ATK。',
      execute: (ctx, self) => {
        self.flags.kogaWeepingWillowThisTurn = true;
        self.armor += 1;
        ctx.log(
          'skill',
          `${self.def.name} 架起【二虎流·操流型·柳】！获得 1 点护甲（当前 ${self.armor}），本回合敌方非流血伤害 -2，拼点失利时借力反摔！`,
        );
      },
    },
    {
      id: 'koga_ironbreaker',
      name: '二虎流·金刚型·铁碎',
      flavor: '王马先生，这一拳我学会了！',
      category: 'strike',
      ct: 5,
      priority: 5,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 则释放失败；成功时本回合获得 +20 额外 ATK 并造成 3+1d4 点打击伤害；若自身 HP ≤ 12，转为真实伤害且对手抗异常察觉 ≤ 50 时眩晕。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'koga_ironbreaker', name: '二虎流·金刚型·铁碎', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 20, '二虎流·金刚型·铁碎');
        const r = ctx.rng.d(4);
        const raw = 3 + r;
        const clutch = self.hp <= 12;
        ctx.log(
          'skill',
          `${self.def.name} 轰出【二虎流·金刚型·铁碎】！本回合 ATK +20，【3+1d4(${r})=${raw}】${clutch ? '（折膝决胜·真伤）' : ''}`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: clutch,
          label: '二虎流·金刚型·铁碎',
        });
        if (clutch && dealt > 0 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 50) {
            ctx.log('status', `【金刚型·铁碎】重创震晕：${opponent.def.name} 察觉【${check.total} ≤ 50】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'koga_kureishi_escape',
      name: '暮石流防寝·脱身',
      flavor: '绝不让你拖入地面',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '组技防反（被动）',
      description:
        '陷入对手组技时，自身抗组技察觉额外 +15；成功挣脱组技后，立即对对手反击造成 2 点打击伤害并使自身下回合获得 +10 额外 ATK。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.senseFirstSeenBonus = true;
      self.counters.senseFirstSeenBonusAmount = 20;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.kogaBrazilKickThisTurn = false;
      self.flags.kogaWeepingWillowThisTurn = false;
      self.flags.kogaLostClashThisTurn = false;
      self.flags.kogaRerollTriedThisTurn = false;
    },
    getEffectiveStat: (_ctx, _self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple') {
        onTerm?.(15, '暮石流防寝·脱身');
        return currentValue + 15;
      }
      return currentValue;
    },
    onSkillPerceived: (ctx, self) => {
      ctx.addNextTurnAtkMod(self, 15, '拳眼·识破反击');
      if (self.armor < 3) {
        self.armor += 1;
      }
      ctx.log('status', `【拳眼】识破招式！${self.def.name} 下回合 ATK +15，护甲 +1（当前 ${self.armor}）！`);
    },
    onDodge: (ctx, self, _opp, role) => {
      if (role !== 'defender') return;
      ctx.addNextTurnAtkMod(self, 15, '拳眼·闪避反击');
      if (self.armor < 3) {
        self.armor += 1;
      }
      ctx.log('status', `【拳眼】闪避捕捉破绽！${self.def.name} 下回合 ATK +15，护甲 +1（当前 ${self.armor}）！`);
    },
    onRerollClash: (ctx, self) => {
      if (self.hp <= 8 || self.flags.kogaRerollTriedThisTurn) return undefined;
      self.flags.kogaRerollTriedThisTurn = true;
      const check = ctx.rollPerceptionFor(self, 'normal');
      if (check.total >= 60) {
        const reroll = ctx.rng.d(self.def.combatDieSides ?? 100);
        ctx.log('clash', `【拳眼看穿】察觉【${check.total} ≥ 60】，${self.def.name} 重掷拼点 → 新出目 ${reroll}！`);
        return reroll;
      }
      return undefined;
    },
    onGrappleEscaped: (ctx, self, controller) => {
      if (ctx.state.finished) return;
      ctx.log('grapple', `【暮石流防寝·脱身】${self.def.name} 挣脱反击，对 ${controller.def.name} 造成 2 点打击伤害，下回合 ATK +10！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: controller.side,
        amount: 2,
        source: 'other',
        label: '暮石流防寝·脱身反击',
      });
      if (!ctx.state.finished) {
        ctx.addNextTurnAtkMod(self, 10, '暮石流防寝·脱身');
      }
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender') {
        const updated = slots.map((s) => ({ ...s }));
        const smIdx = updated.findIndex((s) => s.kind === 'small');
        if (smIdx >= 0) {
          updated[smIdx] = { ...updated[smIdx], kind: 'dodge', label: '回避（拳眼）', modifiedBy: '拳眼' };
        }
        const lgIdx = updated.findIndex((s) => s.kind === 'large');
        if (lgIdx >= 0) {
          updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（拳眼）', modifiedBy: '拳眼' };
        }
        return updated;
      }
      if (self.flags.kogaBrazilKickThisTurn) {
        return slots.map((s) =>
          s.kind === 'small' || s.kind === 'medium'
            ? { ...s, kind: 'large', label: '大伤害（巴西踢）', modifiedBy: '巴西踢' }
            : s,
        );
      }
      return slots;
    },
    onClashResolved: (_ctx, self, _opp, info) => {
      if (!info.won) {
        self.flags.kogaLostClashThisTurn = true;
      }
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.tier === 'small') {
        modCtx.addBonus(1, '杂食成长·新星');
      }
      if (
        role === 'defender' &&
        self.flags.kogaWeepingWillowThisTurn &&
        modCtx.request.source !== 'bleed' &&
        modCtx.request.source !== 'self'
      ) {
        modCtx.addReduction(2, '二虎流·操流型·柳');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'small') {
        ctx.addNextTurnAtkMod(self, 10, '杂食成长·连击节奏');
      } else if (tier === 'medium') {
        if (self.armor < 3) {
          self.armor += 1;
          ctx.log('status', `【杂食成长·不坏】稳固架势，${self.def.name} 获得 1 点护甲（当前 ${self.armor}）！`);
        }
      } else if (tier === 'large') {
        ctx.addNextTurnAtkMod(opponent, -10, '杂食成长·精准点打');
      } else if (tier === 'xlarge') {
        ctx.log('skill', `【杂食成长·追击铁碎】乘胜追击，额外对 ${opponent.def.name} 造成 3 点打击伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'other',
          label: '杂食成长·追击铁碎',
        });
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.kogaWeepingWillowThisTurn && self.flags.kogaLostClashThisTurn && !ctx.state.finished) {
        ctx.log('skill', `【二虎流·操流型·柳】借力反摔！对 ${opponent.def.name} 造成 3 点投技伤害，下回合自身 ATK +15！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'other',
          label: '二虎流·操流型·柳（借力反摔）',
        });
        if (!ctx.state.finished) {
          ctx.addNextTurnAtkMod(self, 15, '二虎流·操流型·柳');
        }
      }

      const grappledByOpp = Boolean(ctx.state.activeGrapple && ctx.state.activeGrapple.controller !== self.side);
      if (!ctx.state.finished && !self.stunned && !grappledByOpp) {
        const grown = self.counters.kogaGrowth ?? 0;
        if (grown < 16) {
          const gain = Math.min(2, 16 - grown);
          self.counters.kogaGrowth = grown + gain;
          self.baseAtk += gain;
          ctx.log(
            'status',
            `【杂食成长·新星】${self.def.name} 实战蜕变！基础 ATK +${gain}（当前 ${self.baseAtk}，成长 ${self.counters.kogaGrowth}/16）`,
          );
        }
      }
    },
  },
};
