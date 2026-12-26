import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function endAdvanceIfNeeded(ctx: CombatContext, self: FighterState): void {
  if (!self.flags.advanceActive || self.hp > 5) return;
  self.flags.advanceActive = false;
  self.baseAtk = Math.max(1, self.baseAtk - 10);
  ctx.log('status', `${self.def.name} HP(${self.hp}) ≤ 5，【凭神】失效（ATK -10）！`);
}

function createWaterSkyGrapple(self: FighterState): GrappleSpec {
  const adv = Boolean(self.flags.advanceActive);
  return {
    id: 'ohma_water_sky',
    name: '水天型组技',
    duration: adv ? 3 : 4,
    escapeThreshold: 70,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 4,
    onFinish: (ctx: CombatContext, controller: FighterState, victim: FighterState) => {
      ctx.dealDamage({
        attackerId: controller.side,
        defenderId: victim.side,
        amount: 6,
        source: 'grapple_finish',
        label: '水天型组技（终结）',
      });
      if (!ctx.state.finished) {
        ctx.applyLimbBreak(victim);
      }
    },
  };
}

function rollOhmaFireHeaven(ctx: CombatContext, self: FighterState, upgradedName: string): boolean {
  if (!self.flags.ohmaFirstSkillUpgraded) {
    self.flags.ohmaFirstSkillUpgraded = true;
    ctx.log('skill', `【极·缩地】首次发动技能必定升级 → 【${upgradedName}】！`);
    return true;
  }
  const check = ctx.rollPerceptionFor(self, 'normal');
  const ok = check.total >= 50;
  ctx.log('skill', `【火天】升级判定【${check.total}】${ok ? `≥ 50 → 【${upgradedName}】！` : '< 50 未升级'}`);
  return ok;
}

export const ohmaFighter: FighterDefinition = {
  id: 'ohma',
  hasThrowResistance: true,
  name: '十鬼蛇 王马',
  title: '阿修罗',
  style: 'hybrid',
  baseAtk: 270,
  maxHp: 21,
  basePerception: 20,
  baseGrapple: 55,
  passives: [
    {
      name: '阿修罗',
      flavor: '地狱中的战神',
      description: [
        '自身造成的所有小伤害视为中伤害。',
        '自身造成大伤害时本次伤害 +1。',
        '自身造成特大伤害时恢复 1 点 HP。',
        '对手本场首次大成功时强制重判。',
      ].join('\n'),
    },
    {
      name: '二虎流·王马',
      flavor: '谢谢你，二虎',
      description: [
        '金刚：技能阶段结束时，若对手本回合获得额外 ATK，发动【二虎流·金刚】。',
        '极·抱骨：肢体破坏伤害减半，不会因此直接败北。',
        '水天：对手 HP ≤ 14 时，若对手回避，改为发动【水天型组技】。',
        '极·水镜：察觉挣脱组技时，用同一招反绞，当回合结算第 1 回合。',
        '操流：受到打击或投技技能伤害时发动【二虎流·操流】。',
        '极·傀儡：首次濒死时保留 1 点 HP，撑到下回合结束，期间不会倒下。再下一回合开始时判负。',
        '火天：受到的 1 个大伤害格视为回避。施放可升级技能时，若自身察觉判定 ≥ 50，则升级。',
        '极·缩地：回避本场首次来袭的打击技能。本场首次施放可升级技能必定升级。',
      ].join('\n'),
    },
  ],
  defaultGrapple: (_ctx, self) => createWaterSkyGrapple(self),
  customGrapples: {
    ohma_water_sky: (_ctx, self) => createWaterSkyGrapple(self),
  },
  skills: [
    {
      id: 'ohma_advance',
      name: '二虎流奥义·凭神',
      flavor: '加快血液的流动',
      category: 'status',
      phase: 'status',
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '无法被封锁/破解。',
        'HP > 5，且已受伤或双方基础 ATK 相差 ≤ 10 时可用。',
        '基础 ATK +10，普通打击伤害 ×1.5，打击与投技技能伤害 +1。',
        '【水天型组技】持续回合 -1。',
        '每回合开始时受到 1 点非致命真实伤害。',
        'HP ≤ 5 时立即解除，移除上述加成。',
      ].join('\n'),
      canUse: (_ctx, self, opponent) =>
        self.hp > 5 && (self.hp < self.maxHp || Math.abs(self.baseAtk - opponent.baseAtk) <= 10),
      execute: (ctx, self) => {
        self.flags.advanceActive = true;
        self.baseAtk += 10;
        ctx.log('skill', `【二虎流奥义·凭神】发动！${self.def.name} 基础 ATK +10（当前 ${self.baseAtk}），打击伤害 ×1.5！`);
      },
    },
    {
      id: 'ohma_ironbreaker',
      name: '金刚型·铁碎',
      flavor: '铁碎，可不是名词啊。',
      category: 'strike',
      ct: 3,
      priority: 4,
      description: [
        '本回合获得 +10 额外 ATK，且本回合自身造成的所有伤害 +2。',
        '升级为【金刚型·瞬铁碎】后，改为本回合 +20 额外 ATK 且造成的所有伤害 +3。',
      ].join('\n'),
      execute: (ctx, self) => {
        const upgraded = rollOhmaFireHeaven(ctx, self, '金刚型·瞬铁碎');
        ctx.addTurnBonusAtk(self, upgraded ? 20 : 10, upgraded ? '金刚型·瞬铁碎' : '金刚型·铁碎');
        self.flags.ironbreakerBonus = true;
        self.flags.ironbreakerUpgraded = upgraded;
      },
    },
    {
      id: 'ohma_willow',
      name: '操流型·柳',
      flavor: '果然还是柳适合我',
      category: 'throw',
      ct: 4,
      priority: 5,
      description: [
        '本回合拼点自动胜利。',
        '升级为【操流型·不知火】后，额外造成 2+1d5 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        self.flags.autoWinClashThisTurn = true;
        const upgraded = rollOhmaFireHeaven(ctx, self, '操流型·不知火');
        if (upgraded) {
          const d5 = ctx.rng.d(5);
          const dmg = 2 + d5;
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: dmg,
            source: 'throw_skill',
            label: `操流型·不知火(2+1d5:${d5})`,
          });
        } else {
          ctx.log('skill', `【操流型·柳】借力打力，本回合拼点自动胜利！`);
        }
      },
    },
    {
      id: 'ohma_bind_pisces',
      name: '水天型·捻切地藏',
      flavor: '反折，关节锁',
      category: 'grapple',
      phase: 'status',
      ct: 6,
      priority: 7,
      description: [
        '回合开始优先发动。',
        '对手进行 1d100 察觉判定，≥ 60 则释放失败。',
        '升级为【炎水·捻切地藏】后，免除对手察觉判定，跳过入场组技对拼和首次察觉挣脱判定。',
        '对手为打击系时，造成 2 点打击伤害并发动【水天型组技】。',
        '否则对手基础察觉永久 -3，自身本回合额外 ATK +30。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const upg = rollOhmaFireHeaven(ctx, self, '炎水·捻切地藏');
        if (!upg) {
          if (ctx.checkSkillPerception(self, opponent, { id: 'ohma_bind_pisces', name: '水天型·捻切地藏', category: 'grapple' }, 60, '>=')) {
            return;
          }
        }
        if (opponent.def.style === 'strike') {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'strike_skill',
            label: upg ? '捻切地藏·炎水' : '水天型·捻切地藏',
          });
          if (!ctx.state.finished && !ctx.state.activeGrapple) {
            ctx.startGrapple(self, opponent, createWaterSkyGrapple(self), { unblockableThisTurn: upg });
          }
        } else {
          opponent.basePerception = Math.max(0, opponent.basePerception - 3);
          ctx.addTurnBonusAtk(self, 30, upg ? '捻切地藏·炎水' : '水天型·捻切地藏');
          ctx.log('skill', `【水天型·捻切地藏】压制对手！${opponent.def.name} 基础察觉 -3，${self.def.name} +30 额外ATK！`);
        }
      },
    },
    {
      id: 'ohma_stardrop',
      name: '操流型·星落',
      flavor: '哼，这我也做得到。',
      category: 'throw',
      ct: 7,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 65 则释放失败且自身受到 2 点真实伤害。',
        '造成 1d12 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'ohma_stardrop', name: '操流型·星落', category: 'throw' }, 65, '>=')) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            label: '星落失手反噬',
          });
          return;
        }
        const d12 = ctx.rng.d(12);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: d12,
          source: 'throw_skill',
          label: `操流型·星落(1d12:${d12})`,
        });
      },
    },
    {
      id: 'ohma_water_sky',
      name: '水天型组技',
      flavor: '让对手感受如同溺水般的恐惧',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 对手HP≤14回避替换',
      description: [
        '持续 4 回合。对手察觉判定 > 70 时挣脱。',
        '每回合造成 1 点伤害，对手基础 ATK -4。',
        '完整终结时造成 6 点伤害并附加【肢体破坏】。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ohma_indestructible',
      name: '金刚型·不坏',
      flavor: '挡住了！',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·每回合首次受击前',
      description: '每回合首次受到对手非流血伤害前，自身获得 1 点护甲。',
      execute: () => {},
    },
    {
      id: 'ohma_niko_kongo',
      name: '二虎流·金刚',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·技能阶段后',
      description: [
        '本回合获得（对手额外 ATK - 10）点额外 ATK，最低为 0。',
        '本回合受到的敌方非流血伤害 -1。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ohma_niko_soryu',
      name: '二虎流·操流',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·受技能伤',
      description: '本次伤害减少 1+1d3 点。',
      execute: () => {},
    },
    {
      id: 'ohma_demonsbane',
      name: '二虎流奥义·鬼鏖',
      flavor: '抱歉…… 二虎。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动反击（一场1次）',
      description: [
        '一场比赛只能使用一次。',
        '对手以冷却最长的打击技能命中自身且该技能 CT > 5，或自身即将受到致命伤害时发动。',
        '抵消本次伤害，反击造成原伤害 +2 点打击伤害。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.halfLimbBreakDamage = true;
      self.flags.immuneToLimbBreakKo = true;
    },
    onHpLost: endAdvanceIfNeeded,
    onTurnStart: (ctx, self) => {
      self.flags.kongoDamageReduction = false;
      self.flags.ironbreakerBonus = false;
      self.flags.ironbreakerUpgraded = false;
      self.flags.ohmaIndestructibleUsedThisTurn = false;

      endAdvanceIfNeeded(ctx, self);
      if (self.flags.advanceActive) {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 1,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '凭神反噬',
        });
      }
    },
    // 金刚只读技能阶段结束时对手的本回合额外 ATK。正值不足 10 时加攻为 0，减伤仍生效。
    onPostSkillPhase: (ctx, self, opponent) => {
      if (opponent.turnBonusAtk > 0) {
        const gain = Math.max(0, opponent.turnBonusAtk - 10);
        if (gain > 0) {
          ctx.addTurnBonusAtk(self, gain, '二虎流·金刚');
        }
        self.flags.kongoDamageReduction = true;
        ctx.observeSkill(self, 'ohma_niko_kongo');
        ctx.log('skill', `【二虎流·金刚】响应对手增益，获得 +${gain} ATK 且本回合受伤 -1！`);
      }
    },
    onDirectSkillIncoming: (_ctx, defender, _attacker, req) => {
      if (!defender.flags.ohmaFirstStrikeSkillDodged && req.source === 'strike_skill') {
        defender.flags.ohmaFirstStrikeSkillDodged = true;
        return true;
      }
      return false;
    },
    onModifyDamageTable: (_ctx, _self, opponent, slots, role) => {
      if (role === 'defender') {
        const updated = slots.map((s) => ({ ...s }));
        const idx = updated.findIndex((s) => s.kind === 'large');
        if (idx >= 0) {
          updated[idx] = { ...updated[idx], kind: 'dodge', label: '回避（火天）', modifiedBy: '火天' };
        }
        return updated;
      }
      return slots.map((s) => {
        if (s.kind === 'small') {
          return { ...s, kind: 'medium', label: '中伤害（阿修罗）', modifiedBy: '阿修罗' };
        }
        if (s.kind === 'dodge' && opponent.hp <= 14) {
          return {
            ...s,
            kind: 'custom_grapple',
            label: '水天型组技',
            customId: 'ohma_water_sky',
            modifiedBy: '水天',
          };
        }
        return s;
      });
    },
    onGrappleEscaped: (ctx, self, controller, escapedSpec) => {
      if (ctx.state.finished || ctx.state.activeGrapple) return;
      ctx.log(
        'grapple',
        `【极·水镜】发动！${self.def.name} 察觉挣脱瞬间反手以【${escapedSpec.name}】反绞 ${controller.def.name}！`,
      );
      ctx.startGrapple(
        self,
        controller,
        {
          ...escapedSpec,
          id: `ohma_mirror_${escapedSpec.id}`,
          onEscape: undefined,
        },
        {
          skipEntryClash: true,
          resolveFirstTickImmediately: true,
        },
      );
    },
    onOpponentCrit: (ctx, self) => {
      if (self.flags.ashuraCritRerolled) return false;
      self.flags.ashuraCritRerolled = true;
      ctx.log('info', `【阿修罗】生效，强制重判对手本场比赛首次大成功！`);
      return true;
    },
    // 【鬼鏖】先处理极·缩地等直接回避。以本次实际来袭的打击技能 ID 检查最高 CT，并列均可。
    // 技能未命中时不把反击资格留给下一击。致命判定计入当前护甲，真伤或无视护甲时除外。
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'large') {
          modCtx.addBonus(1, '阿修罗·大伤加伤');
        }
        if (self.flags.ironbreakerBonus) {
          modCtx.addBonus(
            self.flags.ironbreakerUpgraded ? 3 : 2,
            self.flags.ironbreakerUpgraded ? '瞬铁碎' : '铁碎',
          );
        }
        if (self.flags.advanceActive) {
          if (modCtx.request.source === 'normal_strike') {
            modCtx.addMultiplier(1.5, '凭神');
          } else if (
            modCtx.request.source === 'strike_skill' ||
            modCtx.request.source === 'throw_skill'
          ) {
            modCtx.addBonus(1, '凭神·技能加伤');
          }
        }
        return;
      }

      if (modCtx.request.source === 'self' || modCtx.request.source === 'bleed') return;

      if (!self.flags.ohmaIndestructibleUsedThisTurn) {
        self.flags.ohmaIndestructibleUsedThisTurn = true;
        self.armor += 1;
        ctx.observeSkill(self, 'ohma_indestructible');
        ctx.log('status', `【金刚型·不坏】绷紧肌肉，抵御前获得 +1 护甲（当前 ${self.armor}）`);
      }

      const attackReduction = modCtx.flatReduction;
      if (self.flags.kongoDamageReduction) {
        modCtx.addReduction(1, '二虎流·金刚');
      }
      if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
        const d3 = ctx.rng.d(3);
        ctx.observeSkill(self, 'ohma_niko_soryu');
        modCtx.addReduction(1 + d3, `二虎流·操流(1+1d3:${d3})`);
      }

      if (!modCtx.request.uncounterable && !self.flags.ohmaDemonsbaneUsed && !self.flags._inOhmaDemonsbane) {
        const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
        // Match the engine's order: attack multiplier first, then defensive reductions.
        const defenseReduction = modCtx.flatReduction - attackReduction;
        const base = modCtx.request.isTrueDamage ? raw : raw + modCtx.flatBonus - attackReduction;
        const outgoing = Math.max(0, Math.floor(base * modCtx.multiplier));
        const estOutgoing = modCtx.request.isTrueDamage ? outgoing : Math.max(0, outgoing - defenseReduction);
        const effArmor = modCtx.request.isTrueDamage || modCtx.request.ignoreArmor ? 0 : self.armor;
        const isLethal = estOutgoing - effArmor >= self.hp;
        // Match the incoming hit itself. A dodged or failed cast must not arm a later hit.
        const strikes = modCtx.request.source === 'strike_skill'
          ? opponent.def.skills.filter(s => !s.passiveOnly && s.category === 'strike')
          : [];
        const incomingCt = strikes.find(s => s.id === modCtx.request.skillId)?.ct ?? 1;
        const counterSkill = incomingCt > 5 && strikes.every(s => (s.ct ?? 1) <= incomingCt);
        if (counterSkill || isLethal) {
          self.flags.ohmaDemonsbaneUsed = true;
          modCtx.cancelDamage = true;
          const counterDmg = Math.max(1, Math.round(estOutgoing)) + 2;
          ctx.log(
            'skill',
            `【二虎流奥义·鬼鏖】导流反打！卸除敌方来袭威力（${Math.round(estOutgoing)}）并叠加反击（+2）→ ${counterDmg} 点伤害！`,
          );
          self.flags._inOhmaDemonsbane = true;
          try {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: counterDmg,
              source: 'strike_skill',
              label: '二虎流奥义·鬼鏖',
            });
          } finally {
            self.flags._inOhmaDemonsbane = false;
          }
        }
      }
    },
    onDamageTierResolved: (ctx, self, _opp, tier, _dealt, role) => {
      if (role === 'attacker' && tier === 'xlarge' && self.hp < self.maxHp) {
        ctx.heal(self, 1, '阿修罗', { silent: true });
        ctx.log('info', `【阿修罗】特大伤害回血 +1（当前 HP ${self.hp}）`);
      }
    },
    // 极·傀儡与二虎同样保留完整的下一回合，重复濒死不延长时限。
    onLethal: (ctx, self) => {
      if (
        self.counters.loseAtTurnStart !== undefined &&
        ctx.state.turn < self.counters.loseAtTurnStart
      ) {
        self.hp = 1;
        ctx.log('status', `【极·傀儡】持续生效，${self.def.name} 凭意志强撑身躯仍未倒下！`);
        return true;
      }
      if (self.flags.ohmaPuppetUsed) return false;
      self.flags.ohmaPuppetUsed = true;
      self.hp = 1;
      const expireTurn = ctx.state.turn + 2;
      self.counters.loseAtTurnStart = expireTurn;
      ctx.log(
        'status',
        `【极·傀儡】触发！${self.def.name} 凭意志驱动身躯，强行续战一回合（将于 T${expireTurn} 开始时失效）！`,
      );
      return true;
    },
  },
};
