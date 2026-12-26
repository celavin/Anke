import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createNikoWaterSky(): GrappleSpec {
  return {
    id: 'niko_water_sky',
    name: '水天型组技',
    flavor: '水天型，基本的组技',
    duration: 4,
    escapeThreshold: 75,
    damagePerTurn: 2,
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

function rollFireHeavenUpgrade(ctx: CombatContext, self: FighterState, skillName: string): boolean {
  if (!self.flags.nikoFirstSkillUpgraded) {
    self.flags.nikoFirstSkillUpgraded = true;
    ctx.log('skill', `【极·缩地】首次发动技能必定升级 → 【${skillName}·奥义级】！`);
    return true;
  }
  const check = ctx.rollPerceptionFor(self, 'normal');
  const ok = check.total >= 50;
  ctx.log('skill', `【火天】升级判定【${check.total}】${ok ? '≥ 50 成功升级！' : '< 50 未升级'}`);
  return ok;
}

export const nikoFighter: FighterDefinition = {
  id: 'niko',
  hasThrowResistance: true,
  name: '十鬼蛇 二虎',
  title: '二虎流宗师',
  style: 'hybrid',
  baseAtk: 285,
  maxHp: 21,
  basePerception: 30,
  baseGrapple: 65,
  passives: [
    {
      name: '二虎流·二虎',
      flavor: '看好了啊，小子',
      description: [
        '金刚：对手本回合获得额外 ATK 时，自身复制等额本回合额外 ATK，且本回合自身受到的敌方非流血伤害 -1。',
        '极·抱骨：自身受到的肢体破坏伤害减半，且免疫因肢体破坏直接败北。',
        '水天：自身攻击被对手回避时，改为对对手发动【水天型组技】。',
        '极·水镜：自身进行反组技察觉判定时，若对手基础组技值高于自身当前察觉，则改用对手基础组技值。',
        '操流：自身受到对手打击系或投系技能伤害时，本次伤害 -1d3。',
        '极·傀儡：首次濒死时保留 1 点 HP，撑到下回合结束，期间不会倒下。再下一回合开始时判负。',
        '火天：自身受到的 1 个大伤害视为回避，且释放可升级技能时自身察觉判定 ≥ 50 则升级。',
        '极·缩地：回避本场首次受到的对手打击系技能，且本场首次释放可升级技能必定升级。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createNikoWaterSky(),
  customGrapples: {
    niko_water_sky: () => createNikoWaterSky(),
  },
  skills: [
    {
      id: 'niko_ironbreaker',
      name: '金刚型·铁碎',
      flavor: '基本功可要好好练练啊',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '本回合获得 +15 额外 ATK，且本回合自身造成的所有伤害 +3。',
        '触发火天升级为【瞬铁碎】时，改为本回合 +25 额外 ATK 且造成的所有伤害 +4。',
      ].join('\n'),
      execute: (ctx, self) => {
        const upg = rollFireHeavenUpgrade(ctx, self, '瞬铁碎');
        self.flags.nikoIronbreakerThisTurn = true;
        self.flags.nikoIronbreakerUpgraded = upg;
        ctx.addTurnBonusAtk(self, upg ? 25 : 15, upg ? '瞬铁碎' : '金刚型·铁碎');
      },
    },
    {
      id: 'niko_change_scenery',
      name: '操流型·転地',
      flavor: '偶尔要试试柳以外的招式啊',
      category: 'throw',
      ct: 4,
      priority: 7,
      description: '本回合拼点自动胜利，完全抵挡对手本回合造成的普通打击、打击系技能及投系技能伤害，并造成 3 点投技伤害。',
      execute: (ctx, self, opponent) => {
        self.flags.autoWinClashThisTurn = true;
        self.flags.nikoBlockDirectThisTurn = true;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'throw_skill',
          label: '操流型·転地',
        });
      },
    },
    {
      id: 'niko_bind_pisces',
      name: '水天型·双鱼之缚',
      flavor: '记住呀！水天的修炼也不能落下。',
      category: 'grapple',
      phase: 'status',
      ct: 6,
      priority: 8,
      description: [
        '回合开始优先发动。',
        '对手进行 1d100 察觉判定，≥ 60 则释放失败。',
        '升级为【炎水】后，免除对手察觉判定，跳过入场组技对拼和首次察觉挣脱判定。',
        '对手为打击系时，造成 2 点打击伤害并发动【水天型组技】。',
        '否则对手基础察觉永久 -3，自身本回合额外 ATK +30。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const upg = rollFireHeavenUpgrade(ctx, self, '炎水');
        if (!upg) {
          if (ctx.checkSkillPerception(self, opponent, { id: 'niko_bind_pisces', name: '水天型·双鱼之缚', category: 'grapple' }, 60, '>=')) {
            return;
          }
        }
        if (opponent.def.style === 'strike') {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'strike_skill',
            label: upg ? '双鱼之缚·炎水' : '水天型·双鱼之缚',
          });
          if (!ctx.state.finished && !ctx.state.activeGrapple) {
            ctx.startGrapple(self, opponent, createNikoWaterSky(), { unblockableThisTurn: upg });
          }
        } else {
          opponent.basePerception = Math.max(0, opponent.basePerception - 3);
          ctx.addTurnBonusAtk(self, 30, upg ? '双鱼之缚·炎水' : '水天型·双鱼之缚');
          ctx.log('skill', `【双鱼之缚】压制复合/投组流！${opponent.def.name} 基础察觉 -3，${self.def.name} +30 额外ATK！`);
        }
      },
    },
    {
      id: 'niko_water_sky',
      name: '水天型组技',
      flavor: '水天型，基本的组技',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '默认组技 / 攻击回避替换',
      description: [
        '持续 4 回合，每回合降低对手 4 点基础 ATK 并造成 2 点伤害（对手察觉判定 > 75 可挣脱）。',
        '完整终结时造成 6 点伤害并附加【肢体破坏】。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'niko_indestructible',
      name: '金刚型·不坏',
      flavor: '绷紧肌肉，然后格挡',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·每回合首次受击前',
      description: '每回合首次受到对手非流血伤害前，自身获得 1 点护甲。',
      execute: () => {},
    },
    {
      id: 'niko_demonsbane',
      name: '二虎流奥义·鬼鏖',
      flavor: '四系精通，才能用好哦？',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动反击（一场1次）',
      description: [
        '一场比赛只能使用一次。',
        '对手使用其主动技能中 CT 最长的一招时，若为打击或投技且 CT > 5，发动本技能。',
        '自身即将受到致命伤害时也可发动。',
        '抵消本次伤害，反击造成原伤害 +4 点打击伤害。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.halfLimbBreakDamage = true;
      self.flags.immuneToLimbBreakKo = true;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.nikoKongoDmgRed = false;
      self.flags.nikoIronbreakerThisTurn = false;
      self.flags.nikoIronbreakerUpgraded = false;
      self.flags.nikoBlockDirectThisTurn = false;
      self.flags.nikoIndestructibleUsedThisTurn = false;
      self.flags.nikoDemonsbanePendingSkill = false;
    },
    getEffectiveStat: (_ctx, _self, opponent, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple' && opponent.baseGrapple > currentValue) {
        const delta = opponent.baseGrapple - currentValue;
        onTerm?.(delta, '极·水镜');
        return currentValue + delta;
      }
      return currentValue;
    },
    onPostSkillPhase: (ctx, self, opponent) => {
      if (opponent.turnBonusAtk > 0) {
        ctx.addTurnBonusAtk(self, opponent.turnBonusAtk, '二虎流·金刚');
        self.flags.nikoKongoDmgRed = true;
        ctx.log('skill', `【二虎流·金刚】完美响应对手增益，复制 +${opponent.turnBonusAtk} ATK 且本回合受伤 -1！`);
      }
    },
    onBeforeSkillCast: (_ctx, caster, defender, skill) => {
      if (defender.flags.nikoDemonsbaneUsed) return true;
      const maxCt = Math.max(0, ...caster.def.skills.filter((s) => !s.passiveOnly).map((s) => s.ct ?? 1));
      if ((skill.ct ?? 1) === maxCt && maxCt > 5 && (skill.category === 'strike' || skill.category === 'throw')) {
        defender.flags.nikoDemonsbanePendingSkill = true;
      }
      return true;
    },
    onDirectSkillIncoming: (_ctx, defender, _attacker, req) => {
      if (!defender.flags.nikoFirstStrikeSkillDodged && req.source === 'strike_skill') {
        defender.flags.nikoFirstStrikeSkillDodged = true;
        return true;
      }
      return false;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) =>
          s.kind === 'dodge'
            ? {
                ...s,
                kind: 'custom_grapple',
                label: '水天型组技',
                customId: 'niko_water_sky',
                modifiedBy: '二虎流·水天',
              }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（火天）', modifiedBy: '二虎流·火天' };
      }
      return updated;
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (self.flags.nikoIronbreakerThisTurn) {
          modCtx.addBonus(
            self.flags.nikoIronbreakerUpgraded ? 4 : 3,
            self.flags.nikoIronbreakerUpgraded ? '瞬铁碎' : '金刚型·铁碎',
          );
        }
        return;
      }

      if (modCtx.request.source === 'self' || modCtx.request.source === 'bleed') return;

      if (
        self.flags.nikoBlockDirectThisTurn &&
        (modCtx.request.source === 'normal_strike' ||
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill')
      ) {
        modCtx.cancelDamage = true;
        ctx.log('dodge', `【操流型·転地】顺势卸力，完全抵挡本次直接伤害！`);
        return;
      }

      if (!self.flags.nikoIndestructibleUsedThisTurn) {
        self.flags.nikoIndestructibleUsedThisTurn = true;
        self.armor += 1;
        ctx.observeSkill(self, 'niko_indestructible');
        ctx.log('status', `【金刚型·不坏】绷紧肌肉，抵御前获得 +1 护甲（当前 ${self.armor}）`);
      }

      if (self.flags.nikoKongoDmgRed) {
        modCtx.addReduction(1, '二虎流·金刚');
      }
      if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
        const red = ctx.rng.d(3);
        modCtx.addReduction(red, `二虎流·操流(1d3:${red})`);
      }

      // Demonsbane check: highest CT (>5) skill OR lethal incoming damage
      if (!modCtx.request.uncounterable && !self.flags.nikoDemonsbaneUsed && !self.flags._inDemonsbane) {
        const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
        const estOutgoing = modCtx.request.isTrueDamage
          ? Math.max(0, Math.floor(raw * modCtx.multiplier))
          : Math.max(
              0,
              Math.floor(Math.max(0, raw + modCtx.flatBonus - modCtx.flatReduction) * modCtx.multiplier),
            );
        const effArmor = modCtx.request.isTrueDamage || modCtx.request.ignoreArmor ? 0 : self.armor;
        const isLethal = estOutgoing - effArmor >= self.hp;
        if (self.flags.nikoDemonsbanePendingSkill || isLethal) {
          self.flags.nikoDemonsbaneUsed = true;
          self.flags.nikoDemonsbanePendingSkill = false;
          modCtx.cancelDamage = true;
          const counterDmg = Math.max(1, Math.round(estOutgoing)) + 4;
          ctx.log(
            'skill',
            `【二虎流奥义·鬼鏖】四系融会贯通！卸除敌方来袭威力（${Math.round(estOutgoing)}）并叠加反击（+4）→ ${counterDmg} 点伤害！`,
          );
          self.flags._inDemonsbane = true;
          try {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: counterDmg,
              source: 'strike_skill',
              label: '二虎流奥义·鬼鏖',
            });
          } finally {
            self.flags._inDemonsbane = false;
          }
        }
      }
    },
    // T 回合触发后，T 和 T+1 的致命伤害都保留 1 HP。引擎在 T+2 回合开始时判负。
    onLethal: (ctx, self) => {
      if (
        self.counters.loseAtTurnStart !== undefined &&
        ctx.state.turn < self.counters.loseAtTurnStart
      ) {
        self.hp = 1;
        ctx.log('status', `【极·傀儡】持续生效，${self.def.name} 燃尽潜能仍未倒下！`);
        return true;
      }
      if (!self.flags.nikoPuppetUsed) {
        self.flags.nikoPuppetUsed = true;
        self.hp = 1;
        const expireTurn = ctx.state.turn + 2;
        self.counters.loseAtTurnStart = expireTurn;
        ctx.log(
          'status',
          `【极·傀儡】触发！${self.def.name} 燃尽潜能，强行续战一回合（将于 T${expireTurn} 开始时失效）！`,
        );
        return true;
      }
      return false;
    },
  },
};
