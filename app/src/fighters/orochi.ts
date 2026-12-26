import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

type Action = SkillDefinition['execute'];
const ascending = (a: number, b: number) => a - b;

function reveal(ctx: CombatContext, self: FighterState) {
  const remaining = Array.from({ length: 8 }, () => ctx.rng.d(100)).sort(ascending);
  self.publicDice = { remaining, heaven: [], earth: [] };
  ctx.log('status', '【八杰集】公开骰点：' + remaining.join('、'));
}

function strike(ctx: CombatContext, self: FighterState, opp: FighterState,
  skillId: string, label: string, amount: number) {
  ctx.dealDamage({ attackerId: self.side, defenderId: opp.side, skillId, label, amount,
    source: 'strike_skill', uncounterable: skillId === 'orochi_reflect' });
}

const fire: Action = (ctx, self, opp) => {
  const cooling = opp.def.skills.filter(s => !s.passiveOnly && opp.skillCooldowns[s.id] > 0);
  const skill = cooling.length ? cooling[ctx.rng.d(cooling.length) - 1] : undefined;
  strike(ctx, self, opp, 'orochi_fire', '火阑降', skill ? 2 : 4);
  if (skill && !ctx.state.finished) {
    opp.skillCooldowns[skill.id]++;
    ctx.log('skill', '【火阑降】使【' + skill.name + '】的冷却延长 1 回合。');
  }
};

const purge: Action = (ctx, self, opp) => {
  if (opp.armor > 0) {
    ctx.log('skill', '【秡】清除 ' + opp.armor + ' 点护甲。');
    opp.armor = 0;
  }
  strike(ctx, self, opp, 'orochi_purge', '秡', 4);
};

const soul: Action = (ctx, self, opp) => {
  const before = opp.hp;
  const loss = ctx.dealDamage({
    attackerId: self.side, defenderId: opp.side, source: 'throw_skill',
    amount: Math.max(3, Math.min(10, Math.ceil(before / 3))), isTrueDamage: true,
    label: '混', skillId: 'orochi_soul',
  });
  // 过量击杀、转为 ATK 承伤均不提供额外治疗。
  const drained = Math.min(Math.max(0, before), loss);
  if (drained <= 0 || self.hp <= 0) return;
  const excess = drained - ctx.heal(self, drained, '混');
  if (excess > 0) {
    self.armor += excess;
    ctx.log('status', '【混】溢出治疗转为 ' + excess + ' 点护甲。');
  }
};

const sunlight: Action = (ctx, self, opp) => {
  const sky = self.publicDice!.heaven.splice(0).sort(ascending);
  const defense = ctx.rng.d(100);
  ctx.state.endTurnRequested = true;
  ctx.log('skill', '【阳光普照】天：' + (sky.join('、') || '空') + '，对手共用抵御骰 1d100 = ' + defense);
  const beam = (amount: number, label: string) => ctx.dealDamage({
    attackerId: self.side, defenderId: opp.side, source: 'other', skillId: 'orochi_sun',
    label: '阳光普照·' + label, amount, isTrueDamage: true,
    unavoidable: true, uncounterable: true, suppressReactions: true,
  });
  for (const die of sky) {
    if (ctx.state.finished) return;
    if (defense > die) ctx.log('skill', '【阳光普照】' + defense + ' > ' + die + '，抵御成功。');
    else beam(defense === die ? 1 : 3, '天 ' + die);
  }
  if (!ctx.state.finished) beam(3, '终照');
};

const rebirth: Action = (ctx, self, opp) => {
  if (ctx.state.finished) return;
  const n = self.counters.cycles = (self.counters.cycles ?? 0) + 1;
  if (n === 3) {
    ctx.forceWin(opp.side, '第三次【万物轮回】，大蛇肉体崩溃');
    return;
  }
  ctx.log('skill', '【万物轮回】第 ' + n + ' 次降临，立即发动【阳光普照】。');
  sunlight(ctx, self, opp);
  if (ctx.state.finished) return;
  self.baseAtk += 15;
  self.maxHp = Math.max(1, self.maxHp - 10);
  self.hp = Math.min(self.maxHp, self.hp);
  ctx.log('status', '大蛇基础 ATK 提升至 ' + self.baseAtk + '，最大 Hp 降至 ' + self.maxHp);
  reveal(ctx, self);
};

export const orochiFighter: FighterDefinition = {
  id: 'orochi', name: '大蛇', title: '地球意志', style: 'strike',
  baseAtk: 260, maxHp: 30, basePerception: 40, baseGrapple: 0,
  passives: [
    {
      name: '地球意志', flavor: '吾乃大蛇，是地球之意志。',
      description: `战斗开始时，自身一次性掷出 8 次 1d100，将结果全部公开，称为【八杰集】。
自身普通拼点时不再掷骰，改为在【八杰集】中选取一个骰点使用。
对手掷骰后，按双方当前 ATK 比较。若存在能够使自身拼点胜利的骰点，则自动选取其中最小的一个。
若不存在能够使自身拼点胜利的骰点，则选取剩余骰点中最小的一个。
选定后，双方的预判、重掷和拼点修正照常生效。平局重新判定，不消耗骰点。
普通拼点分出胜负后，从【八杰集】移除本次使用的一个骰点。
自身拼点胜利时，将该骰点归入【天】。
自身拼点失败时，将该骰点归入【地】。
直接取得攻击权、技能内对拼、【雷神】首轮突袭与组技对拼不消耗【八杰集】。
双方均为大蛇时，双方同时取各自最小的骰点。
【八杰集】耗尽后，结算完本次交锋，发动【万物轮回】。`,
    },
    {
      name: '不完全的降临', flavor: '这具肉体，尚不足以承载吾之意志。',
      description: `自身受到的单次伤害最高为 5 点，包括真实伤害。
【地】中每存在一个骰点，单次伤害上限 +1。
【地】中存在 4 个及以上骰点时，失去伤害上限保护。
自身免疫流血与眩晕。
自身即将受到肢体破坏时，改为随机将【八杰集】中的一个骰点移入【地】。
若【八杰集】中已无骰点，则正常受到肢体破坏。`,
    },
    {
      name: '神罚', flavor: '汝等所引以为傲的力量，亦为自然的一部分。',
      description: `对手单次获得 ≥20 点本回合额外 ATK 时，发动【解除】。下回合生效的增益在生效时判定。
对手对自身造成单次 ≥4 点打击或投技技能伤害后，发动【显齐】。护甲吸收的部分也计入伤害。
上述效果每回合各限一次。`,
    },
    {
      name: '归于虚无', flavor: '人类，已经没有存在的必要了。',
      description: `自身普通打击受击表中的小伤害改为发动【火阑降】。
自身普通打击受击表中的中伤害改为发动【秡】。
对手触发濒死保命效果后，立即对其发动【混】。此效果每场比赛限一次。`,
    },
  ],
  skills: [
    {
      id: 'orochi_oath', name: '誓约', flavor: '污秽之物，退下。', category: 'strike', ct: 3,
      description: `对手进行 1d100 察觉判定，≥80 则释放失败。
造成 3 点打击伤害。
将对手本回合普通拼点的原始骰点限制在 50 以内。
若对手掷出超过 50 的骰点，则将超出部分转化为自身本次拼点的额外 ATK，对手骰点降至 50。随后再从【八杰集】选骰。`,
      execute(ctx, self, opp) {
        if (ctx.checkSkillPerception(self, opp, { id: 'orochi_oath', name: '誓约', category: 'strike' }, 80, '>=')) return;
        self.counters.oathTurn = ctx.state.turn;
        strike(ctx, self, opp, 'orochi_oath', '誓约', 3);
      },
    },
    {
      id: 'orochi_soul', name: '混', flavor: '将汝之魂，交还于吾。', category: 'throw', ct: 5,
      description: `对手进行 1d100 察觉判定，≥85 则释放失败。
抽取对手当前 Hp 的三分之一，向上取整，最低 3 点，最高 10 点。
对手受到等量真实伤害，自身恢复对手实际损失的 Hp。
若自身 Hp 已满，溢出的治疗量转化为护甲。
由【归于虚无】发动时，免除对手察觉判定，不消耗技能冷却时间。`,
      execute(ctx, self, opp) {
        if (!ctx.checkSkillPerception(self, opp, { id: 'orochi_soul', name: '混', category: 'throw' }, 85, '>=')) soul(ctx, self, opp);
      },
    },
    {
      id: 'orochi_sun', name: '阳光普照', flavor: '一切，归于无。', category: 'special',
      phase: 'status', ct: 6, unblockable: true,
      description: `无法被回避/封锁/破解。
在状态阶段发动，跳过本回合剩余技能阶段与普通拼点。
将【天】中的全部骰点取出，按照从小到大的顺序依次排列。
对手仅掷出一次 1d100，不附加察觉及任何修正。用这一次的结果逐一比较【天】中的骰点。
对手骰点小于【天】中的骰点，受到 3 点真实伤害。
对手骰点等于【天】中的骰点，受到 1 点真实伤害。
对手骰点大于【天】中的骰点，抵御该次攻击。
所有比较结束后，对手额外受到 3 点真实伤害。即使【天】为空也会受到这次伤害。
本次伤害不触发双方受击后的特性与被动技能，允许触发濒死保命效果。
结算完毕后清空【天】，结束本回合。`,
      execute: sunlight,
    },
    {
      id: 'orochi_fire', name: '火阑降', category: 'strike', passiveOnly: true,
      description: `造成 2 点打击伤害。
在对手冷却中的主动技能里随机选取一个，使其冷却时间延长 1 回合。
若对手没有冷却中的主动技能，改为造成 4 点打击伤害。`,
      execute: fire,
    },
    {
      id: 'orochi_purge', name: '秡', category: 'strike', passiveOnly: true,
      description: '造成 4 点打击伤害。\n若对手拥有护甲，先清除其全部护甲，再结算伤害。',
      execute: purge,
    },
    {
      id: 'orochi_release', name: '解除', category: 'status', passiveOnly: true,
      description: `消除对手本次获得的额外 ATK 增益。
将被消除的数值加到【八杰集】中当前最小的一个骰点上，允许突破 100。
若【八杰集】已空，则只消除增益。`,
      execute: () => {},
    },
    {
      id: 'orochi_reflect', name: '显齐', category: 'strike', passiveOnly: true,
      description: '将自身刚刚受到的技能伤害以相同点数返还给对手，视为打击技能伤害。\n本次伤害无法被反击。',
      execute: () => {},
    },
    {
      id: 'orochi_cycle', name: '万物轮回', flavor: '即使吾身毁灭，吾之意志亦将永存。', category: 'status', passiveOnly: true,
      description: `立即发动一次【阳光普照】，不消耗技能冷却时间。
随后清空【天】与【地】，重新掷出 8 次 1d100，组成新的【八杰集】。
每完成一次【万物轮回】，自身基础 ATK 永久 +15，最大 Hp 永久 -10，当前 Hp 不得超过最大 Hp。
第三次发动【万物轮回】时，自身肉体直接崩溃，立即判负，不再发动【阳光普照】。`,
      execute: rebirth,
    },
  ],
  hooks: {
    onBattleStart(ctx, self) {
      self.flags.immuneToBleed = self.flags.capTrueDamage = true;
      reveal(ctx, self);
    },
    onStunApplied(ctx) {
      ctx.log('status', '【不完全的降临】大蛇免疫眩晕。');
      return false;
    },
    interceptTurnBonus(ctx, self, amount, source) {
      if (amount < 20 || self.counters.releaseTurn === ctx.state.turn) return false;
      self.counters.releaseTurn = ctx.state.turn;
      const pool = self.publicDice?.remaining;
      let change = '';
      if (pool?.length) {
        const old = pool[0];
        pool[0] += amount;
        pool.sort(ascending);
        change = '，八杰集 ' + old + ' → ' + (old + amount);
      }
      ctx.log('skill', '【解除】消除' + source + '的 ATK +' + amount + change);
      return true;
    },
    selectNormalRoll(ctx, self, raw, lead) {
      const pool = self.publicDice!.remaining;
      const bonus = self.counters.oathTurn === ctx.state.turn ? Math.max(0, raw - 50) : 0;
      const otherRoll = raw - bonus;
      if (bonus) ctx.log('clash', '【誓约】对手 ' + raw + ' → 50，大蛇额外 ATK +' + bonus);
      const roll = pool.find(d => d + lead + bonus > otherRoll) ?? pool[0];
      return { roll, otherRoll, bonus, label: '八杰集' };
    },
    onClashResolved(ctx, self, _opp, info) {
      if (!info.normalRolls) return;
      const { remaining, heaven, earth } = self.publicDice!;
      const i = remaining.indexOf(info.normalRolls.self);
      if (i < 0) return;
      const [die] = remaining.splice(i, 1);
      (info.won ? heaven : earth).push(die);
      ctx.log('clash', '【八杰集】' + die + ' 归入' + (info.won ? '【天】' : '【地】') + '，余骰：' + (remaining.join('、') || '无'));
    },
    onReplaceLimbBreak(ctx, self) {
      const { remaining, earth } = self.publicDice!;
      if (!remaining.length) return false;
      const [die] = remaining.splice(ctx.rng.d(remaining.length) - 1, 1);
      earth.push(die);
      ctx.log('limb_break', '【不完全的降临】免除肢体破坏，' + die + ' 归入【地】。');
      if (!remaining.length) ctx.state.endTurnRequested = true;
      return true;
    },
    onTurnEnd(ctx, self, opp) {
      if (!self.publicDice!.remaining.length) rebirth(ctx, self, opp);
    },
    onBeforeDamageApply(_, self, _opp, mod, role) {
      if (role !== 'defender') return;
      const n = self.publicDice!.earth.length;
      if (n < 4) mod.setCap(5 + n, '不完全的降临');
    },
    onAfterDamageApply(ctx, self, opp, loss, req, role, absorbed) {
      if (role !== 'defender' || req.uncounterable || self.counters.reflectTurn === ctx.state.turn) return;
      if (req.source !== 'strike_skill' && req.source !== 'throw_skill') return;
      if (loss + absorbed < 4 || self.hp <= 0) return;
      self.counters.reflectTurn = ctx.state.turn;
      strike(ctx, self, opp, 'orochi_reflect', '显齐', loss + absorbed);
    },
    onOpponentSaved(ctx, self, opp) {
      if (self.flags.soulUsed || self.hp <= 0) return;
      self.flags.soulUsed = true;
      ctx.log('skill', '【归于虚无】对手濒死保命，大蛇立即发动【混】。');
      soul(ctx, self, opp);
    },
    onModifyDamageTable(_, _self, _opp, slots, role) {
      if (role !== 'attacker') return slots;
      return slots.map(slot => {
        if (slot.kind !== 'small' && slot.kind !== 'medium') return slot;
        const small = slot.kind === 'small';
        return { ...slot, kind: 'custom_skill' as const, modifiedBy: '归于虚无',
          label: small ? '火阑降' : '秡', customId: small ? 'orochi_fire' : 'orochi_purge' };
      });
    },
    onCustomSlotTriggered(ctx, self, opp, id) {
      if (id === 'orochi_fire') fire(ctx, self, opp);
      if (id === 'orochi_purge') purge(ctx, self, opp);
    },
  },
};
