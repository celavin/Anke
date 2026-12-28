import type {
  CombatContext,
  FighterDefinition,
  FighterState,
  SkillDefinition,
} from '../engine/types';

const POSTURE_MAX = 10;
const DEFLECT_DIFF_LIMIT = 25;
const DEFLECT_SELF_CAP = 9;
const RESURRECT_MAX_COUNT = 2;
const RESURRECT_HP = 7;

const deathblowSkill: SkillDefinition = {
  id: 'sekiro_deathblow',
  name: '忍杀',
  flavor: '死。',
  category: 'strike',
  passiveOnly: true,
  unblockable: true,
  triggerLabel: '被动触发·对手躯干满',
  description: [
    '无法被回避/封锁/破解。',
    '造成 6 点真实伤害。',
    '若对手当前 Hp ≤ 10，改为造成 10 点真实伤害。',
  ].join('\n'),
  execute(ctx, self, opponent) {
    const amount = opponent.hp <= 10 ? 10 : 6;
    ctx.log('skill', `【忍杀】${self.def.name} 对架势崩溃的 ${opponent.def.name} 发动处决！`);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount,
      source: 'strike_skill',
      isTrueDamage: true,
      unavoidable: true,
      uncounterable: true,
      label: '忍杀',
      skillId: deathblowSkill.id,
    });
    // 成功发动【忍杀】后解锁第 2 次【龙胤回生】资格。
    self.flags.sekiroResurrectLocked = false;
  },
};

const deflectSkill: SkillDefinition = {
  id: 'sekiro_deflect',
  name: '弹开',
  flavor: '铿锵一声，刃锋错开。',
  category: 'status',
  passiveOnly: true,
  triggerLabel: '被动触发·拼点窄幅落败',
  description: [
    '取消对手本次受击表攻击，使对手【躯干】+3，自身【躯干】+1（不会使自身【躯干】超过 9 点）。',
    '自身下回合 ATK +10。',
  ].join('\n'),
  execute(ctx, self, opponent) {
    ctx.log('skill', `【弹开】${self.def.name} 精准格开 ${opponent.def.name} 的攻势！`);
    // 完美弹开自身躯干至多升至 9 点，不会震碎自身架势。
    adjustPosture(ctx, self, self, 1, '弹开', { capAtNine: true });
    ctx.addNextTurnAtkMod(self, 10, '弹开');
    adjustPosture(ctx, self, opponent, 3, '弹开');
  },
};

const mikiriSkill: SkillDefinition = {
  id: 'sekiro_mikiri',
  name: '识破',
  flavor: '看穿刺势，踏刃破局。',
  category: 'strike',
  passiveOnly: true,
  triggerLabel: '被动触发·识破打击主动技',
  description: [
    '无法被回避。',
    '造成 1 点打击伤害，使对手【躯干】+4，并使对手下回合 ATK -10。',
  ].join('\n'),
  execute(ctx, self, opponent) {
    ctx.log('skill', `【识破】${self.def.name} 踩破 ${opponent.def.name} 的突进招式！`);
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 1,
      source: 'strike_skill',
      unavoidable: true,
      label: '识破',
      skillId: mikiriSkill.id,
    });
    if (ctx.state.finished) return;
    ctx.addNextTurnAtkMod(opponent, -10, '识破');
    adjustPosture(ctx, self, opponent, 4, '识破');
  },
};

function flushPostureBreak(
  ctx: CombatContext,
  ownerSekiro: FighterState,
  target: FighterState,
): void {
  if (ctx.state.finished) return;
  if ((target.counters.sekiroPosture ?? 0) < POSTURE_MAX) return;
  // 若目标当前已 HP <= 0（处于 checkLethal 前的致命伤害瞬间），暂缓触发；
  // 若目标随后因锁血存活，则会在 onDamageTierResolved / 技能余段 / 回合末补发。
  if (target.hp <= 0) return;

  target.counters.sekiroPosture = 0;
  if (target.side !== ownerSekiro.side) {
    ctx.observeSkill(ownerSekiro, deathblowSkill.id, deathblowSkill.name);
    deathblowSkill.execute(ctx, ownerSekiro, target);
  } else {
    ctx.log('status', `${target.def.name}【躯干】蓄满崩溃，清空躯干并陷入眩晕！`);
    ctx.applyStun(target, 'other');
  }
}

function adjustPosture(
  ctx: CombatContext,
  ownerSekiro: FighterState,
  target: FighterState,
  delta: number,
  reason: string,
  options?: { capAtNine?: boolean },
): void {
  if (ctx.state.finished || delta === 0) return;
  const before = target.counters.sekiroPosture ?? 0;
  let after: number;
  if (delta > 0) {
    if (options?.capAtNine) {
      // 若此前已在 9 点及以上则不倒扣，仅限制本次增量不突破 9 点。
      after = before >= DEFLECT_SELF_CAP ? before : Math.min(DEFLECT_SELF_CAP, before + delta);
    } else {
      after = Math.min(POSTURE_MAX, before + delta);
    }
  } else {
    after = Math.max(0, before + delta);
  }

  target.counters.sekiroPosture = after;
  if (after !== before) {
    ctx.log('status', `【${reason}】${target.def.name}【躯干】${before} → ${after}/${POSTURE_MAX}`);
  }
  if (after >= POSTURE_MAX) {
    flushPostureBreak(ctx, ownerSekiro, target);
  }
}

function recoverPostureAtTurnEnd(
  ctx: CombatContext,
  ownerSekiro: FighterState,
  target: FighterState,
  blockedByFirecracker: boolean,
): void {
  if (ctx.state.finished) return;
  const before = target.counters.sekiroPosture ?? 0;
  if (before <= 0) return;
  if (target.bleedTurns > 0) {
    ctx.log('info', `${target.def.name} 处于流血状态，本回合结束时不恢复【躯干】`);
    return;
  }
  if (blockedByFirecracker) {
    ctx.log('info', `${target.def.name} 受【忍义手·爆竹】影响，本回合结束时不恢复【躯干】`);
    return;
  }
  const recover = target.hp > target.maxHp / 2 ? 2 : 1;
  adjustPosture(ctx, ownerSekiro, target, -recover, '架势回复');
}

function isCountableActiveDirectSkill(attacker: FighterState, skillId?: string): boolean {
  if (!skillId) return false;
  const defSkill = attacker.def.skills.find((s) => s.id === skillId);
  return Boolean(defSkill && !defSkill.passiveOnly &&
    (defSkill.category === 'strike' || defSkill.category === 'throw'));
}

export const sekiroFighter: FighterDefinition = {
  id: 'sekiro',
  name: '狼',
  title: '只狼',
  style: 'strike',
  baseAtk: 265,
  maxHp: 15,
  basePerception: 30,
  baseGrapple: 0,
  passives: [
    {
      name: '躯干与架势',
      flavor: '犹豫，就会败北。',
      description: [
        '双方各自拥有上限为 10 点的【躯干】，初始为 0。',
        '每回合结束时，未陷入流血的一方减少【躯干】：当前 Hp 高于最大 Hp 一半时减少 2 点，否则减少 1 点。',
        '任一方通过受击表造成普通打击伤害，或通过打击系、投系主动技能造成伤害时，受击方【躯干】+2（单次技能至多计 1 次）。',
        '对手的【躯干】达到 10 点时，清空其【躯干】，立即对其发动【忍杀】。',
        '自身的【躯干】达到 10 点时，清空自身【躯干】，自身陷入眩晕。',
      ].join('\n'),
    },
    {
      name: '苇名流·弹开',
      flavor: '以刃迎刃，寸隙决生。',
      description: [
        '掷骰拼点落败且双方点数差值 ≤ 25 时，发动【弹开】。',
        '掷骰拼点落败且双方点数差值 > 25 时，自身【躯干】额外 +3。',
        '自身通过察觉判定识破对手的打击系主动技能时，发动【识破】。',
      ].join('\n'),
    },
    {
      name: '龙胤回生',
      flavor: '影逝二度。',
      description: [
        '自身 Hp 归零时，解除自身眩晕与流血，将 Hp 恢复至 7 点并清空自身【躯干】。',
        '此效果每场比赛至多触发 2 次；首次触发后，须成功发动一次【忍杀】方可再次触发。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'sekiro_firecracker',
      name: '忍义手·爆竹',
      flavor: '来自南蛮的火药，足以惊扰任何猛兽。',
      category: 'status',
      phase: 'status',
      ct: 3,
      priority: 6,
      description: [
        '对手进行一次 1d100 察觉判定，≥70 则释放失败。',
        '使对手本回合额外 ATK -20，且对手本回合结束时不恢复【躯干】。',
        '若对手本回合拼点落败，则对手【躯干】额外 +2。',
      ].join('\n'),
      execute(ctx, self, opponent) {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sekiro_firecracker', name: '忍义手·爆竹', category: 'status' },
          70,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(opponent, -20, '忍义手·爆竹');
        self.flags.sekiroFirecrackerActive = true;
        ctx.log('status', `【忍义手·爆竹】${opponent.def.name} 本回合 ATK -20 且回合末无法恢复【躯干】`);
      },
    },
    {
      id: 'sekiro_ichimonji',
      name: '苇名一文字·二连',
      flavor: '摒弃杂念，自上段劈落的两记重斩。',
      category: 'strike',
      ct: 4,
      priority: 5,
      description: [
        '对手进行一次 1d100 察觉判定，≥70 则释放失败。',
        '造成 2 次 2 点打击伤害，每次命中使自身【躯干】-2。',
        '若 2 次均造成伤害，额外使对手【躯干】+2。',
      ].join('\n'),
      execute(ctx, self, opponent) {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sekiro_ichimonji', name: '苇名一文字·二连', category: 'strike' },
          70,
          '>=',
        );
        if (perceived) return;
        self.flags.sekiroOwnSkillPostureCounted = false;
        self.counters.sekiroIchimonjiHits = 0;

        for (let i = 1; i <= 2; i++) {
          if (ctx.state.finished) break;
          const hitsBefore = self.counters.sekiroIchimonjiHits ?? 0;
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'strike_skill',
            label: `苇名一文字·二连（第 ${i} 击）`,
            skillId: 'sekiro_ichimonji',
          });
          if (ctx.state.finished) break;
          if ((self.counters.sekiroIchimonjiHits ?? 0) > hitsBefore) {
            adjustPosture(ctx, self, self, -2, '苇名一文字·二连');
          }
          flushPostureBreak(ctx, self, opponent);
        }

        if (!ctx.state.finished && (self.counters.sekiroIchimonjiHits ?? 0) >= 2) {
          adjustPosture(ctx, self, opponent, 2, '苇名一文字·二连');
        }
      },
    },
    {
      id: 'sekiro_mortal_blade',
      name: '不死斩·拜泪',
      flavor: '真名拜泪，凡拔此刃者皆难逃死劫。',
      category: 'strike',
      ct: 6,
      priority: 7,
      description: [
        '对自身造成 2 点非致命伤害。',
        '对手进行一次 1d100 察觉判定，≥80 则释放失败。',
        '造成 5 点真实伤害，并附加 2 回合流血。',
      ].join('\n'),
      execute(ctx, self, opponent) {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 2,
          source: 'self',
          nonLethal: true,
          label: '不死斩·拜泪（反噬）',
          skillId: 'sekiro_mortal_blade',
        });
        if (ctx.state.finished) return;
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sekiro_mortal_blade', name: '不死斩·拜泪', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        self.flags.sekiroOwnSkillPostureCounted = false;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 5,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '不死斩·拜泪',
          skillId: 'sekiro_mortal_blade',
        });
        if (ctx.state.finished) return;
        ctx.applyBleed(opponent, 2, self);
        flushPostureBreak(ctx, self, opponent);
      },
    },
    deflectSkill,
    mikiriSkill,
    deathblowSkill,
  ],
  hooks: {
    onBattleStart(_ctx, self, opponent) {
      self.counters.sekiroPosture = 0;
      opponent.counters.sekiroPosture = 0;
      self.flags.sekiroPostureActive = true;
      opponent.flags.sekiroPostureActive = true;
      self.counters.sekiroResurrectCount = 0;
      self.flags.sekiroResurrectLocked = false;
    },

    onTurnStart(_ctx, self) {
      self.flags.sekiroFirecrackerActive = false;
      self.flags.sekiroOppSkillPostureCounted = false;
      self.flags.sekiroOwnSkillPostureCounted = false;
    },

    onOpponentActiveSkill(_ctx, self) {
      // 对手每次开始施放新的主动技能时重置单次技能躯干计数标记。
      self.flags.sekiroOppSkillPostureCounted = false;
    },

    onSkillPerceived(ctx, self, caster, skillCategory) {
      if (ctx.state.finished) return;
      if (skillCategory !== 'strike') return;
      ctx.observeSkill(self, mikiriSkill.id, mikiriSkill.name);
      mikiriSkill.execute(ctx, self, caster);
    },

    onClashResolved(ctx, self, opponent, info) {
      if (ctx.state.finished) return;
      // 仅对常规掷骰拼点落败生效；先之先预判直胜（viaPredict）绕开弹开与差值惩罚。
      if (info.won || info.viaPredict) return;
      const diff = info.oppTotal - info.selfTotal;
      if (diff <= 0) return;

      if (diff <= DEFLECT_DIFF_LIMIT) {
        // 用 customAttackOverride 取消对手本次普通受击表攻击，并立即发动【弹开】。
        opponent.customAttackOverride = () => {
          ctx.observeSkill(self, deflectSkill.id, deflectSkill.name);
          deflectSkill.execute(ctx, self, opponent);
        };
      } else {
        adjustPosture(ctx, self, self, 3, `拼点压制（差值 ${diff}）`);
      }
    },

    onClashOutcome(ctx, self, opponent, won) {
      if (ctx.state.finished) return;
      if (won && self.flags.sekiroFirecrackerActive) {
        adjustPosture(ctx, self, opponent, 2, '忍义手·爆竹');
      }
    },

    onAfterDamageApply(ctx, self, opponent, finalDamage, request, role, absorbed) {
      if (ctx.state.finished) return;
      // 扣血与护甲吸收之和须大于 0；完全减免或取消不算造成伤害。
      const effectiveHit = finalDamage + absorbed > 0;
      if (!effectiveHit) return;

      if (role === 'attacker' && request.skillId === 'sekiro_ichimonji') {
        self.counters.sekiroIchimonjiHits = (self.counters.sekiroIchimonjiHits ?? 0) + 1;
      }

      // 镜像对决时由各自作为受击方的一侧结算自身躯干，避免重复叠加。
      if (role === 'defender') {
        if (request.source === 'normal_strike') {
          adjustPosture(ctx, self, self, 2, '受击震荡');
        } else if (
          (request.source === 'strike_skill' || request.source === 'throw_skill') &&
          isCountableActiveDirectSkill(opponent, request.skillId) &&
          !self.flags.sekiroOppSkillPostureCounted
        ) {
          self.flags.sekiroOppSkillPostureCounted = true;
          adjustPosture(ctx, self, self, 2, '受击震荡');
        }
        return;
      }

      // role === 'attacker'：仅在对手不是另一名狼时，由己方负责为对手结算受击躯干。
      if (opponent.def.id === 'sekiro') return;
      if (request.source === 'normal_strike') {
        adjustPosture(ctx, self, opponent, 2, '架势压迫');
      } else if (
        (request.source === 'strike_skill' || request.source === 'throw_skill') &&
        isCountableActiveDirectSkill(self, request.skillId) &&
        !self.flags.sekiroOwnSkillPostureCounted
      ) {
        self.flags.sekiroOwnSkillPostureCounted = true;
        adjustPosture(ctx, self, opponent, 2, '架势压迫');
      }
    },

    onDamageTierResolved(ctx, self, opponent, _tier, _dealtDamage, role) {
      if (ctx.state.finished) return;
      // 补发因前一步对手 HP 归零但靠锁血存活而暂缓的满躯干【忍杀】/架势崩溃。
      if (role === 'attacker') {
        flushPostureBreak(ctx, self, opponent);
      } else {
        flushPostureBreak(ctx, self, self);
      }
    },

    onLethal(ctx, self) {
      const used = self.counters.sekiroResurrectCount ?? 0;
      if (used >= RESURRECT_MAX_COUNT || self.flags.sekiroResurrectLocked) {
        return false;
      }
      self.counters.sekiroResurrectCount = used + 1;
      self.flags.sekiroResurrectLocked = true;
      self.hp = Math.min(self.maxHp, RESURRECT_HP);
      self.stunned = false;
      self.bleedTurns = 0;
      self.counters.sekiroPosture = 0;
      const lockNote =
        self.counters.sekiroResurrectCount < RESURRECT_MAX_COUNT
          ? '（第 2 次回生已锁定，发动【忍杀】后解锁）'
          : '（本场回生次数已耗尽）';
      ctx.log(
        'status',
        `【龙胤回生】${self.def.name} 影逝二度！解除眩晕与流血、清空【躯干】并恢复至 ${self.hp} 点 Hp${lockNote}`,
      );
      return true;
    },

    onTurnEnd(ctx, self, opponent) {
      if (ctx.state.finished) return;
      flushPostureBreak(ctx, self, self);
      if (ctx.state.finished) return;
      if (opponent.def.id !== 'sekiro') {
        flushPostureBreak(ctx, self, opponent);
        if (ctx.state.finished) return;
      }

      // 镜像对决时各结算自身回合末回复；非镜像时由狼同时结算己方与对手。
      recoverPostureAtTurnEnd(ctx, self, self, Boolean(opponent.flags.sekiroFirecrackerActive));
      if (opponent.def.id !== 'sekiro') {
        recoverPostureAtTurnEnd(ctx, self, opponent, Boolean(self.flags.sekiroFirecrackerActive));
      }
    },
  },
};
