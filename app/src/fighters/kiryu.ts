import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function activateFallenDemon(ctx: CombatContext, self: FighterState): void {
  if (self.flags.fallenDemonActivatedOnce) return;
  ctx.observeSkill(self, 'kiryu_fallen_demon');
  self.flags.fallenDemonActivatedOnce = true;
  self.flags.fallenDemonActive = true;
  self.flags.kiryuUpgraded = true;
  self.counters.fallenDemonTurns = 5;
  self.baseAtk += 10;
  ctx.log(
    'status',
    `【降魔】开启！${self.def.name} 基础 ATK +10（当前 ${self.baseAtk}），回避率翻倍、全伤+1、升级【虎狐之交】与【真·罗刹掌】（持续5T）！`,
  );
}

export const kiryuFighter: FighterDefinition = {
  id: 'kiryu',
  hasThrowResistance: true,
  name: '桐生 刹那',
  title: '美兽',
  style: 'strike',
  baseAtk: 265,
  maxHp: 21,
  basePerception: 15,
  baseGrapple: 0,
  passives: [
    {
      name: '美兽',
      flavor: '丑陋与美丽的二象性',
      description: [
        '自身造成的所有伤害 +1。',
        '自身受到的 1 个中伤害视为回避。',
        '当前 HP ≤ 8 时自动开启【降魔】并永久升级【虎狐之交】与【真·罗刹掌】。',
        '首次受到致命伤害时回避致命并锁定 1 HP（若尚未开启则同步触发【降魔】）。',
      ].join('\n'),
    },
    {
      name: '狐影流·刹那',
      flavor: '两招就足够了',
      description: [
        '自身受到的 1 个大伤害视为回避。',
        '自身造成的小伤害与大伤害均视为中伤害。',
      ].join('\n'),
    },
    {
      name: '虎狐之交',
      flavor: '虎与狐的交融',
      description: [
        '操流：受到的打击和投技技能伤害 -1d2。',
        '火天：施放【瞬】或【真·罗刹掌】时，自身进行 1d100 察觉判定。',
        '判定值 ≥ 55 时，分别升级为【瞬·火走】或【极·罗刹掌】。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'kiryu_blink',
      name: '瞬',
      flavor: '只要是人，就有视野的死角',
      category: 'status',
      phase: 'status',
      ct: 1,
      priority: 8,
      description: [
        '受到对手伤害后须间隔 1 回合才能再次使用。',
        '本回合中伤害 +1，拼点落后时可重掷 1 次。',
        '【瞬·火走】另使本回合察觉 +5，拼点最多可重掷 2 次。',
      ].join('\n'),
      canUse: (ctx, self) => (self.counters.blinkBlockedUntilTurn ?? 0) <= ctx.state.turn,
      execute: (ctx, self) => {
        self.flags.blinkActiveThisTurn = true;
        let maxRerolls = 1;
        if (self.flags.kiryuUpgraded) {
          const check = ctx.rollPerceptionFor(self, 'normal');
          if (check.total >= 55) {
            self.flags.blinkHuozouThisTurn = true;
            maxRerolls = 2;
            ctx.log('skill', `火天判定【${check.total} ≥ 55】→ 【瞬·火走】！本回合察觉 +5，拼点可重掷 2 次！`);
          }
        }
        self.counters.blinkRerollsLeft = maxRerolls;
      },
    },
    {
      id: 'kiryu_rakshasa',
      name: '罗刹掌',
      flavor: '螺旋的艺术',
      category: 'strike',
      ct: 1,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 75 则释放失败。【真·罗刹掌】的失败阈值为 ≥ 85。',
        '本回合额外 ATK +10，普通打击伤害 +1 并转为真实伤害。',
        '普通打击造成伤害后，附加【肢体破坏】。',
        '升级为【极·罗刹掌】后，本回合额外 ATK 再 +5，伤害再 +1。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const upgraded = Boolean(self.flags.kiryuUpgraded);
        const thresh = upgraded ? 85 : 75;
        const skillName = upgraded ? '真·罗刹掌' : '罗刹掌';
        if (ctx.checkSkillPerception(self, opponent, { id: 'kiryu_rakshasa', name: skillName, category: 'strike' }, thresh, '>=')) {
          return;
        }
        ctx.addTurnBonusAtk(self, 10, skillName);
        self.flags.rakshasaThisTurn = true;
        if (upgraded) {
          const check = ctx.rollPerceptionFor(self, 'normal');
          if (check.total >= 55) {
            ctx.addTurnBonusAtk(self, 5, '极·罗刹掌');
            self.flags.rakshasaExtremeThisTurn = true;
            ctx.log('skill', `火天判定【${check.total} ≥ 55】→ 【极·罗刹掌】！额外 ATK 再 +5，伤害再 +1！`);
          }
        }
      },
    },
    {
      id: 'kiryu_fallen_demon',
      name: '降魔',
      flavor: '你愿意成为我背负的罪吗？',
      category: 'status',
      passiveOnly: true,
      triggerLabel: 'HP ≤ 8 自动开启（持续 5 回合）',
      description: [
        '持续 5 回合。基础 ATK +10，造成与受到的伤害各 +1。',
        '受击表中再将最多 3 个小伤害或中伤害格改为回避。',
        '掷出大成功/大失败格时必定大失败。',
        '结束时移除 10 点基础 ATK 加成，并受到 2 点真实伤害。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      self.flags.blinkActiveThisTurn = false;
      self.flags.blinkHuozouThisTurn = false;
      self.counters.blinkRerollsLeft = 0;
      self.flags.rakshasaThisTurn = false;
      self.flags.rakshasaExtremeThisTurn = false;

      if (self.flags.fallenDemonActive) {
        const left = (self.counters.fallenDemonTurns ?? 0) - 1;
        self.counters.fallenDemonTurns = left;
        if (left <= 0) {
          self.flags.fallenDemonActive = false;
          self.baseAtk = Math.max(1, self.baseAtk - 10);
          ctx.log('status', `【降魔】持续时间结束！${self.def.name} 基础 ATK -10（当前 ${self.baseAtk}），受到 2 点反噬伤害！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            label: '降魔结束反噬',
          });
        }
      }
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, _reason, onTerm) => {
      if (stat === 'perception' && self.flags.blinkHuozouThisTurn) {
        onTerm?.(5, '瞬·火走');
        return currentValue + 5;
      }
      return currentValue;
    },
    onRerollClash: (ctx, self, _opp, _selfTotal, _oppTotal) => {
      if ((self.counters.blinkRerollsLeft ?? 0) > 0) {
        self.counters.blinkRerollsLeft -= 1;
        const reroll = ctx.rng.d(self.def.combatDieSides ?? 100);
        ctx.log('clash', `${self.def.name} 发动【瞬】重掷拼点 → 新出目 ${reroll}！`);
        return reroll;
      }
      return undefined;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) =>
          s.kind === 'small' || s.kind === 'large'
            ? { ...s, kind: 'medium', label: '中伤害（狐影流）', modifiedBy: '狐影流·刹那' }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      const medIdx = updated.findIndex((s) => s.kind === 'medium');
      if (medIdx >= 0) {
        updated[medIdx] = { ...updated[medIdx], kind: 'dodge', label: '回避（美兽）', modifiedBy: '美兽' };
      }
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（狐影流）', modifiedBy: '狐影流·刹那' };
      }
      if (self.flags.fallenDemonActive) {
        let extraDodges = 3;
        for (let i = 0; i < updated.length && extraDodges > 0; i++) {
          if (updated[i].kind === 'small' || updated[i].kind === 'medium') {
            updated[i] = { ...updated[i], kind: 'dodge', label: '回避（降魔）', modifiedBy: '降魔' };
            extraDodges -= 1;
          }
        }
        const critIdx = updated.findIndex((s) => s.kind === 'crit_or_fumble');
        if (critIdx >= 0) {
          updated[critIdx] = {
            ...updated[critIdx],
            kind: 'force_fumble',
            label: '大失败（降魔无大成）',
            modifiedBy: '降魔',
          };
        }
      }
      return updated;
    },
    onBeforeDamageApply: (ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        modCtx.addBonus(1, '美兽');
        if (self.flags.blinkActiveThisTurn && modCtx.request.tier === 'medium') {
          modCtx.addBonus(1, self.flags.blinkHuozouThisTurn ? '瞬·火走' : '瞬');
        }
        if (self.flags.fallenDemonActive) {
          modCtx.addBonus(1, '降魔');
        }
        if (self.flags.rakshasaThisTurn && modCtx.request.source === 'normal_strike') {
          const rBonus = self.flags.rakshasaExtremeThisTurn ? 2 : 1;
          const totalRaw = modCtx.request.amount + modCtx.flatBonus + rBonus;
          modCtx.setFixed(totalRaw, self.flags.rakshasaExtremeThisTurn ? '极·罗刹掌真伤' : '罗刹掌真伤');
          modCtx.request.isTrueDamage = true;
        }
      } else if (role === 'defender') {
        if (self.flags.fallenDemonActive) {
          modCtx.addBonus(1, '降魔易伤');
        }
        if (
          self.flags.kiryuUpgraded &&
          (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill')
        ) {
          const red = ctx.rng.d(2);
          modCtx.addReduction(red, `虎狐之交·操流(1d2:${red})`);
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, _tier, dealt, role) => {
      if (role === 'attacker' && self.flags.rakshasaThisTurn && dealt > 0 && !ctx.state.finished) {
        ctx.applyLimbBreak(opponent, undefined, self.flags.kiryuUpgraded ? 'major' : 'minor');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (role === 'defender' && finalDamage > 0 && request.source !== 'self' && request.source !== 'bleed') {
        self.counters.blinkBlockedUntilTurn = ctx.state.turn + 2;
        if (self.hp > 0 && self.hp <= 8 && !self.flags.fallenDemonActivatedOnce) {
          activateFallenDemon(ctx, self);
        }
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.kiryuLethalSavedOnce) return false;
      self.flags.kiryuLethalSavedOnce = true;
      self.hp = 1;
      ctx.log('status', `【美兽】觉醒！${self.def.name} 回避致命伤并锁定 1 HP！`);
      activateFallenDemon(ctx, self);
      return true;
    },
  },
};
