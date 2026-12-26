import { isSkillSealed } from '../engine/skillSeal';
import type { CombatContext, FighterDefinition, FighterState, LimbPart, SkillDefinition } from '../engine/types';

const limbs: LimbPart[] = ['left_arm', 'right_arm', 'left_leg', 'right_leg'];
const intact = (s: FighterState) => limbs.filter(part => !s.brokenLimbs.includes(part));

const collection: SkillDefinition = {
  id: 'reiji_collection', name: '强制执行', category: 'status', passiveOnly: true, unblockable: true,
  flavor: '您名下似乎已经没有可供抵押的财产了。',
  description: '无法被封锁或破解。清空负债，掷 1d10。\n1：坏账核销，无事发生。\n2～4：自身受到 5 点真实伤害。\n5～7：自身受到一次特大伤害并陷入眩晕。\n8～9：自身受到一次随机肢体破坏。\n10：自身基础 ATK 永久 -30，【信用贷款】永久失效。',
  execute(ctx, s) {
    s.counters.debt = 0;
    const n = ctx.rng.d(10);
    const result = n === 1 ? '坏账核销' : n <= 4 ? '收取利息' : n <= 7 ? '暴力催收' : n <= 9 ? '器官抵押' : '地下劳动，基础 ATK -30，永久停贷';
    ctx.log('skill', `【强制执行】负债清零，1d10 = ${n}，${result}。`);
    if (n === 1) return;
    if (n <= 7) {
      ctx.dealDamage({ attackerId: s.side, defenderId: s.side, amount: n <= 4 ? 5 : 4, source: 'self',
        label: result, skillId: collection.id, ...(n <= 4 ? { isTrueDamage: true } : { tier: 'xlarge' }) });
      if (n >= 5 && !ctx.state.finished) ctx.applyStun(s, 'other');
    } else if (n <= 9) ctx.applyLimbBreak(s);
    else {
      s.baseAtk -= 30;
      s.flags.creditClosed = true;
    }
  },
};

function settle(ctx: CombatContext, s: FighterState, delta: number, reason: string) {
  const before = s.counters.debt ?? 0;
  const after = Math.max(0, before + delta);
  s.counters.debt = after;
  ctx.log('skill', `【${reason}】负债 ${before} → ${after}。`);
  if (after >= 70) {
    ctx.observeSkill(s, collection.id);
    collection.execute(ctx, s, ctx.getOpponent(s.side));
  }
}

const trap: SkillDefinition = {
  id: 'reiji_trap', name: '做局', category: 'strike', passiveOnly: true,
  flavor: '既然知道你拿的是好牌，谁还跟你赌啊？',
  description: '放弃本次拼点，视为拼点失败，抢先造成 5 点打击伤害。\n本回合自身受击表中的小伤害、中伤害改为回避。\n本次失败不计入【赌徒的直觉】。',
  execute(ctx, s, o) {
    s.flags.trap = true;
    ctx.log('skill', '【做局】神代零次放弃拼点，抢先出拳！');
    ctx.dealDamage({ attackerId: s.side, defenderId: o.side, source: 'strike_skill', amount: 5, label: '做局', skillId: trap.id });
  },
};

export const reijiFighter: FighterDefinition = {
  id: 'reiji', name: '神代 零次', title: '负债者', style: 'strike',
  baseAtk: 270, maxHp: 25, basePerception: 20, baseGrapple: 0,
  passives: [
    { name: '信用贷款', flavor: '钱可以借，运气当然也可以。',
      description: '掷骰拼点时，若自身无负债且总点数落后，则借取恰好反超 1 点所需的点数。\n所需点数超过 40 时不发动。借取后负债额为借取点数的 1.5 倍（向上取整）。\n借点反超后，本回合自身通过受击表造成的打击伤害 +4。' },
    { name: '帝爱金融', flavor: '本公司从不催债。',
      description: '负债时，每次拼点出目超过 50 的部分用于还债，出目扣除实际偿还额。\n若出目 ≤50，则负债 +10。当次拼点还清也不能再借。\n负债达到 70 时，立即发动【强制执行】。' },
    { name: '赌徒的直觉', flavor: '今天的手气……不对劲啊。',
      description: '自身连续两次拼点失败后，下次掷骰拼点前公开对手的拼点出目，重置连败次数。\n若该出目 ≥70，则发动【做局】。' },
  ],
  skills: [
    { id: 'reiji_change', name: '零钱', category: 'strike', ct: 2, flavor: '这点钱就不用还了吧？',
      description: '造成 4 点打击伤害。\n若自身负债，则改为偿还 15 点负债。',
      execute(ctx, s, o) {
        if (s.counters.debt) return settle(ctx, s, -15, '零钱');
        ctx.dealDamage({ attackerId: s.side, defenderId: o.side, source: 'strike_skill', amount: 4, label: '零钱', skillId: 'reiji_change' });
      } },
    { id: 'reiji_check', name: '空头支票', category: 'status', phase: 'status', ct: 4,
      flavor: '明天！明天一定还你！',
      description: '自身负债时可用。\n本回合暂停按出目还债与计息。\n拼点胜利时按胜出差值还债，拼点失败时负债 +20。',
      canUse: (_, s) => !!s.counters.debt,
      execute(_, s) { s.flags.blankCheck = true; } },
    { id: 'reiji_double', name: '双倍下注', category: 'status', phase: 'status', ct: 6,
      flavor: '再来一次！刚才那把不算！',
      description: '本回合双方拼点骰改为 2d100，借取上限与还债起点翻倍。\n本回合双方受击表的打击伤害 ×2。',
      execute(_, s, o) {
        s.flags.doubleBet = true;
        s.turnClashDice = o.turnClashDice = { count: 2, sides: 100 };
      } },
    { id: 'reiji_last', name: '最后的筹码', category: 'status', phase: 'status', oncePerMatch: true, priority: 10,
      flavor: '我身上不是还有东西能卖吗？',
      description: '一场比赛只能使用一次。\n自身 Hp ≤10 且负债时，随机破坏自身一处完好的四肢，清空负债。\n此后【信用贷款】借取上限提高至 60，借多少还多少。',
      canUse: (_, s) => s.hp <= 10 && !!s.counters.debt && intact(s).length > 0,
      execute(ctx, s) {
        const choices = intact(s);
        ctx.applyLimbBreak(s, choices[ctx.rng.d(choices.length) - 1]);
        s.counters.debt = 0;
        s.flags.mortgaged = true;
      } },
    trap, collection,
  ],
  hooks: {
    onTurnStart(_, s) {
      s.flags.borrowed = s.flags.doubleBet = s.flags.blankCheck = s.flags.trap = false;
    },
    onResolveClash(ctx, s, o) {
      s.counters.margin = 0;
      if ((s.counters.losses ?? 0) < 2) return;
      s.counters.losses = 0;
      const count = o.turnClashDice?.count ?? o.def.combatDieCount ?? 1;
      const sides = o.turnClashDice?.sides ?? o.def.combatDieSides ?? 100;
      let roll = 0;
      for (let i = 0; i < count; i++) roll += ctx.rng.d(sides);
      ctx.log('clash', `【赌徒的直觉】${o.def.name} 的拼点骰 ${count}d${sides} = ${roll}。`);
      if (roll >= 70 && !isSkillSealed(ctx, s, trap)) {
        ctx.observeSkill(s, trap.id);
        trap.execute(ctx, s, o);
        return { winner: o, loser: s };
      }
      o.nextClashRoll = roll;
    },
    onClashDice(ctx, s, roll) {
      const debt = s.counters.debt ?? 0;
      s.flags.hadDebt = debt > 0;
      if (!debt || s.flags.blankCheck) return;
      const paid = Math.min(debt, roll - (s.flags.doubleBet ? 100 : 50));
      if (paid <= 0) settle(ctx, s, 10, '帝爱金融·计息');
      else {
        settle(ctx, s, -paid, `帝爱金融·出目 ${roll} - ${paid}`);
        return { adjustedRoll: roll - paid };
      }
    },
    onAfterClashRoll(ctx, s, _o, mine, theirs) {
      const loan = theirs - mine + 1;
      const limit = (s.flags.mortgaged ? 60 : 40) * (s.flags.doubleBet ? 2 : 1);
      if (s.flags.hadDebt || s.flags.creditClosed || loan <= 1 || loan > limit) return;
      settle(ctx, s, s.flags.mortgaged ? loan : Math.ceil(loan * 1.5), `信用贷款·借取 ${loan} 点`);
      s.flags.borrowed = true;
      return { selfBonus: loan, oppBonus: 0 };
    },
    onClashResolved(_, s, _o, info) {
      s.counters.margin = Math.max(0, info.selfTotal - info.oppTotal);
    },
    onClashOutcome(ctx, s, _o, won) {
      if (!s.flags.trap) s.counters.losses = won ? 0 : (s.counters.losses ?? 0) + 1;
      if (s.flags.blankCheck) settle(ctx, s, won ? -(s.counters.margin ?? 0) : 20, '空头支票');
      s.counters.margin = 0;
    },
    onModifyDamageTable(_, s, _o, slots, role) {
      if (role !== 'defender' || !s.flags.trap) return slots;
      return slots.map(slot => slot.kind === 'small' || slot.kind === 'medium'
        ? { index: slot.index, kind: 'dodge', label: '回避', modifiedBy: '做局' } : slot);
    },
    onBeforeDamageApply(_, s, o, mod, role) {
      if (role === 'attacker' && s.flags.borrowed && mod.request.source === 'normal_strike') {
        mod.addBonus(4, '信用贷款');
      }
      // 镜像对决双方同时下注也只翻一次。
      if (s.flags.doubleBet && (role === 'attacker' || !o.flags.doubleBet) && mod.request.source === 'normal_strike') {
        mod.addMultiplier(2, '双倍下注');
      }
    },
  },
};
