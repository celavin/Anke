import type { FighterDefinition } from '../engine/types';

export const kiozanFighter: FighterDefinition = {
  id: 'kiozan',
  name: '鬼王山 尊',
  title: '土俵的打架王',
  style: 'strike',
  baseAtk: 250,
  maxHp: 26,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '土俵的打架王',
      flavor: '犯规的恶劣行径',
      description: [
        '自身触发回避时改为对双方各造成 1 次小伤害。',
        '自身造成大伤害后，追加造成 1 次小伤害。',
        '自身 HP 每减少 2 点，ATK +1。',
      ].join('\n'),
    },
    {
      name: '古相扑流',
      flavor: '啊啊，想踢就踢好了',
      description: [
        '自身受到打击系技能伤害 -1，且实际受到该伤害后立即反击对手 1 次小伤害。',
        '自身受到特大伤害 -1。',
        '本场首次成功命中的打击系技能伤害 ×2。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'kiozan_tachi_ai',
      name: '冲突',
      flavor: '属于相扑的……第一击',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 4,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，> 65 则释放失败。',
        '造成 1d5 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'kiozan_tachi_ai', name: '冲突', category: 'strike' }, 65, '>')) {
          return;
        }
        const dmg = ctx.rng.d(5);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '冲突',
        });
      },
    },
    {
      id: 'kiozan_palm',
      name: '爆裂推掌',
      flavor: '可能没那么爆裂，但那是鬼王山的推掌',
      category: 'strike',
      ct: 3,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，> 75 则释放失败。',
        '造成 3 点打击技能伤害，随后再追加 1 次普通小伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'kiozan_palm', name: '爆裂推掌', category: 'strike' }, 75, '>')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          label: '爆裂推掌',
        });
        if (!ctx.state.finished) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1,
            tier: 'small',
            source: 'normal_strike',
            label: '爆裂推掌·追击小伤',
          });
        }
      },
    },
    {
      id: 'kiozan_pummel',
      name: '痛殴',
      flavor: '打打打打打！！！！！',
      category: 'strike',
      ct: 5,
      priority: 6,
      description: [
        '本回合额外 ATK +50。',
        '对手进行 1d100 察觉判定，> 65 时仅保留 ATK 加成。',
        '若 ≤ 65，造成 4 点打击技能伤害，使对手眩晕。下回合须通过 2 次意志判定才能解除。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 50, '痛殴');
        if (ctx.checkSkillPerception(self, opponent, { id: 'kiozan_pummel', name: '痛殴', category: 'strike' }, 65, '>')) {
          ctx.log('skill', `【痛殴】被对手识破连击，仅保留 +50 ATK 效果！`);
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          label: '痛殴',
        });
        if (!ctx.state.finished) {
          if (ctx.applyStun(opponent, 'skill')) {
            opponent.counters.extraStunChecks = Math.max(opponent.counters.extraStunChecks ?? 0, 1);
            ctx.log('status', `${opponent.def.name} 受【痛殴】重创，下回合须通过 2 次意志判定方能解除眩晕！`);
          }
        }
      },
    },
    {
      id: 'kiozan_raging_vigor',
      name: '激旺',
      flavor: '不能转弯真是太可惜了',
      category: 'status',
      phase: 'status',
      ct: 7,
      oncePerMatch: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '本回合自身拼点自动胜利、造成的小伤害视为中伤害且本回合造成的伤害 ×3。',
        '对手进行 1d100 察觉判定，> 85 则对手本回合无法大失败，且自身本回合造成的特大伤害视为被对手回避。',
        '若本回合攻击被对手回避，则自身陷入眩晕并受到 4 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'kiozan_raging_vigor', name: '激旺', category: 'status' },
          85,
          '>',
        );
        if (perceived) {
          opponent.flags.noFumbleThisTurn = true;
          self.flags.ragingVigorDodgeXlarge = true;
          ctx.log('skill', `${opponent.def.name} 看穿【激旺】！本回合无法大失败且即将承受的特大伤害视为回避！`);
        }
        self.flags.autoWinClashThisTurn = true;
        self.flags.ragingVigorActiveThisTurn = true;
        ctx.addTurnDamageMultiplier(self, 3, '激旺');
      },
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.flags.ragingVigorActiveThisTurn = false;
      self.flags.ragingVigorDodgeXlarge = false;
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, _reason, onTerm) => {
      if (stat === 'atk') {
        const lost = Math.max(0, self.maxHp - self.hp);
        const bonus = Math.floor(lost / 2);
        if (bonus > 0) {
          onTerm?.(bonus, '土俵的打架王·背水');
          return currentValue + bonus;
        }
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender') {
        return slots.map((s) =>
          s.kind === 'dodge'
            ? { ...s, kind: 'both_small', label: '双方小伤害（打架王）', modifiedBy: '土俵的打架王' }
            : s,
        );
      }
      if (self.flags.ragingVigorActiveThisTurn) {
        return slots.map((s) => {
          if (s.kind === 'small') {
            return { ...s, kind: 'medium', label: '中伤害（激旺）', modifiedBy: '激旺' };
          }
          if (self.flags.ragingVigorDodgeXlarge && s.kind === 'xlarge') {
            return { ...s, kind: 'dodge', label: '回避（识破激旺）', modifiedBy: '激旺识破' };
          }
          return s;
        });
      }
      return slots;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.source === 'strike_skill' && !self.flags.kiozanFirstSkillDoubled) {
          self.flags.kiozanFirstSkillDoubled = true;
          modCtx.addMultiplier(2, '古相扑流·初技');
        }
      } else if (role === 'defender') {
        if (modCtx.request.source === 'strike_skill') {
          modCtx.addReduction(1, '古相扑流·抗技');
        }
        if (modCtx.request.tier === 'xlarge') {
          modCtx.addReduction(1, '古相扑流·抗重击');
        }
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (role === 'defender' && request.source === 'strike_skill' && finalDamage > 0 && !self.flags._inKiozanReflect) {
        self.flags._inKiozanReflect = true;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1,
            tier: 'small',
            source: 'normal_strike',
            label: '古相扑流·反击小伤',
          });
        } finally {
          self.flags._inKiozanReflect = false;
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role === 'attacker' && tier === 'large' && !self.flags._inKiozanExtraSmall) {
        self.flags._inKiozanExtraSmall = true;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1,
            tier: 'small',
            source: 'normal_strike',
            label: '土俵的打架王·追击小伤',
          });
        } finally {
          self.flags._inKiozanExtraSmall = false;
        }
      }
    },
    onDodge: (ctx, self, _opp, role) => {
      if (role === 'attacker' && self.flags.ragingVigorActiveThisTurn) {
        self.flags.ragingVigorActiveThisTurn = false;
        ctx.log('status', `【激旺】被对手回避！${self.def.name} 重重撞上护栏，陷入眩晕并失去 4 HP！`);
        ctx.applyStun(self, 'other');
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 4,
          source: 'self',
          isTrueDamage: true,
          label: '激旺失手反噬',
        });
      }
    },
  },
};
