import type { FighterDefinition } from '../engine/types';

export const yumigahamaFighter: FighterDefinition = {
  id: 'yumigahama',
  name: '弓浜 光',
  title: '灭堂之牙候补',
  style: 'strike',
  baseAtk: 270,
  maxHp: 28,
  basePerception: 5,
  baseGrapple: 0,
  passives: [
    {
      name: '灭堂之牙候补·弓浜',
      flavor: '想要……赚更多',
      description:
        '最大 HP +4（已计入面板）；自身受到的敌方非流血伤害 -1；自身无法通过察觉判定解除眩晕，眩晕期间受到的第 1 次敌方非流血伤害 ×2，随后解除眩晕；自身造成的小伤害 +2，造成的中伤害视为小伤害。',
    },
    {
      name: '以人化物',
      flavor: '无刀似有刀',
      description:
        '基础 ATK -5（已计入面板 270）；每回合开始时（未眩晕且可行动时）进行 1d10 判定随机切换本回合流派：掷出 1-3 切换为【上条流枪术】，掷出 4-6 切换为【黑鬼二刀流】，掷出 7-9 切换为【破魔流拳法】，掷出 10 切换为【裂森流居合】。',
    },
  ],
  skills: [
    {
      id: 'yumi_dengaku',
      name: '田乐刺',
      flavor: '指关节突刺',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 5,
      description: '每场限一次，对手进行 1d100 察觉判定，若 ≥ 65 则本次技能释放失败；释放成功时对对手造成 3+1d2 点打击伤害并附加 3 回合【流血】。',
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'yumi_dengaku', name: '田乐刺', category: 'strike' }, 65, '>=')) {
          return;
        }
        const d2 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3 + d2,
          source: 'strike_skill',
          label: `田乐刺(3+1d2:${d2})`,
        });
        if (!ctx.state.finished) {
          ctx.applyBleed(opponent, 3, self);
        }
      },
    },
    {
      id: 'yumi_monkey_kick',
      name: '压制飞腿',
      flavor: '就像暴怒的巨猿',
      category: 'strike',
      ct: 4,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 75 则本次技能释放失败；释放成功时对对手造成 2+1d3 点真实伤害，随后对手进行察觉判定，若 ≤ 55 则使对手陷入【眩晕】。',
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'yumi_monkey_kick', name: '压制飞腿', category: 'strike' }, 75, '>=')) {
          return;
        }
        const d3 = ctx.rng.d(3);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d3,
          source: 'strike_skill',
          isTrueDamage: true,
          label: `压制飞腿(2+1d3:${d3})`,
        });
        if (!ctx.state.finished) {
          const stunCheck = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (stunCheck.total <= 55) {
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'yumi_style_spear',
      name: '上条流枪术（1-3）',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '以人化物·每回合初判定',
      description: '本回合自身获得 +15 额外 ATK、+15 察觉，且自身造成的所有伤害 +2；同时自身攻击时对手受击表中的 1 个小伤害视为回避。',
      execute: () => {},
    },
    {
      id: 'yumi_style_dual',
      name: '黑鬼二刀流（4-6）',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '以人化物·每回合初判定',
      description: '本回合自身普通打击命中后，立即追击 1 次额外普通打击；本回合自身尚未发动攻击期间，自身受到的敌方非流血伤害额外 -1。',
      execute: () => {},
    },
    {
      id: 'yumi_style_fist',
      name: '破魔流拳法（7-9）',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '以人化物·每回合初判定',
      description: '回合开始时直接对对手造成 2 点真实伤害。',
      execute: () => {},
    },
    {
      id: 'yumi_style_iaido',
      name: '裂森流居合（10）',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '以人化物·每回合初判定',
      description: '本回合自身首次造成的伤害 ×2，且自身下回合 ATK -10。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.cannotWakeFromStunByPerception = true;
    },
    onTurnStart: (ctx, self, opponent) => {
      self.flags.yumiAttackedThisTurn = false;
      self.flags.yumiDualFollowupUsed = false;
      self.flags.yumiIaidoDealtFirst = false;

      if (self.stunned || self.cannotActThisTurn) {
        self.counters.yumiWeaponStyle = 0;
        return;
      }

      const roll = ctx.rng.d(10);
      if (roll <= 3) {
        self.counters.yumiWeaponStyle = 1;
        ctx.addTurnBonusAtk(self, 15, '上条流枪术');
        ctx.observeSkill(self, 'yumi_style_spear');
        ctx.log('skill', `【以人化物：1d10=${roll}】切换【上条流枪术】！ATK+15、察觉+15、伤+2！`);
      } else if (roll <= 6) {
        self.counters.yumiWeaponStyle = 2;
        ctx.observeSkill(self, 'yumi_style_dual');
        ctx.log('skill', `【以人化物：1d10=${roll}】切换【黑鬼二刀流】！命中追击，未中减伤！`);
      } else if (roll <= 9) {
        self.counters.yumiWeaponStyle = 3;
        ctx.observeSkill(self, 'yumi_style_fist');
        ctx.log('skill', `【以人化物：1d10=${roll}】切换【破魔流拳法】！直击对手 2 点真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          isTrueDamage: true,
          label: '破魔流拳法',
        });
      } else {
        self.counters.yumiWeaponStyle = 4;
        ctx.addNextTurnAtkMod(self, -10, '裂森流居合收刀');
        ctx.observeSkill(self, 'yumi_style_iaido');
        ctx.log('skill', `【以人化物：1d10=${roll}】拔刀【裂森流居合】！本回合首击 ×2，下回合 ATK-10！`);
      }
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, _reason, onTerm) => {
      if (stat === 'perception' && self.counters.yumiWeaponStyle === 1) {
        onTerm?.(15, '上条流枪术');
        return currentValue + 15;
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      let dodgedSmall = self.counters.yumiWeaponStyle !== 1;
      return slots.map((s) => {
        if (!dodgedSmall && s.kind === 'small') {
          dodgedSmall = true;
          return { ...s, kind: 'dodge', label: '回避（上条流枪术）', modifiedBy: '上条流枪术' };
        }
        if (s.kind === 'medium') {
          return { ...s, kind: 'small', label: '小伤害（弓浜）', modifiedBy: '灭堂之牙候补' };
        }
        return s;
      });
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small') {
          modCtx.addBonus(2, '灭堂之牙候补·小伤');
        }
        if (self.counters.yumiWeaponStyle === 1) {
          modCtx.addBonus(2, '上条流枪术');
        }
        if (self.counters.yumiWeaponStyle === 4 && !self.flags.yumiIaidoDealtFirst) {
          self.flags.yumiIaidoDealtFirst = true;
          modCtx.addMultiplier(2, '裂森流居合');
        }
        return;
      }

      if (modCtx.request.source !== 'self' && modCtx.request.source !== 'bleed') {
        modCtx.addReduction(1, '灭堂之牙候补');
        if (self.counters.yumiWeaponStyle === 2 && !self.flags.yumiAttackedThisTurn) {
          modCtx.addReduction(1, '黑鬼二刀流');
        }
        if (self.stunned) {
          modCtx.addMultiplier(2, '眩晕破绽×2');
          self.flags.yumiClearStunAfterHit = true;
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, _tier, _dealt, role) => {
      if (role === 'attacker') {
        self.flags.yumiAttackedThisTurn = true;
        if (self.counters.yumiWeaponStyle === 2 && !self.flags.yumiDualFollowupUsed && !ctx.state.finished) {
          self.flags.yumiDualFollowupUsed = true;
          ctx.log('skill', `【黑鬼二刀流】左右连斩，追击第二次打击！`);
          ctx.resolveStrikeAttack(self, opponent, { isExtraAttack: true });
        }
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _finalDamage, _req, role) => {
      if (role === 'defender' && self.flags.yumiClearStunAfterHit) {
        self.flags.yumiClearStunAfterHit = false;
        self.stunned = false;
        ctx.log('status', `${self.def.name} 受痛醒悟，解除【眩晕】状态！`);
      }
    },
  },
};
