import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

type Action = SkillDefinition['execute'];

function passive(id: string, name: string, flavor: string, description: string): SkillDefinition {
  return { id, name, flavor, description, category: 'strike', passiveOnly: true, execute: () => {} };
}

const ara = passive('kyo_ara', '百十四式·荒咬', '先来一拳试试吧',
  '造成 2 点打击伤害。\n预掷骰为 31～60 时，消耗 15 点发动【百二十八式·九伤】。\n预掷骰 ≥61 时，消耗 25 点发动【百二十七式·八锖】。');
const nine = passive('kyo_nine', '百二十八式·九伤', '还没完呢',
  '造成 2 点打击伤害。\n剩余点数 ≥35 时，消耗 20 点发动【百二十五式·七濑】。');
const eight = passive('kyo_eight', '百二十七式·八锖', '你在防哪里啊？',
  '先移除对手至多 3 点护甲，再造成 3 点打击伤害。\n剩余点数 ≥50 时，消耗 30 点发动【外式·砌穿】。');
const seven = passive('kyo_seven', '百二十五式·七濑', '滚远点！',
  '造成 3 点打击伤害，使对手下回合 ATK -15。');
const floor = passive('kyo_floor', '外式·砌穿', '躺下也没用！',
  '造成 4 点打击伤害。\n若对手本回合已损失 ≥5 点 Hp，则改为真实伤害。');
const poison = passive('kyo_poison', '百十五式·毒咬', '这一下可就有点疼了',
  '造成 4 点打击伤害。\n预掷骰 ≥31 时，消耗 30 点发动【四百一式·罪咏】。');
const sin = passive('kyo_sin', '四百一式·罪咏', '咬紧牙关！',
  '造成 3 点打击伤害。\n剩余点数 ≥35 时，消耗 35 点发动【四百二式·罚咏】。');
const penalty = passive('kyo_penalty', '四百二式·罚咏', '烧个干净吧！',
  '造成 5 点打击伤害。\n剩余点数 ≥25 时，消耗全部剩余点数发动【百式·鬼烧】，下回合拼点骰固定为 1。');
const oni = passive('kyo_oni', '百式·鬼烧', '太慢了！', '造成 2+1d4 点打击伤害。');
const mu = passive('kyo_mu', '最终决战奥义·无式', '你的命运，到此为止了！',
  '一场比赛只能使用一次。\n解禁后于下一次拼点获胜时发动，代替普通攻击。\n连续造成 3 次 1d3 点打击伤害，随后造成 4 点打击伤害。\n前三击每有一击使对手损失 Hp，最后一击伤害 +2。\n最后一击伤害超过对手剩余 Hp 时，改为真实伤害。');

function hit(ctx: CombatContext, self: FighterState, foe: FighterState, skill: SkillDefinition,
  amount: number, isTrueDamage = false, followUp = false) {
  // 主动技与受击表起手已由引擎登记，无式四击只算一次发动。
  if (!followUp) {
    if (skill.passiveOnly && skill !== ara && skill !== poison) ctx.observeSkill(self, skill.id);
    ctx.log('skill', `草薙京发动【${skill.name}】`);
    if (++self.counters.kyoCount === 3 && !self.flags.kyoUsed && !self.flags.kyoReady) {
      self.flags.kyoReady = true;
      ctx.log('status', '【三神器·草薙之剑】本回合已发动三次打击系技能，解禁【最终决战奥义·无式】！');
    }
  }
  return ctx.dealDamage({ attackerId: self.side, defenderId: foe.side, amount, source: 'strike_skill',
    label: skill.name, skillId: skill.id, isTrueDamage, minimumDamage: 1 });
}

const ghost: Action = (ctx, self, foe) => {
  hit(ctx, self, foe, oni, 2 + ctx.rng.d(4));
};

function combo(ctx: CombatContext, self: FighterState, foe: FighterState, light: boolean) {
  const c = self.counters;
  const roll = ctx.rng.d(100);
  c.kyoDue = ctx.state.turn + 1;
  c.kyoRoll = roll <= 30 ? 101 - roll : roll;
  ctx.log('clash', `【草薙流古武术】预掷下回合拼点骰 1d100＝${roll}${roll <= 30 ? '，【格斗天才】收招，改为 ' + c.kyoRoll : ''}`);
  hit(ctx, self, foe, light ? ara : poison, light ? 2 : 4);
  if (roll <= 30) return;
  function spend(cost: number, threshold = cost, all = false) {
    if (ctx.state.finished || ctx.state.endTurnRequested || ctx.state.activeGrapple ||
        self.stunned || self.cannotActThisTurn || c.kyoRoll < threshold) return false;
    c.kyoRoll = all ? 1 : c.kyoRoll - cost;
    ctx.log('skill', `【草薙流古武术】消耗${all ? '全部' : cost}点，下回合拼点骰为 ${c.kyoRoll}`);
    return true;
  }
  if (!light) {
    if (!spend(30)) return;
    hit(ctx, self, foe, sin, 3);
    if (!spend(35)) return;
    hit(ctx, self, foe, penalty, 5);
    if (spend(c.kyoRoll, 25, true)) ghost(ctx, self, foe);
  } else if (roll <= 60) {
    if (!spend(15)) return;
    hit(ctx, self, foe, nine, 2);
    if (!spend(20, 35)) return;
    hit(ctx, self, foe, seven, 3);
    if (!ctx.state.finished) ctx.addNextTurnAtkMod(foe, -15, seven.name);
  } else {
    if (!spend(25)) return;
    const removed = Math.min(foe.armor, 3);
    foe.armor -= removed;
    if (removed) ctx.log('skill', `【八锖】移除 ${removed} 点护甲`);
    hit(ctx, self, foe, eight, 3);
    if (spend(30, 50)) hit(ctx, self, foe, floor, 4, self.turnDamageDealt >= 5);
  }
}

const kick: SkillDefinition = {
  id: 'kyo_kick', name: '七十五式·改', flavor: '给我飞起来！', category: 'strike', ct: 4, priority: 6,
  description: '对手进行 1d100 察觉判定，≥75 则释放失败。\n释放成功时，造成 2+1d3 点打击伤害。\n成功后若自身本回合拼点获胜，对手本次受击表的回避、小伤害与中伤害均视为大伤害。',
  execute(ctx, self, foe) {
    if (ctx.checkSkillPerception(self, foe, kick, 75, '>=')) return;
    self.flags.kyoLift = true;
    hit(ctx, self, foe, kick, 2 + ctx.rng.d(3));
  },
};

function draw(ctx: CombatContext, fighter: FighterState) {
  if (fighter.nextClashRoll !== undefined) {
    const roll = fighter.nextClashRoll;
    fighter.nextClashRoll = undefined;
    return roll;
  }
  const dice = fighter.turnClashDice;
  const count = dice?.count ?? fighter.def.combatDieCount ?? 1;
  const values = Array.from({ length: count }, () => ctx.rng.d(dice?.sides ?? fighter.def.combatDieSides ?? 100));
  return dice?.highest ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
}

const flame: SkillDefinition = {
  id: 'kyo_flame', name: '里百八式·大蛇薙', flavor: '看好了……这就是草薙之拳！', category: 'strike', ct: 6, priority: 9,
  description: '本回合跳过通常拼点，双方各掷一次拼点骰，仅比较骰面，已有预掷骰时使用剩余点数。\n自身胜出时，造成 8+1d6 点打击伤害。\n平局时，造成 10 点真实伤害。\n自身落败时，造成 1d6 点打击伤害，随后对手立即反击。',
  execute(ctx, self, foe) {
    self.flags.skipClashThisTurn = true;
    const a = draw(ctx, self);
    const b = draw(ctx, foe);
    ctx.log('clash', `【大蛇薙】草薙京 ${a} 对 ${foe.def.name} ${b}，跳过通常拼点`);
    hit(ctx, self, foe, flame, a === b ? 10 : (a > b ? 8 : 0) + ctx.rng.d(6), a === b);
    if (a < b && !ctx.state.finished) ctx.resolveStrikeAttack(foe, self, { isCounter: true });
  },
};

const unleash: Action = (ctx, self, foe) => {
  self.flags.kyoReady = false;
  self.flags.kyoUsed = true;
  let amount = 4;
  for (let i = 0; i < 3; i++) {
    if (hit(ctx, self, foe, mu, ctx.rng.d(3), false, i > 0) > 0) amount += 2;
    if (ctx.state.finished || ctx.state.activeGrapple || ctx.state.endTurnRequested) return;
  }
  hit(ctx, self, foe, mu, amount, amount > foe.hp, true);
};

export const kyoFighter: FighterDefinition = {
  id: 'kyo', name: '草薙京', title: '太阳之炎', style: 'strike',
  baseAtk: 285, maxHp: 30, basePerception: 20, baseGrapple: 0,
  passives: [
    { name: '草薙流古武术', flavor: '我家的拳法，可没教过我怎么手下留情啊',
      description: '自身拼点获胜时，小伤害与中伤害视为发动【百十四式·荒咬】，大伤害与特大伤害视为发动【百十五式·毒咬】。\n发动任一起手技时，提前掷出下回合拼点骰，按出目发动派生技能。\n每次派生扣除相应点数，剩余点数作为下回合拼点骰结果。\n下回合未使用则作废。' },
    { name: '格斗天才', flavor: '这种程度的东西，看一眼就会了吧？',
      description: '预掷骰 ≤30 时，放弃所有派生，骰点改为 101 减去原出目。\n首次通过连段解禁【最终决战奥义·无式】时，若连段结束后剩余点数 ≤50，则改为 101 减去剩余点数（最高 100）。\n使用预掷骰拼点时，若以 ≤10 点的差值落败，则发动【百式·鬼烧】代替本次受击。' },
    { name: '三神器·草薙之剑', flavor: '这火焰，是我与生俱来的东西',
      description: '自身打击系技能伤害经减伤后最低为 1 点，护甲仍可吸收。\n首次在同一回合内成功发动 3 次打击系技能后，解禁【最终决战奥义·无式】。' },
  ],
  skills: [kick, flame, mu, ara, nine, eight, seven, floor, poison, sin, penalty, oni],
  hooks: {
    onTurnStart(ctx, self) {
      self.counters.kyoCount = 0;
      self.flags.kyoLift = self.flags.kyoAttack = self.flags.kyoCounter = false;
      if (self.counters.kyoDue === ctx.state.turn) self.nextClashRoll = self.counters.kyoRoll;
    },
    onTurnEnd(ctx, self) {
      if (self.counters.kyoDue === ctx.state.turn) {
        self.nextClashRoll = undefined;
        self.counters.kyoDue = 0;
      }
      self.flags.kyoAttack = false;
    },
    onClashResolved(ctx, self, _foe, info) {
      self.flags.kyoCounter = self.counters.kyoDue === ctx.state.turn &&
        info.normalRolls?.self === self.counters.kyoRoll && !info.won && !info.viaPredict &&
        info.oppTotal - info.selfTotal <= 10;
    },
    onClashOutcome(ctx, self, foe, won) {
      if (won) {
        if (self.flags.kyoReady) self.customAttackOverride = unleash;
        else self.flags.kyoAttack = true;
      } else if (self.flags.kyoCounter) {
        self.flags.kyoCounter = false;
        ghost(ctx, self, foe);
        return 'evade';
      }
    },
    onBeforeStrikeAttack(_ctx, self, _foe, options) {
      if (options.isCounter || options.isExtraAttack) self.flags.kyoAttack = false;
    },
    onModifyDamageTable(_ctx, self, _foe, slots, role) {
      if (role !== 'attacker' || !self.flags.kyoAttack) return slots;
      return slots.map(s => {
        const weak = s.kind === 'small' || s.kind === 'medium';
        if (!weak && s.kind !== 'large' && s.kind !== 'xlarge' && !(self.flags.kyoLift && s.kind === 'dodge')) return s;
        const skill = weak && !self.flags.kyoLift ? ara : poison;
        return { ...s, kind: 'custom_skill', customId: skill.id, label: '【' + skill.name + '】', modifiedBy: '草薙流古武术' };
      });
    },
    onCustomSlotTriggered(ctx, self, foe, id) {
      if (id !== ara.id && id !== poison.id) return;
      self.flags.kyoAttack = false;
      const wasReady = self.flags.kyoReady;
      combo(ctx, self, foe, id === ara.id);
      // 等鬼烧等派生全部扣点后再反转，避免改变本次连段路线。
      const remaining = self.counters.kyoRoll;
      if (!wasReady && self.flags.kyoReady && remaining <= 50) {
        self.counters.kyoRoll = Math.min(100, 101 - remaining);
        ctx.log('clash', `【格斗天才】无式解禁，下回合拼点骰由 ${remaining} 反转为 ${self.counters.kyoRoll}`);
      }
    },
  },
};
