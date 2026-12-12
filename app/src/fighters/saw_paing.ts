import type { FighterDefinition } from '../engine/types';

export const sawPaingFighter: FighterDefinition = {
  id: 'saw_paing',
  name: '铠逐 萨帕因',
  title: '咆哮的斗魂',
  style: 'strike',
  baseAtk: 255,
  maxHp: 23,
  startingArmor: 2,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '咆哮的斗魂',
      flavor: '啊啊啊啊啊啊啊啊啊啊啊啊啊！！！！！！！！！！',
      description: [
        '自身受到的所有伤害 -1。',
        '自身受到对手打击系或投系技能攻击后（含护甲吸收）获得 1 点护甲。',
        '自身造成的小伤害 +1。',
      ].join('\n'),
    },
    {
      name: '缅甸里卫·萨帕因',
      flavor: '超级狂热！！！！！！！！！！！！！',
      description: [
        '开场拥有 2 点护甲。',
        '自身免疫头部肢体破坏与敌方造成的眩晕。',
        '自身受到的小伤害、中伤害、大伤害均视为特大伤害。',
        '对手攻击被自身护甲吸收时，对手下回合 ATK -5。',
        '自身造成的大伤害视为特大伤害，造成的中伤害视为小伤害。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'saw_paing_front_kick',
      name: '快速前踢！',
      flavor: '就很快！！！！',
      category: 'strike',
      ct: 3,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥ 60 则释放失败。',
        '释放成功时本回合获得 +20 额外 ATK，并造成 2+1d2 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'saw_paing_front_kick', name: '快速前踢！', category: 'strike' }, 60, '>=')) {
          return;
        }
        ctx.addTurnBonusAtk(self, 20, '快速前踢');
        const d2 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d2,
          source: 'strike_skill',
          label: `快速前踢(2+1d2:${d2})`,
        });
      },
    },
    {
      id: 'saw_paing_flying_knee',
      name: '飞膝踢击！',
      flavor: '超级厉害！！！！',
      category: 'strike',
      ct: 5,
      priority: 6,
      description: '本回合获得 +20 额外 ATK，且本回合自身造成的所有普通打击均视为特大伤害。',
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 20, '飞膝踢击');
        self.turnForcedDamageTier = 'xlarge';
        ctx.log('skill', `【飞膝踢击！】狂暴冲锋，本回合普通打击全部视为特大伤害！`);
      },
    },
    {
      id: 'saw_paing_burma',
      name: '缅甸的铁槌！',
      flavor: '超级绝招！！！！！！！',
      category: 'strike',
      ct: 7,
      unblockable: true,
      priority: 7,
      description: [
        '无法被封锁。',
        '对手进行 1d100 察觉判定，≥ 70 则释放失败，自身受到 2 点真实伤害并陷入【眩晕】。',
        '造成 7 点打击伤害并使对手陷入【眩晕】。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'saw_paing_burma', name: '缅甸的铁槌！', category: 'strike' }, 70, '>=')) {
          ctx.log('skill', `【缅甸的铁槌！】落空砸地！${self.def.name} 自伤 2 HP 并陷入眩晕！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            label: '铁槌失手反噬',
          });
          if (!ctx.state.finished) {
            ctx.applyStun(self, 'other');
          }
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 7,
          source: 'strike_skill',
          label: '缅甸的铁槌',
        });
        if (!ctx.state.finished) {
          ctx.applyStun(opponent, 'skill');
        }
      },
    },
    {
      id: 'saw_paing_elbow',
      name: '抵抗性肘击！',
      flavor: '别逼我哦！！！！',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '首次受组技影响时触发（一场1次）',
      description: [
        '一场比赛只能使用一次。',
        '首次即将遭到对手组技控制前自动触发：对对手反击造成 4 点打击伤害并直接阻止该次组技。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToFaceLimbBreak = true;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.allHitsAsXlarge = false;
    },
    onStunApplied: (ctx, self, _opp, source) => {
      if (source === 'strike' || source === 'skill') {
        ctx.log('status', `${self.def.name} 钢筋铁骨，免疫敌方造成的眩晕！`);
        return false;
      }
      return true;
    },
    onBeforeGrappleStart: (ctx, victim, controller) => {
      if (!victim.flags.sawPaingElbowUsed) {
        victim.flags.sawPaingElbowUsed = true;
        ctx.observeSkill(victim, 'saw_paing_elbow');
        ctx.log('skill', `【抵抗性肘击！】${victim.def.name} 狂吼挥肘挣脱并反击 4 点伤害！`);
        ctx.dealDamage({
          attackerId: victim.side,
          defenderId: controller.side,
          amount: 4,
          source: 'strike_skill',
          label: '抵抗性肘击',
        });
        return 'block';
      }
      return null;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'defender') {
        return slots.map((s) =>
          s.kind === 'small' || s.kind === 'medium' || s.kind === 'large'
            ? { ...s, kind: 'xlarge', label: '特大伤害（狂热迎击）', modifiedBy: '缅甸里卫' }
            : s,
        );
      }
      return slots.map((s) => {
        if (s.kind === 'large') {
          return { ...s, kind: 'xlarge', label: '特大伤害（缅甸里卫）', modifiedBy: '缅甸里卫' };
        }
        if (s.kind === 'medium') {
          return { ...s, kind: 'small', label: '小伤害（缅甸里卫）', modifiedBy: '缅甸里卫' };
        }
        return s;
      });
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.tier === 'small') {
        modCtx.addBonus(1, '咆哮的斗魂');
      } else if (role === 'defender') {
        modCtx.addReduction(1, '咆哮的斗魂');
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role, absorbed) => {
      if (role !== 'defender') return;
      if (absorbed > 0 && request.source !== 'self') {
        ctx.addNextTurnAtkMod(opponent, -5, '缅甸里卫·铁骨反震');
        ctx.log('info', `${opponent.def.name} 轰中护甲反震手腕，下回合 ATK -5！`);
      }
      if ((request.source === 'strike_skill' || request.source === 'throw_skill') && (finalDamage > 0 || absorbed > 0)) {
        self.armor += 1;
        ctx.log('info', `【咆哮的斗魂】战意高涨，${self.def.name} 获得 +1 护甲（当前 ${self.armor}）`);
      }
    },
  },
};
