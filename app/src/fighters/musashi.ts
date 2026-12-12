import type { FighterDefinition, CombatContext, FighterState } from '../engine/types';

function illusion(c: CombatContext, o: FighterState) {
  if (c.state.finished) return;
  const caster = c.getOpponent(o.side);
  c.observeSkill(caster, 'musashi_illusion');
  const check = c.rollPerceptionFor(o, 'anti_skill');
  if (check.total >= 80) {
    c.log('skill', '【斩击幻象】察觉 ' + check.total + '，释放失败');
    return;
  }
  const count = (o.counters.musashiIllusion ?? 0) + 1;
  o.counters.musashiIllusion = count % 3;
  c.log(
    'status',
    '【斩击幻象】察觉 ' +
      check.total +
      '，' +
      o.def.name +
      ' 达到 ' +
      count +
      ' 层' +
      (count === 3 ? '，清空层数' : ''),
  );
  if (count === 3) {
    caster.flags.illusionReady = true;
    c.log('status', '【斩击幻象】下一次【二天一流】第二段为真实伤害');
    c.applyStun(o, 'skill');
  }
}
function serious(c: CombatContext, s: FighterState) {
  if (s.flags.serious || s.hp > 10 || s.hp <= 0) return;
  c.observeSkill(s, 'musashi_serious');
  s.flags.serious = true;
  s.flags.cannotDodge = true;
  s.baseAtk += 20;
  c.log('status', '【认真】基础 ATK +20，此后无法回避');
}
function reroll(c: CombatContext, old: number, label: string) {
  const d = c.rng.d(100);
  c.log('clash', '【' + label + '】重投 ' + d + '，取较高值');
  return Math.max(old, d);
}
function clearPenalties(s: FighterState) {
  const negative = s.turnBonusAtkItems.filter((x) => x.amount < 0).reduce((n, x) => n + x.amount, 0);
  s.turnBonusAtk -= negative;
  s.turnBonusAtkItems = s.turnBonusAtkItems.filter((x) => x.amount >= 0);
  s.counters.musashiIllusion = 0;
  for (const key of ['activeDrop', 'kachousenActiveDrop']) {
    s.basePerception += s.counters[key] ?? 0;
    s.counters[key] = 0;
  }
}

export const musashiFighter: FighterDefinition = {
  id: 'musashi',
  name: '宫本 武藏',
  title: '天下无双',
  style: 'strike',
  baseAtk: 285,
  maxHp: 27,
  basePerception: 35,
  baseGrapple: 0,
  passives: [
    {
      name: '天下无双',
      flavor: '天下第一……这个称呼倒也不错',
      description:
        '开场时，对对手发动【斩击幻象】。\n自身拼点胜利时，若双方拼点差值 ≥30，则对对手发动【斩击幻象】，本回合下一次普通打击伤害 +2 且变为真实伤害。\n自身成功察觉对手技能后，对对手发动【斩击幻象】。',
    },
    {
      name: '兵法家',
      flavor: '原来如此，原来如此……',
      description:
        '自身首次面对对手某一技能时，本次察觉 +15。\n双方拼点时，若对手拼点骰的原始出目 ≥90，则自身重新投掷一次拼点骰，取较高值。\n自身首次拼点失败后，下回合 ATK 增加本次双方拼点差值，最多 +50。',
    },
    {
      name: '战国时代的亡灵',
      flavor: '真是个有趣的时代啊',
      description:
        '自身前 2 回合 ATK -20。\n自身首次受到大伤害或特大伤害后，立即解除上述负面效果，并使自身基础 ATK 永久 +15。\n自身 Hp ≤10 时，发动【认真】。',
    },
  ],
  skills: [
    {
      name: '见切',
      flavor: '看得一清二楚',
      id: 'musashi_read',
      category: 'status',
      ct: 3,
      description:
        '自身本回合额外 ATK +20。\n本回合自身拼点失败时，重新投掷一次自身的拼点骰，取较高值。\n若本回合自身拼点胜利，则对对手发动【斩击幻象】。',
      execute(c, s) {
        s.flags.read = true;
        c.addTurnBonusAtk(s, 20, '见切');
      },
    },
    {
      name: '二天一流',
      flavor: '一个可不够啊',
      id: 'musashi_niten',
      category: 'strike',
      ct: 5,
      description: [
        '发动时自身本回合额外 ATK +30。',
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '对对手连续造成 2 次 4+1d3 点打击伤害。',
        '若对手拥有【斩击幻象】，或自上次成功释放本技能后对手曾达到 3 层【斩击幻象】，则第二次伤害变为真实伤害。',
      ].join('\n'),
      execute(c, s, o) {
        c.addTurnBonusAtk(s, 30, '二天一流');
        if (
          c.checkSkillPerception(
            s,
            o,
            { id: 'musashi_niten', name: '二天一流', category: 'strike' },
            80,
            '>=',
          )
        )
          return;
        const empowered = s.flags.illusionReady || !!o.counters.musashiIllusion;
        s.flags.illusionReady = false;
        for (let i = 0; i < 2 && !c.state.finished; i++)
          c.dealDamage({
            attackerId: s.side,
            defenderId: o.side,
            source: 'strike_skill',
            label: '二天一流',
            skillId: 'musashi_niten',
            amount: 4 + c.rng.d(3),
            isTrueDamage: i === 1 && empowered,
          });
      },
    },
    {
      name: '空',
      flavor: '无一物',
      id: 'musashi_void',
      category: 'status',
      ct: 7,
      oncePerMatch: true,
      unblockable: true,
      description:
        '一场比赛只能使用一次。\n无法被回避/封锁/破解。\n解除自身所有临时 ATK 与察觉负面效果。\n自身本回合拼点自动胜利。\n对手本回合无法回避。\n自身本回合首次普通打击伤害 +4，所有伤害变为真实伤害。',
      phase: 'status',
      execute(_c, s) {
        clearPenalties(s);
        s.flags.autoWinClashThisTurn = true;
        s.flags.voidStrike = true;
        s.flags.unavoidableThisTurn = true;
      },
    },
    {
      name: '斩击幻象',
      flavor: '嗯？已经斩过了啊',
      id: 'musashi_illusion',
      category: 'status',
      passiveOnly: true,
      description: [
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '释放成功时，对手获得 1 层【斩击幻象】，最多叠加 3 层。',
        '每层【斩击幻象】使对手 ATK -10、察觉 -5。',
        '对手每次拼点胜利后，解除 1 层【斩击幻象】。',
        '【斩击幻象】达到 3 层时，立即解除全部层数，并使对手陷入眩晕。',
      ].join('\n'),
      triggerLabel: '开场、拼点大胜、见切或成功察觉',
      execute(c, _s, o) {
        illusion(c, o);
      },
    },
    {
      name: '认真',
      flavor: '看来得稍微认真一些了',
      id: 'musashi_serious',
      category: 'status',
      passiveOnly: true,
      unblockable: true,
      description:
        '一场比赛只能触发一次。\n无法被封锁/破解。\n自身基础 ATK 永久 +20。\n此后自身无法回避。',
      triggerLabel: 'Hp ≤10',
      execute: serious,
    },
  ],
  hooks: {
    onBattleStart(c, s, o) {
      s.counters.firstSkillPerceptionBonus = 15;
      serious(c, s);
      illusion(c, o);
    },
    onTurnStart(c, s) {
      s.flags.read = false;
      if (c.state.turn <= 2 && !s.flags.awake) c.addTurnBonusAtk(s, -20, '战国时代的亡灵');
      serious(c, s);
    },
    onTurnEnd(_c, s) {
      s.flags.read = false;
      s.flags.voidStrike = false;
      s.flags.decisiveStrike = false;
      if (s.flags.unavoidableThisTurn) {
        s.flags.autoWinClashThisTurn = false;
        s.flags.unavoidableThisTurn = false;
      }
    },
    onSkillPerceived(c, _s, o) {
      illusion(c, o);
    },
    onClashDice(c, _s, roll, oppRaw) {
      if (oppRaw >= 90) return reroll(c, roll, '兵法家');
    },
    onRerollClash(c, s, _o, _a, _b, roll) {
      if (s.flags.read && roll !== undefined) return reroll(c, roll, '见切');
    },
    onClashResolved(c, s, o, info) {
      if (info.won) {
        if (info.overflow >= 30) {
          s.flags.decisiveStrike = true;
          illusion(c, o);
        }
      } else if (!s.flags.firstLoss) {
        s.flags.firstLoss = true;
        c.addNextTurnAtkMod(s, Math.min(50, Math.max(0, info.oppTotal - info.selfTotal)), '兵法家');
      }
    },
    onClashOutcome(c, s, o, won) {
      if (won && s.flags.read) illusion(c, o);
      if (!won && o.counters.musashiIllusion) {
        o.counters.musashiIllusion--;
        c.log('status', o.def.name + ' 拼点胜利，解除 1 层【斩击幻象】');
      }
    },
    onBeforeDamageApply(c, s, _o, m, role) {
      if (role !== 'attacker') return;
      if (s.flags.unavoidableThisTurn) m.request.isTrueDamage = true;
      if (m.request.source !== 'normal_strike' || !(s.flags.decisiveStrike || s.flags.voidStrike))
        return;
      // True damage skips flat modifiers. Increase the base amount before multipliers.
      const bonus = (s.flags.voidStrike ? 4 : 0) + (s.flags.decisiveStrike ? 2 : 0);
      c.log(
        'status',
        (s.flags.voidStrike ? '【空】' : '【天下无双】') + '普通打击伤害 +' + bonus + '，转为真实伤害',
      );
      m.request.amount += bonus;
      m.request.isTrueDamage = true;
      s.flags.decisiveStrike = false;
      s.flags.voidStrike = false;
    },
    onAfterDamageApply(c, s, _o, _n, req, role) {
      if (role !== 'defender') return;
      if (!s.flags.awake && (req.tier === 'large' || req.tier === 'xlarge')) {
        s.flags.awake = true;
        const penalty = s.turnBonusAtkItems.findIndex(
          (x) => x.source === '战国时代的亡灵' && x.amount === -20,
        );
        if (penalty >= 0) {
          s.turnBonusAtkItems.splice(penalty, 1);
          s.turnBonusAtk += 20;
        }
        s.baseAtk += 15;
        c.log('status', '【战国时代的亡灵】解除轻敌，基础 ATK +15');
      }
      serious(c, s);
    },
  },
};
