import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types';

type Action = SkillDefinition['execute'];
const crosses = (a: number, b: number, target: number) =>
  Math.min(a, b) < target && target < Math.max(a, b);

function remember(self: FighterState, roll: number) {
  const c = self.counters;
  // 草薙京的连段可把预掷骰扣至 0，方向转换后 0 也是有效残影。
  if (c.moon > 0 && c.shadow !== undefined) c.secondShadow = c.shadow;
  else delete c.secondShadow;
  c.shadow = roll;
}

function clearShadows(self: FighterState) {
  delete self.counters.shadow;
  delete self.counters.secondShadow;
}

function hit(ctx: CombatContext, self: FighterState, opp: FighterState, skillId: string,
  label: string, amount: number, isTrueDamage = false) {
  return ctx.dealDamage({ attackerId: self.side, defenderId: opp.side,
    source: 'strike_skill', skillId, label, amount, isTrueDamage });
}

const hunt: Action = (ctx, self, opp) => {
  hit(ctx, self, opp, 'chris_hunt', '猎杀的空气', self.counters.targetRoll >= 80 ? 6 : 3);
};

const shoot: Action = (ctx, self, opp) => {
  let hits = 0;
  for (let i = 1; i <= 3 && !ctx.state.finished; i++) {
    if (self.stunned || ctx.isTurnInterruptedByGrapple()) return;
    const armor = opp.armor;
    const loss = hit(ctx, self, opp, 'chris_shoot', '射杀的舞蹈（第' + i + '段）', 1);
    if (loss > 0 || opp.armor < armor) hits++;
  }
  if (hits === 3) {
    self.flags.chrisUnavoidable = true;
    ctx.log('status', '【射杀的舞蹈】三段全中，克里斯下一次普通打击无法回避。');
  }
};

const reverse: Action = (ctx, self) => {
  const c = self.counters;
  [c.lastMine, c.lastOther] = [c.lastOther, c.lastMine];
  c.shadow = c.lastMine;
  self.flags.reverseNext = true;
  ctx.log('status', '【方向转换】残影移至 ' + c.shadow + '，下回合双方交换基础 ATK 拼点。');
};

function followUp(ctx: CombatContext, self: FighterState, opp: FighterState, count: number) {
  const canContinue = () => !ctx.state.finished && !ctx.isTurnInterruptedByGrapple() && !self.stunned;
  if (count === 2 && canContinue()) hunt(ctx, self, opp);
  if (self.counters.twist > 0 && canContinue()) {
    hit(ctx, self, opp, 'chris_twist', '扭曲的舞步', 3, true);
  }
  if (opp.hp <= 8 && canContinue()) shoot(ctx, self, opp);
}

export const chrisFighter: FighterDefinition = {
  id: 'chris', name: '克里斯', title: '微笑的死神', style: 'strike',
  baseAtk: 250, maxHp: 17, basePerception: 30, baseGrapple: 0,
  passives: [
    {
      name: '速度令人眼花缭乱', flavor: '你在看哪里呀？',
      description: `开场时，克里斯掷出 1d100，将骰点记为初始【残影】。
双方普通拼点分出胜负时，若对手的原始骰点严格介于【残影】与克里斯本次原始骰点之间，发动【穿梭】。与任一端相等均不发动。
判定后，用克里斯本次原始骰点替换【残影】。若没有【残影】，本次只记录，不发动【穿梭】。
平局重掷只看最终分出胜负的一轮。未掷骰直接取得攻击权、组技对拼、技能内对拼和【雷神】首轮突袭均不记录。
克里斯陷入眩晕或受到组技压制时，失去全部【残影】。`,
    },
    {
      name: '穿梭', flavor: '晚了一步呢。',
      description: `克里斯拼点胜利时，连续进行两次普通打击，分别掷受击表。第一击后若陷入眩晕或进入组技，停止追击。
克里斯拼点失败时，取消对手本次普通打击，改为对其发动【猎杀的空气】。本次仍记为拼点失败。
每次发动【穿梭】后，克里斯下回合的普通拼点骰改为 1d120。下回合未拼点也会失效。`,
    },
    {
      name: '天真无邪', flavor: '再来一次好不好？',
      description: `克里斯连续两个回合普通拼点均胜利或均失败时，在第二次判定【穿梭】并记录【残影】后发动【方向转换】。
发动后重新计数。没有分出普通拼点胜负的回合会中断连胜或连败。`,
    },
    {
      name: '残酷的本性', flavor: '咦？已经坏掉了吗？',
      description: `【穿梭】及其余追加伤害结算完毕后，若对手剩余 Hp ≤8，克里斯追加发动一次【射杀的舞蹈】。
克里斯陷入眩晕或进入组技时，停止本次【穿梭】的后续追击。
对手剩余 Hp ≤4 时，克里斯对其造成的小伤害视为特大伤害。固定点数的技能伤害不受影响。`,
    },
  ],
  skills: [
    {
      id: 'chris_slide', name: '滑触', flavor: '这边哦。', category: 'strike', ct: 2,
      description: `对手进行 1d100 察觉判定，≥65 则释放失败，不造成伤害，也不改变【残影】。
造成 2 点打击伤害。
比较 1 和 100 与对手上次普通拼点记录的距离，取较远的一端作为新的【残影】。
若尚无对手的拼点记录，掷出 1d2，掷出 1 取 1，掷出 2 取 100。`,
      execute(ctx, self, opp) {
        if (ctx.checkSkillPerception(self, opp, { id: 'chris_slide', name: '滑触', category: 'strike' }, 65, '>=')) return;
        hit(ctx, self, opp, 'chris_slide', '滑触', 2);
        if (ctx.state.finished || self.stunned || ctx.isTurnInterruptedByGrapple()) return;
        const last = self.counters.lastOther;
        remember(self, (last !== undefined ? last > 50 : ctx.rng.d(2) === 1) ? 1 : 100);
        ctx.log('status', '【滑触】残影移至 ' + self.counters.shadow);
      },
    },
    {
      id: 'chris_moon', name: '月亮的空气', flavor: '抓得到我吗？', category: 'status', phase: 'status', ct: 4,
      description: `从发动回合起持续 2 回合。每次记录新【残影】时，额外保留上一道【残影】，最多同时拥有两道。
任一道满足条件即可发动【穿梭】。若两道均满足条件，在本次普通打击或反击结束后额外发动一次【猎杀的空气】。
持续时间结束时只保留最新一道【残影】。`,
      execute(_, self) { self.counters.moon = 2; },
    },
    {
      id: 'chris_combo', name: '连续滑触', flavor: '一、二、三……', category: 'strike', ct: 5,
      description: `拥有【残影】时才能发动。对手进行 1d100 察觉判定，≥75 则释放失败，保留原有【残影】。
克里斯依次掷出 3 次 1d100，对手掷出 1 次 1d100，作为三段攻击共用的目标骰点。
以最新一道【残影】为起点，按顺序连到第一、第二、第三个骰点。
每段若目标骰点严格介于该段两端之间，造成 4 点打击伤害，否则该段落空。三段分别结算，不发动【穿梭】。
三段均命中时使对手陷入眩晕。护甲吸收算命中，回避或完全减免不算。
无论命中几段，都将第三个骰点记为新的【残影】。若克里斯中途陷入眩晕或受到组技压制，停止攻击并失去【残影】。`,
      canUse: (_, self) => self.counters.shadow !== undefined,
      execute(ctx, self, opp) {
        if (ctx.checkSkillPerception(self, opp, { id: 'chris_combo', name: '连续滑触', category: 'strike' }, 75, '>=')) return;
        const path = [self.counters.shadow, ctx.rng.d(100), ctx.rng.d(100), ctx.rng.d(100)];
        const target = ctx.rng.d(100);
        ctx.log('skill', '【连续滑触】' + path.join(' → ') + '，目标骰点 ' + target);
        let hits = 0;
        for (let i = 1; i <= 3; i++) {
          if (!crosses(path[i - 1], path[i], target)) continue;
          const armor = opp.armor;
          const loss = hit(ctx, self, opp, 'chris_combo', '连续滑触（第' + i + '段）', 4);
          if (loss > 0 || opp.armor < armor) hits++;
          if (ctx.state.finished || self.stunned || ctx.isTurnInterruptedByGrapple()) return;
        }
        remember(self, path[3]);
        if (hits === 3) ctx.applyStun(opp, 'skill');
      },
    },
    {
      id: 'chris_twist', name: '扭曲的舞步', flavor: '啊哈哈哈哈！', category: 'strike', ct: 7, oncePerMatch: true,
      description: `对手进行 1d100 察觉判定，≥85 则释放失败，本场无法再次发动。
造成 5 点打击伤害。
从发动回合起持续 3 回合。记录对手在此期间第一次分出胜负的普通拼点原始骰点，之后每回合普通拼点沿用该骰点，双方 ATK 和拼点修正照常计算。
每次发动【穿梭】后，额外造成 3 点真实伤害。
若克里斯拼点失败且未发动【穿梭】，对手本次普通打击造成的伤害翻倍。`,
      execute(ctx, self, opp) {
        if (ctx.checkSkillPerception(self, opp, { id: 'chris_twist', name: '扭曲的舞步', category: 'strike' }, 85, '>=')) return;
        self.counters.twist = 3;
        delete self.counters.lockedOpponentRoll;
        hit(ctx, self, opp, 'chris_twist', '扭曲的舞步', 5);
      },
    },
    {
      id: 'chris_reverse', name: '方向转换', flavor: '抱歉，借过一下。', category: 'status', passiveOnly: true,
      description: `交换克里斯记下的双方上一次普通拼点原始骰点，以交换后的自身骰点替换最新一道【残影】。不改变已结算的胜负。
仅在下回合普通拼点时，双方各自使用对方的基础 ATK，其他加减值仍归原主。下回合没有拼点也会失效。`,
      execute: reverse,
    },
    {
      id: 'chris_hunt', name: '猎杀的空气', flavor: '太慢啦！', category: 'strike', passiveOnly: true,
      description: '造成 3 点打击伤害。若对手本次普通拼点的原始骰点 ≥80，改为造成 6 点打击伤害。',
      execute: hunt,
    },
    {
      id: 'chris_shoot', name: '射杀的舞蹈', flavor: '痛吗？', category: 'strike', passiveOnly: true,
      description: `连续造成 3 次 1 点打击伤害。护甲吸收算命中，回避或完全减免不算。
若三段均命中，克里斯下一次对其造成的普通打击无法回避，受击表的回避格改为小伤害。此效果不叠加。`,
      execute: shoot,
    },
  ],
  hooks: {
    onBattleStart(ctx, self) {
      remember(self, ctx.rng.d(100));
      ctx.log('status', '克里斯初始【残影】为 ' + self.counters.shadow);
    },
    onStunApplied(_, self) { clearShadows(self); return true; },
    onBeforeGrappleStart(_, self) { clearShadows(self); return null; },
    onTurnStart(_, self) {
      self.flags.swapClashBase = !!self.flags.reverseNext;
      self.flags.reverseNext = false;
      if (self.flags.speedNext) self.turnClashDice = { count: 1, sides: 120 };
      self.flags.speedNext = false;
    },
    onClashResolved(ctx, self, opp, info) {
      if (!info.normalRolls) return;
      const { self: mine, opponent: target } = info.normalRolls;
      const c = self.counters;
      if (c.twist > 0) c.lockedOpponentRoll ??= target;
      const shadows = [c.shadow, c.secondShadow].filter(Number.isFinite);
      const count = shadows.filter(s => crosses(s, mine, target)).length;
      ctx.log('clash', '【残影】' + (shadows.join('、') || '无') + ' → ' + mine + '，对手 ' + target +
        (count ? '，发动【穿梭】！' : '，未穿过对手。'));
      c.targetRoll = c.lastOther = target;
      c.lastMine = mine;
      remember(self, mine);
      const result = info.won ? 1 : -1;
      if (c.previousTurn === ctx.state.turn - 1 && c.previousResult === result) {
        reverse(ctx, self, opp);
        c.previousResult = 0;
      } else c.previousResult = result;
      c.previousTurn = ctx.state.turn;
      // 胜方拼点钩子（如武藏的斩击幻象）可能已在本次结算中使克里斯眩晕。
      if (self.stunned || ctx.isTurnInterruptedByGrapple()) clearShadows(self);

      if (!count) {
        if (!info.won && c.twist > 0) self.flags.twistPenalty = true;
        return;
      }
      self.flags.speedNext = true;
      // 胜负和统计照常保留，只替换胜方随后要执行的那一次普通打击。
      const winner = info.won ? self : opp;
      winner.customAttackOverride = () => {
        if (info.won) {
          ctx.resolveStrikeAttack(self, opp);
          if (!ctx.state.finished && !ctx.isTurnInterruptedByGrapple() && !self.stunned) {
            ctx.resolveStrikeAttack(self, opp, { isExtraAttack: true });
          }
        } else hunt(ctx, self, opp);
        followUp(ctx, self, opp, count);
      };
    },
    onBeforeStrikeAttack(_, self, _opp, options) {
      if (self.flags.chrisUnavoidable) {
        options.unavoidable = true;
        self.flags.chrisUnavoidable = false;
      }
    },
    onBeforeDamageApply(_, self, opp, mod, role) {
      if (role === 'attacker' && opp.hp <= 4 && mod.request.tier === 'small') {
        mod.request.tier = 'xlarge';
        mod.request.amount *= 4;
        mod.request.label = mod.request.label.replace('小伤害', '特大伤害·残酷的本性');
      }
      if (role === 'defender' && self.flags.twistPenalty && mod.request.source === 'normal_strike') {
        mod.addMultiplier(2, '扭曲的舞步');
        self.flags.twistPenalty = false;
      }
    },
    onTurnEnd(_, self) {
      const c = self.counters;
      if (c.moon > 0 && --c.moon === 0) delete c.secondShadow;
      if (c.twist > 0 && --c.twist === 0) delete c.lockedOpponentRoll;
      self.flags.twistPenalty = self.flags.swapClashBase = false;
    },
  },
};
