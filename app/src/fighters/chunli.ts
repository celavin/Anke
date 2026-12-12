import type { FighterDefinition, FighterState } from '../engine/types';
import { skill, hit, applyDrop, restore, type Action } from './streetFighterShared';

function mobile(s: FighterState) {
  return !s.brokenLimbs.some((l) => l.endsWith('_leg'));
}

const flurry: Action = (c, s, o) => {
  for (let i = c.rng.d(4) + 2; i > 0 && !c.state.finished; i--) {
    if (hit(c, s, o, '百裂脚', 1) > 0) c.addNextTurnAtkMod(o, -3, '百裂脚');
  }
};

export const chunliFighter: FighterDefinition = {
  id: 'chunli',
  name: '春丽',
  title: '世界最强之女',
  style: 'hybrid',
  baseAtk: 255,
  maxHp: 21,
  basePerception: 35,
  baseGrapple: 0,
  passives: [
    {
      name: '中国拳法',
      flavor: '天下武功，唯快不破',
      description:
        '自身造成的小伤害视为对对手发动【气功拳】。\n自身造成的中伤害视为对对手发动【百裂脚】。\n自身造成大伤害后，对对手发动【追突拳】。\n自身造成特大伤害后，对对手发动【百裂脚】。',
    },
    {
      name: '神速之腿',
      flavor: '慢了哦',
      description:
        '自身拼点失败时，若双方拼点差值 ≤15，则改为自身拼点胜利。\n自身受到的第 1 个小伤害与第 1 个中伤害视为回避。\n自身回避后，对对手发动【倒跃踢】。\n自身受到腿部肢体破坏后，本特性失效。',
    },
    {
      name: '国际刑警',
      flavor: '这种程度的把戏，我已经见得够多了',
      description:
        '自身进行察觉判定时，同时掷出两次取较高值。\n对手释放自身已见过的技能时，自身本次察觉 +15。\n自身受到投技伤害或组技伤害时，额外受到 2 点伤害。',
    },
  ],
  skills: [
    skill(
      {
        id: 'chunli_hazanshu',
        name: '鹤脚落',
        flavor: '上面！',
        description: [
          '对手进行 1d100 察觉判定，≥75 则释放失败。',
          '造成 4 点打击伤害，并使对手下回合察觉 -15。',
        ].join('\n'),
      },
      3,
      75,
      0,
      (c, s, o) => {
        hit(c, s, o, '鹤脚落', 4);
        o.counters.nextDrop = (o.counters.nextDrop ?? 0) + 15;
      },
    ),
    skill(
      {
        id: 'chunli_senenshu',
        name: '旋圆蹴',
        flavor: '女孩子的腿可不能随便碰哦',
        description: [
          '发动时自身本回合额外 ATK +25。',
          '对手进行 1d100 察觉判定，≥75 则释放失败。',
          '造成 6 点打击伤害，并使对手陷入眩晕。',
        ].join('\n'),
      },
      5,
      75,
      25,
      (c, s, o) => {
        hit(c, s, o, '旋圆蹴', 6);
        if (!c.state.finished) c.applyStun(o, 'skill');
      },
    ),
    skill(
      {
        id: 'chunli_hoyokusen',
        name: '凤翼扇',
        flavor: '看得清吗？',
        description: [
          '一场比赛只能使用一次。',
          '发动时自身本回合额外 ATK +40。',
          '对手进行 1d100 察觉判定，≥85 则释放失败。',
          '对对手连续造成 6 次 2 点打击伤害。',
          '若全部命中，额外造成 5 点真实伤害。',
        ].join('\n'),
      },
      7,
      85,
      40,
      (c, s, o) => {
        let landed = 0;
        for (let i = 0; i < 6; i++) if (hit(c, s, o, '凤翼扇', 2) > 0) landed++;
        if (landed === 6) hit(c, s, o, '凤翼扇', 5, true);
      },
      true,
    ),
    {
      id: 'chunli_kikoken',
      name: '气功拳',
      flavor: '保持距离',
      description: '造成 2 点打击伤害，并使对手下回合 ATK -10。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '小伤害',
      execute: () => {},
    },
    {
      id: 'chunli_hyakuretsu',
      name: '百裂脚',
      flavor: '呀呀呀呀呀呀呀！',
      description: '对对手连续造成 1d4+2 次 1 点打击伤害。\n每次造成伤害后，使对手下回合 ATK -3。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '中伤害或特大伤害',
      execute: () => {},
    },
    {
      id: 'chunli_tsuitotsu',
      name: '追突拳',
      flavor: '有破绽！',
      description: [
        '无法被回避。',
        '造成 3 点打击伤害，并使自身所有冷却中技能的冷却时间 -1 回合。',
      ].join('\n'),
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '大伤害',
      execute: () => {},
    },
    {
      id: 'chunli_counter',
      name: '倒跃踢',
      flavor: '这就不行了吗？',
      description: '造成 3 点打击伤害，并使自身下回合 ATK +10。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '回避',
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart(_c, _s, o) {
      applyDrop(o);
    },
    onTurnEnd(_c, _s, o) {
      restore(o);
    },
    onBattleStart(_c, s) {
      s.flags.rerollFailedPerception = true;
      s.counters.senseFirstSeenBonusAmount = 15;
    },
    onAfterClashRoll(c, s, _o, a, b) {
      if (mobile(s) && b > a && b - a <= 15) {
        c.log('status', '春丽【神速之腿】反转拼点！');
        return { selfBonus: b - a + 1, oppBonus: 0 };
      }
    },
    onModifyDamageTable(_c, s, _o, slots, role) {
      const replaced = new Set<string>();
      return slots.map((x) => {
        if (x.kind !== 'small' && x.kind !== 'medium') return x;
        if (role === 'attacker')
          return {
            ...x,
            kind: 'custom_skill' as const,
            label: x.kind === 'small' ? '气功拳' : '百裂脚',
            customId: 'step_' + x.kind,
          };
        if (!mobile(s) || replaced.has(x.kind)) return x;
        replaced.add(x.kind);
        return { ...x, kind: 'dodge' as const, label: '回避' };
      });
    },
    onCustomSlotTriggered(c, s, o, id) {
      if (id === 'step_small') {
        hit(c, s, o, '气功拳', 2);
        c.addNextTurnAtkMod(o, -10, '气功拳');
      }
      if (id === 'step_medium') flurry(c, s, o);
    },
    onDamageTierResolved(c, s, o, t, _n, role) {
      if (role !== 'attacker') return;
      if (t === 'xlarge') flurry(c, s, o);
      if (t === 'large') {
        hit(c, s, o, '追突拳', 3, false, true);
        for (const key of Object.keys(s.skillCooldowns))
          if (s.skillCooldowns[key] > 0) s.skillCooldowns[key]--;
      }
    },
    onDodge(c, s, o, role) {
      if (role === 'defender' && mobile(s)) {
        hit(c, s, o, '倒跃踢', 3);
        c.addNextTurnAtkMod(s, 10, '倒跃踢');
      }
    },
    onBeforeDamageApply(_c, _s, _o, m, role) {
      if (
        role === 'defender' &&
        ['throw_skill', 'grapple_tick', 'grapple_finish'].includes(m.request.source)
      )
        m.addBonus(2, '国际刑警');
    },
  },
};
