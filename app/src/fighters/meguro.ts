import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createJudoMountGrapple(): GrappleSpec {
  return {
    id: 'meguro_judo_mount',
    name: '柔道骑乘',
    flavor: '疯掉的他根本不在乎柔道技巧，只想让对手感到痛苦',
    duration: Infinity,
    escapeThreshold: 50,
    escapeCompare: '>',
    damagePerTurn: 1,
    onEscapeCheckPassed: (ctx: CombatContext, controller: FighterState, victim: FighterState) => {
      ctx.log('grapple', `${victim.def.name} 挣扎反击，对 ${controller.def.name} 造成 1 点伤害！`);
      ctx.dealDamage({
        attackerId: victim.side,
        defenderId: controller.side,
        amount: 1,
        source: 'other',
        label: '柔道骑乘反震',
      });
      controller.counters.judoMountSelfDmg = (controller.counters.judoMountSelfDmg ?? 0) + 1;
      if (controller.counters.judoMountSelfDmg >= 3) {
        controller.counters.judoMountSelfDmg = 0;
        ctx.log('grapple', `${controller.def.name} 在骑乘中累计承受 3 点反击伤害，解除【柔道骑乘】！`);
        return true;
      }
      ctx.log(
        'grapple',
        `${controller.def.name} 仍死死压制（反震累计 ${controller.counters.judoMountSelfDmg}/3）`,
      );
      return false;
    },
  };
}

export const meguroFighter: FighterDefinition = {
  id: 'meguro',
  hasThrowResistance: true,
  name: '目黑 正树',
  title: '哭泣者',
  style: 'throw',
  baseAtk: 250,
  maxHp: 23,
  basePerception: 0,
  baseGrapple: 40,
  passives: [
    {
      name: '哭泣者',
      flavor: '嘻嘻……嘻',
      description:
        '免疫所有肢体破坏；自身处于流血状态时，ATK +10；HP 归零后不会立即败北，此后自身受到的伤害改为削减基础 ATK（小伤害 -15、中伤害随机 -15 或 -20、大伤害 -20、特大伤害进行 1d2 判定：掷出 1 时 -30，掷出 2 时直接败北），当自身基础 ATK ≤ 200 时判负。',
    },
    {
      name: '狂躁柔道',
      flavor: '杀死过柔道奥运冠军的技巧',
      description:
        '自身受到投技技能伤害 -2，自身造成的投技技能伤害 +1；释放投技【柔道·投】后，若对手抗组技察觉判定 ≤ 60，则立即带入组技【柔道骑乘】。',
    },
  ],
  defaultGrapple: (_ctx, self) => {
    self.counters.judoMountSelfDmg = 0;
    return createJudoMountGrapple();
  },
  skills: [
    {
      id: 'meguro_judo_throw',
      name: '柔道·投',
      flavor: '基本功',
      category: 'throw',
      ct: 3,
      priority: 4,
      description:
        '对手进行 1d100 察觉判定，若 > 85 则本次技能释放失败；成功时对对手造成 1+2d3 点投技伤害，若实际造成伤害 ≥ 6 点，则自身本回合攻击拼点自动胜利。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'meguro_judo_throw', name: '柔道·投', category: 'throw' },
          85,
          '>',
        );
        if (perceived) return;
        const r = ctx.rng.rollDice(2, 3);
        const raw = 1 + r.total;
        ctx.log('skill', `【柔道·投】命中！【1+2d3(${r.rolls.join('+')})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '柔道·投',
        });
        if (dealt >= 6 && !ctx.state.finished) {
          self.flags.autoWinClashThisTurn = true;
          ctx.log('skill', `【柔道·投】造成 ≥ 6 点伤害，本回合攻击拼点自动胜利！`);
        }
        if (!ctx.state.finished && !ctx.state.activeGrapple) {
          const followCheck = ctx.rollPerceptionFor(opponent, 'anti_grapple');
          if (followCheck.total <= 60) {
            ctx.log('grapple', `【狂躁柔道】触发（${opponent.def.name} 察觉 ${followCheck.total} ≤ 60），带入【柔道骑乘】！`);
            self.counters.judoMountSelfDmg = 0;
            ctx.startGrapple(self, opponent, createJudoMountGrapple());
          }
        }
      },
    },
    {
      id: 'meguro_painful_strike',
      name: '痛苦击打',
      flavor: '对目黑的对手来说并不友好',
      category: 'throw',
      ct: 5,
      priority: 6,
      description:
        '自身本回合获得 +25 额外 ATK；对手进行 1d100 察觉判定，若 ≤ 80，则在本回合结束时先对对手造成 2 点投技伤害，随后再对对手与自身各造成 1 次特大伤害 ×2（基础 8 点伤害）。',
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 25, '痛苦击打');
        ctx.log('skill', `${self.def.name}【痛苦击打】获得 +25 本回合额外 ATK`);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'meguro_painful_strike', name: '痛苦击打', category: 'throw' },
          80,
          '>',
        );
        if (!perceived) {
          self.flags.painfulStrikeTriggered = true;
        }
      },
    },
    {
      id: 'meguro_judo_mount',
      name: '柔道骑乘',
      flavor: '疯掉的他根本不在乎柔道技巧，只想让对手感到痛苦',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 投技追击',
      description:
        '发动默认组技或投技追击时（对手抗组技察觉 ≤ 60）进入，持续至解除：每回合对对手造成 1 点伤害；每回合对手进行抗组技察觉判定，若 > 50 不会立刻挣脱，而是对自身造成 1 点伤害，累计受到 3 点伤害后解除【柔道骑乘】。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToLimbBreak = true;
      self.flags.overflowDamageBurnsAtk = true;
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, _reason, onTerm) => {
      if (stat === 'atk' && self.bleedTurns > 0) {
        onTerm?.(10, '哭泣者·流血加攻');
        return currentValue + 10;
      }
      return currentValue;
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'defender' && modCtx.request.source === 'throw_skill') {
        modCtx.addReduction(2, '狂躁柔道·投技抗性');
      }
      if (role === 'attacker' && modCtx.request.source === 'throw_skill') {
        modCtx.addBonus(1, '狂躁柔道·投技加成');
      }
      if (role === 'defender' && self.flags.damageBurnsAtk && modCtx.request.tier) {
        const tier = modCtx.request.tier;
        if (tier === 'small') {
          modCtx.setFixed(3, '哭泣者·ATK-15');
        } else if (tier === 'medium') {
          const medRoll = ctx.rng.d(2);
          modCtx.setFixed(medRoll === 1 ? 3 : 4, `哭泣者·ATK-${medRoll === 1 ? 15 : 20}(1d2:${medRoll})`);
        } else if (tier === 'large') {
          modCtx.setFixed(4, '哭泣者·ATK-20');
        } else if (tier === 'xlarge') {
          const lethalRoll = ctx.rng.d(2);
          ctx.log(
            'status',
            `【哭泣者】特大伤害生死判定【1d2：${lethalRoll}】→ ${lethalRoll === 2 ? '承受不住，被彻底击毙！' : '撑住未倒，改为削减 30 点基础 ATK！'}`,
          );
          if (lethalRoll === 2) {
            modCtx.cancelDamage = true;
            ctx.forceWin(opponent.side, `${self.def.name} 在【哭泣者】状态下被彻底击毙`);
          } else {
            modCtx.setFixed(6, '哭泣者·ATK-30');
          }
        }
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.painfulStrikeTriggered && !ctx.state.finished) {
        self.flags.painfulStrikeTriggered = false;
        ctx.log('skill', `【痛苦击打】回合末爆发！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'throw_skill',
          label: '痛苦击打（追加摔）',
        });
        if (!ctx.state.finished) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 8,
            tier: 'xlarge',
            source: 'normal_strike',
            label: '痛苦击打（双败特大×2）',
          });
        }
        if (!ctx.state.finished) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 8,
            tier: 'xlarge',
            source: 'self',
            label: '痛苦击打（自伤特大×2）',
          });
        }
      }
      self.flags.painfulStrikeTriggered = false;
    },
    onLethal: (ctx, self) => {
      if (self.flags.damageBurnsAtk) {
        return self.baseAtk > 200;
      }
      if (self.baseAtk <= 200) return false;
      self.flags.damageBurnsAtk = true;
      self.hp = 0;
      ctx.log('status', `【哭泣者】发动！${self.def.name} HP 归零后不倒，后续受伤改为削减基础 ATK（≤200 时失败）！`);
      return true;
    },
  },
};
