import type { FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createHairLockSpec(controller: FighterState, opponent: FighterState): GrappleSpec {
  const baseThreshold = opponent.baseAtk >= 260 ? 55 : 90;
  const escapes = controller.counters.inabaHairEscapes ?? 0;
  const threshold = Math.max(0, baseThreshold - escapes * 10);
  return {
    id: 'inaba_hair_lock',
    name: '因番流·发锁',
    flavor: '你知道，头发有多坚韧吗？',
    duration: Infinity,
    escapeThreshold: threshold,
    escapeCompare: '>=',
    damagePerTurn: 2,
    atkPenaltyPerTurn: 1,
    forcePerceptionEscapeOnly: true,
    onEscape: (ctx, ctrl) => {
      ctrl.counters.inabaHairEscapes = (ctrl.counters.inabaHairEscapes ?? 0) + 1;
      const count = ctrl.counters.inabaHairEscapes;
      if (count >= 3) {
        ctx.log('grapple', `【因番流·发锁】已被挣脱 ${count} 次，本场比赛失效！`);
      } else {
        ctx.log('grapple', `【因番流·发锁】被挣脱（累计 ${count}/3 次，下次挣脱要求永久 -10）`);
      }
    },
  };
}

export const inabaFighter: FighterDefinition = {
  id: 'inaba',
  name: '因番 良',
  title: '黑咒的亡灵',
  style: 'hybrid',
  baseAtk: 250,
  maxHp: 17,
  basePerception: 10,
  baseGrapple: 10,
  passives: [
    {
      name: '黑咒的亡灵',
      flavor: '如果他有正常的走路姿势，留着正常的发型，会是一个小帅哥。',
      description: [
        '自身受到的特大伤害 -1。',
        '自身进攻时，受击表中的 1 个大伤害格视为特大伤害。',
      ].join('\n'),
    },
    {
      name: '因番流',
      flavor: '学习这个流派的人很少染头发',
      description: [
        '自身受到的所有中伤害格均视为特大伤害。',
        '自身造成或受到特大伤害时，若场上无组技且【因番流·发锁】被挣脱次数不足 3 次，则对对手发动【因番流·发锁】。',
      ].join('\n'),
    },
  ],
  defaultGrapple: (_ctx, self, opp) => createHairLockSpec(self, opp),
  customGrapples: {
    inaba_hair_lock: (_ctx, self, opp) => createHairLockSpec(self, opp),
  },
  skills: [
    {
      id: 'inaba_edging',
      name: '躪步',
      flavor: '鬼步舞专家。',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '发动后直至自身受到伤害（不含自伤与流血）前，自身 ATK +15，且受击表中的所有大伤害格均视为回避。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.flags.inabaEdgingActive = true;
        ctx.log('skill', `${self.def.name} 踏出【躪步】鬼步！受伤前 ATK +15，大伤害视为回避！`);
      },
    },
    {
      id: 'inaba_whirlwind',
      name: '因幡流·风驰电卷',
      flavor: '有一天，有一只头发很长的蓝色刺猬……',
      category: 'strike',
      ct: 5,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥ 75 则释放失败。',
        '造成 2+2d2 点打击伤害，并使下回合自身受到的 1 个小伤害格视为回避。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'inaba_whirlwind', name: '因幡流·风驰电卷', category: 'strike' }, 75, '>=')) {
          return;
        }
        const d1 = ctx.rng.d(2);
        const d2 = ctx.rng.d(2);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d1 + d2,
          source: 'strike_skill',
          label: `因幡流·风驰电卷(2+2d2:${d1}+${d2})`,
        });
        self.flags.inabaDodgeSmallNextTurn = true;
      },
    },
    {
      id: 'inaba_hair_lock',
      name: '因番流·发锁',
      flavor: '你知道，头发有多坚韧吗？',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '造成/受到特大伤害触发',
      description: [
        '对手无法反绞，束缚持续至挣脱。',
        '每回合造成 2 点伤害，对手基础 ATK -1。',
        '对手每回合进行 1d100 察觉判定。基础 ATK ≥ 260 时，判定值 ≥ 55 即可挣脱，否则需 ≥ 90。',
        '每次被挣脱后，挣脱阈值永久 -10。本场累计被挣脱 3 次后失效。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.flags.inabaDodgeSmallThisTurn = Boolean(self.flags.inabaDodgeSmallNextTurn);
      self.flags.inabaDodgeSmallNextTurn = false;
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, _reason, onTerm) => {
      if (stat === 'atk' && self.flags.inabaEdgingActive) {
        onTerm?.(15, '躪步');
        return currentValue + 15;
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      const updated = slots.map((s) => ({ ...s }));
      if (role === 'attacker') {
        const idx = updated.findIndex((s) => s.kind === 'large');
        if (idx >= 0) {
          updated[idx] = { ...updated[idx], kind: 'xlarge', label: '特大伤害（黑咒）', modifiedBy: '黑咒的亡灵' };
        }
        return updated;
      }
      let dodgedSmall = !self.flags.inabaDodgeSmallThisTurn;
      return updated.map((s) => {
        if (!dodgedSmall && s.kind === 'small') {
          dodgedSmall = true;
          return { ...s, kind: 'dodge', label: '回避（风驰电卷）', modifiedBy: '风驰电卷' };
        }
        if (self.flags.inabaEdgingActive && s.kind === 'large') {
          return { ...s, kind: 'dodge', label: '回避（躪步）', modifiedBy: '躪步' };
        }
        if (s.kind === 'medium') {
          return { ...s, kind: 'xlarge', label: '特大伤害（因番流）', modifiedBy: '因番流' };
        }
        return s;
      });
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender' && modCtx.request.tier === 'xlarge') {
        modCtx.addReduction(1, '黑咒的亡灵');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (
        role === 'defender' &&
        self.flags.inabaEdgingActive &&
        finalDamage > 0 &&
        request.source !== 'self' &&
        request.source !== 'bleed'
      ) {
        self.flags.inabaEdgingActive = false;
        ctx.log('status', `${self.def.name} 受到伤害，【躪步】效果解除！`);
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier) => {
      if (
        tier === 'xlarge' &&
        !ctx.state.finished &&
        !ctx.state.activeGrapple &&
        (self.counters.inabaHairEscapes ?? 0) < 3
      ) {
        ctx.startGrapple(self, opponent, createHairLockSpec(self, opponent));
      }
    },
  },
};
