import type { FighterDefinition, GrappleSpec } from '../engine/types';

function createSotoOriSpec(): GrappleSpec {
  return {
    id: 'mokichi_soto_ori',
    name: '极·外·折',
    flavor: '不像普通的组技，而是对对手的控制',
    duration: 2,
    escapeThreshold: 59,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 3,
    onFinish: (ctx, _controller, victim) => {
      ctx.applyLimbBreak(victim, 'right_arm', 'minor');
    },
  };
}

export const mokichiFighter: FighterDefinition = {
  id: 'mokichi',
  name: '茂吉·罗宾逊',
  title: '灭杀的牧师',
  style: 'hybrid',
  baseAtk: 260,
  maxHp: 22,
  basePerception: 10,
  baseGrapple: 45,
  passives: [
    {
      name: '灭杀的牧师',
      flavor: '为了守护美好的事，美好的人',
      description: [
        '自身造成的特大伤害视为小伤害。',
        '自身造成的普通打击与打击技能伤害 +1。',
        '自身受到打击系技能伤害 -1。',
      ].join('\n'),
    },
    {
      name: '古巴顿术',
      flavor: '绅士做派',
      description: [
        '自身成功回避对手攻击后，立即反击对手 1 次普通中伤害。',
        '自身受到的 1 个小伤害视为回避。',
        '自身造成的 1 个中伤害视为释放组技【极·外·折】。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createSotoOriSpec(),
  customGrapples: {
    mokichi_soto_ori: () => createSotoOriSpec(),
  },
  skills: [
    {
      id: 'mokichi_boxing',
      name: '巴顿·拳击',
      flavor: '快速击打',
      category: 'strike',
      ct: 3,
      priority: 4,
      description: '造成 2d3 点打击技能伤害，随后自身基础 ATK -5。',
      execute: (ctx, self, opponent) => {
        const d1 = ctx.rng.d(3);
        const d2 = ctx.rng.d(3);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: d1 + d2,
          source: 'strike_skill',
          label: `巴顿·拳击(2d3:${d1}+${d2})`,
        });
        self.baseAtk = Math.max(1, self.baseAtk - 5);
        ctx.log('info', `${self.def.name}【巴顿·拳击】耗力，基础 ATK -5（当前 ${self.baseAtk}）`);
      },
    },
    {
      id: 'mokichi_ippon',
      name: '一本过肩摔',
      flavor: '请安息',
      category: 'throw',
      ct: 5,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '造成 3+1d7 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'mokichi_ippon', name: '一本过肩摔', category: 'throw' }, 80, '>=')) {
          return;
        }
        const d7 = ctx.rng.d(7);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3 + d7,
          source: 'throw_skill',
          label: `一本过肩摔(3+1d7:${d7})`,
        });
      },
    },
    {
      id: 'mokichi_two_fingers',
      name: '巴顿术奥义·二指！',
      flavor: '未完待续',
      category: 'strike',
      ct: 7,
      priority: 7,
      description: [
        '对手进行 1d100 察觉判定，≥ 75 则改为双方进行 ATK 拼点（自身落败则技能中断且自身受到 5 点真实伤害）。',
        '命中时造成 3+3d2 点打击技能伤害，并使对手陷入面部肢体破坏。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'mokichi_two_fingers', name: '巴顿术奥义·二指！', category: 'strike' },
          75,
          '>=',
        );
        if (perceived) {
          const outcome = ctx.runAtkClash();
          if (!outcome || outcome.winner.side !== self.side) {
            ctx.log('skill', `【巴顿术奥义·二指！】对拼失利，${self.def.name} 受到 5 点反噬真伤！`);
            ctx.dealDamage({
              attackerId: opponent.side,
              defenderId: self.side,
              amount: 5,
              source: 'self',
              isTrueDamage: true,
              label: '二指对拼反噬',
            });
            return;
          }
        }
        const r1 = ctx.rng.d(2);
        const r2 = ctx.rng.d(2);
        const r3 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3 + r1 + r2 + r3,
          source: 'strike_skill',
          label: `巴顿术奥义·二指(3+3d2:${r1}+${r2}+${r3})`,
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, 'face');
        }
      },
    },
    {
      id: 'mokichi_soto_ori',
      name: '极·外·折',
      flavor: '不像普通的组技，而是对对手的控制',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '默认组技 / 中伤害格替换',
      description: [
        '持续 2 回合（对手察觉判定 ≥ 60 可挣脱）：每回合造成 1 点伤害并使对手基础 ATK -3。',
        '完整终结时造成右臂小型肢体破坏。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      const updated = slots.map((s) => ({ ...s }));
      if (role === 'attacker') {
        let swappedMed = false;
        return updated.map((s) => {
          if (s.kind === 'xlarge') {
            return { ...s, kind: 'small', label: '小伤害（灭杀的牧师）', modifiedBy: '灭杀的牧师' };
          }
          if (!swappedMed && s.kind === 'medium') {
            swappedMed = true;
            return {
              ...s,
              kind: 'custom_grapple',
              label: '极·外·折',
              customId: 'mokichi_soto_ori',
              modifiedBy: '古巴顿术',
            };
          }
          return s;
        });
      }
      const smIdx = updated.findIndex((s) => s.kind === 'small');
      if (smIdx >= 0) {
        updated[smIdx] = { ...updated[smIdx], kind: 'dodge', label: '回避（古巴顿术）', modifiedBy: '古巴顿术' };
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (
        role === 'attacker' &&
        (modCtx.request.source === 'normal_strike' || modCtx.request.source === 'strike_skill')
      ) {
        modCtx.addBonus(1, '灭杀的牧师');
      } else if (role === 'defender' && modCtx.request.source === 'strike_skill') {
        modCtx.addReduction(1, '灭杀的牧师');
      }
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role === 'defender' && !self.flags._inMokichiDodgeCounter) {
        self.flags._inMokichiDodgeCounter = true;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            tier: 'medium',
            source: 'normal_strike',
            label: '古巴顿术·回避反击',
          });
        } finally {
          self.flags._inMokichiDodgeCounter = false;
        }
      }
    },
  },
};
