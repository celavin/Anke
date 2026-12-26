import { isSkillSealed } from '../engine/skillSeal';
import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

interface PendingHit {
  action: string;
  amount: number;
  twos?: number;
}

// 先记录时停期间的全部动作，恢复后才掷防御骰。
function rollBarrage(ctx: CombatContext, action: string) {
  const dice = Array.from({ length: 7 }, () => ctx.rng.d(2));
  const twos = dice.filter(n => n === 2).length;
  const amount = 7 + twos;
  ctx.log('skill', '【' + action + '】7d2 = [' + dice.join('、') + ']，合计 ' + amount + ' 点，掷出 ' + twos + ' 个 2。');
  return { action, amount, twos };
}

function afterBarrage(ctx: CombatContext, s: FighterState, o: FighterState, twos: number) {
  if (ctx.state.finished || twos < 3) return;
  if (twos <= 4) ctx.addNextTurnAtkMod(o, -20, barrage.name);
  else if (twos === 5) ctx.applyStun(o, 'skill');
  else if (twos === 6) ctx.applyLimbBreak(o, 'face');
  else {
    ctx.observeSkill(s, sevenPages.id);
    sevenPages.execute(ctx, s, o);
  }
}

function resumeTime(ctx: CombatContext, s: FighterState, o: FighterState, pending: PendingHit[] = []) {
  const combo = new Set(pending.map(f => f.action)).size >= 3;
  ctx.log('skill', `【时间开始流动】共 ${pending.length} 击${combo ? '，最后一击翻倍' : ''}。`);
  for (const [i, frame] of pending.entries()) {
    if (ctx.state.finished) return;
    const amount = frame.amount * (combo && i === pending.length - 1 ? 2 : 1);
    if (amount) ctx.dealDamage({
      attackerId: s.side, defenderId: o.side, amount, label: frame.action,
      source: 'strike_skill', skillId: 'jotaro_stop', isTrueDamage: frame.action === '精密打击',
      tier: frame.action === '全力一击' ? 'xlarge' : undefined,
    });
    if (frame.twos !== undefined) afterBarrage(ctx, s, o, frame.twos);
  }
  if (pending.length >= 6 && !ctx.state.finished) ctx.applyStun(o, 'skill');
}

const resumeSkill = { id: 'jotaro_resume', name: '时间开始流动', category: 'status', passiveOnly: true, unblockable: true,
  flavor: '然后，时间开始流动。',
  description: '时间恢复流动，依次打出记录的攻击。\n攻击来自至少 3 种动作时，最后一击伤害翻倍。\n记录至少 6 击时，全部结算后使对手眩晕。',
  execute: resumeTime,
} satisfies SkillDefinition;

const timeStopSkill: SkillDefinition = {
  id: 'jotaro_stop', name: '白金之星·世界', category: 'status', passiveOnly: true, unblockable: true,
  flavor: 'Star Platinum！The World！',
  description: '无法被封锁或破解。时间停止，每秒掷 1d10，最多 5 秒。时停期间对手不能行动。\n1：观察，预掷下一秒，若 ≤4 则改为 10。\n2～3：接近，此后每击伤害 +1，可叠加。\n4～6：欧拉，记录 1 次 2 点打击伤害。\n7～8：连打，记录 2 次 2 点打击伤害。\n9：精密打击，记录 1 次 3 点真实伤害。\n10：全力一击，记录 1 次特大伤害，提前结束。\n未记录攻击时补一次【欧拉欧拉欧拉欧拉！】。结束时发动【时间开始流动】。',
  execute(ctx, s, o) {
    const pending: PendingHit[] = [];
    let proximity = 0;
    let next: number | undefined;
    for (let sec = 1; sec <= 5; sec++) {
      const roll = next ?? ctx.rng.d(10);
      next = undefined;
      const prefix = `【白金之星·世界】第 ${sec} 秒，1d10 = ${roll}，`;
      if (roll === 1) {
        if (sec === 5) {
          ctx.log('skill', prefix + '观察，已到最后一秒。');
          break;
        }
        const preview = ctx.rng.d(10);
        next = preview <= 4 ? 10 : preview;
        ctx.log('skill', prefix + `观察：下一秒 ${preview} → ${next}。`);
      } else if (roll <= 3) {
        ctx.log('skill', prefix + `接近，后续每击 +${++proximity}。`);
      } else {
        const action = roll <= 6 ? '欧拉！' : roll <= 8 ? '连打' : roll === 9 ? '精密打击' : '全力一击';
        const amount = (roll <= 8 ? 2 : roll === 9 ? 3 : 4) + proximity;
        const count = action === '连打' ? 2 : 1;
        for (let i = 0; i < count; i++) pending.push({ action, amount });
        ctx.log('skill', prefix + `${action}，暂存 ${count} × ${amount} 点。`);
        if (roll === 10) break;
      }
    }
    if (!pending.length) {
      const fallback = rollBarrage(ctx, barrage.name);
      fallback.amount += proximity;
      pending.push(fallback);
    }
    ctx.observeSkill(s, resumeSkill.id);
    resumeSkill.execute(ctx, s, o, pending);
  },
};

function gainRage(ctx: CombatContext, s: FighterState, amount: number) {
  if (ctx.state.finished || s.hp <= 0 || s.flags.timeStopped || s.counters.timeStopRest) return;
  const value = (s.counters.rage ?? 0) + amount;
  if (amount) ctx.log('status', `【愤怒】+${amount}，累计 ${value}/8。`);
  s.counters.rage = value;
  if (value < 8) return;
  s.counters.rage -= 8;
  ctx.log('skill', `【白金之星·世界】时间停止！消耗 8 点愤怒，剩余 ${s.counters.rage} 点。`);
  s.flags.timeStopped = true;
  s.counters.timeStopRest = 2;
  s.counters.stopTurn = ctx.state.turn;
  try {
    ctx.observeSkill(s, timeStopSkill.id);
    timeStopSkill.execute(ctx, s, ctx.getOpponent(s.side));
  } finally {
    s.flags.timeStopped = false;
  }
}

const rapid: SkillDefinition = {
  id: 'jotaro_rapid', name: '欧拉', category: 'strike', passiveOnly: true,
  flavor: '欧拉！',
  description: '小伤害算作第一拳。每拳后掷 1d6。\n1～3：停止。4～5：再打 1 点打击伤害。6：发动【欧拉欧拉欧拉欧拉！】并停止。\n最多 5 拳。',
  execute(ctx, s, o) {
    for (let i = 1; i <= 5 && !ctx.state.finished; i++) {
      const roll = ctx.rng.d(6);
      ctx.log('skill', `【欧拉】第 ${i} 拳，1d6 = ${roll}。`);
      if (roll <= 3) return;
      if (roll === 6) return barrage.execute(ctx, s, o);
      if (i < 5) ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount: 1,
        source: 'strike_skill', label: '欧拉', skillId: 'jotaro_rapid' });
    }
  },
};

// 保留原技能 ID，便于对照历史战报。
const barrage: SkillDefinition = {
  id: 'jotaro_five', name: '欧拉欧拉欧拉欧拉！', category: 'strike', passiveOnly: true,
  flavor: '欧拉欧拉欧拉欧拉欧拉欧拉！',
  description: '掷 7d2，造成等同于总和的打击伤害。按出目为 2 的骰子数量追加一项效果。\n0～2 个：无追加效果。\n3～4 个：对手下回合 ATK -20。\n5 个：对手陷入眩晕。\n6 个：对手受到面部肢体破坏。\n7 个：发动【七页欧拉】。',
  execute(ctx, s, o) {
    const frame = rollBarrage(ctx, barrage.name);
    ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount: frame.amount,
      source: 'strike_skill', label: frame.action, skillId: barrage.id });
    if (frame.twos !== undefined) afterBarrage(ctx, s, o, frame.twos);
  },
};

const sevenPages: SkillDefinition = {
  id: 'jotaro_seven_pages', name: '七页欧拉', category: 'strike', passiveOnly: true,
  flavor: '你欠下的债，是没办法用钱来偿还的！',
  description: '再次掷 7d2，造成等同于总和的真实伤害。\n随后对手受到一次随机肢体破坏。',
  execute(ctx, s, o) {
    const { amount } = rollBarrage(ctx, sevenPages.name);
    ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount, isTrueDamage: true,
      source: 'strike_skill', label: sevenPages.name, skillId: sevenPages.id });
    if (!ctx.state.finished) ctx.applyLimbBreak(o);
  },
};

const intercept: SkillDefinition = {
  id: 'jotaro_intercept', name: '抢先一步', category: 'strike', passiveOnly: true,
  flavor: '太慢了。',
  description: '抢先进行一次受击表判定。\n造成大伤害或特大伤害时，中断对手技能，技能正常进入冷却。',
  execute(ctx, s, o) {
    s.flags.interruptHit = false;
    s.flags.intercepting = true;
    try {
      ctx.log('skill', '【抢先一步】空条承太郎抢先进攻！');
      ctx.resolveStrikeAttack(s, o, { isExtraAttack: true });
    } finally {
      s.flags.intercepting = false;
    }
  },
};

export const jotaroFighter: FighterDefinition = {
  id: 'jotaro', name: '空条 承太郎', title: '白金之星', style: 'strike',
  baseAtk: 275, maxHp: 24, basePerception: 35, baseGrapple: 0,
  passives: [
    { name: '白金之星', flavor: '破坏力 A、速度 A、精密动作性 A、射程距离 C、持续力 A、成长性 A。',
      description: '自身掷骰拼点胜出至少 30 点时，额外进行一次受击表判定。\n自身造成小伤害后发动【欧拉】。\n受到打击系技能的非真实伤害时进行察觉判定，≥75 则伤害减半（向上取整）。' },
    { name: '你已经惹怒我了', flavor: '你失败的原因只有一个。',
      description: '每实际损失 1 点 Hp 获得 1 点愤怒。新部位破坏时额外获得 3 点，受到眩晕时获得 2 点。\n愤怒达到 8 点时消耗 8 点，立即发动【白金之星·世界】。致命伤害不能触发。\n发动后至接下来 2 回合结束，无法获得愤怒。若仍有至少 8 点愤怒，冷却结束后的回合开始时再次发动。' },
    { name: '同类型的替身', flavor: '原来如此……是和我的白金之星同类型的替身啊。',
      description: '记录对手首次执行且未被识破的主动技能及其冷却时间。\n对手再次发动该技能前，若自身可行动，则发动【抢先一步】。每个技能限 1 次。' },
  ],
  skills: [
    { id: 'jotaro_jab', name: '流星指刺', category: 'strike', ct: 3,
      flavor: 'Star Finger！',
      description: '对手进行察觉判定，≥75 则释放失败。\n造成 3 点打击伤害。若对手本回合尚未发动主动技能，随机使其一个就绪的主动技能进入冷却。',
      execute(ctx, s, o) {
        if (ctx.checkSkillPerception(s, o, { id: 'jotaro_jab', name: '流星指刺', category: 'strike' }, 75, '>=')) return;
        ctx.dealDamage({ attackerId: s.side, defenderId: o.side, source: 'strike_skill', amount: 3,
          label: '流星指刺', skillId: 'jotaro_jab' });
        if (ctx.state.finished || o.stats.skillsCast !== (s.counters.castBaseline ?? 0)) return;
        const ready = o.def.skills.filter(k => !k.passiveOnly && !o.skillCooldowns[k.id] &&
          !(k.oncePerMatch && o.skillUseCounts[k.id]) && !isSkillSealed(ctx, o, k) && (!k.canUse || k.canUse(ctx, o, s)));
        if (!ready.length) return;
        const skill = ready[ctx.rng.d(ready.length) - 1];
        o.skillCooldowns[skill.id] = skill.ct ?? 1;
        ctx.log('skill', `【流星指刺】使【${skill.name}】进入冷却。`);
      } },
    { id: 'jotaro_focus', name: '白金之星·吸气', category: 'status', phase: 'status', ct: 5, usableWhileStunned: true,
      flavor: '你以为躲在那里就安全了吗？',
      description: '眩晕时也可用。解除自身眩晕、流血和本回合临时 ATK 减益。\n本回合自身进攻时，对手受击表中的回避改为中伤害。',
      execute(_, s) {
        s.stunned = false;
        s.bleedTurns = 0;
        const positive = s.turnBonusAtkItems.filter(item => item.amount > 0);
        const unlisted = s.turnBonusAtk - s.turnBonusAtkItems.reduce((sum, m) => sum + m.amount, 0);
        s.turnBonusAtkItems = positive;
        s.turnBonusAtk = Math.max(0, unlisted) + positive.reduce((sum, m) => sum + m.amount, 0);
        s.flags.inhale = true;
      } },
    { id: 'jotaro_card', name: '我赌上我母亲的灵魂', category: 'status', phase: 'status', ct: 6,
      flavor: '我还要加注。',
      description: '本回合双方各掷 1d100 作为底牌。\n若拼点败方出目高于自己的底牌，双方用底牌替换出目再比一次，空条承太郎的底牌额外加上自身察觉的十位数字。\n逆转时原胜方受到一次特大伤害，否则原败方眩晕。平局保留原胜负。',
      execute(ctx, s, o) {
        if (o.flags.bluff) return;
        s.flags.bluff = true;
        s.counters.card = ctx.rng.d(100);
        o.counters.card = ctx.rng.d(100);
        ctx.log('skill', `【我赌上我母亲的灵魂】空条承太郎底牌 ${s.counters.card}，对手底牌 ${o.counters.card}。`);
      } },
    rapid, barrage, sevenPages, intercept, timeStopSkill,
    resumeSkill,
  ],
  hooks: {
    onTurnStart(ctx, s, o) {
      if ((s.counters.rage ?? 0) >= 8) gainRage(ctx, s, 0);
      s.counters.castBaseline = o.stats.skillsCast;
      s.flags.inhale = s.flags.bluff = false;
    },
    onTurnEnd(ctx, s) {
      if (s.counters.timeStopRest && ctx.state.turn > s.counters.stopTurn) s.counters.timeStopRest--;
    },
    onHpLost: (ctx, s, lost) => gainRage(ctx, s, lost),
    onLimbBroken: (ctx, s) => gainRage(ctx, s, 3),
    onStunApplied(ctx, s) {
      gainRage(ctx, s, 2);
      return !ctx.state.finished;
    },
    onModifyDamageTable(_, s, _o, slots, role) {
      if (!s.flags.inhale || role !== 'attacker') return slots;
      return slots.map(slot => slot.kind === 'dodge'
        ? { index: slot.index, kind: 'medium', label: '中伤害', modifiedBy: '白金之星·吸气' } : slot);
    },
    onBeforeDamageApply(ctx, s, _o, mod, role) {
      if (role !== 'defender' || mod.request.source !== 'strike_skill' || mod.request.isTrueDamage) return;
      const check = ctx.rollPerceptionFor(s);
      ctx.log('skill', `【白金之星】察觉 ${check.total}，${check.total >= 75 ? '伤害减半' : '防守失败'}。`);
      if (check.total >= 75) mod.setHalf('白金之星');
    },
    onOpponentSkillResolved(_, s, _o, skill) {
      s.counters['seenCt:' + skill.id] ??= skill.ct ?? 1;
    },
    onBeforeSkillCast(ctx, caster, s, skill) {
      const key = 'seenCt:' + skill.id;
      if (s.counters[key] === undefined || s.flags[key] || s.stunned || s.cannotActThisTurn ||
          s.flags.intercepting || isSkillSealed(ctx, s, intercept)) return true;
      s.flags[key] = true;
      intercept.execute(ctx, s, caster);
      if (s.flags.interruptHit) ctx.log('skill', `【抢先一步】中断【${skill.name}】，冷却 ${s.counters[key]} 回合。`);
      return !s.flags.interruptHit;
    },
    onDamageTierResolved(ctx, s, o, tier, _loss, role) {
      if (role !== 'attacker') return;
      if (s.flags.intercepting && (tier === 'large' || tier === 'xlarge')) s.flags.interruptHit = true;
      if (tier === 'small' && !isSkillSealed(ctx, s, rapid)) rapid.execute(ctx, s, o);
    },
    onClashRematch(ctx, s, o, info) {
      if (!s.flags.bluff) return;
      s.flags.bluff = false;
      if (info.won ? info.oppRoll <= o.counters.card : info.selfRoll <= s.counters.card) return;
      const selfRoll = s.counters.card + Math.floor(Math.max(0, ctx.getStat(s, 'perception')) / 10) % 10;
      const oppRoll = o.counters.card;
      const delta = info.selfTotal - info.selfRoll + selfRoll - (info.oppTotal - info.oppRoll + oppRoll);
      s.flags.rematch = true;
      s.flags.formerWinner = info.won;
      ctx.log('clash', `【我赌上我母亲的灵魂】原拼点 ${info.selfTotal} 对 ${info.oppTotal}，换牌 ${selfRoll} 对 ${oppRoll}。`);
      return delta === 0 ? undefined : { selfRoll, oppRoll };
    },
    onClashResolved(_, s, _o, info) {
      s.flags.extraStrike = info.won && info.overflow >= 30 && !info.viaPredict;
    },
    onClashOutcome(ctx, s, o, won) {
      if (s.flags.rematch) {
        s.flags.rematch = false;
        const winner = won ? s : o;
        const loser = won ? o : s;
        if (won !== s.flags.formerWinner) {
          ctx.dealDamage({ attackerId: winner.side, defenderId: loser.side, source: 'strike_skill',
            amount: 4, tier: 'xlarge', label: '我赌上我母亲的灵魂', skillId: 'jotaro_card' });
        } else ctx.applyStun(loser, 'skill');
      }
      const extra = s.flags.extraStrike;
      s.flags.extraStrike = false;
      if (extra && won && !ctx.state.finished && !ctx.state.activeGrapple) {
        ctx.log('skill', '【白金之星】胜出至少 30 点，追加一击。');
        ctx.resolveStrikeAttack(s, o, { isExtraAttack: true });
      }
    },
  },
};
