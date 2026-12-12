import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createRokushinGrapple(): GrappleSpec {
  return {
    id: 'rokushin_grapple',
    name: '六真流组技',
    flavor: '简单的组技配合无双的怪力也难以挣脱',
    duration: 4,
    escapeThreshold: 75,
    damagePerTurn: 2,
    trueDamagePerTurn: true,
    atkPenaltyPerTurn: 3,
    onFinish: (ctx: CombatContext, _controller: FighterState, victim: FighterState) => {
      ctx.applyLimbBreak(victim);
    },
  };
}

export const wakatsukiFighter: FighterDefinition = {
  id: 'wakatsuki',
  name: '若槻 武士',
  title: '猛虎',
  style: 'hybrid',
  baseAtk: 275,
  maxHp: 28,
  basePerception: 5,
  baseGrapple: 30,
  passives: [
    {
      name: '猛虎',
      flavor: '大开大合如狂风暴雨',
      description: [
        '自身受到的普通打击伤害减半（向上取整），受到的打击系技能伤害 -2，受到的投系技能伤害 +2。',
        '自身攻击时，对手受击表中的 1 个大伤害视为回避。',
        '开场使对手基础察觉永久 +10。',
      ].join('\n'),
    },
    {
      name: '打击之极·武士',
      flavor: '极致的打击威力',
      description: [
        '自身造成小伤害时伤害 +3。',
        '造成中伤害时伤害 +2，且进行 1d5 判定，掷出 1 时使对手陷入【眩晕】。',
        '造成大伤害时伤害 +1，并在未处于组技状态时发动【六真流组技】。',
        '造成特大伤害时伤害 +4，且自身下回合无法行动。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createRokushinGrapple(),
  skills: [
    {
      id: 'wakatsuki_blast_core',
      name: '爆芯',
      flavor: '就像被大货车撞击',
      category: 'strike',
      ct: 8,
      priority: 10,
      description: [
        '对手进行 1d100 察觉判定，≥ 60 则释放失败且本技能冷却时间改为 3 回合。',
        '释放成功时自身受到 3 点非致命真实伤害，并造成 10 点打击伤害，同时附加【肢体破坏】、【眩晕】与【重伤】。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'wakatsuki_blast_core', name: '爆芯', category: 'strike' },
          60,
          '>=',
        );
        if (perceived) {
          self.skillCooldowns.wakatsuki_blast_core = 3;
          ctx.log('skill', `【爆芯】被识破，技能冷却改为 3！`);
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 3,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '爆芯反噬',
        });
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 10,
          source: 'strike_skill',
          label: '爆芯',
        });
        if (!ctx.state.finished) ctx.applyLimbBreak(opponent);
        if (!ctx.state.finished) ctx.applyStun(opponent, 'skill');
        if (!ctx.state.finished) ctx.applySevereInjury(opponent);
      },
    },
    {
      id: 'wakatsuki_grapple_attempt',
      name: '绞杀尝试',
      flavor: '拙劣的身手',
      category: 'grapple',
      ct: 6,
      priority: 6,
      description: [
        '未处于组技状态时可用。',
        '对手进行 1d100 察觉判定，≥ 40 则释放失败。',
        '释放成功时立即对对手进行 1 次普通打击并发动【六真流组技】。',
      ].join('\n'),
      canUse: (ctx) => !ctx.state.activeGrapple,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'wakatsuki_grapple_attempt', name: '绞杀尝试', category: 'grapple' },
          40,
          '>=',
        );
        if (perceived) return;
        ctx.resolveStrikeAttack(self, opponent, { isExtraAttack: true });
        if (!ctx.state.finished) {
          ctx.startGrapple(self, opponent, createRokushinGrapple());
        }
      },
    },
    {
      id: 'wakatsuki_high_kick',
      name: '高鞭腿',
      flavor: '胜利与否在于战术的差别',
      category: 'strike',
      phase: 'post_buff',
      ct: 5,
      priority: 4,
      description: [
        '清除对手本回合获得的全部额外 ATK。',
        '若本回合攻击结算时自身有效 ATK 高于对手，则本回合普通攻击改为造成 4+1d5 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (opponent.turnBonusAtk > 0) {
          ctx.log('skill', `【高鞭腿】清除了 ${opponent.def.name} 本回合的 ${opponent.turnBonusAtk} 点额外 ATK！`);
          ctx.clearTurnBonusAtk(opponent);
        }
        self.customAttackOverride = (innerCtx, attacker, defender) => {
          const myAtk = innerCtx.getStat(attacker, 'atk', 'normal');
          const oppAtk = innerCtx.getStat(defender, 'atk', 'normal');
          if (myAtk > oppAtk) {
            const bonus = innerCtx.rng.d(5);
            const total = 4 + bonus;
            innerCtx.log('skill', `【高鞭腿】ATK占优，发动追击【4+1d5(${bonus})=${total}】！`);
            innerCtx.dealDamage({
              attackerId: attacker.side,
              defenderId: defender.side,
              amount: total,
              source: 'strike_skill',
              label: '高鞭腿',
            });
          } else {
            innerCtx.resolveStrikeAttack(attacker, defender, { isExtraAttack: true });
          }
        };
      },
    },
    {
      id: 'wakatsuki_charge_strike',
      name: '蓄力打击',
      flavor: '体格就是一切',
      category: 'strike',
      ct: 2,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '本回合获得 +50 额外 ATK 且本回合造成的所有伤害 ×2。',
        '若本回合结束时自身未能造成伤害，则自身下回合无法行动。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 50, '蓄力打击');
        ctx.addTurnDamageMultiplier(self, 2, '蓄力打击');
        self.flags.chargeStrikeUsedThisTurn = true;
        ctx.log('skill', `${self.def.name} 蓄力完成：本回合 ATK +50，伤害 ×2！`);
      },
    },
    {
      id: 'wakatsuki_rokushin_grapple',
      name: '六真流组技',
      flavor: '简单的组技配合无双的怪力也难以挣脱',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 大伤害触发',
      description: [
        '持续 4 回合（对手察觉判定 > 75 可挣脱），每回合造成 2 点真实伤害并降低对手 3 点基础 ATK。',
        '完整终结时对对手附加【肢体破坏】。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (ctx, _self, opponent) => {
      opponent.basePerception += 10;
      ctx.log('info', `【猛虎】生效，${opponent.def.name} 基础察觉 +10（当前 ${opponent.basePerception}）`);
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      // 【猛虎】"对手受到的一个大伤害视为闪避" -> modifies opponent's receiving table when Wakatsuki attacks.
      if (role !== 'attacker') return slots;
      const idx = slots.findIndex((s) => s.kind === 'large');
      if (idx >= 0) {
        slots[idx] = {
          ...slots[idx],
          kind: 'dodge',
          label: '回避（猛虎）',
          modifiedBy: '猛虎',
        };
      }
      return slots;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender') {
        if (modCtx.request.source === 'normal_strike') {
          modCtx.setHalf('猛虎·普通打击减半');
        } else if (modCtx.request.source === 'strike_skill') {
          modCtx.addReduction(2, '猛虎·打击技减伤');
        } else if (modCtx.request.source === 'throw_skill') {
          modCtx.addBonus(2, '猛虎·投技弱点');
        }
      }
      if (role === 'attacker' && modCtx.request.tier) {
        const tier = modCtx.request.tier;
        if (tier === 'small') modCtx.addBonus(3, '打击之极·武士');
        else if (tier === 'medium') modCtx.addBonus(2, '打击之极·武士');
        else if (tier === 'large') modCtx.addBonus(1, '打击之极·武士');
        else if (tier === 'xlarge') modCtx.addBonus(4, '打击之极·武士');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'medium') {
        const stunRoll = ctx.rng.d(5);
        ctx.log('info', `【打击之极·武士】眩晕判定【1d5：${stunRoll}】`);
        if (stunRoll === 1) {
          ctx.applyStun(opponent, 'strike');
        }
      } else if (tier === 'large') {
        if (!ctx.state.activeGrapple) {
          ctx.log('skill', `【打击之极·武士】触发组技尝试！`);
          ctx.startGrapple(self, opponent, createRokushinGrapple());
        }
      } else if (tier === 'xlarge') {
        self.cannotActNextTurn = true;
        ctx.log('status', `【打击之极·武士】全力打出特大伤害，${self.def.name} 下回合无法行动！`);
      }
    },
    onTurnEnd: (ctx, self) => {
      if (self.flags.chargeStrikeUsedThisTurn) {
        self.flags.chargeStrikeUsedThisTurn = false;
        if (self.turnDamageDealt === 0) {
          self.cannotActNextTurn = true;
          ctx.log('status', `【蓄力打击】未能造成伤害，${self.def.name} 下回合无法行动！`);
        }
      }
    },
  },
};
