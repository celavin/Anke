import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function addFlawStack(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  reason: string,
): void {
  const prev = opponent.counters.kogaFlawStacks ?? 0;
  if (prev >= 4) return;
  const next = prev + 1;
  opponent.counters.kogaFlawStacks = next;
  ctx.log(
    'status',
    `【${reason}】${self.def.name} 捕捉到 ${opponent.def.name} 的破绽！叠加 1 层【破绽】（当前 ${next}/4，拼点 ATK +${next * 4}）`,
  );
}

export const kogaFighter: FighterDefinition = {
  id: 'koga',
  name: '成岛 光我',
  title: '拳眼',
  style: 'hybrid',
  baseAtk: 250,
  maxHp: 20,
  basePerception: 20,
  baseGrapple: 25,
  passives: [
    {
      name: '拳眼',
      flavor: '能捕捉到一瞬破绽的眼睛',
      description: [
        '对本场见过的对手技能，察觉 +30。',
        '受到的 1 个小伤害格视为回避。',
        '识破对手技能或回避成功时，给对手叠加 1 层【破绽】，上限 4 层。',
        '见过对手至少 2 种技能后，拼点落后时可进行 1d100 察觉判定。',
        '判定值 ≥ 60 时重掷拼点，每回合限 1 次。',
      ].join('\n'),
    },
    {
      name: '杂食求生',
      flavor: '为了变强，从不挑食',
      description:
        '自身造成中伤害时，对对手叠加 1 层【破绽】（本场上限 4 层）。\n对手身上每存在 1 层【破绽】，自身本回合拼点额外获得 +4 ATK（最高 +16）。',
    },
  ],
  skills: [
    {
      id: 'koga_crescent_kick',
      name: '三日月蹴',
      flavor: '命中肝脏的一瞬间，连呼吸都会停止',
      category: 'strike',
      ct: 3,
      priority: 7,
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '释放成功造成 2+1d3 点打击伤害，并使对手当前所有冷却中的主动技能冷却时间 +1 回合。',
        '若对手本场已吃过【三日月蹴】，额外造成 1 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'koga_crescent_kick', name: '三日月蹴', category: 'strike' },
          75,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 2 + r;
        const alreadyHit = Boolean(self.flags.kogaCrescentHitOnce);
        ctx.log('skill', `${self.def.name} 施放【三日月蹴】命中腹部！【2+1d3(${r})=${raw}】`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '三日月蹴',
        });
        if (!ctx.state.finished) {
          self.flags.kogaCrescentHitOnce = true;
          const delayed: string[] = [];
          for (const s of opponent.def.skills) {
            if (!s.passiveOnly && (opponent.skillCooldowns[s.id] ?? 0) > 0) {
              opponent.skillCooldowns[s.id] += 1;
              delayed.push(s.name);
            }
          }
          if (delayed.length > 0) {
            ctx.log(
              'status',
              `【三日月蹴】打乱呼吸节奏！${opponent.def.name} 冷却中的技能（${delayed.join('、')}）冷却时间 +1 回合！`,
            );
          }
          if (alreadyHit) {
            ctx.log('skill', `【三日月蹴】旧伤重击，额外造成 1 点真实伤害！`);
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: 1,
              source: 'other',
              isTrueDamage: true,
              label: '三日月蹴（旧伤真伤）',
            });
          }
        }
      },
    },
    {
      id: 'koga_brazilian_kick',
      name: '巴西踢',
      flavor: '扫踢……不对，是上段！',
      category: 'strike',
      ct: 4,
      priority: 6,
      description: [
        '若对手当前带有【破绽】，或上回合刚被自身识破技能/回避攻击，则本技能免除对手察觉判定。',
        '否则对手进行 1d100 察觉判定，≥75 则释放失败。',
        '释放成功时本回合获得 +15 额外 ATK，且本回合自身造成的小伤害、中伤害均视为大伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const hasFlaw = (opponent.counters.kogaFlawStacks ?? 0) > 0;
        const triggeredLastTurn =
          self.counters.kogaPerceivedOrDodgedTurn !== undefined &&
          self.counters.kogaPerceivedOrDodgedTurn === ctx.state.turn - 1;
        if (!hasFlaw && !triggeredLastTurn) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'koga_brazilian_kick', name: '巴西踢', category: 'strike' },
            75,
            '>=',
          );
          if (perceived) return;
        }
        ctx.addTurnBonusAtk(self, 15, '巴西踢');
        self.flags.kogaBrazilKickThisTurn = true;
        ctx.log(
          'skill',
          `${self.def.name}【巴西踢】变轨突袭${hasFlaw || triggeredLastTurn ? '（免察觉）' : ''}！本回合 ATK +15，小/中伤害均视为大伤害！`,
        );
      },
    },
    {
      id: 'koga_ironbreaker',
      name: '二虎流·金刚型·铁碎',
      flavor: '这一招，我也掌握了。',
      category: 'strike',
      ct: 5,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '释放成功造成 3+1d3 点打击伤害。',
        '若对手身上存在【破绽】，则消耗全部【破绽】层数，每消耗 1 层使本次伤害 +1 且本次伤害转为真实伤害。',
        '若一次性消耗 ≥3 层，对手抗异常察觉 ≤55 时陷入眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'koga_ironbreaker', name: '二虎流·金刚型·铁碎', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const consumed = opponent.counters.kogaFlawStacks ?? 0;
        if (consumed > 0) {
          opponent.counters.kogaFlawStacks = 0;
        }
        const raw = 3 + r + consumed;
        const isTrue = consumed > 0;
        ctx.log(
          'skill',
          `${self.def.name} 轰出【二虎流·金刚型·铁碎】！【3+1d3(${r})${consumed > 0 ? `+${consumed}(消耗${consumed}层破绽)` : ''}=${raw}】${isTrue ? '（破绽真伤）' : ''}`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: isTrue,
          label: '二虎流·金刚型·铁碎',
        });
        if (consumed >= 3 && dealt > 0 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 55) {
            ctx.log(
              'status',
              `【金刚型·铁碎】破绽重击震晕：${opponent.def.name} 察觉【${check.total} ≤ 55】，陷入眩晕！`,
            );
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'koga_kureishi_escape',
      name: '暮石流防寝·脱身',
      flavor: '在暮石道场被绞了无数次的成果',
      category: 'status',
      passiveOnly: true,
      triggerLabel: '被动触发·组技挣脱',
      description: [
        '陷入对手组技时，自身抗组技察觉额外 +15。',
        '成功挣脱组技后，对对手叠加 1 层【破绽】（上限 4 层）。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.senseFirstSeenBonus = true;
      self.counters.senseFirstSeenBonusAmount = 30;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.kogaBrazilKickThisTurn = false;
      self.flags.kogaRerollTriedThisTurn = false;
    },
    getEffectiveStat: (_ctx, _self, opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'atk') {
        const stacks = Math.min(4, opp.counters.kogaFlawStacks ?? 0);
        if (stacks > 0) {
          const bonus = stacks * 4;
          onTerm?.(bonus, '杂食求生·破绽');
          return currentValue + bonus;
        }
      }
      if (stat === 'perception' && reason === 'anti_grapple') {
        onTerm?.(15, '暮石流防寝·脱身');
        return currentValue + 15;
      }
      return currentValue;
    },
    onSkillPerceived: (ctx, self, caster) => {
      self.counters.kogaPerceivedOrDodgedTurn = ctx.state.turn;
      addFlawStack(ctx, self, caster, '拳眼·识破');
    },
    onDodge: (ctx, self, opp, role) => {
      if (role !== 'defender') return;
      self.counters.kogaPerceivedOrDodgedTurn = ctx.state.turn;
      addFlawStack(ctx, self, opp, '拳眼·回避');
    },
    onRerollClash: (ctx, self) => {
      if (self.seenSkillIds.length < 2 || self.flags.kogaRerollTriedThisTurn) return undefined;
      self.flags.kogaRerollTriedThisTurn = true;
      const check = ctx.rollPerceptionFor(self, 'normal');
      if (check.total >= 60) {
        const reroll = ctx.rng.d(self.def.combatDieSides ?? 100);
        ctx.log('clash', `【拳眼看穿】察觉【${check.total} ≥ 60】，${self.def.name} 重掷拼点 → 新出目 ${reroll}！`);
        return reroll;
      }
      return undefined;
    },
    onGrappleEscaped: (ctx, self, controller) => {
      ctx.observeSkill(self, 'koga_kureishi_escape');
      if (ctx.state.finished) return;
      addFlawStack(ctx, self, controller, '暮石流防寝·脱身');
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender') {
        const updated = slots.map((s) => ({ ...s }));
        const smIdx = updated.findIndex((s) => s.kind === 'small');
        if (smIdx >= 0) {
          updated[smIdx] = { ...updated[smIdx], kind: 'dodge', label: '回避（拳眼）', modifiedBy: '拳眼' };
        }
        return updated;
      }
      if (self.flags.kogaBrazilKickThisTurn) {
        return slots.map((s) =>
          s.kind === 'small' || s.kind === 'medium'
            ? { ...s, kind: 'large', label: '大伤害（巴西踢）', modifiedBy: '巴西踢' }
            : s,
        );
      }
      return slots;
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'medium') {
        addFlawStack(ctx, self, opponent, '杂食求生');
      }
    },
  },
};
