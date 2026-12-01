import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function releaseLimiter(ctx: CombatContext, self: FighterState, reason: string): void {
  if (!self.flags.shenLimiterActive) return;
  self.flags.shenLimiterActive = false;
  self.flags.shenSeriousMode = true;
  ctx.log(
    'status',
    `【自我限幅解除】${reason}！${self.def.name} 解除实力压制，恢复完整 ${self.baseAtk} 基础 ATK 并解锁【一击定音】！`,
  );
}

function checkLimiterRelease(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  incomingMultiplier = 1,
): void {
  if (!self.flags.shenLimiterActive || ctx.state.finished) return;
  if (self.hp <= 13) {
    releaseLimiter(ctx, self, '自身 HP ≤ 13');
  } else if (opponent.turnBonusAtk >= 30) {
    releaseLimiter(ctx, self, `${opponent.def.name} 单回合获得 ≥30 额外 ATK`);
  } else if (opponent.turnDamageMultiplier >= 1.5 || incomingMultiplier >= 1.5) {
    releaseLimiter(ctx, self, `${opponent.def.name} 触发伤害倍率`);
  }
}

export const shenFighter: FighterDefinition = {
  id: 'shen',
  name: '申武龙',
  title: '连接者',
  style: 'hybrid',
  baseAtk: 285,
  maxHp: 25,
  basePerception: 25,
  baseGrapple: 70,
  passives: [
    {
      name: '自我限幅',
      flavor: '我往下调一点，不然太没意思了',
      description:
        '开局处于【限幅】状态：自动将自身有效基础 ATK 主动压低至 min(285, 对手基础 ATK + 5)，以与对手对等的水准切磋。\n当自身当前 HP ≤ 13，或对手在单回合内获得 ≥30 点额外 ATK 或触发伤害倍率（≥1.5 倍）时，立即解除【限幅】，恢复完整 285 基础 ATK 并解锁【一击定音】。',
    },
    {
      name: '连接者的“原理”',
      flavor: '不是力气大，只是发力的原理不同',
      description:
        '卸除蛮力：对手获得的本回合额外 ATK 增益对申武龙仅生效一半（向下取整），且对手对申武龙造成的常规伤害倍率（如 ×1.5、×2、×3）全部无效（按 1 倍结算）。\n千年呼吸：自身免疫流血效果，且眩晕解除阈值不因 HP 降低而提高（固定为 35）。\n同拍轻拂：本回合拼点胜出时，若双方拼点纯骰点的个位数字相同，或自身拼点纯骰点为豹子数（11/22/…/99），本次攻击改为发动【原理轻拂】。',
    },
  ],
  skills: [
    {
      id: 'shen_principle_flick',
      name: '原理·拂击',
      flavor: '重心偏了半寸哦',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，≥85 才释放失败。\n释放成功造成 3+1d3 点打击伤害，并使对手下回合 ATK -10（解除【限幅】后，改为永久降低对手 3 点基础 ATK）。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_principle_flick', name: '原理·拂击', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log('skill', `${self.def.name} 轻描淡写挥出【原理·拂击】！【3+1d3(${r})=${raw}】打击伤害！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '原理·拂击',
        });
        if (dealt > 0 && !ctx.state.finished) {
          if (self.flags.shenSeriousMode) {
            opponent.baseAtk = Math.max(1, opponent.baseAtk - 3);
            ctx.log(
              'status',
              `【原理·拂击】解除限幅发力：${opponent.def.name} 基础 ATK 永久 -3（当前 ${opponent.baseAtk}）！`,
            );
          } else {
            ctx.addNextTurnAtkMod(opponent, -10, '原理·拂击');
          }
        }
      },
    },
    {
      id: 'shen_principle_counter',
      name: '原理·破势',
      flavor: '发力之前，胜负就定了',
      category: 'throw',
      phase: 'post_buff',
      ct: 5,
      priority: 7,
      description:
        '在对手状态与常规增益阶段之后发动。\n对手进行一次 1d100 察觉判定，≥80 则释放失败。\n消除对手本回合全部额外 ATK，并对对手造成 2+1d4 点投技伤害；若本次实际消除了对手的额外 ATK，本回合自身拼点自动胜利。',
      execute: (ctx, self, opponent) => {
        checkLimiterRelease(ctx, self, opponent);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_principle_counter', name: '原理·破势', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) return;
        const hadBonus = opponent.turnBonusAtk > 0;
        if (hadBonus) {
          ctx.clearTurnBonusAtk(opponent);
          self.flags.autoWinClashThisTurn = true;
        }
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log(
          'skill',
          `${self.def.name}【原理·破势】瓦解发力！${hadBonus ? '清空对手额外 ATK 并锁定拼点自动胜利，' : ''}借势造成【2+1d4(${r})=${raw}】投技伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '原理·破势',
        });
      },
    },
    {
      id: 'shen_decisive_blow',
      name: '一击定音',
      flavor: '好了，热身到此为止',
      category: 'strike',
      ct: 7,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description:
        '无法被封锁/破解。\n一场比赛只能使用一次，仅在解除【限幅】后可用。\n对手进行一次 1d100 察觉判定，≥90 则释放失败。\n本回合自身获得 +20 额外 ATK，对对手造成 6+1d3 点无视护甲真实伤害，并附加一次小型肢体破坏。',
      canUse: (_ctx, self) => Boolean(self.flags.shenSeriousMode),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_decisive_blow', name: '一击定音', category: 'strike' },
          90,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 20, '一击定音');
        const r = ctx.rng.d(3);
        const raw = 6 + r;
        ctx.log('skill', `${self.def.name} 施放【一击定音】！ATK +20，【6+1d3(${r})=${raw}】无视护甲真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '一击定音',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, undefined, 'minor');
        }
      },
    },
    {
      id: 'shen_light_brush',
      name: '原理轻拂',
      flavor: '举重若轻的一拂',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·拼点同拍共鸣',
      description: '无视护甲与常规减伤，对对手造成 4 点真实伤害，并永久降低对手 5 点基础 ATK。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (ctx, self, opponent) => {
      self.flags.shenLimiterActive = true;
      self.flags.halveOpponentTurnBonusAtk = true;
      self.flags.immuneToBleed = true;
      self.flags.flatStunThreshold = true;
      const cap = Math.min(285, opponent.baseAtk + 5);
      ctx.log(
        'status',
        `【自我限幅】${self.def.name} 主动压低输出至 ${cap}（min(285, ${opponent.def.name} 基础 ATK + 5)），以对等水准切磋`,
      );
    },
    onTurnStart: (ctx, self, opponent) => {
      checkLimiterRelease(ctx, self, opponent);
    },
    onPostSkillPhase: (ctx, self, opponent) => {
      checkLimiterRelease(ctx, self, opponent);
    },
    getEffectiveStat: (_ctx, self, opponent, stat, currentValue, _reason, onTerm) => {
      if (stat === 'atk' && self.flags.shenLimiterActive) {
        const cap = Math.min(self.baseAtk, opponent.baseAtk + 5);
        if (self.baseAtk > cap) {
          const delta = cap - self.baseAtk;
          onTerm?.(delta, '自我限幅');
          return currentValue + delta;
        }
      }
      return currentValue;
    },
    onClashResolved: (_ctx, self, _opponent, info) => {
      if (!info.won || info.selfRoll === undefined || info.oppRoll === undefined) return;
      const sameOnes = info.selfRoll % 10 === info.oppRoll % 10;
      const isRepdigit =
        info.selfRoll >= 11 && info.selfRoll <= 99 && info.selfRoll % 11 === 0;
      if (sameOnes || isRepdigit) {
        const triggerReason = isRepdigit
          ? `豹子出目 ${info.selfRoll}`
          : `个位同拍（${info.selfRoll} / ${info.oppRoll}）`;
        self.customAttackOverride = (innerCtx, attacker, defender) => {
          innerCtx.log(
            'skill',
            `【同拍轻拂】${triggerReason}触发共鸣！${attacker.def.name} 举重若轻发动【原理轻拂】：4 点真实伤害并永久降低 ${defender.def.name} 5 点基础 ATK！`,
          );
          innerCtx.dealDamage({
            attackerId: attacker.side,
            defenderId: defender.side,
            amount: 4,
            source: 'other',
            isTrueDamage: true,
            ignoreArmor: true,
            label: '原理轻拂',
          });
          if (!innerCtx.state.finished) {
            defender.baseAtk = Math.max(1, defender.baseAtk - 5);
            innerCtx.log(
              'status',
              `【原理轻拂】${defender.def.name} 发力结构受挫，基础 ATK 永久 -5（当前 ${defender.baseAtk}）！`,
            );
          }
        };
      }
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role !== 'defender') return;
      checkLimiterRelease(ctx, self, opponent, modCtx.multiplier);
      if (modCtx.multiplier > 1) {
        ctx.log(
          'status',
          `【连接者的“原理”·卸除蛮力】${self.def.name} 化去 ×${modCtx.multiplier} 伤害倍率，按 1 倍结算！`,
        );
        modCtx.multiplier = 1;
        modCtx.multiplierItems = [];
      }
    },
    onAfterDamageApply: (ctx, self, opponent, _finalDamage, _req, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        checkLimiterRelease(ctx, self, opponent);
      }
    },
  },
};
