import type { FighterDefinition, GrappleSpec } from '../engine/types';

function createArgentineBackbreaker(): GrappleSpec {
  return {
    id: 'seki_argentine',
    name: '阿根廷背部破坏',
    flavor: '只要钳制的时间再久一点就好',
    duration: 7,
    escapeThreshold: 65,
    atkPenaltyPerTurn: 2,
    perceptionPenaltyPerTurn: 2,
    onFinish: (ctx, controller, victim) => {
      const dmg = Math.max(0, victim.hp);
      if (dmg > 0) {
        ctx.dealDamage({
          attackerId: controller.side,
          defenderId: victim.side,
          amount: dmg,
          source: 'grapple_finish',
          label: '阿根廷背部破坏（终结）',
        });
      }
    },
  };
}

export const sekibayashiFighter: FighterDefinition = {
  id: 'sekibayashi',
  name: '关林 纯',
  title: '狱天使',
  style: 'hybrid',
  baseAtk: 260,
  maxHp: 26,
  basePerception: 0,
  baseGrapple: 25,
  passives: [
    {
      name: '狱天使',
      flavor: '摔角手就要有自己的艺名，知道吗？',
      description: [
        '自身受到的回避判定视为受到小伤害。',
        '自身不进行直接伤害技能的察觉回避，受到对手打击系或投系技能伤害后，造成（实际所受伤害 - 1d实际所受伤害）点反伤。',
      ].join('\n'),
    },
    {
      name: '超实战摔角',
      flavor: '能投能绞能打能抗',
      description: [
        '自身受到的所有伤害 -1。',
        '自身造成的投系技能伤害 +1。',
        '自身受到小伤害后反打对手 1 点伤害。',
        '自身受到大伤害后对对手发动【阿根廷背部破坏】。',
        '自身受到特大伤害后使对手解除眩晕所需察觉永久 +5。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createArgentineBackbreaker(),
  customGrapples: {
    seki_argentine: () => createArgentineBackbreaker(),
  },
  skills: [
    {
      id: 'seki_german_suplex',
      name: '德式后抛摔',
      flavor: '下马威',
      category: 'throw',
      ct: 1,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，> 80 则释放失败。',
        '造成 2+1d5 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'seki_german_suplex', name: '德式后抛摔', category: 'throw' }, 80, '>')) {
          return;
        }
        const roll = ctx.rng.d(5);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + roll,
          source: 'throw_skill',
          label: `德式后抛摔(2+1d5:${roll})`,
        });
        self.skillCooldowns.seki_german_suplex = 7;
      },
    },
    {
      id: 'seki_dropkick',
      name: '双腿舍身踢',
      flavor: '太帅了吧！！！！！关林！！！！！',
      category: 'strike',
      ct: 4,
      priority: 4,
      description: [
        '造成 3+1d(自身HP - 对手HP) 点打击伤害（若自身 HP 不高于对手，则造成基础 3 点打击伤害）。',
        '若最终造成伤害 ≥ 8，则自身下回合无法行动。',
        '若最终造成伤害恰好为 3 点，则对手下回合 ATK -10。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const diff = self.hp - opponent.hp;
        const extra = diff > 0 ? ctx.rng.d(diff) : 0;
        const amount = 3 + extra;
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount,
          source: 'strike_skill',
          label: extra > 0 ? `双腿舍身踢(3+1d${diff}:${extra})` : '双腿舍身踢',
        });
        if (!ctx.state.finished) {
          if (dealt >= 8) {
            self.cannotActNextTurn = true;
            ctx.log('status', `${self.def.name}【双腿舍身踢】全力舍身一击，下回合无法行动！`);
          }
          if (dealt === 3) {
            ctx.addNextTurnAtkMod(opponent, -10, '双腿舍身踢');
            ctx.log('status', `${opponent.def.name} 受到【双腿舍身踢】震慑，下回合 ATK -10！`);
          }
        }
      },
    },
    {
      id: 'seki_argentine',
      name: '阿根廷背部破坏',
      flavor: '只要钳制的时间再久一点就好',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 受到大伤害触发',
      description: [
        '持续 7 回合（对手察觉判定 > 65 可挣脱），每回合降低对手 2 点基础 ATK 与 2 点基础察觉。',
        '完整终结时造成等于对手当前 HP 的伤害。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.neverPerceiveDirectSkills = true;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'defender') {
        return slots.map((s) =>
          s.kind === 'dodge' ? { ...s, kind: 'small', label: '小伤害（狱天使）', modifiedBy: '狱天使' } : s,
        );
      }
      return slots;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender') {
        modCtx.addReduction(1, '超实战摔角');
      } else if (role === 'attacker' && modCtx.request.source === 'throw_skill') {
        modCtx.addBonus(1, '超实战摔角·投技加伤');
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (role !== 'defender' || self.flags._inSekiReflect || ctx.state.finished || self.hp <= 0) return;
      if ((request.source === 'strike_skill' || request.source === 'throw_skill') && finalDamage > 0) {
        const sub = ctx.rng.d(finalDamage);
        const reflect = finalDamage - sub;
        ctx.log('skill', `【狱天使】硬吃技能后顺势反震【${finalDamage}-1d${finalDamage}(${sub})=${reflect}】！`);
        if (reflect > 0) {
          self.flags._inSekiReflect = true;
          try {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: reflect,
              source: 'other',
              label: '狱天使·受身反伤',
            });
          } finally {
            self.flags._inSekiReflect = false;
          }
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'defender' || ctx.state.finished || self.hp <= 0) return;
      if (tier === 'small' && !self.flags._inSekiReflect) {
        self.flags._inSekiReflect = true;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1,
            source: 'other',
            directAttack: true,
            label: '超实战摔角·小伤反击',
          });
        } finally {
          self.flags._inSekiReflect = false;
        }
      } else if (tier === 'large' && !ctx.state.activeGrapple) {
        ctx.startGrapple(self, opponent, createArgentineBackbreaker());
      } else if (tier === 'xlarge') {
        opponent.counters.stunThresholdBonus = (opponent.counters.stunThresholdBonus ?? 0) + 5;
        ctx.log('status', `【超实战摔角】震慑！${opponent.def.name} 解除眩晕所需察觉永久 +5！`);
      }
    },
  },
};
