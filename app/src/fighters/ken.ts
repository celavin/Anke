import { isSkillSealed } from '../engine/skillSeal';
import type { FighterDefinition } from '../engine/types';
import { skill, hit, strike } from './streetFighterShared';

const rush = skill(
  {
    id: 'ken_dragonlash',
    name: '龙尾脚',
    flavor: '躲到哪里去啊？',
    description: [
      '发动时自身本回合额外 ATK +15。',
      '对手进行 1d100 察觉判定，≥70 则释放失败。',
      '造成 4 点打击伤害，并使对手下回合 ATK -15。',
    ].join('\n'),
  },
  3,
  70,
  15,
  (c, s, o) => {
    hit(c, s, o, '龙尾脚', 4);
    c.addNextTurnAtkMod(o, -15, '龙尾脚');
  },
);
const gamble = skill(
  {
    id: 'ken_shoryuken',
    name: '升龙拳',
    flavor: 'Shoryuken！',
    description: [
      '发动时自身本回合额外 ATK +30。',
      '对手进行 1d100 察觉判定，≥80 则释放失败。',
      '释放成功时，造成 5+1d5 点打击伤害。',
      '释放失败时，自身下回合 ATK -30。',
    ].join('\n'),
  },
  5,
  80,
  30,
  (c, s, o) => {
    hit(c, s, o, '升龙拳', 5 + c.rng.d(5));
  },
  false,
  (c, s) => c.addNextTurnAtkMod(s, -30, '升龙拳'),
);

export const kenFighter: FighterDefinition = {
  id: 'ken',
  name: '肯',
  title: '红莲之拳',
  style: 'strike',
  baseAtk: 265,
  maxHp: 24,
  basePerception: 20,
  baseGrapple: 0,
  passives: [
    {
      name: '暗杀拳·肯',
      flavor: '同一个师父教出来的，怎么差了这么多？',
      description:
        '自身造成的小伤害视为对对手发动【波动拳】。\n自身造成的中伤害视为对对手发动【迅雷脚】。\n自身造成大伤害后，对对手发动【龙尾脚】。\n自身造成特大伤害后，使对手陷入眩晕。',
    },
    {
      name: '疾驱',
      flavor: '喂喂，还没结束呢！',
      description:
        '自身每次拼点胜利后，基础 ATK 永久 +10，最多 +30。\n自身拼点失败后，失去由本特性获得的全部 ATK 加成。\n本特性提供的 ATK 加成达到 +30 时，自身所有打击伤害 +2。\n自身受到大伤害或特大伤害时，有 1/2 的概率视为回避，并立即对对手发动【升龙拳】（一场比赛只能触发一次）。',
    },
  ],
  skills: [
    rush,
    gamble,
    skill(
      {
        id: 'ken_shinryureppa',
        name: '神龙烈破',
        flavor: '这才是我的升龙拳！',
        description: [
          '一场比赛只能使用一次。',
          '发动时自身本回合额外 ATK +50。',
          '对手进行 1d100 察觉判定，≥85 则释放失败。',
          '对对手连续造成 3 次 4 点打击伤害，最后一次伤害为真实伤害。',
          '自身 Hp ≤ 8 时，改为连续造成 3 次 5 点真实伤害。',
        ].join('\n'),
      },
      7,
      85,
      50,
      (c, s, o) => {
        const low = s.hp <= 8;
        for (let i = 0; i < 3; i++) hit(c, s, o, '神龙烈破', low ? 5 : 4, low || i === 2);
      },
      true,
    ),
    {
      id: 'ken_hadoken',
      name: '波动拳',
      flavor: '这个我也会啊',
      description: '造成 2 点打击伤害，并使自身下回合 ATK +10。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '小伤害',
      execute: () => {},
    },
    {
      id: 'ken_jinrai',
      name: '迅雷脚',
      flavor: '上段？下段？猜猜看吧！',
      description: [
        '造成 3 点打击伤害，随后进行一次 1d3 判定：',
        '1：额外造成 3 点打击伤害。',
        '2：使对手下回合 ATK -20。',
        '3：对手进行 1d100 察觉判定，＜65 则陷入眩晕。',
      ].join('\n'),
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '中伤害',
      execute: () => {},
    },
  ],
  hooks: {
    onClashResolved(c, s, _o, info) {
      const old = s.counters.run ?? 0;
      s.counters.run = info.won ? Math.min(30, old + 10) : 0;
      if (old !== s.counters.run) c.log('status', `肯【疾驱】当前基础 ATK 加成 +${s.counters.run}`);
      s.baseAtk += s.counters.run - old;
    },
    onBeforeDamageApply(c, s, o, m, role) {
      if (role === 'attacker') {
        if (s.counters.run === 30 && strike(m.request.source)) m.addBonus(2, '疾驱');
      } else if (
        !s.flags.saved &&
        !o.flags.unavoidableThisTurn &&
        (m.request.tier === 'large' || m.request.tier === 'xlarge') &&
        c.rng.d(2) === 1
      ) {
        s.flags.saved = true;
        m.cancelDamage = true;
        if (!isSkillSealed(c, s, gamble)) gamble.execute(c, s, o);
      }
    },
    onModifyDamageTable(_c, _s, _o, slots, role) {
      if (role === 'defender') return slots;
      return slots.map((x) =>
        x.kind === 'small' || x.kind === 'medium'
          ? {
              ...x,
              kind: 'custom_skill' as const,
              label: x.kind === 'small' ? '波动拳' : '迅雷脚',
              customId: 'tempo_' + x.kind,
            }
          : x,
      );
    },
    onCustomSlotTriggered(c, s, o, id) {
      if (id === 'tempo_small') {
        hit(c, s, o, '波动拳', 2);
        c.addNextTurnAtkMod(s, 10, '波动拳');
      } else if (id === 'tempo_medium') {
        hit(c, s, o, '迅雷脚', 3);
        if (c.state.finished) return;
        const roll = c.rng.d(3);
        if (roll === 1) hit(c, s, o, '迅雷脚', 3);
        if (roll === 2) c.addNextTurnAtkMod(o, -20, '迅雷脚');
        if (roll === 3 && c.rollPerceptionFor(o, 'anti_skill').total < 65) c.applyStun(o, 'skill');
      }
    },
    onDamageTierResolved(c, s, o, t, _n, role) {
      if (role !== 'attacker') return;
      if (t === 'large' && !isSkillSealed(c, s, rush)) rush.execute(c, s, o);
      if (t === 'xlarge') c.applyStun(o, 'skill');
    },
  },
};
