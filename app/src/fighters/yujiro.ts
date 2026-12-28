import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';
import { reduceBaseAtk } from '../engine/baseAtk';

function awaken(c: CombatContext, s: FighterState) {
  if (s.flags.demonBack || s.hp <= 0 || c.state.finished) return;
  s.flags.demonBack = true;
  s.flags.allowFirstActive = false;
  s.baseAtk += 30;
  c.observeSkill(s, 'yujiro_back');
  for (const skill of s.def.skills) if (!skill.passiveOnly) s.skillCooldowns[skill.id] = 0;
  for (const item of s.turnBonusAtkItems) if (item.amount < 0) s.turnBonusAtk -= item.amount;
  s.turnBonusAtkItems = s.turnBonusAtkItems.filter((x) => x.amount >= 0);
  s.counters.musashiIllusion = 0;
  const foe = c.getOpponent(s.side);
  // 临时察觉削减由施术者在回合末归还，提前清除时一并注销归还量。
  s.basePerception += s.counters.activeDrop ?? 0;
  s.counters.activeDrop = 0;
  for (const key of ['kachousenActiveDrop', 'whipDrop']) {
    s.basePerception += foe.counters[key] ?? 0;
    foe.counters[key] = 0;
  }
  c.log('status', '【鬼背】鬼，笑了。解除强者的余裕，基础 ATK +30，主动技能冷却归零。');
}

const hold = { damagePerTurn: 3, trueDamagePerTurn: true, atkPenaltyPerTurn: 5 };
function grip(): GrappleSpec {
  return {
    ...hold,
    id: 'yujiro_grip',
    name: '握力',
    duration: 2,
    escapeThreshold: 80,
    onFinish(c, s, o) {
      if (!s.flags.demonBack)
        return c.applyLimbBreak(o, c.rng.d(2) === 1 ? 'left_arm' : 'right_arm');
      c.applyLimbBreak(o, 'left_arm');
      if (!c.state.finished) c.applyLimbBreak(o, 'right_arm');
    },
  };
}

export const yujiroFighter: FighterDefinition = {
  id: 'yujiro',
  name: '范马 勇次郎',
  title: '地上最强生物',
  style: 'hybrid',
  baseAtk: 300,
  maxHp: 35,
  basePerception: 40,
  baseGrapple: 50,
  passives: [
    {
      name: '地上最强生物',
      flavor: '地球上最强大的军队，是一个人。',
      description: [
        '自身造成的普通打击伤害 +2。',
        '自身受到的非真实伤害 -2（最低减至 1 点）。',
        '自身免疫【眩晕】。',
        '自身进行组技挣脱判定时，进行两次判定，取较高值。',
        '自身成功挣脱组技后，立即对对手发动【蛮力】。',
        '自身在对手发起的入场组技对拼中获胜时，发动【蛮力绞杀】。',
      ].join('\n'),
    },
    {
      name: '强者的余裕',
      flavor: '来吧，把你引以为傲的东西全部拿出来。',
      description: [
        '自身初始 ATK -40，察觉 -20。',
        '自身受击表中的回避格视为小伤害。',
        '每次常规拼点失败后，上述 ATK 惩罚减少 10 点，最低减至 0。',
        '自身首次受到大伤害、特大伤害或单次损失 ≥6 点 Hp 后，立即解除本特性的全部负面效果，并发动【鬼背】。',
        '自身 Hp ≤18 时，同样发动上述效果。',
      ].join('\n'),
    },
    {
      name: '武之极致',
      flavor: '技术这种东西，只要看一眼就够了。',
      description: [
        '自身首次面对对手某一主动技能时，放弃察觉判定。',
        '此后再次面对该技能时，自身本次察觉 +40。',
        '自身成功察觉对手的打击系、投系或组系技能后，立即对对手发动【模仿】。',
        '同一种技能只能触发一次【模仿】。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => ({
    ...hold,
    id: 'yujiro_choke',
    name: '蛮力绞杀',
    duration: 3,
    escapeThreshold: 75,
    onFinish(c, s, o) {
      c.dealDamage({
        attackerId: s.side,
        defenderId: o.side,
        source: 'grapple_finish',
        label: '蛮力绞杀',
        skillId: 'yujiro_choke',
        amount: 5,
        isTrueDamage: true,
      });
      if (!c.state.finished) c.applySevereInjury(o);
    },
  }),
  customGrapples: { yujiro_grip: grip },
  skills: [
    {
      id: 'yujiro_whip',
      name: '鞭打',
      category: 'strike',
      ct: 3,
      flavor: '这可是女人和小孩子防身用的招式啊。',
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '造成 3 点真实伤害。',
        '使对手下回合 ATK -25、察觉 -10。',
        '若对手拥有护甲，则额外造成 2 点真实伤害。',
      ].join('\n'),
      execute(c, s, o) {
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'yujiro_whip', name: '鞭打', category: 'strike' },
            75,
            '>=',
          )
        )
          return;
        c.dealDamage({
          attackerId: s.side,
          defenderId: o.side,
          source: 'strike_skill',
          label: '鞭打',
          skillId: 'yujiro_whip',
          amount: o.armor > 0 ? 5 : 3,
          isTrueDamage: true,
        });
        c.addNextTurnAtkMod(o, -25, '鞭打');
        s.flags.whipPending = true;
      },
    },
    {
      id: 'yujiro_grip',
      name: '握力',
      category: 'grapple',
      ct: 4,
      flavor: '这只手，你还要吗？',
      description: [
        '未处于组技状态时可用。',
        '对手进行 1d100 察觉判定，≥70 则释放失败。',
        '释放成功时进入持续 2 回合的组技。',
        '对手察觉判定 >80 时可挣脱。',
        '每回合造成 3 点真实伤害，并使对手基础 ATK -5。',
        '完整终结时，对手随机一侧手臂受到【肢体破坏】。',
        '若已发动【鬼背】，完整终结时改为对手双臂同时受到【肢体破坏】。',
      ].join('\n'),
      canUse: (c) => !c.state.activeGrapple,
      execute(c, s, o) {
        if (
          !c.checkSkillPerception(
            s,
            o,
            { id: 'yujiro_grip', name: '握力', category: 'grapple' },
            70,
            '>=',
          )
        )
          c.startGrapple(s, o, grip());
      },
    },
    {
      id: 'yujiro_dress',
      name: 'Dress',
      category: 'throw',
      ct: 6,
      flavor: '这件衣服，穿起来还真是合身啊。',
      description: [
        '仅在解除【强者的余裕】后可用。',
        '对手进行 1d100 察觉判定，≥85 则释放失败。',
        '抓住对手，将其作为双节棍挥舞。',
        '对对手连续造成 1d3+1 次 3 点投技伤害。',
        '最后一次伤害附加【重伤】。',
        '释放成功后，自身本回合不再进行普通攻击。',
      ].join('\n'),
      canUse: (_, s) => !!s.flags.demonBack,
      execute(c, s, o) {
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'yujiro_dress', name: 'Dress', category: 'throw' },
            85,
            '>=',
          )
        )
          return;
        const hits = c.rng.d(3) + 1;
        for (let i = 0; i < hits && !c.state.finished; i++)
          c.dealDamage({
            attackerId: s.side,
            defenderId: o.side,
            source: 'throw_skill',
            label: 'Dress',
            skillId: 'yujiro_dress',
            amount: 3,
          });
        if (!c.state.finished) c.applySevereInjury(o);
        s.customAttackOverride = (ctx) => ctx.log('info', '【Dress】本回合不再进行普通攻击。');
      },
    },
    {
      id: 'yujiro_power',
      name: '纯粹的暴力',
      category: 'status',
      ct: 5,
      flavor: '我什么时候说过，我要用武术了？',
      description: [
        '无法被回避。',
        '自身本回合察觉降至 0，无法回避。',
        '自身本回合额外 ATK +50。',
        '本回合自身造成的普通打击伤害 ×2。',
        '若本回合拼点失败，则自身受到的普通打击伤害同样 ×2。',
      ].join('\n'),
      execute(c, s) {
        s.flags.zeroPerception = s.flags.cannotDodge = true;
        c.addTurnBonusAtk(s, 50, '纯粹的暴力');
      },
    },
    {
      id: 'yujiro_force',
      name: '蛮力',
      category: 'strike',
      passiveOnly: true,
      flavor: '你是在跟谁比力气？',
      description:
        '免除对手察觉判定。\n造成 5 点打击伤害。\n若自身基础 ATK 高于对手，则额外造成双方基础 ATK 差值 ÷10 的伤害（向下取整，最多 +5）。',
      execute() {},
    },
    {
      id: 'yujiro_choke',
      name: '蛮力绞杀',
      category: 'grapple',
      passiveOnly: true,
      flavor: '技巧？用力就行了。',
      description:
        '持续 3 回合，对手察觉判定 >75 时可挣脱。\n每回合造成 3 点真实伤害，并使对手基础 ATK -5。\n完整终结时额外造成 5 点真实伤害，并附加【重伤】。',
      execute() {},
    },
    {
      id: 'yujiro_copy',
      name: '模仿',
      category: 'special',
      passiveOnly: true,
      flavor: '是这样用的吧？',
      description: [
        '免除对手察觉判定。',
        '根据自身成功察觉的技能类型发动对应效果。',
        '打击系：造成 6 点打击伤害，并使对手下回合 ATK -15。',
        '投系：造成 5 点投技伤害，并使对手陷入【眩晕】。',
        '组系：造成 4 点真实伤害，并使对手基础 ATK 永久 -10。',
        '若已发动【鬼背】，上述伤害全部变为真实伤害。',
      ].join('\n'),
      execute() {},
    },
    {
      id: 'yujiro_back',
      unblockable: true,
      name: '鬼背',
      category: 'status',
      passiveOnly: true,
      flavor: '鬼，笑了。',
      description: [
        '一场比赛只能触发一次。',
        '无法被回避/封锁/破解。',
        '解除自身全部临时 ATK 与察觉负面效果。',
        '自身基础 ATK 永久 +30。',
        '自身所有主动技能冷却时间归零。',
        '此后自身造成的普通打击伤害额外 +2。',
        '自身拼点骰的原始出目低于 30 时，视为 30。',
        '自身不再放弃对未见过的主动技能的察觉判定。',
      ].join('\n'),
      execute() {},
    },
  ],
  hooks: {
    onBattleStart(c, s) {
      s.flags.doubleEscape = true;
      s.flags.learnActiveOnly = true;
      s.flags.allowFirstActive = true;
      s.counters.senseFirstSeenBonusAmount = 40;
      s.counters.restraint = 40;
      if (s.hp <= 18) awaken(c, s);
    },
    getEffectiveStat(_, s, _o, stat, value, _reason, term) {
      if (stat === 'perception' && s.flags.zeroPerception) return 0;
      if (s.flags.demonBack || stat === 'grapple') return value;
      const penalty = stat === 'atk' ? (s.counters.restraint ?? 40) : 20;
      term?.(-penalty, '强者的余裕');
      return value - penalty;
    },
    onTurnStart(c, s, o) {
      if (s.hp <= 18) awaken(c, s);
      if (s.flags.whipPending) {
        s.flags.whipPending = false;
        s.counters.whipDrop = Math.min(10, Math.max(0, o.basePerception));
        o.basePerception -= s.counters.whipDrop;
      }
    },
    onTurnEnd(_, s, o) {
      o.basePerception += s.counters.whipDrop ?? 0;
      s.counters.whipDrop = 0;
      if (s.flags.zeroPerception) s.flags.cannotDodge = false;
      s.flags.zeroPerception = s.flags.powerLost = false;
    },
    onStunApplied: () => false,
    onClashDice(_, s, roll) {
      if (s.flags.demonBack && roll < 30) return { adjustedRoll: 30 };
    },
    onClashResolved(c, s, _o, info) {
      if (info.won) return;
      if (s.flags.zeroPerception) s.flags.powerLost = true;
      if (info.normalRolls && !s.flags.demonBack && s.counters.restraint > 0) {
        s.counters.restraint -= 10;
        c.log('status', '【强者的余裕】ATK 惩罚减少 10 点。');
      }
    },
    onModifyDamageTable(_, s, _o, slots, role) {
      if (role !== 'defender' || s.flags.demonBack) return slots;
      return slots.map((slot) =>
        slot.kind === 'dodge'
          ? { ...slot, kind: 'small', label: '小伤害（强者的余裕）', modifiedBy: '强者的余裕' }
          : slot,
      );
    },
    onBeforeDamageApply(_, s, _o, m, role) {
      const req = m.request;
      if (role === 'defender' && !req.isTrueDamage && req.amount > 0) {
        m.addReduction(2, '地上最强生物');
        req.minimumDamage = Math.max(1, req.minimumDamage ?? 0);
      }
      if (req.source !== 'normal_strike') return;
      if (role === 'attacker') {
        m.addBonus(s.flags.demonBack ? 4 : 2, '地上最强生物');
        if (s.flags.zeroPerception) m.addMultiplier(2, '纯粹的暴力');
      } else if (s.flags.powerLost) m.addMultiplier(2, '纯粹的暴力');
    },
    onAfterDamageApply(c, s, _o, loss, req, role) {
      if (
        role === 'defender' &&
        (loss >= 6 || s.hp <= 18 || req.tier === 'large' || req.tier === 'xlarge')
      )
        awaken(c, s);
    },
    onGrappleEscaped(c, s, o) {
      c.observeSkill(s, 'yujiro_force');
      const bonus = Math.min(5, Math.max(0, Math.floor((s.baseAtk - o.baseAtk) / 10)));
      c.dealDamage({
        attackerId: s.side,
        defenderId: o.side,
        source: 'strike_skill',
        label: '蛮力',
        skillId: 'yujiro_force',
        amount: 5 + bonus,
      });
    },
    onSkillPerceived(c, s, o, category, name, id) {
      if (category !== 'strike' && category !== 'throw' && category !== 'grapple') return;
      const key = 'copied_' + (id ?? name);
      if (s.flags[key]) return;
      s.flags[key] = true;
      c.observeSkill(s, 'yujiro_copy');
      c.dealDamage({
        attackerId: s.side,
        defenderId: o.side,
        source: category === 'throw' ? 'throw_skill' : 'strike_skill',
        label: '模仿',
        skillId: 'yujiro_copy',
        amount: category === 'strike' ? 6 : category === 'throw' ? 5 : 4,
        isTrueDamage: s.flags.demonBack || category === 'grapple',
      });
      if (c.state.finished) return;
      if (category === 'strike') c.addNextTurnAtkMod(o, -15, '模仿');
      else if (category === 'throw') c.applyStun(o, 'skill');
      else reduceBaseAtk(c, o, 10);
    },
  },
};
