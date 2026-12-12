import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castStardropThrow(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  const r = ctx.rng.d(3);
  const dmg = 3 + r;
  ctx.log('skill', `【百汇投】发动！造成【3+1d3(${r})=${dmg}】点投技伤害`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: dmg,
    source: 'throw_skill',
    label: '百汇投',
  });
}

export const hatsumiFighter: FighterDefinition = {
  id: 'hatsumi',
  hasThrowResistance: true,
  name: '初见 泉',
  title: '浮云',
  style: 'hybrid',
  baseAtk: 255,
  maxHp: 19,
  startingArmor: 2,
  combatDieSides: 140,
  basePerception: 30,
  baseGrapple: 0,
  passives: [
    {
      name: '浮云',
      flavor: '状态可是战斗力的基本啊~~',
      description: [
        '初始拥有 2 点护甲，战斗拼点骰为 1d140。',
        '自身进攻时，受击表中的 1 个小伤害格视为对手大成功，1 个特大伤害格视为对手大失败。',
        '自身未受到过伤害前，仅中伤害格与大成功/大失败格可命中自身（其余格均视为回避）。',
      ].join('\n'),
    },
    {
      name: '初见流合气道',
      flavor: '以小博大',
      description: [
        '面对对手直接伤害技能时，自身进行一次 1d100 察觉判定，≥ 80 则直接回避。',
        '自身造成中伤害时使对手基础察觉 -3。',
        '自身进攻时，受击表中的所有大伤害格均视为对对手发动【百汇投】。',
      ].join('\n'),
    },
    {
      name: '消力',
      flavor: '虽然说是这么说……',
      description:
        '受到打击系或投系技能伤害时，自身进行一次 1d100 察觉判定，≥ 80 则本次伤害 -3。',
    },
  ],
  skills: [
    {
      id: 'hatsumi_kumo_sanren',
      name: '丛云三连',
      flavor: '痛吗？痛就对了。',
      category: 'strike',
      ct: 2,
      priority: 3,
      description: [
        '自身与对手进行 1d100 察觉对拼：若自身察觉 ≥ 对手察觉，造成 3d3 点真实伤害。',
        '若自身察觉低于对手，则自身受到 2 点真实伤害反噬，且本技能冷却回合改为 8。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const myCheck = ctx.rollPerceptionFor(self, 'normal');
        const oppCheck = ctx.rollPerceptionFor(opponent, 'anti_skill');
        ctx.log(
          'skill',
          `【丛云三连】察觉对拼：${self.def.name}(${myCheck.total}) VS ${opponent.def.name}(${oppCheck.total})`,
        );
        if (myCheck.total >= oppCheck.total) {
          const r = ctx.rng.rollDice(3, 3);
          ctx.log('skill', `【丛云三连】命中！造成【3d3(${r.rolls.join('+')})=${r.total}】点真实伤害！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: r.total,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '丛云三连',
          });
        } else {
          self.skillCooldowns.hatsumi_kumo_sanren = 8;
          ctx.dealDamage({
            attackerId: opponent.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            label: '丛云三连失手反噬',
          });
        }
      },
    },
    {
      id: 'hatsumi_strong_arm',
      name: '强腕',
      flavor: '折断骨头的投技……',
      category: 'status',
      phase: 'status',
      ct: 5,
      priority: 5,
      description: [
        '本回合自身 ATK 拼点骰保底为 70。',
        '本回合自身攻击命中时，改为对对手释放【百汇投】并施加 1 次随机肢体破坏。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.turnClashRollFloor = 70;
        self.customAttackOverride = (innerCtx, attacker, defender) => {
          castStardropThrow(innerCtx, attacker, defender);
          if (!innerCtx.state.finished) {
            innerCtx.applyLimbBreak(defender);
          }
        };
        ctx.log('skill', `【强腕】启动！本回合 ATK 骰保底 70，命中将改放【百汇投】+肢体破坏！`);
      },
    },
    {
      id: 'hatsumi_stardrop',
      name: '初见流奥义·星落',
      flavor: '我们仍未知道那天所看见的招式是什么威力。',
      category: 'throw',
      ct: 7,
      oncePerMatch: true,
      unblockable: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '无法被封锁或封印。对手不能拆招，也不能用【龙弹】打断星落。',
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '造成 1d18 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'hatsumi_stardrop', name: '初见流奥义·星落', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) return;
        const dmg = ctx.rng.d(18);
        ctx.log('skill', `【初见流奥义·星落】轰出！【1d18：${dmg}】点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'throw_skill',
          uncounterable: true,
          label: '初见流奥义·星落',
        });
      },
    },
    {
      id: 'hatsumi_parfait',
      name: '百汇投',
      flavor: '好好睡一觉吧',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '判定触发·大伤害',
      description: '造成 3+1d3 点投技伤害。',
      execute: () => {},
    },
  ],
  hooks: {
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender') {
        if (self.flags.hatsumiDamaged) return slots;
        return slots.map((s) =>
          s.index !== 4 && s.index !== 5 && s.index !== 10 && s.kind !== 'crit_or_fumble'
            ? { ...s, kind: 'dodge', label: '回避（浮云）', modifiedBy: '浮云' }
            : s,
        );
      }

      const updated = slots.map((s) => ({ ...s }));
      const sIdx = updated.findIndex((s) => s.kind === 'small');
      if (sIdx >= 0) {
        updated[sIdx] = {
          ...updated[sIdx],
          kind: 'force_crit',
          label: '大成功（浮云）',
          modifiedBy: '浮云',
        };
      }
      const xlIdx = updated.findIndex((s) => s.kind === 'xlarge');
      if (xlIdx >= 0) {
        updated[xlIdx] = {
          ...updated[xlIdx],
          kind: 'force_fumble',
          label: '大失败（浮云）',
          modifiedBy: '浮云',
        };
      }
      for (let i = 0; i < updated.length; i++) {
        if (updated[i].kind === 'large') {
          updated[i] = {
            ...updated[i],
            kind: 'custom_skill',
            label: '【百汇投】',
            customId: 'hatsumi_parfait',
            modifiedBy: '初见流合气道',
          };
        }
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'hatsumi_parfait') {
        castStardropThrow(ctx, self, opponent);
      }
    },
    onDirectSkillIncoming: (ctx, self, _attacker, req) => {
      const check = ctx.rollPerceptionFor(self, 'anti_skill');
      if (check.total >= 80) {
        ctx.log('dodge', `${self.def.name}【初见流合气道】察觉【${check.total} ≥ 80】，闪开了【${req.label}】！`);
        return true;
      }
      return false;
    },
    onBeforeDamageApply: (ctx, self, _opp, modCtx, role) => {
      if (
        role === 'defender' &&
        (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill')
      ) {
        const check = ctx.rollPerceptionFor(self, 'anti_skill');
        if (check.total >= 80) {
          modCtx.addReduction(3, `消力(察觉${check.total}≥80)`);
        }
      }
    },
    onAfterDamageApply: (_ctx, self, _opp, finalDmg, req, role) => {
      if (role === 'defender' && req.source !== 'self' && finalDmg > 0) {
        self.flags.hatsumiDamaged = true;
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role === 'attacker' && tier === 'medium') {
        opponent.basePerception = Math.max(0, opponent.basePerception - 3);
        ctx.log('info', `【初见流合气道】使 ${opponent.def.name} 基础察觉 -3（当前 ${opponent.basePerception}）`);
      }
    },
  },
};
