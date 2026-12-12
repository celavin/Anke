import { isSkillSealed } from '../engine/skillSeal';
import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createOkuboMmaGrapple(): GrappleSpec {
  return {
    id: 'okubo_mma_grapple',
    name: '综合流组系技',
    flavor: 'mma必备',
    duration: 3,
    escapeThreshold: 70,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 2,
    onEscape: (ctx, controller, victim) => {
      triggerOkuboChain(ctx, controller, victim, 'okubo_mma_grapple');
    },
    onFinish: (ctx, controller, victim) => {
      ctx.dealDamage({
        attackerId: controller.side,
        defenderId: victim.side,
        amount: 4,
        source: 'grapple_finish',
        label: '综合流组系技（终结）',
      });
    },
  };
}

function createOkuboHeelHook(): GrappleSpec {
  return {
    id: 'okubo_heel_hook',
    name: '脚跟锁',
    flavor: '直锁带入地面',
    duration: 3,
    escapeThreshold: 70,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 2,
    onEscape: (ctx, controller, victim) => {
      triggerOkuboChain(ctx, controller, victim, 'okubo_heel_hook');
    },
    onFinish: (ctx, _controller, victim) => {
      ctx.applyLimbBreak(victim, 'right_leg');
    },
  };
}

// 连携排除来源技能、已用的脚跟锁和当前不能发动的组技。先消耗本回合连携次数，再从候选中等概率抽取。
function triggerOkuboChain(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  excludeId: string,
): void {
  if (ctx.state.finished || self.flags.okuboChainedThisTurn) return;
  self.flags.okuboChainedThisTurn = true;

  const pool = ['okubo_mma_grapple', 'okubo_heel_hook', 'okubo_face_punch', 'okubo_suplex', 'okubo_soccer_kick'].filter(
    (id) => {
      if (id === excludeId) return false;
      const skill = self.def.skills.find(s => s.id === id);
      if (!skill || isSkillSealed(ctx, self, skill)) return false;
      if (id === 'okubo_heel_hook' && (self.skillUseCounts.okubo_heel_hook ?? 0) > 0) return false;
      if ((id === 'okubo_mma_grapple' || id === 'okubo_heel_hook') && ctx.state.activeGrapple) return false;
      return true;
    },
  );
  if (pool.length === 0) return;

  const pickId = pool[ctx.rng.d(pool.length) - 1];
  const nameMap: Record<string, string> = {
    okubo_mma_grapple: '综合流组系技',
    okubo_heel_hook: '脚跟锁',
    okubo_face_punch: '面部重击',
    okubo_suplex: '下背摔',
    okubo_soccer_kick: '足球踢',
  };
  ctx.log('skill', `【打·投·绞·极】变招连携！无视 CT 发动强化版【${nameMap[pickId]}】！`);

  if (pickId === 'okubo_mma_grapple') {
    ctx.startGrapple(self, opponent, createOkuboMmaGrapple(), { unblockableThisTurn: true });
  } else if (pickId === 'okubo_heel_hook') {
    self.skillUseCounts.okubo_heel_hook = 1;
    ctx.startGrapple(self, opponent, createOkuboHeelHook(), {
      durationDelta: -1,
      resolveFirstTickImmediately: true,
    });
  } else if (pickId === 'okubo_face_punch') {
    const d4 = ctx.rng.d(4);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 1 + d4,
      source: 'strike_skill',
      label: `面部重击·连携(1+1d4:${d4})`,
    });
  } else if (pickId === 'okubo_suplex') {
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 3,
      source: 'throw_skill',
      isTrueDamage: true,
      label: '下背摔·连携',
    });
  } else if (pickId === 'okubo_soccer_kick') {
    const d2 = ctx.rng.d(2);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 5 + d2,
      source: 'strike_skill',
      label: `足球踢·连携(5+1d2:${d2})`,
    });
  }
}

export const okuboFighter: FighterDefinition = {
  id: 'okubo',
  name: '大久保 直也',
  title: '格斗王',
  style: 'hybrid',
  baseAtk: 265,
  maxHp: 24,
  basePerception: 10,
  baseGrapple: 55,
  passives: [
    {
      name: '格斗王',
      flavor: '打赢狮子老虎？不，我是格斗家，而不是马戏团的小丑呀。',
      description: [
        '最大 HP +2（已计入面板）。',
        '自身组系技能的每回合伤害与降 ATK 均 +1。',
        '自身造成的打击系与投系技能伤害 +1。',
        '自身受到的大伤害视为中伤害。',
      ].join('\n'),
    },
    {
      name: '打·投·绞·极',
      flavor: '这就是我大久保的流派！',
      description: [
        '技能成功后或组技被挣脱时，随机连携另一招的强化版，无视冷却，不能选择已封印的技能。每回合限 1 次。',
        '可选招式包括【综合流组系技】和四项主动技能。',
        '已用过的【脚跟锁】不能再选，场上有组技时不能选组技。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createOkuboMmaGrapple(),
  customGrapples: {
    okubo_mma_grapple: () => createOkuboMmaGrapple(),
    okubo_heel_hook: () => createOkuboHeelHook(),
  },
  skills: [
    {
      id: 'okubo_heel_hook',
      name: '脚跟锁',
      flavor: '直锁带入地面',
      category: 'grapple',
      ct: 1,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '发动当回合开始结算，持续 3 回合，连携时改为 2 回合。',
        '对手察觉判定 > 70 时挣脱。',
        '每回合造成 1 点伤害，对手基础 ATK -2。',
        '完整终结时造成腿部肢体破坏。',
      ].join('\n'),
      canUse: (ctx) => !ctx.state.activeGrapple,
      execute: (ctx, self, opponent) => {
        ctx.startGrapple(self, opponent, createOkuboHeelHook(), { resolveFirstTickImmediately: true });
      },
    },
    {
      id: 'okubo_face_punch',
      name: '面部重击',
      flavor: '沉痛有力',
      category: 'strike',
      ct: 3,
      priority: 4,
      description: '造成 1d3 点打击伤害。连携时改为 1+1d4 点打击伤害。',
      execute: (ctx, self, opponent) => {
        const d3 = ctx.rng.d(3);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: d3,
          source: 'strike_skill',
          label: `面部重击(1d3:${d3})`,
        });
        triggerOkuboChain(ctx, self, opponent, 'okubo_face_punch');
      },
    },
    {
      id: 'okubo_suplex',
      name: '下背摔',
      flavor: '最风靡的投技！',
      category: 'throw',
      ct: 4,
      priority: 5,
      description: '造成 2 点投技伤害。连携时改为 3 点真实伤害。',
      execute: (ctx, self, opponent) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'throw_skill',
          label: '下背摔',
        });
        triggerOkuboChain(ctx, self, opponent, 'okubo_suplex');
      },
    },
    {
      id: 'okubo_soccer_kick',
      name: '足球踢',
      flavor: '非常非常危险哦！',
      category: 'strike',
      ct: 5,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '造成 2+1d5 点打击伤害。',
        '连携时免除察觉判定，改为造成 5+1d2 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'okubo_soccer_kick', name: '足球踢', category: 'strike' }, 80, '>=')) {
          return;
        }
        const d5 = ctx.rng.d(5);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d5,
          source: 'strike_skill',
          label: `足球踢(2+1d5:${d5})`,
        });
        triggerOkuboChain(ctx, self, opponent, 'okubo_soccer_kick');
      },
    },
    {
      id: 'okubo_mma_grapple',
      name: '综合流组系技',
      flavor: 'mma必备',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '默认组技 / 技能连携',
      description: [
        '持续 3 回合。对手察觉判定 > 70 时挣脱。',
        '每回合造成 1 点伤害，对手基础 ATK -2。',
        '连携发动时，跳过入场组技对拼和首次察觉挣脱判定。',
        '完整终结时造成 4 点伤害。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    // 脚跟锁与综合流组系技均填基础值。引擎在每回合伤害和降 ATK 上各加一次格斗王加成，不加到终结伤害。
    onBattleStart: (_ctx, self) => {
      self.counters.grappleEffectBonus = 1;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.okuboChainedThisTurn = false;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'defender') return slots;
      return slots.map((s) =>
        s.kind === 'large' ? { ...s, kind: 'medium', label: '中伤害（格斗王）', modifiedBy: '格斗王' } : s,
      );
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (
        role === 'attacker' &&
        (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill')
      ) {
        modCtx.addBonus(1, '格斗王');
      }
    },
  },
};
