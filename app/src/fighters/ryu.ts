import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function tryTriggerBackwater(ctx: CombatContext, self: FighterState): void {
  if (ctx.state.finished || self.flags.ryuBackwater || self.hp <= 0 || self.hp > 8) return;
  ctx.observeSkill(self, 'ryu_backwater');
  self.flags.ryuBackwater = true;
  ctx.log(
    'status',
    `【武道宗师】HP ${self.hp} ≤ 8，${self.def.name} 发动【背水】，进入【背水】状态！`,
  );
}

function triggerDenjinCharge(ctx: CombatContext, self: FighterState, reason?: string): void {
  if (ctx.state.finished) return;
  const alreadyCharged = Boolean(self.flags.denjinCharge);
  ctx.observeSkill(self, 'ryu_denjin_charge');
  self.flags.denjinCharge = true;
  const prefix = reason ? `${reason}，` : '';
  ctx.log(
    'status',
    alreadyCharged
      ? `${prefix}${self.def.name} 发动【电刃炼气】，维持【电刃炼气】充能状态！`
      : `${prefix}${self.def.name} 发动【电刃炼气】，进入【电刃炼气】状态！`,
  );
}

function executeHadouken(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  const upgraded = Boolean(self.flags.denjinCharge);
  if (upgraded) {
    self.flags.denjinCharge = false;
  }

  const label = upgraded ? '电刃波动拳' : '波动拳';
  const hadNoArmor = opponent.armor <= 0;
  const removedArmor = upgraded ? opponent.armor : Math.min(2, opponent.armor);
  if (removedArmor > 0) {
    opponent.armor -= removedArmor;
  }

  let dmg: number;
  let rollText: string;
  if (upgraded) {
    const d1 = ctx.rng.d(2);
    const d2 = ctx.rng.d(2);
    const d3 = ctx.rng.d(2);
    dmg = d1 + d2 + d3;
    rollText = `3d2(${d1}+${d2}+${d3})=${dmg}`;
  } else {
    const d1 = ctx.rng.d(2);
    const d2 = ctx.rng.d(2);
    dmg = d1 + d2;
    rollText = `2d2(${d1}+${d2})=${dmg}`;
  }

  const armorNote =
    removedArmor > 0 ? `先移除 ${opponent.def.name} ${removedArmor} 点护甲（剩余 ${opponent.armor}），再` : '';
  const upgradeNote = upgraded ? '（消耗【电刃炼气】升级）' : '';
  ctx.log('skill', `${self.def.name} 发动【${label}】${upgradeNote}！${armorNote}造成【${rollText}】点打击伤害`);

  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: dmg,
    source: 'strike_skill',
    label,
  });

  if (hadNoArmor && !ctx.state.finished) {
    triggerDenjinCharge(ctx, self, `对手原本无护甲`);
  }
}

function executeHashogeki(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  let hitsExecuted = 0;

  for (let hit = 1; hit <= 3; hit++) {
    if (ctx.state.finished) break;
    hitsExecuted += 1;

    const upgraded = hit === 1 && Boolean(self.flags.denjinCharge);
    if (upgraded) {
      self.flags.denjinCharge = false;
    }

    const label = upgraded ? '电刃波掌击' : '波掌击';
    const atkPenalty = upgraded ? -7 : -5;
    let dmg: number;
    let rollNote: string;

    if (upgraded) {
      dmg = 5;
      rollNote = '5';
    } else {
      const d3 = ctx.rng.d(3);
      dmg = 2 + d3;
      rollNote = `2+1d3(${d3})=${dmg}`;
    }

    const hitTag = hit > 1 ? `（第 ${hit} 连击）` : '';
    const upgradeNote = upgraded ? '（消耗【电刃炼气】升级）' : '';
    ctx.log(
      'skill',
      `${self.def.name} 发动【${label}】${hitTag}${upgradeNote}！造成【${rollNote}】点打击伤害，使 ${opponent.def.name} 下回合 ATK ${atkPenalty}`,
    );

    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: dmg,
      source: 'strike_skill',
      label,
    });

    if (ctx.state.finished) break;
    ctx.addNextTurnAtkMod(opponent, atkPenalty, label);

    if (hit < 3) {
      if (opponent.stunned || opponent.cannotActThisTurn) {
        ctx.log('skill', `${opponent.def.name} 处于无法行动状态，无法中止【波掌击】连击！`);
        continue;
      }

      const check = ctx.rollPerceptionFor(opponent, 'anti_skill');

      if (check.total >= 60) {
        ctx.log(
          'skill',
          `${opponent.def.name} 察觉判定【${check.formula.plainText} ≥ 60】，中止了【波掌击】连击！`,
          {
            segments: [
              { type: 'text', text: `${opponent.def.name} 察觉判定【` },
              { type: 'formula', formula: check.formula },
              { type: 'text', text: ' ≥ 60】，中止了【波掌击】连击！' },
            ],
          },
        );
        break;
      } else {
        ctx.log(
          'skill',
          `${opponent.def.name} 察觉判定【${check.formula.plainText} < 60】，未能中止连击！`,
          {
            segments: [
              { type: 'text', text: `${opponent.def.name} 察觉判定【` },
              { type: 'formula', formula: check.formula },
              { type: 'text', text: ' < 60】，未能中止连击！' },
            ],
          },
        );
      }
    }
  }

  if (hitsExecuted >= 3 && !ctx.state.finished) {
    triggerDenjinCharge(ctx, self, '【波掌击】达成 3 连击');
  }
}

function executeTomoeNage(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `【暗杀拳】${self.def.name} 回避后顺势对 ${opponent.def.name} 发动【巴投】！`);
  const perceived = ctx.checkSkillPerception(
    self,
    opponent,
    { id: 'ryu_tomoe_nage', name: '巴投', category: 'throw' },
    75,
    '>=',
  );
  if (perceived) return;

  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 4,
    source: 'throw_skill',
    label: '巴投',
  });
  if (!ctx.state.finished) {
    ctx.addNextTurnAtkMod(self, 7, '巴投');
    ctx.log('skill', `【巴投】命中！${self.def.name} 下回合 ATK +7`);
  }
}

export const ryuFighter: FighterDefinition = {
  id: 'ryu',
  name: '隆',
  title: '宗师',
  style: 'hybrid',
  baseAtk: 270,
  maxHp: 25,
  basePerception: 25,
  baseGrapple: 0,
  passives: [
    {
      name: '武道宗师',
      flavor: '武道的顶点,但不是终点',
      description:
        '每回合结束时进行一次 1d3 判定：1 则获得 2 点护甲，2 则基础 ATK 永久 +5，3 则下回合 ATK +20。\n自身受到攻击时，大失败视为大成功。\n自身进行察觉判定时，同时掷出两次取较高值。\n自身 Hp ≤ 8 时，发动【背水】。\n自身即将受到 ≥10 点伤害或致命伤害时，发动【架势】（一场比赛只能触发一次）。',
    },
    {
      name: '暗杀拳',
      flavor: '虽然叫暗杀拳，但这一脉基本都是正面堂堂正正打架',
      description:
        '自身回避后，对对手发动【巴投】。\n自身造成的小伤害视为对对手发动【波动拳】。\n自身造成的中伤害视为对对手发动【波掌击】。\n自身造成大伤害后，发动【电刃炼气】。\n自身造成特大伤害后，获得 3 点护甲。',
    },
  ],
  skills: [
    {
      id: 'ryu_donkey_kick',
      name: '驴踢',
      flavor: '驴打滚',
      category: 'strike',
      ct: 4,
      priority: 7,
      description: [
        '对手进行 1d100 察觉判定，≥70 则释放失败。',
        '释放成功时，立即使对手陷入眩晕。',
        '释放失败时，使对手本回合 ATK -5。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryu_donkey_kick', name: '驴踢', category: 'strike' },
          70,
          '>=',
        );
        if (perceived) {
          ctx.addTurnBonusAtk(opponent, -5, '驴踢');
          ctx.log('skill', `【驴踢】释放失败，使 ${opponent.def.name} 本回合 ATK -5`);
          return;
        }
        ctx.applyStun(opponent, 'skill');
      },
    },
    {
      id: 'ryu_shoryuken',
      name: '升龙拳',
      flavor: '冲破云霄',
      category: 'strike',
      ct: 7,
      priority: 5,
      description: [
        '发动时自身本回合额外 ATK +50。',
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '释放成功时，造成 7+1d7 点打击伤害。',
        '处于【电刃炼气】状态时升级为【真·升龙拳】：造成的伤害变为真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const upgraded = Boolean(self.flags.denjinCharge);
        if (upgraded) {
          self.flags.denjinCharge = false;
        }
        const label = upgraded ? '真·升龙拳' : '升龙拳';
        const upgradeNote = upgraded ? '（消耗【电刃炼气】升级）' : '';
        ctx.addTurnBonusAtk(self, 50, label);
        ctx.log('skill', `【${label}】${upgradeNote}发动！${self.def.name} 本回合额外 ATK +50`);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryu_shoryuken', name: label, category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const d7 = ctx.rng.d(7);
        const dmg = 7 + d7;
        ctx.log(
          'skill',
          `【${label}】命中！造成【7+1d7(${d7})=${dmg}】点${upgraded ? '真实' : '打击'}伤害`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: upgraded,
          label,
        });
      },
    },
    {
      id: 'ryu_denjin_charge',
      name: '电刃炼气',
      flavor: '凝神聚气，将雷电纳于掌中',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·大伤害/连击/无甲',
      description: [
        '自身进入【电刃炼气】状态。',
        '处于该状态时可升级部分技能，升级一次后解除【电刃炼气】状态。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ryu_hadouken',
      name: '波动拳',
      flavor: '波动即是拳脚的延伸',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '受击表·小伤害',
      description: [
        '先移除对手至多 2 点护甲，再造成 2d2 点打击伤害。',
        '若对手原本没有护甲，则发动【电刃炼气】。',
        '处于【电刃炼气】状态时升级为【电刃波动拳】：先移除对手所有护甲，再造成 3d2 点打击伤害。',
        '若对手原本没有护甲，则发动【电刃炼气】。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ryu_hashogeki',
      name: '波掌击',
      flavor: '连绵不绝',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '受击表·中伤害',
      description: [
        '造成 2+1d3 点打击伤害，使对手下回合 ATK -5。',
        '随后对手进行 1d100 察觉判定，≥60 则中止连击，否则再次对对手发动【波掌击】（最多连续发动 3 次）。',
        '若连续发动满 3 次，则发动【电刃炼气】。',
        '处于【电刃炼气】状态时升级为【电刃波掌击】：造成 5 点打击伤害，使对手下回合 ATK -7。',
        '随后同样触发上述察觉判定与连击效果，后续连击视为普通【波掌击】。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ryu_tomoe_nage',
      name: '巴投',
      flavor: '不会放过任何一次机会',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·回避后',
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '释放成功时，造成 4 点投技伤害，并使自身下回合 ATK +7。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'ryu_backwater',
      name: '背水',
      flavor: '置之死地而后生',
      category: 'status',
      passiveOnly: true,
      unblockable: true,
      triggerLabel: '被动触发·Hp ≤ 8',
      description:
        '无法被封锁/破解。\n自身进入【背水】状态：每回合开始时基础 ATK 永久 +5，并获得 1 点护甲。',
      execute: () => {},
    },
    {
      id: 'ryu_stance',
      name: '架势',
      flavor: '宗师风范',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·限一次',
      description:
        '一场比赛只能触发一次。\n进行一次 10+2d5 判定。\n若为非真实伤害，将本次受到的伤害减少该判定值（最低减至 0），若判定值大于本次伤害，则立刻对对手进行一次反击。\n若为真实伤害，则当判定值 ≥15 时回避本次伤害，并立刻对对手进行一次反击（不叠加上述减伤效果）。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.fumbleBecomesCrit = true;
      self.flags.rerollFailedPerception = true;
    },
    onTurnStart: (ctx, self) => {
      if (ctx.state.finished) return;
      tryTriggerBackwater(ctx, self);
      if (self.flags.ryuBackwater) {
        self.baseAtk += 5;
        self.armor += 1;
        ctx.log(
          'status',
          `【背水】回合初生效：${self.def.name} 基础 ATK 永久 +5（当前 ${self.baseAtk}），获得 1 点护甲（当前护甲 ${self.armor}）`,
        );
      }
    },
    onTurnEnd: (ctx, self) => {
      if (ctx.state.finished) return;
      const roll = ctx.rng.d(3);
      if (roll === 1) {
        self.armor += 2;
        ctx.log(
          'status',
          `【武道宗师】回合末 1d3 判定【${roll}】：${self.def.name} 获得 2 点护甲（当前护甲 ${self.armor}）`,
        );
      } else if (roll === 2) {
        self.baseAtk += 5;
        ctx.log(
          'status',
          `【武道宗师】回合末 1d3 判定【${roll}】：${self.def.name} 基础 ATK 永久 +5（当前 ${self.baseAtk}）`,
        );
      } else {
        ctx.addNextTurnAtkMod(self, 20, '武道宗师');
        ctx.log('status', `【武道宗师】回合末 1d3 判定【${roll}】：${self.def.name} 下回合 ATK +20`);
      }
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'defender') {
        return slots.map((s) =>
          s.kind === 'crit_or_fumble' || s.kind === 'force_fumble'
            ? { ...s, kind: 'force_crit', label: '大成功', modifiedBy: '武道宗师' }
            : s,
        );
      }
      return slots.map((s) => {
        if (s.kind === 'small') {
          return {
            ...s,
            kind: 'custom_skill',
            customId: 'ryu_hadouken',
            label: '【波动拳】',
            modifiedBy: '暗杀拳',
          };
        }
        if (s.kind === 'medium') {
          return {
            ...s,
            kind: 'custom_skill',
            customId: 'ryu_hashogeki',
            label: '【波掌击】',
            modifiedBy: '暗杀拳',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'ryu_hadouken') {
        executeHadouken(ctx, self, opponent);
      } else if (customId === 'ryu_hashogeki') {
        executeHashogeki(ctx, self, opponent);
      }
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role === 'defender') {
        executeTomoeNage(ctx, self, opponent);
      }
    },
    onDamageTierResolved: (ctx, self, _opp, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'large') {
        triggerDenjinCharge(ctx, self, '【暗杀拳】造成大伤害');
      } else if (tier === 'xlarge') {
        self.armor += 3;
        ctx.log('status', `【暗杀拳】造成特大伤害，${self.def.name} 获得 3 点护甲（当前护甲 ${self.armor}）`);
      }
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (
        role !== 'defender' ||
        self.flags.ryuStanceUsed ||
        modCtx.request.uncounterable ||
        (opponent.flags.unavoidableThisTurn && modCtx.request.isTrueDamage) ||
        modCtx.cancelDamage ||
        modCtx.request.source === 'self' ||
        modCtx.request.source === 'bleed'
      ) {
        return;
      }

      const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
      let incoming: number;
      if (modCtx.request.isTrueDamage) {
        incoming = Math.max(0, Math.floor(raw * modCtx.multiplier));
      } else {
        const stage1 = Math.max(0, raw + modCtx.flatBonus - modCtx.flatReduction);
        const outgoing = Math.max(0, Math.floor(stage1 * modCtx.multiplier));
        incoming = modCtx.overrideHalf ? Math.ceil(outgoing / 2) : outgoing;
        if (modCtx.maxDamageCap !== undefined) {
          incoming = Math.min(incoming, modCtx.maxDamageCap);
        }
      }

      const effectiveArmor = modCtx.request.isTrueDamage || modCtx.request.ignoreArmor ? 0 : self.armor;
      const isHighDamage = incoming >= 10;
      const isLethal = !modCtx.request.nonLethal && incoming - effectiveArmor >= self.hp && self.hp > 0;
      if (!isHighDamage && !isLethal) return;

      ctx.observeSkill(self, 'ryu_stance');
      self.flags.ryuStanceUsed = true;
      const d1 = ctx.rng.d(5);
      const d2 = ctx.rng.d(5);
      const roll = 10 + d1 + d2;
      const dmgType = modCtx.request.isTrueDamage ? '真实伤害' : '伤害';
      const armorText = effectiveArmor > 0 ? `/护甲 ${effectiveArmor}` : '';
      const triggerReason =
        isHighDamage && isLethal
          ? `即将受到 ${incoming} 点致命${dmgType}（≥10 且致命）`
          : isLethal
            ? `即将受到致命${dmgType}（${incoming} 点，当前 HP ${self.hp}${armorText}）`
            : `即将受到 ${incoming} 点${dmgType}（≥10）`;

      if (modCtx.request.isTrueDamage) {
        if (roll >= 15) {
          modCtx.cancelDamage = true;
          ctx.log(
            'status',
            `【武道宗师】${triggerReason}，${self.def.name} 发动【架势】！判定【10+2d5(${d1}+${d2})=${roll} ≥ 15】，回避本次真实伤害并立刻反击！`,
          );
          modCtx.afterCancel = () => {
            if (!ctx.state.finished) {
              ctx.log('crit', `${self.def.name} 顺势发动【架势】反击！`);
              ctx.resolveStrikeAttack(self, opponent, { isCounter: true });
            }
          };
        } else {
          ctx.log(
            'status',
            `【武道宗师】${triggerReason}，${self.def.name} 发动【架势】！判定【10+2d5(${d1}+${d2})=${roll} < 15】，未能回避本次真实伤害（真实伤害不触发减伤）`,
          );
        }
        return;
      }

      modCtx.addReduction(roll, '架势');
      if (roll > incoming) {
        self.flags._pendingStanceCounter = true;
        ctx.log(
          'status',
          `【武道宗师】${triggerReason}，${self.def.name} 发动【架势】！判定【10+2d5(${d1}+${d2})=${roll} > ${incoming}】，本次伤害 -${roll}（完全化解），准备立刻反击！`,
        );
      } else {
        ctx.log(
          'status',
          `【武道宗师】${triggerReason}，${self.def.name} 发动【架势】！判定【10+2d5(${d1}+${d2})=${roll} ≤ ${incoming}】，本次伤害 -${roll}（未超过本次伤害，不触发反击）`,
        );
      }
    },
    onAfterDamageApply: (ctx, self, opponent, _dealt, _req, role) => {
      if (role !== 'defender') return;
      tryTriggerBackwater(ctx, self);
      if (!self.flags._pendingStanceCounter) return;
      self.flags._pendingStanceCounter = false;
      if (!ctx.state.finished) {
        ctx.log('crit', `${self.def.name} 顺势发动【架势】反击！`);
        ctx.resolveStrikeAttack(self, opponent, { isCounter: true });
      }
    },
  },
};
