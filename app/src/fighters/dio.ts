import { isSkillSealed } from '../engine/skillSeal';
import type { CombatContext, FighterDefinition, FighterState, LimbPart, SkillDefinition } from '../engine/types';

type Ctx = CombatContext;
type F = FighterState;
const parts: Record<LimbPart, string> = {
  face: '面部', left_arm: '左臂', right_arm: '右臂', left_leg: '左腿', right_leg: '右腿',
};

function hit(ctx: Ctx, s: F, o: F, amount: number, label: string, skillId: string, real = false, heavy = false) {
  return ctx.dealDamage({ attackerId: s.side, defenderId: o.side, source: 'strike_skill',
    amount, label, skillId, isTrueDamage: real, tier: heavy ? 'xlarge' : undefined });
}

const drain: SkillDefinition = {
  id: 'dio_drain', name: '吸血', category: 'strike', passiveOnly: true,
  flavor: '你还记得自己吃过多少片面包吗？',
  description: `每回合最多发动一次。
掷 1d4，对对手造成等量真实伤害。
自身恢复等同于对手实际损失的 Hp，最多为本次出目。
对手实际损失 Hp 即视为吸血成功，即使自身已满血也能延长时停。
只有自身实际恢复的 Hp 计入【最高到 HIGH！】。`,
  execute(ctx, s, o) {
    if (ctx.state.finished || s.counters.drainTurn === ctx.state.turn || isSkillSealed(ctx, s, drain)) return;
    s.counters.drainTurn = ctx.state.turn;
    const n = ctx.rng.d(4);
    ctx.log('skill', `【吸血】1d4 = ${n}。`);
    const before = o.hp;
    const damage = ctx.dealDamage({ attackerId: s.side, defenderId: o.side, source: 'other',
      amount: n, isTrueDamage: true, label: '吸血', skillId: drain.id });
    // 与【混】相同，回生恢复的血量不抵消本击扣血，过量伤害不提供治疗。
    const loss = Math.min(n, before, damage);
    if (loss <= 0 || ctx.state.finished) return;
    s.counters.worldSeconds = Math.min(9, s.counters.worldSeconds + 1);
    s.counters.blood += ctx.heal(s, loss, '吸血');
    ctx.log('status', `【世界】时停 ${s.counters.worldSeconds} 秒，累计吸血回复 ${s.counters.blood} 点。`);
    if (!s.flags.high && s.counters.blood >= 10) {
      s.flags.high = true;
      s.baseAtk += 20;
      s.counters.worldSeconds = 9;
      ctx.log('status', '【最高到 HIGH！】基础 ATK +20，时停延长至 9 秒，再生强化！');
    }
  },
};

const knives: SkillDefinition = {
  id: 'dio_knives', name: '飞刀', category: 'strike', passiveOnly: true,
  flavor: '就算你能动，又能躲开多少把呢？',
  description: `时间恢复流动时，所有飞刀同时射向对手。
对手掷 1d10，加上自身当前察觉的十位数字，抵消等量飞刀。
每剩一把飞刀造成 1 点打击伤害，合并结算。
剩余至少 5 把时，使对手流血 3 回合。`,
  execute(ctx, s, o) {
    const n = s.counters.knives;
    if (!n || ctx.state.finished) return;
    s.counters.knives = 0;
    const roll = ctx.rng.d(10);
    const bonus = Math.floor(Math.max(0, ctx.getStat(o, 'perception')) / 10) % 10;
    const remain = Math.max(0, n - roll - bonus);
    ctx.log('skill', `【飞刀】共 ${n} 把，抵消判定 1d10 + 察觉十位 = ${roll} + ${bonus}，剩余 ${remain} 把。`);
    if (remain) hit(ctx, s, o, remain, knives.name, knives.id);
    if (remain >= 5 && !ctx.state.finished) ctx.applyBleed(o, 3, s);
  },
};

function rollerScore(ctx: Ctx, f: F) {
  const rolls = Array.from({ length: 5 }, () => ctx.rng.d(100));
  const bonus = rolls.filter(n => n >= 90).length * 50;
  const total = rolls.reduce((a, b) => a + b, bonus);
  ctx.log('clash', `【压路机】${f.def.name} 5d100 = [${rolls.join('、')}] + ${bonus} = ${total}。`);
  return total;
}

const roller: SkillDefinition = {
  id: 'dio_roller', name: '压路机', category: 'strike', passiveOnly: true,
  flavor: 'ROAD ROLLER DA！！！',
  description: `耗尽本次时停剩余秒数，造成 5 + 2 × 剩余秒数 点打击伤害，发动当秒不计入剩余秒数。
若对手已恢复行动能力，双方改为各掷 5d100 比较总和，每枚出目 ≥90 的骰子额外加 50 点。
DIO 胜利：压路机伤害翻倍。
对手胜利：回避压路机，DIO 受到 10 点真实伤害，并受到一次随机腿部肢体破坏。
平局：双方各受到 8 点真实伤害。`,
  execute(ctx, s, o) {
    const amount = 5 + 2 * s.counters.remaining;
    const diff = s.flags.mobileFoe ? rollerScore(ctx, s) - rollerScore(ctx, o) : 1;
    if (diff > 0) {
      hit(ctx, s, o, amount * (s.flags.mobileFoe ? 2 : 1), roller.name, roller.id);
    } else if (diff < 0) {
      ctx.log('dodge', '【压路机】对手脱身，DIO 被反压！');
      hit(ctx, o, s, 10, roller.name, roller.id, true);
      if (!ctx.state.finished) ctx.applyLimbBreak(s, ctx.rng.d(2) === 1 ? 'left_leg' : 'right_leg');
    } else {
      hit(ctx, s, o, 8, roller.name, roller.id, true);
      if (!ctx.state.finished) hit(ctx, o, s, 8, roller.name, roller.id, true);
    }
  },
};

const reversal: SkillDefinition = {
  id: 'dio_reversal', name: '反将一军', category: 'status', passiveOnly: true,
  flavor: '不可能！你为什么能在停止的时间里行动？！',
  description: `对手回避本次近身攻击，取消本次时停记录的全部近身攻击。
对手立即对 DIO 造成一次特大伤害，使 DIO 眩晕并结束本次时停。
已布置的飞刀保留至时间恢复流动时结算。`,
  execute(ctx, s, o) {
    ctx.log('skill', '【反将一军】所有近身攻击落空！');
    hit(ctx, o, s, 4, reversal.name, reversal.id, false, true);
    if (ctx.state.finished) return;
    ctx.applyStun(s, 'skill');
    if (!ctx.state.finished) o.def.hooks?.onTimeStopCounter?.(ctx, o, s);
  },
};

type Action = '近身重拳' | '贯穿腹部' | '扭断四肢' | '压路机';

function placeKnives(ctx: Ctx, s: F, double = false) {
  const before = s.counters.knives;
  const n = double ? before : ctx.rng.d(4);
  s.counters.knives = Math.min(20, before + n);
  ctx.log('skill', `【飞刀】${double ? '数量翻倍' : '投掷 1d4 = ' + n + ' 把'}，共 ${s.counters.knives} 把。`);
}

function stop(ctx: Ctx, s: F, o: F) {
  if (ctx.state.finished || s.flags.inWorld || s.hp <= 0) return;
  s.flags.inWorld = true;
  s.counters.worldWait = 4;
  s.counters.worldTurn = ctx.state.turn;
  s.counters.knives = 0;
  const seconds = s.counters.worldSeconds;
  const sameType = !!o.def.hooks?.onTimeStopCounter;
  const secret = sameType ? 0 : ctx.rng.d(10);
  const wake = sameType ? Math.max(1, 5 - s.counters.worldUses) : secret <= 5 ? Infinity : 15 - secret;
  s.counters.worldUses++;
  const pending: Action[] = [];
  let countered = false;
  let confirmed = false;
  const signals: number[] = [];
  ctx.log('skill', `【世界·时间停止】第 ${s.counters.worldUses} 次停止时间，持续 ${seconds} 秒！`);
  try {
    for (let sec = 1; sec <= seconds; sec++) {
      s.counters.remaining = seconds - sec;
      s.flags.mobileFoe = sec >= wake;
      const sign = sec < wake ? ctx.rng.d(10) : undefined;
      if (sign !== undefined) signals.push(sign);
      ctx.log('skill', `【停止的世界】第 ${sec} 秒，剩余 ${seconds - sec} 秒。`);
      let action: number | undefined;
      if (confirmed || sec === wake || sign === 10) {
        const check = confirmed ? 100 : ctx.rollPerceptionFor(s).total;
        ctx.log('skill', confirmed ? '【再确认一次】确认对手已经能动！' : `【生命迹象】那根手指……动了？DIO 察觉判定 ${check}。`);
        if (check >= 80) {
          if (sec >= wake) {
            ctx.log('skill', '【世界】对手已经能动，DIO 主动解除时停。');
            break;
          }
          ctx.log('skill', '【生命迹象】识破虚假迹象。');
        } else if (check >= 50) action = 3;
        else action = 5;
      }
      const roll = action ?? ctx.rng.d(10);
      const label = roll === 1 ? '得意忘形' : roll === 2 ? '再确认一次' : roll <= 4 ? '投掷飞刀'
        : roll <= 6 ? '近身重拳' : roll === 7 ? '贯穿腹部' : roll === 8 ? '扭断四肢' : roll === 9 ? '再补几把！' : '压路机';
      ctx.log('skill', `${action ? '强制行动' : '行动 1d10 = ' + roll}：【${label}】`);
      if (roll === 1) ctx.log('skill', 'DIO：胜利是属于我 DIO 的！');
      else if (roll === 2) {
        confirmed = sec < seconds && sec + 1 >= wake;
        ctx.log('skill', sec === seconds ? '时停即将结束。' : confirmed ? '下一秒对手能动。' : '下一秒对手仍然无法行动。');
      } else if (roll <= 4) placeKnives(ctx, s);
      else if (roll <= 8) {
        if (s.flags.mobileFoe) {
          countered = true;
          break;
        }
        pending.push(roll <= 6 ? '近身重拳' : roll === 7 ? '贯穿腹部' : '扭断四肢');
      } else if (roll === 9) placeKnives(ctx, s, true);
      else {
        pending.push('压路机');
        break;
      }
    }
    const reveal = Number.isFinite(wake) ? `第 ${wake} 秒可行动` : '无法行动';
    ctx.log('skill', sameType ? `【同类型的替身】${reveal}。` : `【活动时刻】暗骰 1d10 = ${secret}，${reveal}。`);
    if (signals.length) ctx.log('skill', `【生命迹象】恢复行动前的暗骰依次为 [${signals.join('、')}]。`);
    if (countered) reversal.execute(ctx, s, o);
    if (ctx.state.finished) return;
    ctx.log('skill', '【世界】时间恢复流动。');
    for (const move of countered ? [] : pending) {
      if (ctx.state.finished) return;
      if (move === '扭断四肢') ctx.applyLimbBreak(o);
      else if (move === '压路机') roller.execute(ctx, s, o);
      else hit(ctx, s, o, move === '近身重拳' ? 4 : 5, move, 'dio_world', move === '贯穿腹部');
    }
    knives.execute(ctx, s, o);
  } finally {
    s.flags.inWorld = false;
  }
}

const world: SkillDefinition = {
  id: 'dio_world', name: '世界·时间停止', category: 'status', passiveOnly: true, unblockable: true,
  flavor: 'ザ・ワールド！时よ止まれ！',
  description: `无法被封锁或破解。
暂停当前战斗流程，进入【停止的世界】。本次时停秒数以发动时为准。
时停期间双方的技能冷却、回合数和持续状态均不推进，对手不能正常行动。
时停开始时，对手秘密掷 1d10 决定本次【活动时刻】，时停结束时揭晓。
1～5：本次时停中完全无法行动。
6：第 9 秒恢复行动能力。
7：第 8 秒恢复行动能力。
8：第 7 秒恢复行动能力。
9：第 6 秒恢复行动能力。
10：第 5 秒恢复行动能力。
若时停先结束，对手本次无法在时停中行动。拥有停止时间能力的对手改用【同类型的替身】。
每秒先检查【生命迹象】，再决定 DIO 的行动。
近身重拳、贯穿腹部和扭断四肢均为近身攻击。时停期间只记录这些攻击，暂不结算。
对手恢复行动能力前，每秒掷 1d10，出目为 10 时出现一次虚假的生命迹象。
到达活动时刻时，对手恢复行动能力，并出现一次真实的生命迹象。
此后对手保持行动能力，不再掷生命迹象骰。DIO 每次尝试近身攻击都会触发【反将一军】。
出现任一种生命迹象时，DIO 进行一次察觉判定。
≥80：辨明真假。若为真，立即结束时停；若为假，本秒照常行动。
50～79：本秒改为投掷飞刀，不掷行动骰。
≤49：本秒强制使用近身重拳，不掷行动骰。
未被强制行动时，每秒掷一次 1d10 决定行动。
1：得意忘形。发表胜利宣言，消耗本秒，不进行攻击。
2：再确认一次。查看对手下一秒能否行动。若能行动，下一秒开始时直接解除时停。最后一秒无法查看。
3～4：投掷飞刀。布置 1d4 把飞刀，场上最多保留 20 把。
5～6：近身重拳。记录一次 4 点打击伤害。
7：贯穿腹部。记录一次 5 点真实伤害，视为近身攻击。
8：扭断四肢。记录一次随机肢体破坏，视为近身攻击。
9：再补几把！场上飞刀数量翻倍，最多 20 把。没有飞刀时不增加。
10：发动【压路机】，提前结束时停。压路机单独判定，不触发【反将一军】。
自然结束或主动解除时停时，按记录顺序结算近身攻击，再结算【飞刀】。
若发动【压路机】，在此前记录的近身攻击之后、飞刀之前结算。
时停结算完毕后继续被暂停的战斗流程。任一方败北时，剩余行动立即终止。`,
  execute: stop,
};

const muda: SkillDefinition = {
  id: 'dio_muda', name: '无駄无駄无駄无駄！', category: 'strike', ct: 3,
  flavor: '没用！没用！没用！没用！',
  description: `双方各掷 5d6，各自从大到小排列，同一顺位的骰子逐对比较。
每胜出一对，对对手造成 2 点打击伤害。
每落败一对，自身受到 1 点打击伤害。
平局时双方均不受伤害。
五对全部胜出时，额外发动【吸血】，仍受每回合一次的限制。`,
  execute(ctx, s, o) {
    const roll = () => Array.from({ length: 5 }, () => ctx.rng.d(6)).sort((a, b) => b - a);
    const a = roll(), b = roll();
    ctx.log('skill', `【无駄无駄无駄无駄！】5d6 排序：[${a.join('、')}] 对 [${b.join('、')}]。`);
    for (let i = 0; i < 5 && !ctx.state.finished; i++) {
      if (a[i] > b[i]) hit(ctx, s, o, 2, muda.name, muda.id);
      if (a[i] < b[i]) hit(ctx, o, s, 1, muda.name, muda.id);
    }
    if (a.every((n, i) => n > b[i])) drain.execute(ctx, s, o);
  },
};

const freeze: SkillDefinition = {
  id: 'dio_freeze', name: '气化冷冻法', category: 'status', phase: 'status', ct: 5,
  flavor: '你的血液已经被冻结了。',
  description: `对手至少有一条完好的手臂时可用。
对手进行一次 1d100 察觉判定，≥80 则释放失败。
随机冻结对手一条完好的手臂，持续 2 回合，含发动回合。
冻结期间，对手每发动一次主动打击系技能，在该技能结算前受到 2 点真实伤害。多段攻击只计算一次。
冻结的手臂受到肢体破坏时，额外受到 4 点真实伤害，随后解除冻结。`,
  canUse: (_, _s, o) => !o.brokenLimbs.includes('left_arm') || !o.brokenLimbs.includes('right_arm'),
  execute(ctx, s, o) {
    if (ctx.checkSkillPerception(s, o, freeze, 80, '>=')) return;
    const arms = (['left_arm', 'right_arm'] as const).filter(p => !o.brokenLimbs.includes(p));
    if (!arms.length) return;
    const arm = arms[ctx.rng.d(arms.length) - 1];
    s.flags.frozenLeft = arm === 'left_arm';
    s.counters.freezeUntil = ctx.state.turn + 1;
    ctx.log('status', `【气化冷冻法】冻结${o.def.name}的${parts[arm]}，持续至第 ${s.counters.freezeUntil} 回合结束。`);
  },
};

const laser: SkillDefinition = {
  id: 'dio_laser', name: '空裂眼刺惊', category: 'strike', ct: 6,
  flavor: '你以为躲开就没事了吗！',
  description: `对手进行一次 1d100 察觉判定，≥85 则释放失败。
造成 5 点真实伤害。
随后掷 1d5，若为 5，则对手受到一次面部肢体破坏。`,
  execute(ctx, s, o) {
    if (ctx.checkSkillPerception(s, o, laser, 85, '>=')) return;
    hit(ctx, s, o, 5, laser.name, laser.id, true);
    if (ctx.state.finished) return;
    const roll = ctx.rng.d(5);
    ctx.log('skill', `【空裂眼刺惊】面部破坏判定 1d5 = ${roll}。`);
    if (roll === 5) ctx.applyLimbBreak(o, 'face');
  },
};

export const dioFighter: FighterDefinition = {
  id: 'dio', name: 'DIO', title: '世界', style: 'strike',
  baseAtk: 280, maxHp: 30, basePerception: 25, baseGrapple: 0,
  passives: [
    { name: '吸血鬼', flavor: '我不做人了！JOJO！',
      description: `每回合结束时恢复 1d3 点 Hp。
自身每累计实际恢复 5 点 Hp，随机修复一处已破坏的部位，并恢复该部位肢体破坏表扣除的基础 ATK。
没有受损部位时不保留整次修复，未满 5 点的余数保留。
修复不会解除封技、重伤或察觉减益。
面部受到肢体破坏后，暂停回合末再生与修复积累 3 回合，含受伤回合。再次受创时重新计时。
自身通过受击表造成大伤害或特大伤害后发动【吸血】。面部受伤不影响吸血。` },
    { name: '世界', flavor: '支配世界的能力！',
      description: `开场时拥有 5 秒停止时间。
第一次受到对手进攻时，在受击表判定前或直接攻击伤害结算前，立即发动【世界·时间停止】。
自伤、流血和肢体破坏的附加伤害不触发首次时停。
此后每隔 4 回合，在回合开始时再次发动。若第 1 回合首次发动，则下次在第 5 回合开始时发动。
每成功发动一次【吸血】，停止时间永久增加 1 秒，最多 9 秒。` },
    { name: '绝对的余裕', flavor: '你以为自己在接近我吗？',
      description: `掷骰拼点落败且双方总点数差值 ≤20 时，对手本次普通进攻视为回避，对手下回合 ATK -15。
连续两次发动后，第三次满足条件时不再回避或降低 ATK，本次普通进攻改为特大伤害，随后清空次数。
拼点获胜或未满足条件时，清空连续发动次数。` },
    { name: '最高到 HIGH！', flavor: '这具身体已经完全适应我了！',
      description: `自身通过【吸血】累计实际恢复 10 点 Hp 后发动，一场比赛限一次。
基础 ATK 永久 +20，停止时间立即提升至 9 秒。
【吸血鬼】每回合结束时的恢复量永久提高至 1+1d3 点 Hp。
此后自身每次面部受到肢体破坏时，额外受到 5 点真实伤害。` },
    { name: '同类型的替身', flavor: '只有一个人能够进入我的世界……',
      description: `面对拥有停止时间能力的对手时，不掷活动时刻骰。
对手首次进入 DIO 的时停时，第 5 秒恢复行动能力。此后每次提前 1 秒，最早为第 1 秒。
触发【反将一军】后，若对手的时停可用，对手立即接续发动时停，两次时停之间不恢复正常战斗流程。
空条承太郎的时停未在冷却且自身不处于时停中时，可直接停止时间 5 秒，不消耗愤怒，随后照常冷却。
若对手也是 DIO，仅在对方尚未使用首次时停时可接续发动。该次计为首次时停。
接续的时停结束后，再结算先前保留的飞刀。` },
  ],
  skills: [muda, freeze, laser, drain, world, knives, reversal, roller],
  hooks: {
    onBattleStart(_, s) {
      Object.assign(s.counters, { worldSeconds: 5, worldUses: 0, blood: 0, repair: 0, regenLock: 0, poise: 0 });
    },
    onIncomingAttack(ctx, s, o) {
      if (!s.counters.worldUses && !o.flags.inWorld) stop(ctx, s, o);
    },
    onTimeStopCounter(ctx, s, o) {
      if (!s.counters.worldUses) stop(ctx, s, o);
    },
    onTurnStart(ctx, s, o) {
      s.counters.poiseHit = 0;
      if (s.counters.worldUses && ctx.state.turn > s.counters.worldTurn) {
        s.counters.worldWait = Math.max(0, s.counters.worldTurn + 4 - ctx.state.turn);
        if (!s.counters.worldWait) stop(ctx, s, o);
      }
    },
    onTurnEnd(ctx, s) {
      if (ctx.state.finished || s.hp <= 0) return;
      if (s.counters.regenLock) {
        s.counters.regenLock--;
        return;
      }
      const roll = ctx.rng.d(3);
      ctx.log('status', `【吸血鬼】再生 1d3 = ${roll}${s.flags.high ? '，额外 +1' : ''}。`);
      ctx.heal(s, roll + (s.flags.high ? 1 : 0), '吸血鬼');
    },
    onHealing(ctx, s, healed) {
      if (s.counters.regenLock) return;
      s.counters.repair += healed;
      while (s.counters.repair >= 5) {
        s.counters.repair -= 5;
        if (!s.brokenLimbs.length) continue;
        const [part] = s.brokenLimbs.splice(ctx.rng.d(s.brokenLimbs.length) - 1, 1);
        const key = 'lost:' + part;
        const amount = s.counters[key] ?? 0;
        s.baseAtk += amount;
        s.counters[key] = 0;
        ctx.log('status', `【吸血鬼】修复${parts[part]}，恢复基础 ATK ${amount} 点。`);
      }
    },
    onLimbAtkLoss(s, part, loss) {
      const key = 'lost:' + part;
      s.counters[key] = (s.counters[key] ?? 0) + loss;
    },
    onLimbInjury(ctx, s, part) {
      if (part !== 'face') return;
      s.counters.regenLock = 3;
      ctx.log('status', '【吸血鬼】面部受创，暂停再生 3 回合。');
      if (s.flags.high) ctx.dealDamage({ attackerId: ctx.getOpponent(s.side).side, defenderId: s.side,
        amount: 5, source: 'other', isTrueDamage: true, label: '最高到 HIGH！' });
    },
    onOpponentLimbInjury(ctx, s, o, part) {
      if (!(s.counters.freezeUntil >= ctx.state.turn) || part !== (s.flags.frozenLeft ? 'left_arm' : 'right_arm')) return;
      delete s.counters.freezeUntil;
      hit(ctx, s, o, 4, freeze.name, freeze.id, true);
    },
    onOpponentActiveSkill(ctx, s, o, skill) {
      if (s.counters.freezeUntil >= ctx.state.turn && skill.category === 'strike') {
        hit(ctx, s, o, 2, freeze.name, freeze.id, true);
      }
    },
    onAfterDamageApply(ctx, s, o, _loss, req, role) {
      if (role === 'attacker' && req.source === 'normal_strike' && (req.tier === 'large' || req.tier === 'xlarge')
          && o.hp > 0 && s.hp > 0) drain.execute(ctx, s, o);
    },
    onClashResolved(_, s, _o, info) {
      s.flags.closeLoss = !info.won && !info.viaPredict && info.oppTotal - info.selfTotal <= 20;
    },
    onClashOutcome(ctx, s, o, won) {
      const close = s.flags.closeLoss && !won;
      s.flags.closeLoss = false;
      s.counters.poiseHit = 0;
      if (!close) {
        s.counters.poise = 0;
        return;
      }
      if (++s.counters.poise === 3) {
        s.counters.poise = 0;
        s.counters.poiseHit = 2;
        ctx.log('skill', '【绝对的余裕】第三次大意，本次进攻改为特大伤害！');
      } else {
        s.counters.poiseHit = 1;
        ctx.addNextTurnAtkMod(o, -15, '绝对的余裕');
        ctx.log('skill', `【绝对的余裕】第 ${s.counters.poise} 次回避，对手下回合 ATK -15。`);
      }
    },
    onModifyDamageTable(_, s, _o, slots, role) {
      if (role !== 'defender' || !s.counters.poiseHit) return slots;
      const dodge = s.counters.poiseHit === 1;
      return slots.map(({ index }) => ({ index, kind: dodge ? 'dodge' : 'xlarge',
        label: dodge ? '回避' : '特大伤害', modifiedBy: '绝对的余裕' }));
    },
    onModifyDamageRoll(_, s, _o, roll, role) {
      if (role === 'defender') s.counters.poiseHit = 0;
      return roll;
    },
  },
};
