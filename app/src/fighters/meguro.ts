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
    // 【柔道骑乘】通过判定后由受控方反击，计数按反击次数递增，不按目黑实际损失的 HP 递增。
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
      description: [
        '免疫肢体破坏。',
        '流血时 ATK +10。',
        'HP 归零后继续战斗，受伤改扣基础 ATK。基础 ATK ≤ 200 时败北。',
        '小伤害扣 15 点。',
        '中伤害掷 1d2，掷出 1 扣 15 点，掷出 2 扣 20 点。',
        '大伤害扣 20 点。',
        '特大伤害掷 1d2，掷出 1 扣 30 点，掷出 2 立即败北。',
      ].join('\n'),
    },
    {
      name: '狂躁柔道',
      flavor: '杀死过柔道奥运冠军的技巧',
      description: [
        '受到的投技技能伤害 -2，造成的投技技能伤害 +1。',
        '默认组技为【柔道骑乘】。',
        '【柔道·投】成功后，若场上没有组技且对手抗组技察觉判定 ≤ 60，立即发动【柔道骑乘】。',
      ].join('\n'),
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
      description: [
        '对手进行 1d100 察觉判定，> 85 则释放失败。',
        '造成 1+2d3 点投技伤害，若实际造成伤害 ≥ 6 点，则自身本回合攻击拼点自动胜利。',
      ].join('\n'),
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
      description: [
        '本回合额外 ATK +25。',
        '对手进行 1d100 察觉判定，> 80 时只保留 ATK 加成。',
        '若 ≤ 80，回合末先对对手造成 2 点投技伤害，再对双方各造成一次特大伤害 ×2。',
      ].join('\n'),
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
      description: [
        '目黑每回合对对手造成 1 点伤害，持续至骑乘解除。',
        '对手每回合进行抗组技察觉判定，> 50 时反击目黑，造成 1 点伤害。',
        '对手累计反击 3 次后解除骑乘。',
      ].join('\n'),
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
    // 【哭泣者】归零后的档位转换也适用于带档位自伤。引擎以固定值 ×5 扣 ATK，未标档位的伤害按实际点数换算。
    // 特大伤害的 1d2 是对原帖受击表第 8、9 格的项目裁定，原帖未明示自伤如何套表。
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
