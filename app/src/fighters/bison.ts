import { isSkillSealed } from '../engine/skillSeal';
import type { FighterDefinition } from '../engine/types';
import { skill, hit, strike, applyDrop, restore, type Action } from './streetFighterShared';

const detonate: Action = (c, s, o) => {
  if (!s.counters.timer || c.state.finished) return;
  s.counters.timer = 0;
  c.log('status', '【精神炸弹】引爆！');
  hit(c, s, o, '精神炸弹', 7, true, true, 'other');
  if (!c.state.finished) c.applyStun(o, 'other');
};
const mark: Action = (c, s, o) => {
  c.observeSkill(s, 'bison_bomb');
  detonate(c, s, o);
  c.log('status', '维加附加【精神炸弹】（3 回合）');
  s.counters.timer = 3;
  s.counters.start = c.state.turn;
};
const double = skill(
  {
    id: 'bison_knee',
    name: '双膝压',
    flavor: '太慢了！',
    description: [
      '发动时自身本回合额外 ATK +15。',
      '对手进行 1d100 察觉判定，≥70 则释放失败。',
      '对对手连续造成 2 次 2 点打击伤害，并使对手下回合 ATK -10。',
    ].join('\n'),
  },
  3,
  70,
  15,
  (c, s, o) => {
    hit(c, s, o, '双膝压', 2);
    hit(c, s, o, '双膝压', 2);
    c.addNextTurnAtkMod(o, -10, '双膝压');
  },
);

export const bisonFighter: FighterDefinition = {
  id: 'bison',
  name: '维加',
  title: '魔人',
  style: 'strike',
  baseAtk: 280,
  maxHp: 28,
  basePerception: 20,
  baseGrapple: 0,
  passives: [
    {
      name: '精神力量',
      flavor: '这就是绝对的力量！',
      description: [
        '自身造成的小伤害视为对对手发动【精神冲击】。',
        '自身造成中伤害后，对对手附加【精神炸弹】。',
        '自身造成大伤害后，对对手发动【双膝压】。',
        '自身造成特大伤害后，立即引爆对手身上的【精神炸弹】。',
        '若对手没有【精神炸弹】，则对其附加【精神炸弹】。',
        '自身造成的所有打击伤害 +1。',
      ].join('\n'),
    },
    {
      name: '独裁者',
      flavor: '跪下吧，杂鱼',
      description:
        '开场时，使对手基础 ATK 永久 -10。\n自身受到的小伤害减少 2 点，中伤害减少 1 点（最低减至 0）。\n自身无法回避。\n自身受到大伤害或特大伤害时，额外受到 2 点伤害。',
    },
    {
      name: '不灭的恶意',
      flavor: '这具身体也快到极限了吗？',
      description:
        '自身首次受到致命伤害时，将自身 Hp 变为 1，并立即引爆对手身上的【精神炸弹】。\n随后获得 5 点护甲，基础 ATK 永久 +20。\n此后每回合结束时，自身受到 1 点真实伤害。',
    },
  ],
  skills: [
    double,
    skill(
      {
        id: 'bison_inferno',
        name: '精神地狱',
        flavor: '感受恐惧吧！',
        description:
          '一场比赛只能使用一次。\n无法被回避。\n对对手附加【精神炸弹】，并使对手下回合察觉 -20。\n若对手已经拥有【精神炸弹】，则立即引爆，并重新附加【精神炸弹】。',
      },
      5,
      0,
      0,
      (c, s, o) => {
        mark(c, s, o);
        o.counters.nextDrop = (o.counters.nextDrop ?? 0) + 20;
      },
      true,
    ),
    skill(
      {
        id: 'bison_crusher',
        name: '精神碾压',
        flavor: '在吾之力下化为灰烬吧！',
        description: [
          '发动时自身本回合额外 ATK +50。',
          '对手进行 1d100 察觉判定，≥80 则释放失败。',
          '造成 8+1d6 点打击伤害。',
          '若对手拥有【精神炸弹】，立即引爆，并使本次打击伤害变为真实伤害。',
        ].join('\n'),
      },
      7,
      80,
      50,
      (c, s, o) => {
        const active = !!s.counters.timer;
        detonate(c, s, o);
        hit(c, s, o, '精神碾压', 8 + c.rng.d(6), active);
      },
    ),
    {
      id: 'bison_impact',
      name: '精神冲击',
      flavor: '呵呵呵呵……',
      description: [
        '造成 2 点打击伤害。',
        '若对手拥有【精神炸弹】，使其剩余回合数 -1。',
      ].join('\n'),
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '小伤害',
      execute: () => {},
    },
    {
      id: 'bison_bomb',
      name: '精神炸弹',
      flavor: '你已经死了',
      description: [
        '无法被回避。',
        '对对手附加持续 3 回合的【精神炸弹】，不可叠加。',
        '持续时间结束时，造成 7 点真实伤害，并使对手陷入眩晕。',
        '重复附加时，立即引爆原有的【精神炸弹】。',
        '自身受到大伤害或特大伤害后，解除对手身上的【精神炸弹】。',
      ].join('\n'),
      category: 'status',
      passiveOnly: true,
      triggerLabel: '精神力量、精神地狱',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart(_c, _s, o) {
      o.baseAtk -= 10;
    },
    onTurnStart(_c, _s, o) {
      applyDrop(o);
    },
    onTurnEnd(c, s, o) {
      restore(o);
      if (s.counters.timer && s.counters.start < c.state.turn) {
        if (s.counters.timer === 1) detonate(c, s, o);
        else s.counters.timer--;
      }
      if (s.flags.saved && !c.state.finished)
        c.dealDamage({
          attackerId: s.side,
          defenderId: s.side,
          amount: 1,
          isTrueDamage: true,
          source: 'self',
          label: '不灭的恶意',
        });
    },
    onModifyDamageTable(_c, _s, _o, slots, role) {
      return slots.map((x) => {
        if (role === 'defender' && x.kind === 'dodge')
          return { ...x, kind: 'small' as const, label: '小伤害' };
        if (role === 'attacker' && x.kind === 'small')
          return { ...x, kind: 'custom_skill' as const, label: '精神冲击', customId: 'advance' };
        return x;
      });
    },
    onCustomSlotTriggered(c, s, o, id) {
      if (id !== 'advance') return;
      hit(c, s, o, '精神冲击', 2);
      if (s.counters.timer === 1) detonate(c, s, o);
      else if (s.counters.timer) s.counters.timer--;
    },
    onBeforeDamageApply(_c, s, _o, m, role) {
      const t = m.request.tier;
      if (role === 'attacker') {
        if (strike(m.request.source)) m.addBonus(1, '精神力量');
      } else if (t === 'small' || t === 'medium') m.addReduction(t === 'small' ? 2 : 1, '独裁者');
      else if (t === 'large' || t === 'xlarge') {
        s.counters.timer = 0;
        m.addBonus(2, '独裁者');
      }
    },
    onDamageTierResolved(c, s, o, t, _n, role) {
      if (role !== 'attacker') return;
      if (t === 'medium') mark(c, s, o);
      if (t === 'large' && !isSkillSealed(c, s, double)) double.execute(c, s, o);
      if (t === 'xlarge') (s.counters.timer ? detonate : mark)(c, s, o);
    },
    onLethal(c, s, o) {
      if (s.flags.saved) return false;
      s.flags.saved = true;
      c.log('status', '维加【不灭的恶意】Hp 变为 1，获得 5 点护甲，基础 ATK +20');
      s.hp = 1;
      detonate(c, s, o);
      s.armor += 5;
      s.baseAtk += 20;
      return true;
    },
  },
};
