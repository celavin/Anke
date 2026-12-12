import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castDevilLance(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  if (ctx.areSkillsSealed(self)) {
    ctx.log('skill', `${self.def.name} 技能处于封锁中，无法刺出【魔枪】，改为造成普通特大伤害！`);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 4,
      tier: 'xlarge',
      source: 'normal_strike',
      label: '普通打击（特大伤害）',
    });
    return;
  }
  ctx.log('skill', `${self.def.name} 刺出【魔枪】！（5点真实伤害）`);
  const dealt = ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 5,
    source: 'strike_skill',
    isTrueDamage: true,
    label: '魔枪',
  });
  if (
    dealt > 0 &&
    !ctx.state.finished &&
    !opponent.flags.loseAtNextTurnStart &&
    opponent.hp > 0 &&
    opponent.hp % 2 !== 0
  ) {
    ctx.log('status', `${opponent.def.name} HP(${opponent.hp}) 为单数，触发【魔枪】流血！`);
    ctx.applyBleed(opponent, 2, self);
  }
}

export const kurokiFighter: FighterDefinition = {
  id: 'kuroki',
  hasThrowResistance: true,
  name: '黑木 玄斋',
  title: '魔枪',
  style: 'strike',
  baseAtk: 285,
  maxHp: 22,
  basePerception: 30,
  baseGrapple: 0,
  passives: [
    {
      name: '怪腕流宗师·黑木',
      flavor: '十年如一日重复的刻苦。',
      description: [
        '受到打击技能、投技技能和组技每回合伤害时，伤害 -1。',
        '除面部外，免疫肢体破坏。',
        '本场首次 HP 归零时，保留 1 点 HP。',
        '即将受到特大伤害时发动【三战】。',
        '对手施放可破解的主动技能时，若自身能行动，发动【拆招】。',
        '受到打击或投技技能伤害后发动【维持】。',
        '对手的组技结束时，若曾被该组技削减基础 ATK，也发动【维持】。',
      ].join('\n'),
    },
    {
      name: '魔枪',
      flavor: '魔枪未死，焉能言败？',
      description: [
        '攻击时，将第 1 个小伤害格视为特大伤害。',
        '中伤害 +1。',
        '大伤害使对手眩晕。',
        '所有特大伤害格改为发动【魔枪】。',
        '对手回避时，双方进行察觉对拼。对手点数较低则陷入眩晕。',
        '对手陷入眩晕时发动【正拳六连击】，技能被封锁时除外。',
        '第 10 回合开始时发动【魔枪】。',
        '挣脱组技时立即发动【魔枪】，随后本回合无法行动。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'kuroki_absolute_domain',
      name: '绝对领域',
      flavor: '我没有死角',
      category: 'status',
      passiveOnly: true,
      description: [
        '受到的中伤害视为小伤害。',
        '回避成功后，立即发动一次无法回避的打击反击。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kuroki_pre_initiative',
      name: '先之先',
      flavor: '武术的完全体',
      category: 'status',
      passiveOnly: true,
      description: [
        '对本场见过的技能，察觉 +20。',
        '对手本回合获得额外 ATK 时，自身获得等额的本回合额外 ATK。',
        '拼点前掷 1d100。若与任一方的拼点出目相差 ≤ 12，本回合拼点自动胜利。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kuroki_sanchin',
      name: '三战',
      flavor: '完美的防御姿态',
      category: 'status',
      passiveOnly: true,
      description: '自身获得 3 点护甲，并使对手下回合 ATK -5。',
      execute: () => {},
    },
    {
      id: 'kuroki_parry',
      name: '拆招',
      flavor: '看穿了！',
      category: 'status',
      passiveOnly: true,
      description: [
        '自身进行 1d100 察觉判定。',
        '判定值 > 65 时破解对手技能，> 90 时再反击一次。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kuroki_six_punches',
      name: '正拳六连击',
      flavor: '最大化损伤。',
      category: 'strike',
      passiveOnly: true,
      description: [
        '造成 6 点打击技能伤害，随后解除对手的眩晕。',
        '本场每次再发动时伤害 -1，最低 1 点。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kuroki_devil_lance',
      name: '魔枪',
      flavor: '魔枪未死，焉能言败？',
      category: 'strike',
      passiveOnly: true,
      description: [
        '造成 5 点真实伤害。命中后若对手剩余 HP 为单数，使其流血 2 回合。',
        '技能被封锁时，改为造成普通特大伤害。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kuroki_maintain',
      name: '维持',
      flavor: '高级空手道家总是能维持好自己的状态',
      category: 'status',
      passiveOnly: true,
      description: [
        '受击后获得 1 点护甲。',
        '组技结束后第 3 回合开始时，恢复该组技削减的全部基础 ATK。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToNonFaceLimbBreak = true;
      self.flags.reactiveSkillsOnly = true;
      self.flags.senseFirstSeenBonus = true;
    },
    onTurnStart: (ctx, self, opponent) => {
      if (ctx.state.turn === 10) {
        ctx.log('skill', `T10 开始，${self.def.name} 主动刺出【魔枪】！`);
        castDevilLance(ctx, self, opponent);
      }
    },
    onPostSkillPhase: (ctx, self, opponent) => {
      if (opponent.turnBonusAtk > 0) {
        ctx.addTurnBonusAtk(self, opponent.turnBonusAtk, '先之先·复制对手');
        ctx.log('skill', `【先之先】看穿动向，${self.def.name} 复制获得 +${opponent.turnBonusAtk} 额外 ATK！`);
      }
    },
    onPredictClash: (ctx, self, _opp, rollA, rollB) => {
      ctx.observeSkill(self, 'kuroki_pre_initiative');
      const pred = ctx.rng.d(100);
      const diff = Math.min(Math.abs(pred - rollA), Math.abs(pred - rollB));
      if (diff <= 12) {
        ctx.log(
          'info',
          `【先之先】预测骰【1d100：${pred}】命中出目（${rollA} / ${rollB}，相差≤12）！`,
        );
        return { hit: true, diff };
      }
      ctx.log('info', `【先之先】预测骰【1d100：${pred}】未命中（${rollA} / ${rollB}）`);
      return { hit: false, diff };
    },
    // 【拆招】只拦截 runSkillPhase 交给防守方的主动技能。不可破解技能跳过此钩子。
    // 判定取修正后的总值。首次见招先登记，本次不加 20，后续才加。自身技能封锁不阻止拆招。
    onBeforeSkillCast: (ctx, caster, self, skill) => {
      if (self.stunned || self.cannotActThisTurn) return true;
      ctx.observeSkill(self, 'kuroki_parry');
      const alreadySeen = self.seenSkillIds.includes(skill.id);
      if (!alreadySeen) {
        self.seenSkillIds.push(skill.id);
      }
      const seenBonus = alreadySeen ? 20 : 0;
      const check = ctx.rollPerceptionFor(self, 'anti_skill', seenBonus, '先之先·已见技能');
      if (check.total > 65) {
        ctx.log(
          'skill',
          `${self.def.name}【拆招】判定【${check.formula.plainText} > 65】，成功破解【${skill.name}】！`,
          {
            segments: [
              { type: 'text', text: `${self.def.name}【拆招】判定【` },
              { type: 'formula', formula: check.formula },
              { type: 'text', text: ` > 65】，成功破解【${skill.name}】！` },
            ],
          },
        );
        if (check.total > 90 && !ctx.state.finished) {
          ctx.log('skill', `【拆招】出目 > 90，${self.def.name} 顺势反击！`);
          ctx.resolveStrikeAttack(self, caster, { isCounter: true });
        }
        return false;
      }
      ctx.log(
        'skill',
        `${self.def.name}【拆招】判定【${check.formula.plainText} ≤ 65】，未能破解【${skill.name}】`,
        {
          segments: [
            { type: 'text', text: `${self.def.name}【拆招】判定【` },
            { type: 'formula', formula: check.formula },
            { type: 'text', text: ` ≤ 65】，未能破解【${skill.name}】` },
          ],
        },
      );
      return true;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'defender') {
        return slots.map((s) => {
          if (s.kind === 'medium') {
            return { ...s, kind: 'small', label: '小伤害（绝对领域）', modifiedBy: '绝对领域' };
          }
          if (s.kind === 'xlarge') {
            return { ...s, label: '特大伤害-【三战】', modifiedBy: '三战' };
          }
          return s;
        });
      }

      const updated = slots.map((s) => ({ ...s }));
      // ① 【魔枪】先将一个造成的小伤害视为特大伤害
      const smallIdx = updated.findIndex((s) => s.kind === 'small');
      if (smallIdx >= 0) {
        updated[smallIdx] = {
          ...updated[smallIdx],
          kind: 'xlarge',
          label: '特大伤害（魔枪）',
          modifiedBy: '魔枪',
        };
      }
      // ② 【魔枪】所有特大伤害转为使用技能【魔枪】（2, 8, 9 号位）
      for (let i = 0; i < updated.length; i++) {
        if (updated[i].kind === 'xlarge') {
          updated[i] = {
            ...updated[i],
            kind: 'custom_skill',
            label: '技能【魔枪】',
            customId: 'kuroki_devil_lance',
            modifiedBy: '魔枪',
          };
        }
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'kuroki_devil_lance') {
        castDevilLance(ctx, self, opponent);
      }
    },
    onBeforeDodgeResolve: (ctx, self, defender) => {
      const kCheck = ctx.rollPerceptionFor(self, 'normal');
      const dCheck = ctx.rollPerceptionFor(defender, 'anti_status');
      ctx.log(
        'info',
        `【魔枪】闪避察觉对拼：${defender.def.name}【${dCheck.formula.plainText}】VS ${self.def.name}【${kCheck.formula.plainText}】`,
        {
          segments: [
            { type: 'text', text: `【魔枪】闪避察觉对拼：${defender.def.name}【` },
            { type: 'formula', formula: dCheck.formula },
            { type: 'text', text: `】VS ${self.def.name}【` },
            { type: 'formula', formula: kCheck.formula },
            { type: 'text', text: '】' },
          ],
        },
      );
      if (dCheck.total < kCheck.total) {
        ctx.applyStun(defender, 'strike');
      }
    },
    onDodge: (ctx, self, attacker, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        ctx.observeSkill(self, 'kuroki_absolute_domain');
        ctx.log('skill', `【绝对领域】闪避反击！${self.def.name} 对 ${attacker.def.name} 发动无法回避的一击！`);
        ctx.resolveStrikeAttack(self, attacker, { isCounter: true, unavoidable: true });
      }
    },
    // 【三战】检查来袭伤害档位，在护甲吸收前加甲，本击即可用。技能封锁不阻止三战。
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'defender') {
        if (
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill' ||
          modCtx.request.source === 'grapple_tick'
        ) {
          modCtx.addReduction(1, '怪腕流宗师·减技能伤');
        }
        if (modCtx.request.tier === 'xlarge') {
          self.armor += 3;
          ctx.addNextTurnAtkMod(opponent, -5, '三战');
          ctx.observeSkill(self, 'kuroki_sanchin');
          ctx.log('skill', `【三战】触发！${self.def.name} 获得 3 点护甲，${opponent.def.name} 下回合 ATK -5！`);
        }
      }
      if (role === 'attacker' && modCtx.request.tier === 'medium') {
        modCtx.addBonus(1, '魔枪·中伤加伤');
      }
    },
    // 【维持】打击或投技技能实际扣血与护甲吸收之和须大于 0。完全吸收算受击，完全减免或取消不算。
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role, absorbed) => {
      if (
        role === 'defender' &&
        finalDamage + absorbed > 0 &&
        (request.source === 'strike_skill' || request.source === 'throw_skill')
      ) {
        self.armor += 1;
        ctx.observeSkill(self, 'kuroki_maintain');
        ctx.log('skill', `【维持】触发！${self.def.name} 获得 1 点护甲（当前 ${self.armor}）`);
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'large') {
        ctx.applyStun(opponent, 'strike');
      }
    },
    // 【正拳六连击】由成功施加眩晕的事件触发，不轮询状态。封锁时跳过连击，也不解除对手眩晕。
    onOpponentStunned: (ctx, self, opponent) => {
      if (ctx.state.finished) return;
      if (ctx.areSkillsSealed(self)) {
        ctx.log('skill', `${self.def.name} 技能封锁中，无法发动【正拳六连击】`);
        return;
      }
      const prevHits = opponent.counters.kurokiSixPunchHits ?? 0;
      const dmg = Math.max(1, 6 - prevHits);
      opponent.counters.kurokiSixPunchHits = prevHits + 1;
      ctx.log('skill', `【正拳六连击】追击眩晕中的 ${opponent.def.name}（${dmg} 伤）并解除其眩晕！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: dmg,
        source: 'strike_skill',
        label: '正拳六连击',
      });
      opponent.stunned = false;
    },
    onGrappleEscaped: (ctx, self, controller) => {
      ctx.log('skill', `${self.def.name} 挣脱组技瞬间反刺【魔枪】，随后本回合无法行动！`);
      castDevilLance(ctx, self, controller);
      self.cannotActThisTurn = true;
    },
    // 【维持】只返还本次组技累计削减的 ATK。结束回合为 T，恢复在 T+3 回合初，和受击加甲独立。
    onGrappleEnded: (ctx, self, _controller, atkLost) => {
      if (atkLost > 0) {
        self.scheduledEffects.push({
          triggerTurn: ctx.state.turn + 3,
          label: `【维持】恢复 ${self.def.name} 被组技削减的 ${atkLost} 点 ATK`,
          apply: () => {
            self.baseAtk += atkLost;
          },
        });
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.kurokiSurvived) return false;
      self.flags.kurokiSurvived = true;
      self.hp = 1;
      ctx.log('status', `【怪腕流宗师·黑木】生效！${self.def.name} 首次归零时强行将 HP 维持在 1 点！`);
      return true;
    },
  },
};
