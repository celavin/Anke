import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

function stopRoll(c: CombatContext, s: FighterState) {
  if (s.flags.ippoRoll) c.log('status', '【风神】轮摆解除。');
  s.flags.ippoRoll = s.flags.ippoBrake = false;
  delete s.counters.ippoLastWin;
}

// 护甲吸收也算命中，回避或完全取消伤害不算。
function punch(c: CombatContext, s: FighterState, o: FighterState, skill: SkillDefinition, amount: number) {
  const armor = o.armor;
  const loss = c.dealDamage({
    attackerId: s.side, defenderId: o.side, source: 'strike_skill',
    amount, label: skill.name, skillId: skill.id,
  });
  return loss > 0 || o.armor < armor;
}

const gazelle: SkillDefinition = {
  id: 'ippo_gazelle', name: '羚羊拳', flavor: '从脚底开始，把整个身体都打出去！',
  category: 'strike', ct: 4,
  description: [
    '对手进行 1d100 察觉判定，≥75 则释放失败。',
    '造成 3+1d5 点打击伤害。',
    '命中时，若对手基础 ATK 低于初始值，则使对手眩晕。',
  ].join('\n'),
  execute(c, s, o) {
    if (c.checkSkillPerception(s, o, gazelle, 75, '>=')) return;
    if (punch(c, s, o, gazelle, 3 + c.rng.d(5)) && o.baseAtk < o.def.baseAtk) c.applyStun(o, 'skill');
  },
};

const liver: SkillDefinition = {
  id: 'ippo_liver', name: '肝脏攻击', flavor: '明明挡住了，为什么腿使不上力气？',
  category: 'strike', passiveOnly: true,
  description: '造成 2 点打击伤害，使对手下回合 ATK -20。\n第二次命中起，额外使对手基础 ATK 永久 -5。',
  execute(c, s, o) {
    c.observeSkill(s, liver.id);
    if (!punch(c, s, o, liver, 2) || c.state.finished) return;
    c.addNextTurnAtkMod(o, -20, liver.name);
    if (s.flags.ippoLiverHit) {
      o.baseAtk -= 5;
      c.log('skill', '【肝脏攻击】再次命中，对手基础 ATK -5。');
    }
    s.flags.ippoLiverHit = true;
  },
};

const roll: SkillDefinition = {
  id: 'ippo_roll', name: '轮摆式移位', flavor: '左！右！左！右！根本停不下来！',
  category: 'strike', passiveOnly: true,
  description: [
    '每拳造成 1d4 点打击伤害，最多连续命中 5 拳。',
    '前 4 拳每次命中后，对手进行一次 1d100 察觉判定，<70 则继续，否则中止连击。',
    '判定 ≥95 时，额外解除自身【轮摆】状态，对手立即反击一次。',
    '连续命中 5 拳时，使对手眩晕。',
  ].join('\n'),
  execute(c, s, o) {
    c.observeSkill(s, roll.id);
    for (let i = 1; i <= 5 && s.flags.ippoRoll && !c.state.finished; i++) {
      if (!punch(c, s, o, roll, c.rng.d(4)) || c.state.finished || !s.flags.ippoRoll) return;
      if (i === 5) {
        c.applyStun(o, 'skill');
        return;
      }
      const { total } = c.rollPerceptionFor(o, 'anti_skill');
      c.log('skill', `【轮摆式移位】第 ${i} 拳命中，对手察觉 ${total}，${total >= 95 ? '迎击' : total >= 70 ? '中止连击' : '继续'}！`);
      if (total >= 95) {
        stopRoll(c, s);
        c.resolveStrikeAttack(o, s, { isCounter: true });
      }
      if (total >= 70) return;
    }
  },
};

function enterRoll(c: CombatContext, s: FighterState, o: FighterState, upgraded: boolean) {
  s.flags.ippoRoll = true;
  s.flags.ippoBrake = upgraded;
  c.log('status', upgraded ? '【风神】进入新型轮摆！' : '【风神】进入轮摆！');
  roll.execute(c, s, o);
}

const brake: SkillDefinition = {
  id: 'ippo_brake', name: '急停', flavor: '等的就是你的迎击拳！',
  category: 'strike', passiveOnly: true,
  description: '回避本次普通打击，保留【轮摆】状态。\n立即发动【羚羊拳】，不计入技能 CT。',
  execute(c, s, o) {
    c.observeSkill(s, brake.id);
    c.log('skill', '【急停】回避普通打击，发动【羚羊拳】！');
    gazelle.execute(c, s, o);
  },
};

export const ippoFighter: FighterDefinition = {
  id: 'ippo', name: '幕之内 一步', title: '风神', style: 'strike',
  baseAtk: 255, maxHp: 27, basePerception: 10, baseGrapple: 0,
  passives: [
    {
      name: '挑战者', flavor: '强大，究竟是一种什么样的感觉呢？',
      description: [
        '每次受到大伤害或特大伤害后，基础 ATK 永久 +5。',
        '自身 HP ≤ 13 时，对抗负面状态时察觉 +20。',
        '自身 HP ≤ 6 时，普通打击伤害 +2。',
        '首次 HP 归零时掷 1d100，≥40 则保留 1 点 HP。',
      ].join('\n'),
    },
    {
      name: '贴身拳击', flavor: '再往前一步，就是我的距离了！',
      description: [
        '对阵打击系选手时，拼点落后 1~20 点则本次拼点 ATK +21。',
        '自身受到的小伤害 -1。',
        '造成小伤害后，对手基础 ATK 永久 -5。',
        '造成中伤害后，发动【肝脏攻击】。',
        '造成大伤害后，自身下回合 ATK +25。',
      ].join('\n'),
    },
    {
      name: '风神', flavor: '那是足以将人卷进去的暴风。',
      description: [
        '未处于【轮摆】状态时，连续两回合拼点获胜则进入【轮摆】状态。',
        '进入【轮摆】状态时，立即发动一次【轮摆式移位】。',
        '处于【轮摆】状态时，拼点获胜以【轮摆式移位】代替普通打击，进入状态的那次拼点只发动一次。',
        '拼点落败时解除【轮摆】状态，本次受到的普通打击伤害 +3。',
        '陷入组技或眩晕时解除【轮摆】状态。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'ippo_step', name: '潜步', flavor: '消失了？不，在下面！',
      category: 'status', phase: 'status', ct: 2, priority: 1,
      description: '本回合 ATK +30。\n本回合拼点获胜后，对手所有回避格视为小伤害。\n本回合拼点落败后，自身受到的普通打击伤害 +1。',
      execute(c, s) {
        s.flags.ippoStep = true;
        c.addTurnBonusAtk(s, 30, '潜步');
      },
    },
    gazelle,
    {
      id: 'ippo_new', name: '新型轮摆式移位', flavor: '只要停下来，再重新加速就好了！',
      category: 'status', phase: 'status', ct: 6, priority: 2, oncePerMatch: true,
      description: '一场比赛只能使用一次。\n立即进入【轮摆】状态。\n此次【轮摆】状态下，首次拼点落败时发动【急停】。',
      execute: (c, s, o) => enterRoll(c, s, o, true),
    },
    liver, roll, brake,
  ],
  hooks: {
    getEffectiveStat(_c, s, _o, stat, value, reason, term) {
      if (stat === 'perception' && reason === 'anti_status' && s.hp <= 13) {
        term?.(20, '挑战者');
        return value + 20;
      }
      return value;
    },
    onLethal(c, s) {
      if (s.flags.ippoSaved) return false;
      s.flags.ippoSaved = true;
      const die = c.rng.d(100);
      c.log('skill', `【挑战者】1d100 = ${die}，${die >= 40 ? '保留 1 点 HP' : '未能站起'}。`);
      if (die < 40) return false;
      s.hp = 1;
      return true;
    },
    onAfterClashRoll(c, _s, o, own, other) {
      if (o.def.style === 'strike' && other > own && other - own <= 20) {
        c.log('skill', '【贴身拳击】踏入内围，拼点 ATK +21！');
        return { selfBonus: 21, oppBonus: 0 };
      }
    },
    onTurnStart(_c, s) {
      s.flags.ippoStep = s.flags.ippoStepWon = s.flags.ippoStepLost = s.flags.ippoExposed = false;
    },
    onClashOutcome(c, s, o, won) {
      s.flags.ippoStepWon = !!s.flags.ippoStep && won;
      s.flags.ippoStepLost = !!s.flags.ippoStep && !won;
      s.flags.ippoExposed = false;
      if (won) {
        const consecutive = s.counters.ippoLastWin === c.state.turn - 1;
        s.counters.ippoLastWin = c.state.turn;
        // 仅替换拼点的普通攻击，不替换额外攻击与反击。
        if (s.flags.ippoRoll) s.customAttackOverride = roll.execute;
        else if (consecutive) s.customAttackOverride = (ctx, a, b) => enterRoll(ctx, a, b, false);
        return;
      }
      delete s.counters.ippoLastWin;
      if (!s.flags.ippoRoll) return;
      if (s.flags.ippoBrake) {
        s.flags.ippoBrake = false;
        o.customAttackOverride = () => brake.execute(c, s, o);
      } else {
        stopRoll(c, s);
        s.flags.ippoExposed = true;
      }
    },
    onStunApplied(c, s) { stopRoll(c, s); return true; },
    onBeforeGrappleStart(c, s) { stopRoll(c, s); return null; },
    onModifyDamageTable(_c, s, _o, slots, role) {
      if (role !== 'attacker' || !s.flags.ippoStepWon) return slots;
      return slots.map(slot => slot.kind === 'dodge'
        ? { ...slot, kind: 'small', label: '小伤害（潜步）', modifiedBy: '潜步' } : slot);
    },
    onBeforeDamageApply(_c, s, _o, mod, role) {
      const normal = mod.request.source === 'normal_strike';
      if (role === 'attacker') {
        if (normal && s.hp <= 6) mod.addBonus(2, '挑战者');
        return;
      }
      if (mod.request.tier === 'small') mod.addReduction(1, '贴身拳击');
      if (normal && s.flags.ippoStepLost) mod.addBonus(1, '潜步');
      if (normal && s.flags.ippoExposed) {
        s.flags.ippoExposed = false;
        mod.addBonus(3, '轮摆失衡');
      }
    },
    onDamageTierResolved(c, s, o, tier, _loss, role) {
      if (role === 'defender') {
        if (tier === 'large' || tier === 'xlarge') {
          s.baseAtk += 5;
          c.log('skill', '【挑战者】基础 ATK +5。');
        }
      } else if (tier === 'small') {
        o.baseAtk -= 5;
        c.log('skill', '【贴身拳击】对手基础 ATK -5。');
      } else if (tier === 'medium') liver.execute(c, s, o);
      else if (tier === 'large') c.addNextTurnAtkMod(s, 25, '贴身拳击');
    },
  },
};
