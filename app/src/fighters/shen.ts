import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castLightBrush(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `${self.def.name} 顺势发动【轻拂】！（4 点真实伤害，对手基础 ATK 永久 -3）`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 4,
    source: 'strike_skill',
    isTrueDamage: true,
    ignoreArmor: true,
    label: '轻拂',
  });
  if (!ctx.state.finished) {
    opponent.baseAtk = Math.max(1, opponent.baseAtk - 3);
    ctx.log(
      'status',
      `【轻拂】${opponent.def.name} 基础 ATK 永久 -3（当前 ${opponent.baseAtk}）`,
    );
  }
}

function checkBreathRecovery(ctx: CombatContext, self: FighterState): void {
  if (ctx.state.finished || self.flags.shenBreathRecovered || self.hp <= 0 || self.hp > 12) return;
  self.flags.shenBreathRecovered = true;
  const before = self.hp;
  self.hp = Math.min(self.maxHp, self.hp + 5);
  const healed = self.hp - before;
  self.armor += 2;
  self.stunned = false;
  ctx.log(
    'status',
    `【千年一息】触发！${self.def.name} 调整呼吸恢复 ${healed} 点 HP（当前 ${self.hp}/${self.maxHp}），获得 2 点护甲并解除眩晕！`,
  );
}

export const shenFighter: FighterDefinition = {
  id: 'shen',
  name: '申武龙',
  title: '连接者',
  style: 'hybrid',
  baseAtk: 287,
  maxHp: 26,
  basePerception: 30,
  baseGrapple: 70,
  passives: [
    {
      name: '连接者的“原理”',
      flavor: '数千年记忆沉淀出的「正确答案」',
      description:
        '对手获得的本回合额外 ATK 增益仅生效一半（向下取整），且对手造成的伤害倍率全部无效（按 1 倍结算）。\n自身受到单次伤害 ≥ 3 点时，该次伤害 -1（对真实伤害同样生效）。\n拼点落后且差值 ≤ 15 时，本回合获得恰好足以反超 1 点的额外 ATK。\n自身造成的 1 个小伤害与 1 个中伤害视为对对手发动【轻拂】；自身受到的 1 个大伤害视为回避。',
    },
    {
      name: '千年一息',
      flavor: '不过是把呼吸放慢了一点',
      description:
        '自身免疫流血与非面部肢体破坏，且眩晕解除阈值不因 HP 降低而提高（固定为 35）。\n自身受到的 1 个中伤害视为小伤害。\n本场首次 HP 降至 ≤ 12 时，恢复 5 点 HP、获得 2 点护甲并解除自身眩晕。',
    },
  ],
  skills: [
    {
      id: 'shen_plain_palm',
      name: '素掌',
      flavor: '没必要想那么多，伸手就够了。',
      category: 'strike',
      ct: 3,
      priority: 7,
      description:
        '对手进行一次 1d100 察觉判定，≥85 则释放失败。\n对对手造成 4+1d2 点真实伤害，并移除对手至多 2 点护甲。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_plain_palm', name: '素掌', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(2);
        const raw = 4 + r;
        ctx.log('skill', `${self.def.name} 发动【素掌】！【4+1d2(${r})=${raw}】真实伤害！`);
        if (opponent.armor > 0) {
          const stripped = Math.min(2, opponent.armor);
          opponent.armor -= stripped;
          ctx.log(
            'status',
            `【素掌】移除 ${opponent.def.name} ${stripped} 点护甲（剩余 ${opponent.armor}）`,
          );
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '素掌',
        });
      },
    },
    {
      id: 'shen_redirect_throw',
      name: '引落',
      flavor: '太用力了，这样反而站不稳。',
      category: 'throw',
      phase: 'post_buff',
      ct: 4,
      priority: 7,
      description:
        '在对手状态与常规增益阶段之后发动。\n对手进行一次 1d100 察觉判定，≥85 则释放失败。\n消除对手本回合全部额外 ATK，对对手造成 3+1d3 点投技伤害，并使对手下回合 ATK -10；若本次实际消除了对手的额外 ATK，本回合自身拼点自动胜利。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_redirect_throw', name: '引落', category: 'throw' },
          85,
          '>=',
        );
        if (perceived) return;
        const hadBonus = opponent.turnBonusAtk > 0;
        if (hadBonus) {
          ctx.clearTurnBonusAtk(opponent);
          self.flags.autoWinClashThisTurn = true;
        }
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log(
          'skill',
          `${self.def.name} 发动【引落】！${hadBonus ? '消除对手额外 ATK 并锁定拼点自动胜利，' : ''}造成【3+1d3(${r})=${raw}】投技伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '引落',
        });
        if (!ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -10, '引落');
        }
      },
    },
    {
      id: 'shen_piercing_palm',
      name: '贯掌',
      flavor: '再怎么防，力道还是会透进去的。',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description:
        '无法被封锁/破解。\n一场比赛只能使用一次。\n对手进行一次 1d100 察觉判定，≥90 则释放失败。\n本回合自身获得 +15 额外 ATK，对对手造成 6+1d3 点真实伤害，并附加一次小型肢体破坏。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_piercing_palm', name: '贯掌', category: 'strike' },
          90,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 15, '贯掌');
        const r = ctx.rng.d(3);
        const raw = 6 + r;
        ctx.log('skill', `${self.def.name} 发动【贯掌】！本回合 ATK +15，造成【6+1d3(${r})=${raw}】真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '贯掌',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, undefined, 'minor');
        }
      },
    },
    {
      id: 'shen_light_brush',
      name: '轻拂',
      flavor: '只是稍微偏了一点角度。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·受击表替换',
      description: '对对手造成 4 点真实伤害，并永久降低对手 3 点基础 ATK。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.halveOpponentTurnBonusAtk = true;
      self.flags.immuneToBleed = true;
      self.flags.immuneToNonFaceLimbBreak = true;
      self.flags.flatStunThreshold = true;
      self.flags.mitigateTrueDamage = true;
    },
    onAfterClashRoll: (ctx, self, _opponent, selfTotal, oppTotal) => {
      const diff = oppTotal - selfTotal;
      if (diff >= 0 && diff <= 15) {
        const needed = diff + 1;
        ctx.log(
          'clash',
          `【连接者的“原理”】${self.def.name} 拼点差值 ${diff}（≤15），微调发力获得 +${needed} 额外 ATK 反超！`,
        );
        return { selfBonus: needed, oppBonus: 0 };
      }
      return undefined;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      const updated = slots.map((s) => ({ ...s }));
      if (role === 'defender') {
        const largeIdx = updated.findIndex((s) => s.kind === 'large');
        if (largeIdx >= 0) {
          updated[largeIdx] = {
            ...updated[largeIdx],
            kind: 'dodge',
            label: '回避（原理）',
            modifiedBy: '连接者的“原理”',
          };
        }
        const medIdx = updated.findIndex((s) => s.kind === 'medium');
        if (medIdx >= 0) {
          updated[medIdx] = {
            ...updated[medIdx],
            kind: 'small',
            label: '小伤害（千年一息）',
            modifiedBy: '千年一息',
          };
        }
        return updated;
      }

      const smallIdx = updated.findIndex((s) => s.kind === 'small');
      if (smallIdx >= 0) {
        updated[smallIdx] = {
          ...updated[smallIdx],
          kind: 'custom_skill',
          label: '技能【轻拂】',
          customId: 'shen_light_brush',
          modifiedBy: '连接者的“原理”',
        };
      }
      const medIdx = updated.findIndex((s) => s.kind === 'medium');
      if (medIdx >= 0) {
        updated[medIdx] = {
          ...updated[medIdx],
          kind: 'custom_skill',
          label: '技能【轻拂】',
          customId: 'shen_light_brush',
          modifiedBy: '连接者的“原理”',
        };
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'shen_light_brush') {
        castLightBrush(ctx, self, opponent);
      }
    },
    onBeforeDamageApply: (ctx, self, _opponent, modCtx, role) => {
      if (role !== 'defender') return;
      if (modCtx.multiplier > 1) {
        ctx.log(
          'status',
          `【连接者的“原理”】${self.def.name} 化去 ×${modCtx.multiplier} 伤害倍率，按 1 倍结算！`,
        );
        modCtx.multiplier = 1;
        modCtx.multiplierItems = [];
      }
      const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
      const estimatedOutgoing = modCtx.request.isTrueDamage
        ? raw
        : Math.max(0, raw + modCtx.flatBonus - modCtx.flatReduction);
      if (estimatedOutgoing >= 3) {
        modCtx.addReduction(1, '连接者的“原理”·卸力');
      }
    },
    onAfterDamageApply: (ctx, self, _opponent, _finalDamage, _req, role) => {
      if (role === 'defender') {
        checkBreathRecovery(ctx, self);
      }
    },
  },
};
