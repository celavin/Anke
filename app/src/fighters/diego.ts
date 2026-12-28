import { reduceBaseAtk } from '../engine/baseAtk';
import type { CombatContext, FighterDefinition, FighterState, LimbPart, SkillDefinition } from '../engine/types';

function transform(ctx: CombatContext, s: FighterState) {
  if (s.flags.dinosaur) return;
  s.flags.dinosaur = true;
  s.baseAtk += 15;
  s.basePerception += 10;
  ctx.log('status', '【骇人恶兽】迪亚哥进入恐龙化，基础 ATK +15，基础察觉 +10。');
}

function hit(ctx: CombatContext, s: FighterState, o: FighterState, skill: SkillDefinition, amount: number, isTrueDamage = false) {
  const armor = o.armor;
  const loss = ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount, isTrueDamage,
    label: skill.name, source: 'strike_skill', skillId: skill.id });
  return loss > 0 || o.armor < armor;
}

function trigger(ctx: CombatContext, s: FighterState, o: FighterState, skill: SkillDefinition) {
  if (ctx.state.finished) return;
  ctx.observeSkill(s, skill.id);
  if (!ctx.state.finished) skill.execute(ctx, s, o);
}

const limbs: LimbPart[] = ['left_arm', 'right_arm', 'left_leg', 'right_leg', 'face'];
const prey: SkillDefinition = {
  id: 'diego_prey', name: '捕食', flavor: 'WRYYYYYYYY——！！', category: 'strike', passiveOnly: true,
  description: `掷 1d6，根据出目决定攻击方式。
1：扑空。对手回避，自身下回合 ATK -20。
2：尾击。造成 3 点打击伤害，使对手下回合 ATK -20。
3：撕裂。造成 4 点打击伤害，附加 3 回合流血。
4：咬碎。造成 4 点真实伤害，附加一次随机轻度肢体破坏。
5：猎杀。造成 6 点打击伤害，发动一次【恐龙病毒】。
6：咬断咽喉。造成 8 点真实伤害，附加一次面部肢体破坏。`,
  execute(ctx, s, o) {
    const roll = ctx.rng.d(6);
    const name = ['', '扑空', '尾击', '撕裂', '咬碎', '猎杀', '咬断咽喉'][roll];
    ctx.log('skill', `【捕食】1d6 = ${roll}，${name}！`);
    if (roll === 1) {
      o.stats.dodges++;
      ctx.addNextTurnAtkMod(s, -20, name);
      return;
    }
    const landed = hit(ctx, s, o, this, [0, 0, 3, 4, 4, 6, 8][roll], roll === 4 || roll === 6);
    if (!landed || ctx.state.finished) return;
    if (roll === 2) ctx.addNextTurnAtkMod(o, -20, name);
    if (roll === 3) ctx.applyBleed(o, 3, s);
    if (roll === 4) ctx.applyLimbBreak(o, undefined, 'minor');
    if (roll === 5) trigger(ctx, s, o, virus);
    if (roll === 6) ctx.applyLimbBreak(o, 'face', 'major');
  },
};

const control: SkillDefinition = {
  id: 'diego_control', name: '支配', flavor: '很好……现在你是我的恐龙了。', category: 'status', passiveOnly: true,
  description: `清空对手全部【感染】，使对手陷入 1 回合眩晕。
对手随机一处完好的部位发生恐龙化，受到一次标准肢体破坏。
若对手已无完好的部位，改为额外造成 5 点真实伤害。
随后立即发动【捕食】。`,
  execute(ctx, s, o) {
    o.counters.infection = 0;
    ctx.log('skill', '【支配】清空感染。');
    const wasStunned = o.stunned;
    const count = o.stats.stunsTaken;
    if (ctx.applyStun(o, 'skill') && !wasStunned) {
      // 只解除本次眩晕，后续新受到的眩晕仍需正常判定。
      o.scheduledEffects.push({ triggerTurn: ctx.state.turn + 1, label: '支配结束', apply() {
        if (o.stats.stunsTaken === count + 1) o.stunned = false;
      } });
    }
    if (ctx.state.finished) return;
    const intact = limbs.filter(part => !o.brokenLimbs.includes(part));
    if (intact.length) ctx.applyLimbBreak(o, intact[ctx.rng.d(intact.length) - 1], 'major');
    else hit(ctx, s, o, this, 5, true);
    trigger(ctx, s, o, prey);
  },
};

const virus: SkillDefinition = {
  id: 'diego_virus', name: '恐龙病毒', flavor: '被我的爪子划伤的生物，都会变成恐龙。', category: 'status', passiveOnly: true,
  description: `对手获得 1 层【感染】，最多 5 层。
每层【感染】使对手察觉 -5。
对手每次通过受击表对迪亚哥造成大伤害或特大伤害后，解除 1 层【感染】。
达到 3 层后，对手每次释放可破解的主动技能前发动【异变】。
达到 5 层时，立即发动【支配】。`,
  execute(ctx, s, o) {
    const n = o.counters.infection = (o.counters.infection ?? 0) + 1;
    ctx.log('status', `【恐龙病毒】${o.def.name} 感染 ${n}/5 层。`);
    if (n >= 5) trigger(ctx, s, o, control);
  },
};

const mutation: SkillDefinition = {
  id: 'diego_mutation', name: '异变', flavor: '喂，你的手指……原来有这么长吗？', category: 'status', passiveOnly: true,
  description: `对手掷 1d10，若出目 ≤ 当前【感染】层数，则本次技能释放失败，正常进入冷却。
释放失败时，对手受到 2 点真实伤害，并解除 1 层【感染】。`,
  execute(ctx, s, o) {
    const roll = ctx.rng.d(10);
    const failed = roll <= o.counters.infection;
    ctx.log('skill', `【异变】1d10 = ${roll}，感染 ${o.counters.infection} 层，${failed ? '施放失败，解除 1 层感染' : '正常施放'}。`);
    if (failed) {
      o.counters.infection--;
      hit(ctx, s, o, this, 2, true);
    }
  },
};

const tail: SkillDefinition = {
  id: 'diego_tail', name: '断尾', flavor: '你抓住的是什么东西啊？', category: 'status', phase: 'status', ct: 5,
  usableWhileGrappled: true,
  description: `仅在【恐龙化】下可用。
解除自身当前受到的组技，本回合免疫组技。
本回合受到的第一次非真实攻击伤害视为回避。
成功回避后，立即对对手造成 3 点打击伤害。
一场比赛只能使用两次。`,
  canUse: (_, s) => s.flags.dinosaur && (s.skillUseCounts.diego_tail ?? 0) < 2,
  execute(ctx, s, o) {
    if (ctx.state.activeGrapple?.controller === o.side) {
      ctx.state.activeGrapple = null;
      s.stats.grappleEscapes++;
      ctx.log('grapple', '【断尾】解除组技！');
    }
    s.flags.tailShield = s.flags.tailFree = true;
  },
};

export const diegoFighter: FighterDefinition = {
  id: 'diego', name: '迪亚哥·布兰度', title: '骇人恶兽', style: 'strike',
  baseAtk: 265, maxHp: 24, basePerception: 35, baseGrapple: 0,
  passives: [
    { name: '天才骑师', flavor: '只要跟在你的后面，就能知道你打算什么时候加速。',
      description: `记录对手上一次掷骰拼点的原始出目。
本次对手出目与上次相差 ≤20 时，自身获得 +20 额外 ATK。
连续两次满足条件时，本次额外 ATK 提高至 +40，随后清空记录。
自身掷骰拼点连续落败两次后，立即进入【恐龙化】。` },
    { name: '骇人恶兽', flavor: 'Scary Monsters！',
      description: `自身 Hp ≤16 时，立即进入【恐龙化】。
进入【恐龙化】后，基础 ATK +15，基础察觉 +10，失去【天才骑师】，持续至比赛结束。
恐龙化期间，自身通过受击表造成伤害后发动【恐龙病毒】。
自身受到腿部肢体破坏时，额外扣除 15 点基础 ATK。` },
    { name: '恐龙的动态视力', flavor: '我看得见……连子弹的轨迹都看得一清二楚！',
      description: `仅在【恐龙化】下生效。
对手掷骰拼点的原始出目 ≥80 时，自身进行一次察觉判定，≥75 则直接获得本次拼点胜利。
对手掷骰拼点的原始出目 ≤20 时，自身本次 ATK -50。
对手原始出目为 1 时，迪亚哥无法捕捉对手的位置，直接判定拼点落败并受到一次特大伤害，取代通常的受击表判定。` },
    { name: '饥饿精神', flavor: '我要爬上去……爬到那些俯视着我的家伙头上！',
      description: `自身当前 Hp 低于对手时，每相差 1 点 Hp，获得 +2 额外 ATK，最多 +30。
自身首次陷入濒死时，保留 1 点 Hp，立即进入【恐龙化】，并使全部主动技能冷却完毕。
一场比赛只能触发一次濒死效果。` },
  ],
  skills: [
    { id: 'diego_lane', name: '抢占内道', flavor: '这个位置是我的了！', category: 'status', phase: 'status', ct: 3,
      description: `本回合双方掷骰拼点后，若自身原始出目低于对手，则将自身出目提高至与对手相同。
若自身原始出目高于对手，则对手下回合 ATK -15。
无法改变直接判定的拼点胜负。`,
      execute(_, s) { s.flags.lane = true; } },
    { id: 'diego_claw', name: '局部恐龙化·钩爪', flavor: '只需要变化手指就够了。', category: 'strike', ct: 3,
      description: `对手进行 1d100 察觉判定，≥75 则释放失败。
造成 3 点打击伤害，并使对手陷入 2 回合流血。
【恐龙化】下伤害提高至 5 点，命中后额外发动一次【恐龙病毒】。`,
      execute(ctx, s, o) {
        if (ctx.checkSkillPerception(s, o, this, 75, '>=')) return;
        const transformed = s.flags.dinosaur;
        if (!hit(ctx, s, o, this, transformed ? 5 : 3) || ctx.state.finished) return;
        ctx.applyBleed(o, 2, s);
        if (transformed) trigger(ctx, s, o, virus);
      } },
    tail,
    { id: 'diego_silver', name: '白银子弹', flavor: '就是现在！一口气冲过去！', category: 'strike', ct: 6,
      description: `仅在【恐龙化】下可用。
本回合自身掷骰拼点改为掷 2d100，取较高值。
拼点获胜时，在普通进攻结算后额外发动【捕食】。
拼点落败时，自身陷入眩晕，并受到一次随机腿部轻度肢体破坏。`,
      canUse: (_, s) => s.flags.dinosaur,
      execute(_, s) {
        s.flags.silver = true;
        s.turnClashDice = { count: 2, sides: 100, highest: true };
      } },
    virus, mutation, control, prey,
  ],
  hooks: {
    onBattleStart(ctx, s) {
      s.counters.losses = 0;
      if (s.hp <= 16) transform(ctx, s);
    },
    onTurnStart(ctx, s) {
      // 阳光普照等伤害会跳过受击钩子，下一回合恢复正常判定。
      if (s.hp <= 16) transform(ctx, s);
      s.flags.tailShield = s.flags.tailFree = s.flags.lane = s.flags.silver = s.flags.hunt = false;
    },
    onHpLost(ctx, s) { if (s.hp <= 16) transform(ctx, s); },
    onLethal(ctx, s) {
      if (s.flags.hungerUsed) return false;
      s.flags.hungerUsed = true;
      s.hp = 1;
      transform(ctx, s);
      for (const skill of s.def.skills) if (!skill.passiveOnly) s.skillCooldowns[skill.id] = 0;
      ctx.log('status', '【饥饿精神】保留 1 点 Hp，全部主动技能冷却完毕！');
      return true;
    },
    onLimbInjury(ctx, s, part) {
      if (part.endsWith('_leg')) {
        reduceBaseAtk(ctx, s, 15);
        ctx.log('limb_break', '【骇人恶兽】腿部受创，基础 ATK 额外 -15。');
      }
    },
    getEffectiveStat(_, s, o, stat, value, _reason, term) {
      if (stat !== 'atk' || s.hp >= o.hp) return value;
      const bonus = Math.min(30, 2 * (o.hp - s.hp));
      term?.(bonus, '饥饿精神');
      return value + bonus;
    },
    onNormalDice(ctx, s, own, other) {
      if (s.flags.dinosaur && other === 1) return { decision: 'lose', lossTier: 'xlarge', reason: '动态视力盲区' };
      if (s.flags.dinosaur && other >= 80) {
        const check = ctx.rollPerceptionFor(s);
        ctx.log('clash', `【恐龙的动态视力】对手出目 ${other}，察觉 ${check.total}，${check.total >= 75 ? '捕捉成功' : '未能捕捉'}。`);
        if (check.total >= 75) return { decision: 'win', reason: '恐龙的动态视力' };
      }
      const roll = s.flags.lane && own < other ? other : own;
      if (roll !== own) ctx.log('clash', `【抢占内道】${own} → ${roll}。`);
      if (s.flags.dinosaur && other <= 20) return { roll, bonus: { amount: -50, source: '恐龙的动态视力' } };
      if (!s.flags.dinosaur && s.counters.lastRoll !== undefined && Math.abs(s.counters.lastRoll - other) <= 20) {
        return { roll, bonus: { amount: s.flags.tracking ? 40 : 20, source: '天才骑师' } };
      }
      return { roll };
    },
    onClashResolved(ctx, s, o, info) {
      const dice = info.normalRolls;
      if (!dice || ctx.state.finished) return;
      if (s.flags.lane && dice.self > dice.opponent) ctx.addNextTurnAtkMod(o, -15, '抢占内道');
      if (!s.flags.dinosaur) {
        const match = s.counters.lastRoll !== undefined && Math.abs(s.counters.lastRoll - dice.opponent) <= 20;
        const reset = match && s.flags.tracking;
        s.flags.tracking = match && !reset;
        if (reset) delete s.counters.lastRoll;
        else s.counters.lastRoll = dice.opponent;
        s.counters.losses = info.won ? 0 : s.counters.losses + 1;
        if (s.counters.losses >= 2) transform(ctx, s);
      }
      if (!s.flags.silver) return;
      if (info.won) s.flags.hunt = true;
      else {
        ctx.applyStun(s, 'skill');
        if (!ctx.state.finished) ctx.applyLimbBreak(s, ctx.rng.d(2) === 1 ? 'left_leg' : 'right_leg', 'minor');
      }
    },
    afterNormalStrike(ctx, s, o) {
      if (s.flags.hunt) trigger(ctx, s, o, prey);
    },
    onBeforeGrappleStart(ctx, s) {
      if (s.flags.tailFree) {
        ctx.log('grapple', '【断尾】免疫组技。');
        return 'block';
      }
      return null;
    },
    onBeforeDamageApply(ctx, s, o, mod, role) {
      if (role !== 'defender' || !s.flags.tailShield || mod.request.isTrueDamage || mod.cancelDamage || mod.request.amount <= 0) return;
      s.flags.tailShield = false;
      mod.cancelDamage = true;
      ctx.log('dodge', '【断尾】回避并反击！');
      hit(ctx, s, o, tail, 3);
    },
    onAfterDamageApply(ctx, s, o, damage, req, role, absorbed) {
      if (req.source !== 'normal_strike' || !req.tier || !(damage + absorbed) || ctx.state.finished) return;
      if (role === 'attacker' && s.flags.dinosaur) trigger(ctx, s, o, virus);
      if (role === 'defender' && o.counters.infection && (req.tier === 'large' || req.tier === 'xlarge')) {
        o.counters.infection--;
        ctx.log('status', `【感染】重击解除 1 层，剩余 ${o.counters.infection} 层。`);
      }
    },
    onBeforeSkillCast(ctx, o, s) {
      const layers = o.counters.infection ?? 0;
      if (layers < 3) return true;
      trigger(ctx, s, o, mutation);
      return o.counters.infection === layers;
    },
  },
};
