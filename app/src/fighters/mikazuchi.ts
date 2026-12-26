import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castRaishin(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  const isFirstSkill = !self.flags.mikazuchiUsedFirstSkill;
  self.flags.mikazuchiUsedFirstSkill = true;

  const baseDmg = 6;
  const bonus = 1; // 【雷心流·杀人拳】造成的打击伤害+1
  const mult = isFirstSkill ? 2 : 1;
  const total = Math.max(0, (baseDmg + bonus) * mult);

  ctx.log(
    'skill',
    `【雷闪】发动！（基础 ${baseDmg}+1${isFirstSkill ? ' ×2(初击)' : ''} = ${total} 伤害）`,
  );
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: total,
    source: 'strike_skill',
    isTrueDamage: Boolean(self.flags.kageroActive && self.flags.inRound2),
    label: '雷闪',
  });
}

export const mikazuchiFighter: FighterDefinition = {
  id: 'mikazuchi',
  name: '御雷 零',
  title: '雷神',
  style: 'strike',
  baseAtk: 270, // 265 (+5)
  maxHp: 18,
  basePerception: 10,
  baseGrapple: 0,
  passives: [
    {
      name: '雷神',
      flavor: '不是像，而是化身雷电。',
      description: [
        '双方先发动状态技能，再进行第一轮拼点。对手将察觉值加到本轮 ATK 上。',
        '若自身胜出，立即发动【雷闪】并结束本回合。',
        '否则双方才发动其余技能，并按正常规则进行第二轮拼点。',
      ].join('\n'),
    },
    {
      name: '雷心流·杀人拳',
      flavor: '……我知道了，如果这是你所希望的话。',
      description: [
        '基础 ATK +5（已计入面板）。',
        '普通打击与【雷闪】伤害 +1。',
        '造成的大伤害视为特大伤害，中伤害改为发动【雷闪】。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'mikazuchi_dream_step',
      name: '雷心流·梦幻步法',
      flavor: '迷惑对手最为关键',
      category: 'status',
      phase: 'status',
      ct: 6,
      priority: 5,
      description: [
        '自身获得 2 点护甲与本回合 +15 额外 ATK。',
        '本回合自身造成的打击技能伤害 -1。',
        '第一轮突袭胜出时，改为连续发动 3 次【雷闪】。',
        '三次打完后使对手眩晕，追加 3 点打击伤害，结束本回合。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.armor += 2;
        ctx.addTurnBonusAtk(self, 15, '雷心流·梦幻步法');
        self.flags.dreamStepThisTurn = true;
        ctx.log('skill', `【雷心流·梦幻步法】护甲 +2，本回合额外 ATK +15，进入三连雷闪状态！`);
      },
    },
    {
      id: 'mikazuchi_kagero',
      name: '雷心流·阳炎',
      flavor: '把力打进里面',
      category: 'status',
      phase: 'status',
      ct: 8,
      oncePerMatch: true,
      priority: 6,
      description: [
        '一场比赛只能使用一次。',
        '从本回合起至战斗结束，自身在第二轮中造成的普通打击伤害与【雷闪】伤害均视为真实伤害。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.flags.kageroActive = true;
        ctx.log('skill', `【雷心流·阳炎】激活！此后第二轮打击伤害全数视为真实伤害！`);
      },
    },
    {
      id: 'mikazuchi_raishin',
      name: '雷闪',
      flavor: '一脉单传的雷心流赖以生存的秘技',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·突袭/中伤害',
      description: [
        '造成 6 点打击技能伤害。',
        '本场首次发动时伤害 ×2。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    // 双方 status 阶段先结算。第一轮只把对手当前察觉加入其拼点，不永久提高 ATK。未取胜才进入 main 与 post_buff。
    onCustomTurnPhase: (ctx, self, opponent) => {
      // Status skills fire before Round 1
      ctx.runSkillPhaseFor(self, opponent, 'status');
      ctx.runSkillPhaseFor(opponent, self, 'status');
      if (ctx.state.finished || ctx.state.endTurnRequested || ctx.isTurnInterruptedByGrapple()) {
        self.flags.dreamStepThisTurn = false;
        self.flags.inRound2 = false;
        return true;
      }

      self.flags.inRound2 = false;
      ctx.log('info', `【雷神】第一轮雷速突袭判定开始（${opponent.def.name} 获得察觉加成）`);
      const r1 = ctx.runAtkClash(opponent);

      if (r1 && r1.winner.side === self.side) {
        if (self.flags.dreamStepThisTurn) {
          let hits = 0;
          for (let i = 0; i < 3; i++) {
            if (ctx.state.finished) break;
            hits++;
            castRaishin(ctx, self, opponent);
          }
          if (!ctx.state.finished && hits >= 3) {
            ctx.log('skill', `【梦幻步法】连续三次【雷闪】完成，结束回合并附加眩晕与 3 点伤害！`);
            ctx.applyStun(opponent, 'skill');
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: 3,
              source: 'strike_skill',
              label: '梦幻步法终结伤',
            });
          }
        } else {
          castRaishin(ctx, self, opponent);
          ctx.log('info', `【雷神】第一轮【雷闪】后直接结束本回合`);
        }
        self.flags.dreamStepThisTurn = false;
        return true;
      }

      // Round 1 failed -> enter normal Round 2 (main + post_buff skills + post-skill hooks + normal ATK clash)
      self.flags.inRound2 = true;
      ctx.log('info', `【雷神】第一轮未能压制，进入第二轮正常判定环节！`);
      ctx.runSkillPhaseFor(self, opponent, 'main');
      ctx.runSkillPhaseFor(opponent, self, 'main');
      ctx.runSkillPhaseFor(self, opponent, 'post_buff');
      ctx.runSkillPhaseFor(opponent, self, 'post_buff');

      if (!ctx.state.finished && !ctx.isTurnInterruptedByGrapple()) {
        self.def.hooks?.onPostSkillPhase?.(ctx, self, opponent);
        if (!ctx.state.finished && !ctx.isTurnInterruptedByGrapple()) {
          opponent.def.hooks?.onPostSkillPhase?.(ctx, opponent, self);
        }
      }

      if (!ctx.state.finished && !ctx.isTurnInterruptedByGrapple()) {
        const r2 = ctx.runAtkClash();
        if (r2) {
          ctx.resolveStrikeAttack(r2.winner, r2.loser);
        }
      }
      self.flags.dreamStepThisTurn = false;
      self.flags.inRound2 = false;
      return true;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((slot) => {
        if (slot.kind === 'large') {
          return { ...slot, kind: 'xlarge', label: '特大伤害（杀人拳）', modifiedBy: '雷心流·杀人拳' };
        }
        if (slot.kind === 'medium') {
          return {
            ...slot,
            kind: 'custom_skill',
            label: '雷闪',
            customId: 'mikazuchi_raishin',
            modifiedBy: '雷心流·杀人拳',
          };
        }
        return slot;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'mikazuchi_raishin') {
        castRaishin(ctx, self, opponent);
      }
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'attacker') return;
      if (modCtx.request.source === 'normal_strike') {
        modCtx.addBonus(1, '雷心流·杀人拳');
        if (self.flags.kageroActive && self.flags.inRound2) {
          modCtx.request.isTrueDamage = true;
        }
      }
      if (modCtx.request.source === 'strike_skill' && self.flags.dreamStepThisTurn) {
        modCtx.addReduction(1, '梦幻步法·连击减伤');
      }
    },
  },
};
