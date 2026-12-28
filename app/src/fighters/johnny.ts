import { isSkillSealed } from '../engine/skillSeal';
import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

function evolve(ctx: CombatContext, s: FighterState) {
  s.counters.act++;
  for (const id of Object.keys(s.skillCooldowns)) s.skillCooldowns[id] = 0;
  ctx.log('skill', '【牙】进化为 ACT' + s.counters.act + '，技能冷却重置。');
}

const nail: SkillDefinition = {
  id: 'johnny_nail', name: '爪弹', category: 'strike', passiveOnly: true,
  flavor: '我的指甲……飞出去了？',
  description: '掷 1d6。\n1～2：射偏。\n3～5：造成 1 点打击伤害。\n6：造成一次大伤害。',
  execute(ctx, s, o) {
    const roll = ctx.rng.d(6);
    ctx.log('skill', '【爪弹】1d6 = ' + roll + (roll <= 2 ? '，射偏。' : '，命中。'));
    if (roll > 2) ctx.dealDamage({
      attackerId: s.side, defenderId: o.side, source: 'strike_skill', label: nail.name, skillId: nail.id,
      amount: roll === 6 ? 3 : 1, tier: roll === 6 ? 'large' : undefined,
    });
  },
};

const escape: SkillDefinition = {
  id: 'johnny_escape', name: '进入弹孔', category: 'status', passiveOnly: true,
  flavor: '如果我把指甲射向自己呢？',
  description: '回避此次攻击，立即对对手进行一次受击表判定。',
  execute(ctx, s, o) {
    s.counters.lessonBonus += 2;
    ctx.log('skill', '【进入弹孔】回避并反击，【第五课】出目 +' + s.counters.lessonBonus + '。');
    // 镜像战双方连续进入弹孔时沿用反击深度上限。
    const depth = (o.counters.holeDepth ?? 0) + 1;
    s.counters.holeDepth = depth;
    try {
      ctx.resolveStrikeAttack(s, o, { isCounter: true, recursionDepth: depth });
    } finally {
      s.counters.holeDepth = 0;
    }
  },
};

export const johnnyFighter: FighterDefinition = {
  id: 'johnny', name: '乔尼·乔斯达', title: '牙', style: 'strike',
  baseAtk: 250, maxHp: 26, basePerception: 25, baseGrapple: 0,
  passives: [
    { name: '漆黑的意志', flavor: '我有着即使杀了你，也要达成目的的觉悟。',
      description: '自身 Hp 低于对手时，ATK +15。' },
    { name: '牙', flavor: '这是一个关于我学会走路的故事。',
      description: `开场时为 ACT1，进化后失去上一阶段的效果与技能，重置自身技能冷却。
ACT1：旋转的指甲
自身拼点胜出或失败时发动【爪弹】。
累计发动 2 次【爪弹】后进化为 ACT2。
ACT2：黄金长方形
自身 ATK +10。
自身拼点失败时留下一个弹孔，至多存在一个。
存在弹孔时，下次拼点胜出则消耗弹孔，追加一次特大伤害。
下次拼点失败则消耗弹孔，回避此次攻击，进化为 ACT3。
ACT3：向自己开枪
自身 ATK +20。
自身受击表中的大伤害与特大伤害改为【进入弹孔】。
每发动一次【进入弹孔】，【第五课】的出目永久 +2。
ACT4：无限回转
自身 ATK +45。
记录自身对对手造成的最高单次伤害。
每回合结束时，对手受到等同于记录数值的真实伤害。` },
  ],
  skills: [
    { id: 'johnny_trace', name: '回转的残迹', category: 'strike', ct: 3,
      flavor: '子弹已经停下来了，但是那个洞还在移动！',
      description: '仅在 ACT2 时可用。\n对手进行察觉判定，≥75 则回避并留下一个弹孔。\n造成一次大伤害。',
      canUse: (_, s) => s.counters.act === 2,
      execute(ctx, s, o) {
        if (ctx.checkSkillPerception(s, o, this, 75, '>=')) {
          s.flags.hole = true;
          ctx.log('skill', '【回转的残迹】留下一个弹孔。');
          return;
        }
        ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount: 3, tier: 'large',
          source: 'strike_skill', label: this.name, skillId: this.id });
      },
    },
    { id: 'johnny_lesson', name: '第五课', category: 'status', phase: 'status', ct: 2,
      flavor: '杰洛……你究竟想告诉我什么？',
      description: '仅在 ACT3 时可用。\n自身受到 1 点真实伤害，掷 1d10。\n1～5：马匹受惊，本回合自身 ATK -30。\n6～7：马匹奔跑，本回合自身 ATK +50。\n≥8：领悟骑兵的回转，进化为 ACT4。',
      canUse: (_, s) => s.counters.act === 3,
      execute(ctx, s) {
        ctx.dealDamage({ attackerId: s.side, defenderId: s.side, amount: 1, source: 'self',
          isTrueDamage: true, label: this.name, skillId: this.id });
        if (ctx.state.finished) return;
        const roll = ctx.rng.d(10);
        const total = roll + s.counters.lessonBonus;
        ctx.log('skill', `【第五课】1d10 = ${roll} + ${s.counters.lessonBonus} = ${total}，` +
          (total >= 8 ? '领悟骑兵的回转！' : total <= 5 ? '马匹受惊。' : '马匹奔跑。'));
        if (total >= 8) evolve(ctx, s);
        else ctx.addTurnBonusAtk(s, total <= 5 ? -30 : 50, this.name);
      },
    },
    { id: 'johnny_act4', name: '牙·ACT4', category: 'strike', ct: 4, unblockable: true,
      flavor: '谢谢你，杰洛……我真的、真的非常感谢你。',
      description: '仅在 ACT4 时可用。\n无法被封锁或破解。\n对手进行察觉判定，≥90 则回避。\n造成 1d6 点真实伤害。',
      canUse: (_, s) => s.counters.act === 4,
      execute(ctx, s, o) {
        if (ctx.checkSkillPerception(s, o, this, 90, '>=')) return;
        const amount = ctx.rng.d(6);
        ctx.log('skill', '【牙·ACT4】1d6 = ' + amount);
        ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount, source: 'strike_skill',
          isTrueDamage: true, label: this.name, skillId: this.id });
      },
    },
    nail, escape,
  ],
  hooks: {
    onBattleStart(_, s) {
      Object.assign(s.counters, { act: 1, nails: 0, lessonBonus: 0, spin: 0 });
    },
    getEffectiveStat(_, s, o, stat, value, _reason, term) {
      if (stat !== 'atk') return value;
      const bonus = [0, 0, 10, 20, 45][s.counters.act] ?? 0;
      if (bonus) term?.(bonus, '牙·ACT' + s.counters.act);
      if (s.hp < o.hp) term?.(15, '漆黑的意志');
      return value + bonus + (s.hp < o.hp ? 15 : 0);
    },
    onClashOutcome(ctx, s, o, won) {
      if (ctx.state.finished) return;
      if (s.counters.act === 1) {
        if (isSkillSealed(ctx, s, nail)) return;
        ctx.observeSkill(s, nail.id);
        nail.execute(ctx, s, o);
        if (++s.counters.nails === 2 && !ctx.state.finished) evolve(ctx, s);
        return;
      }
      if (s.counters.act !== 2) return;
      if (!s.flags.hole) {
        if (!won) {
          s.flags.hole = true;
          ctx.log('skill', '【牙·ACT2】留下一个弹孔。');
        }
        return;
      }
      s.flags.hole = false;
      if (!won) {
        ctx.log('skill', '【牙·ACT2】弹孔追上自己，回避此次攻击。');
        evolve(ctx, s);
        return 'evade';
      }
      ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount: 4, tier: 'xlarge',
        source: 'other', directAttack: true, label: '牙·ACT2' });
    },
    onModifyDamageTable(ctx, s, _o, slots, role) {
      if (role !== 'defender' || s.counters.act !== 3 || isSkillSealed(ctx, s, escape)) return slots;
      return slots.map(slot => slot.kind === 'large' || slot.kind === 'xlarge'
        ? { ...slot, kind: 'custom_skill', customOwner: 'defender', customId: escape.id,
            label: escape.name, modifiedBy: '牙·ACT3' } : slot);
    },
    onCustomSlotTriggered(ctx, s, o, id) {
      if (id === escape.id && s.counters.act === 3) escape.execute(ctx, s, o);
    },
    onAfterDamageApply(_, s, o, loss, req, role) {
      // 只记录进入 ACT4 后对对手实际造成的单次扣血，回转本身不刷新纪录。
      if (role === 'attacker' && s.counters.act === 4 && s !== o && req.label !== '无限回转') {
        s.counters.spin = Math.max(s.counters.spin, loss);
      }
    },
    onTurnEnd(ctx, s, o) {
      if (ctx.state.finished || s.counters.act !== 4 || !s.counters.spin) return;
      ctx.dealDamage({ attackerId: s.side, defenderId: o.side, amount: s.counters.spin,
        source: 'other', isTrueDamage: true, label: '无限回转' });
    },
  },
};
