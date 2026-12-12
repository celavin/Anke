import type { FighterDefinition, FighterState, DamageRequest, CombatContext } from '../engine/types';

// The cast count is shared by all hits in one execution. Unscheduled derived
// skills without a cast counter use their own ID/label and the current turn.
function exposure(ctx: CombatContext, caster: FighterState, req: DamageRequest) {
  if (req.source !== 'strike_skill' && req.source !== 'throw_skill' && !req.skillId) return;
  const id = req.skillId ?? req.label;
  return { key: 'retsu_hit_' + id, cast: caster.skillUseCounts[id] || ctx.state.turn };
}

export const retsuFighter: FighterDefinition = {
  id: 'retsu',
  name: '烈 海王',
  title: '魔拳',
  style: 'hybrid',
  baseAtk: 265,
  maxHp: 26,
  basePerception: 30,
  baseGrapple: 20,
  passives: [
    {
      name: '中国武术四千年',
      flavor: '你所经历的事情，中国武术早在两千年前就已经经历过了',
      description:
        '对手每发动一种不同的主动技能或被动触发技能，自身基础 ATK 永久 +5，最多 +25。\n对手释放自身已见过的技能时，自身本次察觉 +20。\n自身受到某一技能的伤害后，再次受到该技能的伤害时，受到的伤害 -3（最低减至 0）。\n同一次技能释放造成的多段伤害视为同一次技能。',
    },
    {
      name: '白林寺海王',
      flavor: '海王之名可不是随随便便就能获得的',
      description:
        '自身进行组技挣脱判定时，察觉 +20。\n自身成功挣脱组技后，立即对对手进行一次反击。\n自身成功察觉对手技能后，自身所有冷却中技能的冷却时间 -1 回合。',
    },
    {
      name: '武术家的矜持',
      flavor: '我对于中国武术的信赖，已经到了近乎迷信的程度！',
      description:
        '自身首次受到大伤害或特大伤害时，额外受到 2 点伤害。\n此后自身即将受到 ≥5 点非真实伤害时，发动【消力】。',
    },
  ],
  skills: [
    {
      name: '转莲华',
      flavor: '这也是中国武术！',
      id: 'retsu_lotus',
      category: 'throw',
      ct: 3,
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '造成 5 点投技伤害，并使对手下回合 ATK -15。',
      ].join('\n'),
      execute(c, s, o) {
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'retsu_lotus', name: '转莲华', category: 'throw' },
            75,
            '>=',
          )
        )
          return;
        c.dealDamage({
          attackerId: s.side,
          defenderId: o.side,
          source: 'throw_skill',
          amount: 5,
          label: '转莲华',
          skillId: 'retsu_lotus',
        });
        c.addNextTurnAtkMod(o, -15, '转莲华');
      },
    },
    {
      name: '打羽',
      flavor: '想要追上我，还早了一千年！',
      id: 'retsu_feather',
      category: 'status',
      ct: 4,
      description:
        '无法被回避。\n自身本回合额外 ATK +20。\n本回合自身拼点失败时，重新投掷一次自身的拼点骰，取较高值。\n若重新投掷后拼点胜利，则自身下回合 ATK +15。',
      execute(c, s) {
        s.flags.feather = true;
        c.addTurnBonusAtk(s, 20, '打羽');
      },
    },
    {
      name: '连环拳',
      flavor: '刚才那一拳，你已经见过了吧？',
      id: 'retsu_chain',
      category: 'strike',
      ct: 4,
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '对对手连续造成 2 次 3 点打击伤害。',
        '【中国武术四千年】提供的基础 ATK 加成达到 +15 时，追加 3 点真实伤害。',
      ].join('\n'),
      execute(c, s, o) {
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'retsu_chain', name: '连环拳', category: 'strike' },
            75,
            '>=',
          )
        )
          return;
        const hits = (s.counters.learned ?? 0) >= 3 ? 3 : 2;
        for (let i = 0; i < hits && !c.state.finished; i++) {
          c.dealDamage({
            attackerId: s.side,
            defenderId: o.side,
            source: 'strike_skill',
            amount: 3,
            isTrueDamage: i === 2,
            label: '连环拳',
            skillId: 'retsu_chain',
          });
        }
      },
    },
    {
      name: '无寸劲',
      flavor: '距离？不需要那种东西',
      id: 'retsu_inch',
      category: 'strike',
      ct: 6,
      description: [
        '发动时自身本回合额外 ATK +20。',
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '造成 5+1d5 点真实伤害，并移除对手至多 5 点护甲。',
      ].join('\n'),
      execute(c, s, o) {
        c.addTurnBonusAtk(s, 20, '无寸劲');
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'retsu_inch', name: '无寸劲', category: 'strike' },
            80,
            '>=',
          )
        )
          return;
        c.dealDamage({
          attackerId: s.side,
          defenderId: o.side,
          source: 'strike_skill',
          amount: 5 + c.rng.d(5),
          isTrueDamage: true,
          label: '无寸劲',
          skillId: 'retsu_inch',
        });
        o.armor = Math.max(0, o.armor - 5);
      },
    },
    {
      name: '中国武术的胜利',
      flavor: '我烈海王，尚未败北！！！',
      id: 'retsu_victory',
      category: 'status',
      ct: 8,
      oncePerMatch: true,
      unblockable: true,
      description:
        '一场比赛只能使用一次。\n无法被回避/封锁/破解。\n解除自身的眩晕与流血。\n自身基础 ATK 永久 +15。\n自身所有其他技能的冷却时间归零。',
      phase: 'status',
      usableWhileStunned: true,
      execute(c, s) {
        s.stunned = false;
        s.bleedTurns = 0;
        s.baseAtk += 15;
        for (const id of Object.keys(s.skillCooldowns))
          if (id !== 'retsu_victory') s.skillCooldowns[id] = 0;
        c.log('status', '【中国武术的胜利】解除眩晕、流血，基础 ATK +15，其他技能冷却归零');
      },
    },
    {
      name: '消力',
      flavor: '原来如此，这就是郭老师所说的……',
      id: 'retsu_shaori',
      category: 'status',
      passiveOnly: true,
      description:
        '进行一次 1d100 判定：\n1～20：释放失败。\n21～70：本次受到的伤害减半（向下取整）。\n71～90：本次受到的伤害减少至 1 点。\n91～100：回避本次伤害，并立即对对手进行一次反击。',
      triggerLabel: '首次重击后受到至少 5 点非真实伤害',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart(_c, s) {
      s.counters.senseFirstSeenBonusAmount = 20;
      s.counters.grappleEscapeBonus = 20;
    },
    onOpponentSkillCast(c, s, _o, skill) {
      const key = 'learned_' + skill.id;
      if (s.flags[key] || (s.counters.learned ?? 0) >= 5) return;
      s.flags[key] = true;
      s.counters.learned = (s.counters.learned ?? 0) + 1;
      s.baseAtk += 5;
      c.log('status', '【中国武术四千年】初见【' + skill.name + '】，基础 ATK +5');
    },
    onSkillPerceived(c, s) {
      for (const id of Object.keys(s.skillCooldowns))
        if (s.skillCooldowns[id] > 0) s.skillCooldowns[id]--;
      c.log('status', '【白林寺海王】技能冷却 -1 回合');
    },
    onGrappleEscaped(c, s, o) {
      c.resolveStrikeAttack(s, o, { isCounter: true });
    },
    onTurnStart(_c, s) {
      s.flags.feather = false;
      s.flags.featherRerolled = false;
    },
    onRerollClash(c, s, _o, _a, _b, roll) {
      if (!s.flags.feather || roll === undefined) return;
      s.flags.featherRerolled = true;
      const result = c.rng.d(100);
      c.log('clash', '【打羽】重投 ' + result + '，取较高值');
      return Math.max(result, roll);
    },
    onClashResolved(c, s, _o, info) {
      if (s.flags.featherRerolled && info.won) c.addNextTurnAtkMod(s, 15, '打羽');
      s.flags.featherRerolled = false;
    },
    onBeforeDamageApply(c, s, o, m, role) {
      if (role !== 'defender') return;
      const req = m.request;
      const seen = exposure(c, o, req);
      const first = seen && s.counters[seen.key];
      if (first !== undefined && seen && first !== seen.cast) m.addReduction(3, '中国武术四千年');
      if (!s.flags.shaoriReady && (req.tier === 'large' || req.tier === 'xlarge')) {
        s.flags.shaoriReady = true;
        m.addBonus(2, '武术家的矜持');
        return;
      }
      if (!s.flags.shaoriReady || req.isTrueDamage || s.flags.countering) return;
      const sum = (items: { amount: number }[]) => items.reduce((n, x) => n + x.amount, 0);
      const raw =
        (m.overrideFixedAmount ?? req.amount) +
        sum(m.attackerBonusItems) -
        sum(m.attackerReductionItems);
      const incoming = Math.floor(Math.max(0, raw) * m.multiplier) - sum(m.defenderReductionItems);
      if (incoming < 5) return;
      c.observeSkill(s, 'retsu_shaori');
      const d = c.rng.d(100);
      c.log('status', '【消力】1d100 = ' + d);
      if (d > 90) {
        m.cancelDamage = true;
        m.afterCancel = () => {
          s.flags.countering = true;
          try {
            c.resolveStrikeAttack(s, o, { isCounter: true });
          } finally {
            s.flags.countering = false;
          }
        };
      } else if (d > 70) m.setCap(1, '消力');
      else if (d > 20) m.setCap(Math.floor(incoming / 2), '消力');
    },
    onAfterDamageApply(c, s, o, damage, req, role) {
      if (role !== 'defender' || damage <= 0) return;
      const seen = exposure(c, o, req);
      if (seen) s.counters[seen.key] ??= seen.cast;
    },
  },
};
