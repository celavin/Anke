import { isSkillSealed } from './skillSeal';
import { checkAtkDefeat, reduceBaseAtk } from './baseAtk';
import {
  TIER_BASE_DAMAGE,
  TIER_LABELS,
  buildEffectiveDamageTable,
  resolveFumbleTable,
  triggerDefensiveSlot,
  resolveLimbBreak,
} from './damageTable';
import { buildDamageFormula, buildSumFormula } from './formula';
import { SeededRng } from './rng';
import type {
  BattleEvent,
  BattleEventKind,
  BattleEventSegment,
  BattleState,
  CalcFormulaDisplay,
  ClashDisplay,
  ClashOutcome,
  CombatContext,
  DamageModifyContext,
  DamageRequest,
  DefeatCause,
  FighterDefinition,
  FighterState,
  GrappleSpec,
  ModifierItem,
  RollTableDisplay,
  Side,
  SkillBattleLedger,
  SkillCategory,
  SkillDefinition,
  SkillPhase,
  StartGrappleOptions,
  StatKind,
  StatReason,
  StrikeAttackOptions,
} from './types';

export const KNOWN_FORM_FLAGS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'demonBack', label: '鬼背' },
  { key: 'dinosaur', label: '恐龙化' },
  { key: 'feiDivineDemon', label: '神魔' },
  { key: 'advanceActive', label: '凭神' },
  { key: 'removalActive', label: '解放' },
  { key: 'fallenDemonActive', label: '降魔' },
  { key: 'akoyaKillingMode', label: '杀戮模式' },
  { key: 'kingsSwordActive', label: '王之剑' },
  { key: 'boneBladesActive', label: '骨剑' },
  { key: 'inabaEdgingActive', label: '磨边' },
  { key: 'jurotaHybridMode', label: '柔打结合' },
  { key: 'kanedaCrossStance', label: '架势' },
  { key: 'kageroActive', label: '阳炎' },
];

interface SkillExecutionFrame {
  casterSide: Side;
  skillId: string;
  category: SkillCategory;
  dealtPositiveDamage: boolean;
  perceivedInThisExec: boolean;
}

function createEmptySkillLedger(): SkillBattleLedger {
  return {
    readyChecksPassed: 0,
    firstReadyTurn: null,
    blockedCount: 0,
    executedCount: 0,
    firstExecutedTurn: null,
    perceptionChecks: 0,
    perceivedCount: 0,
    perceptionBypassedCount: 0,
    damageCancelledCount: 0,
    positiveDamageExecutions: 0,
    effectSuccessExecutions: 0,
    damageDealt: 0,
    effectiveDamageDealt: 0,
  };
}

function createInitialFighterState(side: Side, def: FighterDefinition): FighterState {
  const skillCooldowns: Record<string, number> = {};
  for (const skill of def.skills) {
    skillCooldowns[skill.id] = skill.ct && skill.ct > 1 ? skill.ct - 1 : 0;
  }

  return {
    side,
    def,
    initialHp: def.maxHp,
    hp: def.maxHp,
    maxHp: def.maxHp,
    armor: def.startingArmor ?? 0,
    baseAtk: def.baseAtk,
    basePerception: def.basePerception,
    baseGrapple: def.baseGrapple,
    turnBonusAtk: 0,
    turnBonusAtkItems: [],
    nextTurnAtkMod: 0,
    nextTurnAtkModItems: [],
    turnDamageMultiplier: 1,
    turnDamageMultiplierItems: [],
    stunned: false,
    cannotActThisTurn: false,
    cannotActNextTurn: false,
    severeInjuryCount: 0,
    bleedTurns: 0,
    brokenLimbs: [],
    sealedSkillIds: [],
    seenSkillIds: [],
    skillCooldowns,
    skillUseCounts: {},
    turnDamageDealt: 0,
    stats: {
      totalDamageDealt: 0,
      effectiveDamageDealt: 0,
      overkillDamage: 0,
      totalDamageTaken: 0,
      selfDamageTaken: 0,
      hpHealed: 0,
      overheal: 0,
      damageBySource: { normal: 0, skill: 0, grapple: 0, other: 0 },
      bleedDamageDealt: 0,
      damageByLabel: {},
      damageBySkillId: {},
      unattributedSkillDamage: 0,
      skillLedger: {},
      formSnapshotsTotal: 0,
      formLedger: {},
      defeatCause: 'none',
      maxSingleHit: null,
      armorAbsorbed: 0,
      passiveMitigated: 0,
      damageCancelled: 0,
      lethalSaves: 0,
      clashWins: 0,
      clashTotal: 0,
      clashDiffSum: 0,
      clashDiffCount: 0,
      clashAutoFails: 0,
      clashPredicts: 0,
      clashRerolls: 0,
      normalAttacks: 0,
      normalHits: 0,
      counterAttacks: 0,
      extraAttacks: 0,
      dodges: 0,
      crits: 0,
      fumbles: 0,
      skillsCast: 0,
      skillsBlocked: 0,
      skillPerceptionChecksAgainst: 0,
      skillsPerceivedByOpponent: 0,
      skillsPerceivedAsDefender: 0,
      grapplesInitiated: 0,
      grappleTurnsControlled: 0,
      grappleEscapeAttempts: 0,
      grappleEscapes: 0,
      grappleAtkDrained: 0,
      grapplesBlockedOrCountered: 0,
      stunsInflicted: 0,
      stunsTaken: 0,
      turnsLostToStun: 0,
      limbBreaksInflicted: 0,
      limbBreaksTaken: 0,
    },
    flags: {},
    counters: {},
    scheduledEffects: [],
  };
}

export interface BatchSimulationResult {
  total: number;
  winsA: number;
  winsB: number;
  draws: number;
  avgTurns: number;
  winRateA: number;
  winRateB: number;
}

export interface BattleInitOptions {
  initialHpA?: number;
  initialMaxHpA?: number;
  initialHpB?: number;
  initialMaxHpB?: number;
  /** 是否采集 A3 扩展技能/形态/终局原因遥测（默认 true；关闭时战斗逻辑与事件完全一致） */
  collectTelemetry?: boolean;
}

export class BattleEngine {
  readonly state: BattleState;
  readonly rng: SeededRng;
  private currentTurnEvents: BattleEvent[] = [];
  private lastClash?: ClashDisplay;
  private readonly ctx: CombatContext;
  private readonly collectTelemetry: boolean;
  private grappleTriggeredThisTurn = false;
  private grappleImmediateDepth = 0;
  private currentExecutingSkillId?: string;
  private skillExecStack: SkillExecutionFrame[] = [];
  private currentDamageIsSelf = false;
  private lastDamageSource?: { label: string; skillId?: string; attackerSide: Side; defenderSide: Side };
  private firstCastDefender?: FighterState;
  private activeFumbleMultiplier?: { attackerSide: Side; defenderSide: Side; factor: number };

  constructor(
    fighterA: FighterDefinition,
    fighterB: FighterDefinition,
    seed: number | string = 42,
    options?: BattleInitOptions,
  ) {
    this.collectTelemetry = options?.collectTelemetry ?? true;
    this.rng = new SeededRng(seed);
    const stateA = createInitialFighterState('A', fighterA);
    const stateB = createInitialFighterState('B', fighterB);
    if (options?.initialMaxHpA !== undefined) {
      stateA.maxHp = Math.max(1, Math.min(fighterA.maxHp, options.initialMaxHpA));
      stateA.hp = Math.min(stateA.hp, stateA.maxHp);
    }
    if (options?.initialHpA !== undefined) {
      stateA.hp = Math.max(1, Math.min(stateA.maxHp, options.initialHpA));
    }
    stateA.initialHp = stateA.hp;
    if (options?.initialMaxHpB !== undefined) {
      stateB.maxHp = Math.max(1, Math.min(fighterB.maxHp, options.initialMaxHpB));
      stateB.hp = Math.min(stateB.hp, stateB.maxHp);
    }
    if (options?.initialHpB !== undefined) {
      stateB.hp = Math.max(1, Math.min(stateB.maxHp, options.initialHpB));
    }
    stateB.initialHp = stateB.hp;
    this.state = {
      turn: 0,
      finished: false,
      lastClashDiff: 0,
      fighters: {
        A: stateA,
        B: stateB,
      },
      activeGrapple: null,
      history: [],
      events: [],
    };

    this.ctx = {
      observeSkill: (caster, id, name) => {
        const target = this.ctx.getOpponent(caster.side);
        const observe = target.def.hooks?.onOpponentSkillCast;
        if (!observe) return;
        // Only registered skills count. Several stages of one derived move may
        // report it; the learning hook deduplicates by the canonical skill ID.
        const skill = caster.def.skills.find(s => s.id === id)
          ?? caster.def.skills.find(s => s.name === name);
        if (skill) observe(this.ctx, target, caster, skill);
      },
      state: this.state,
      rng: this.rng,
      getOpponent: (side) => this.state.fighters[side === 'A' ? 'B' : 'A'],
      getStat: (fighter, stat, reason = 'normal') => this.getStat(fighter, stat, reason),
      log: (kind, text, extra) => this.log(kind, text, extra),
      dealDamage: (req) => this.dealDamage(req),
      heal: (target, amount, source, opts) => this.heal(target, amount, source, opts),
      applyStun: (target, source) => this.applyStun(target, source),
      applySevereInjury: (target) => this.applySevereInjury(target),
      applyBleed: (target, turns, sourceAttacker) => this.applyBleed(target, turns, sourceAttacker),
      applyLimbBreak: (target, part, severity) => resolveLimbBreak(this.ctx, target, part, severity),
      startGrapple: (controller, victim, spec, opts) =>
        this.startGrapple(controller, victim, spec, opts),
      resolveStrikeAttack: (attacker, defender, opts) =>
        this.resolveStrikeAttack(attacker, defender, opts),
      runSkillPhaseFor: (fighter, opponent, phase) =>
        this.runSkillPhase(fighter, opponent, phase),
      isTurnInterruptedByGrapple: () =>
        Boolean(this.state.activeGrapple || this.grappleTriggeredThisTurn),
      runAtkClash: (round1PercDefender) => this.runAtkClash(round1PercDefender),
      forceWin: (winner, reason) => this.forceWin(winner, reason),
      rollPerceptionFor: (fighter, reason = 'normal', bonus = 0, bonusSource = '额外加成') =>
        this.rollPerceptionWithFormula(fighter, reason, bonus, bonusSource),
      checkSkillPerception: (caster, defender, skill, threshold, failIf) =>
        this.checkSkillPerception(caster, defender, skill, threshold, failIf),
      areSkillsSealed: (fighter) => this.areSkillsSealed(fighter),
      addTurnBonusAtk: (fighter, amount, source) => {
        if (amount === 0) return;
        const other = this.ctx.getOpponent(fighter.side);
        if (amount > 0 && other.def.hooks?.interceptTurnBonus?.(this.ctx, other, amount, source)) return;
        fighter.turnBonusAtk += amount;
        fighter.turnBonusAtkItems.push({ amount, source });
      },
      addNextTurnAtkMod: (fighter, amount, source) => {
        if (amount === 0) return;
        fighter.nextTurnAtkMod += amount;
        fighter.nextTurnAtkModItems.push({ amount, source });
      },
      addTurnDamageMultiplier: (fighter, factor, source) => {
        if (factor === 1) return;
        fighter.turnDamageMultiplier *= factor;
        fighter.turnDamageMultiplierItems.push({ amount: factor, source });
      },
      clearTurnBonusAtk: (fighter) => {
        fighter.turnBonusAtk = 0;
        fighter.turnBonusAtkItems = [];
      },
      withFumbleMultiplier: (attacker, defender, factor, fn) => {
        const prev = this.activeFumbleMultiplier;
        this.activeFumbleMultiplier = {
          attackerSide: attacker.side,
          defenderSide: defender.side,
          factor,
        };
        try {
          return fn();
        } finally {
          this.activeFumbleMultiplier = prev;
        }
      },
    };

    this.log('info', `对战开始：${fighterA.name} VS ${fighterB.name}`);
    fighterA.hooks?.onBattleStart?.(this.ctx, this.state.fighters.A, this.state.fighters.B);
    fighterB.hooks?.onBattleStart?.(this.ctx, this.state.fighters.B, this.state.fighters.A);
  }

  getContext(): CombatContext {
    return this.ctx;
  }

  private log(kind: BattleEventKind, text: string, extra?: Partial<BattleEvent>): void {
    const a = this.state.fighters.A;
    const b = this.state.fighters.B;
    const entry: BattleEvent = {
      turn: this.state.turn,
      kind,
      text,
      stateAfter: {
        turn: this.state.turn,
        hpA: a.hp,
        hpB: b.hp,
        maxHpA: a.maxHp,
        maxHpB: b.maxHp,
        armorA: a.armor,
        armorB: b.armor,
        atkA: a.baseAtk + a.turnBonusAtk,
        atkB: b.baseAtk + b.turnBonusAtk,
        stunA: a.stunned || undefined,
        stunB: b.stunned || undefined,
        bleedA: a.bleedTurns > 0 ? a.bleedTurns : undefined,
        bleedB: b.bleedTurns > 0 ? b.bleedTurns : undefined,
        grappleLabel: this.state.activeGrapple?.spec.name,
        grappleController: this.state.activeGrapple?.controller,
      },
      ...extra,
    };
    this.currentTurnEvents.push(entry);
    this.state.events.push(entry);
    if (extra?.clash) this.lastClash = extra.clash;
  }

  private getStatBreakdown(
    fighter: FighterState,
    stat: StatKind,
    reason: StatReason,
  ): { base: number; baseSource: string; items: ModifierItem[]; total: number } {
    const opp = this.ctx.getOpponent(fighter.side);
    const base =
      stat === 'atk'
        ? fighter.baseAtk
        : stat === 'perception'
          ? fighter.basePerception
          : fighter.baseGrapple;
    const baseSource =
      stat === 'atk' ? '基础ATK' : stat === 'perception' ? '基础察觉' : '基础组技';

    const items: ModifierItem[] = [];
    let current = base;

    if (stat === 'atk' && fighter.turnBonusAtk !== 0) {
      const attributed = fighter.turnBonusAtkItems.reduce((s, x) => s + x.amount, 0);
      items.push(...fighter.turnBonusAtkItems);
      if (fighter.turnBonusAtk !== attributed) {
        items.push({ amount: fighter.turnBonusAtk - attributed, source: '回合ATK修正' });
      }
      current += fighter.turnBonusAtk;
      if (fighter.turnBonusAtk > 0 && opp.flags.halveOpponentTurnBonusAtk) {
        const reduced = fighter.turnBonusAtk - Math.floor(fighter.turnBonusAtk / 2);
        if (reduced > 0) {
          items.push({ amount: -reduced, source: '连接者的“原理”·卸除蛮力' });
          current -= reduced;
        }
      }
    }

    if (fighter.def.hooks?.getEffectiveStat) {
      const hookItems: ModifierItem[] = [];
      const nextVal = fighter.def.hooks.getEffectiveStat(
        this.ctx,
        fighter,
        opp,
        stat,
        current,
        reason,
        (amount, source) => {
          if (amount !== 0) hookItems.push({ amount, source });
        },
      );
      const hookAttributed = hookItems.reduce((s, x) => s + x.amount, 0);
      items.push(...hookItems);
      if (nextVal - current !== hookAttributed) {
        items.push({ amount: nextVal - current - hookAttributed, source: '被动修正' });
      }
      current = nextVal;
    }

    if (stat === 'perception' && fighter.counters.infection) {
      const amount = -5 * fighter.counters.infection;
      current += amount;
      items.push({ amount, source: '恐龙病毒' });
    }
    const layers = fighter.counters.musashiIllusion ?? 0;
    if (layers && stat !== 'grapple') {
      const amount = -layers * (stat === 'atk' ? 10 : 5);
      current += amount;
      items.push({ amount, source: '斩击幻象' });
    }
    if (stat === 'perception' && fighter.flags.zeroPerception && current !== 0) {
      items.push({ amount: -current, source: '纯粹的暴力' });
      current = 0;
    }
    return { base, baseSource, items, total: current };
  }

  private getStat(fighter: FighterState, stat: StatKind, reason: StatReason): number {
    return this.getStatBreakdown(fighter, stat, reason).total;
  }

  private rollPerceptionWithFormula(
    fighter: FighterState,
    reason: StatReason = 'normal',
    bonus = 0,
    bonusSource = '额外加成',
    doubleRoll = false,
  ): { base: number; dieSides: number; roll: number; total: number; formula: CalcFormulaDisplay } {
    const bd = this.getStatBreakdown(fighter, 'perception', reason);
    const extras = [...bd.items];
    if (bonus !== 0) {
      extras.push({ amount: bonus, source: bonusSource });
    }
    const eff = bd.total + bonus;
    let res = this.rng.rollPerception(eff);
    if ((fighter.flags.rerollFailedPerception || doubleRoll) && res.dieSides > 0) {
      const res2 = this.rng.rollPerception(eff);
      const chosen = res2.total > res.total ? res2 : res;
      this.log(
        'info',
        `${fighter.def.name} 察觉判定双掷取高：【${res.total} / ${res2.total}】→ 取 ${chosen.total}`,
      );
      res = chosen;
    }
    const formula = buildSumFormula(
      bd.base,
      bd.baseSource,
      extras,
      res.dieSides > 0 ? { roll: res.roll, label: `1d${res.dieSides}出目` } : undefined,
      '察觉判定总值',
    );
    return { ...res, formula };
  }

  private getOrCreateSkillLedger(fighter: FighterState, skillId: string): SkillBattleLedger {
    let ledger = fighter.stats.skillLedger[skillId];
    if (!ledger) {
      ledger = createEmptySkillLedger();
      fighter.stats.skillLedger[skillId] = ledger;
    }
    return ledger;
  }

  private findActiveSkillFrame(side: Side): SkillExecutionFrame | undefined {
    for (let i = this.skillExecStack.length - 1; i >= 0; i--) {
      if (this.skillExecStack[i].casterSide === side) {
        return this.skillExecStack[i];
      }
    }
    return undefined;
  }

  private recordFormSnapshots(turn: number): void {
    if (!this.collectTelemetry) return;
    for (const f of [this.state.fighters.A, this.state.fighters.B]) {
      f.stats.formSnapshotsTotal += 1;
      for (const spec of KNOWN_FORM_FLAGS) {
        if (f.flags[spec.key]) {
          let entry = f.stats.formLedger[spec.key];
          if (!entry) {
            entry = {
              formKey: spec.key,
              label: spec.label,
              firstActiveTurn: turn,
              activeSnapshots: 0,
            };
            f.stats.formLedger[spec.key] = entry;
          }
          if (entry.firstActiveTurn === null) {
            entry.firstActiveTurn = turn;
          }
          entry.activeSnapshots += 1;
        }
      }
    }
  }

  private checkSkillPerception(
    caster: FighterState,
    defender: FighterState,
    skill: Pick<SkillDefinition, 'id' | 'name' | 'category'>,
    threshold: number,
    failIf: '>=' | '>',
  ): boolean {
    if (defender.stunned || defender.cannotActThisTurn) {
      if (this.collectTelemetry) {
        this.getOrCreateSkillLedger(caster, skill.id).perceptionBypassedCount += 1;
      }
      this.log('skill', `${defender.def.name} 处于无法行动状态，无法察觉【${skill.name}】！`);
      return false;
    }

    if (
      defender.flags.neverPerceiveDirectSkills &&
      (skill.category === 'strike' || skill.category === 'throw')
    ) {
      if (this.collectTelemetry) {
        this.getOrCreateSkillLedger(caster, skill.id).perceptionBypassedCount += 1;
      }
      this.log('skill', `${defender.def.name} 不回避直接伤害技能【${skill.name}】！`);
      return false;
    }

    // A pre-cast parry may already have recorded this very cast.
    const recorded = defender.seenSkillIds.includes(skill.id);
    const alreadySeen = recorded &&
      !(this.firstCastDefender === defender && this.currentExecutingSkillId === skill.id);
    if (!recorded) {
      defender.seenSkillIds.push(skill.id);
    }
    this.ctx.observeSkill(caster, skill.id);
    const activeTechnique = defender.flags.learnActiveOnly &&
        caster.def.skills.some(s => s.id === skill.id && !s.passiveOnly);
    if (!alreadySeen && defender.flags.allowFirstActive && activeTechnique) {
      if (this.collectTelemetry) this.getOrCreateSkillLedger(caster, skill.id).perceptionBypassedCount += 1;
      this.log('skill', `${defender.def.name}【武之极致】初见【${skill.name}】，放弃察觉。`);
      return false;
    }
    const seenBonus =
      alreadySeen && !defender.flags.senseFirstDisabled && (!defender.flags.learnActiveOnly || activeTechnique)
        ? (defender.counters.senseFirstSeenBonusAmount ?? (defender.flags.senseFirstSeenBonus ? 20 : 0))
        : 0;
    const extraPercBonus = defender.counters.skillPerceptionBonus ?? 0;

    const bd = this.getStatBreakdown(defender, 'perception', 'anti_skill');
    const extras = [...bd.items];
    if (seenBonus !== 0) extras.push({ amount: seenBonus, source: defender.flags.learnActiveOnly ? '武之极致' : '先之先·已见技能' });
    if (extraPercBonus !== 0) extras.push({ amount: extraPercBonus, source: '无形·适应技能' });

    const firstBonus = alreadySeen ? 0 : (defender.counters.firstSkillPerceptionBonus ?? 0);
    if (firstBonus) extras.push({ amount: firstBonus, source: '初见技能' });
    let effPerc = bd.total + seenBonus + extraPercBonus + firstBonus;
    if (defender.flags.zeroPerception && effPerc) {
      extras.push({ amount: -effPerc, source: '纯粹的暴力' });
      effPerc = 0;
    }
    let check = this.rng.rollPerception(effPerc);
    let perceptionRerolled = false;
    if (defender.flags.rerollFailedPerception && check.dieSides > 0) {
      perceptionRerolled = true;
      const check2 = this.rng.rollPerception(effPerc);
      const chosen = check2.total > check.total ? check2 : check;
      this.log(
        'info',
        `${defender.def.name} 察觉判定双掷取高：【${check.total} / ${check2.total}】→ 取 ${chosen.total}`,
      );
      check = chosen;
    }
    caster.stats.skillPerceptionChecksAgainst += 1;
    if (this.collectTelemetry) {
      this.getOrCreateSkillLedger(caster, skill.id).perceptionChecks += 1;
    }
    const formula = buildSumFormula(
      bd.base,
      bd.baseSource,
      extras,
      check.dieSides > 0 ? { roll: check.roll, label: `1d${check.dieSides}出目` } : undefined,
      '察觉判定总值',
    );

    let perceived = failIf === '>=' ? check.total >= threshold : check.total > threshold;
    let extraNote = '';

    if (!perceived && defender.def.hooks?.onExtraPerceptionCheck) {
      const extraOk = defender.def.hooks.onExtraPerceptionCheck(this.ctx, defender, caster, skill.id);
      if (extraOk) {
        perceived = true;
        extraNote = '（额外察觉成功）';
      }
    }

    const perceptionMeta = {
      defenderSide: defender.side,
      casterSide: caster.side,
      skillId: skill.id,
      skillName: skill.name,
      base: bd.base,
      effectiveBase: effPerc,
      dieSides: check.dieSides,
      roll: check.roll,
      total: check.total,
      threshold,
      failIf,
      perceived,
      rerolled: perceptionRerolled || undefined,
    };

    if (perceived) {
      caster.stats.skillsPerceivedByOpponent += 1;
      defender.stats.skillsPerceivedAsDefender += 1;
      if (this.collectTelemetry) {
        this.getOrCreateSkillLedger(caster, skill.id).perceivedCount += 1;
      }
      const activeFrame = this.findActiveSkillFrame(caster.side);
      if (activeFrame?.skillId === skill.id) activeFrame.perceivedInThisExec = true;
      const segs: BattleEventSegment[] = [
        { type: 'text', text: `${defender.def.name} 察觉判定【` },
        { type: 'formula', formula },
        { type: 'text', text: `】${extraNote}，识破了【${skill.name}】！` },
      ];
      this.log(
        'skill',
        `${defender.def.name} 察觉判定【${formula.plainText}】${extraNote}，识破了【${skill.name}】！`,
        { segments: segs, perceptionMeta },
      );
      defender.def.hooks?.onSkillPerceived?.(
        this.ctx,
        defender,
        caster,
        skill.category,
        skill.name,
        skill.id,
      );
    } else {
      const segs: BattleEventSegment[] = [
        { type: 'text', text: `${defender.def.name} 察觉判定【` },
        { type: 'formula', formula },
        { type: 'text', text: `】，未能躲开【${skill.name}】` },
      ];
      this.log(
        'skill',
        `${defender.def.name} 察觉判定【${formula.plainText}】，未能躲开【${skill.name}】`,
        { segments: segs, perceptionMeta },
      );
    }

    return perceived;
  }

  private forceWin(winner: Side, reason: string, defeatCause?: DefeatCause): void {
    if (this.state.finished) return;
    this.state.finished = true;
    this.state.winner = winner;
    this.state.winReason = reason;
    const loserSide: Side = winner === 'A' ? 'B' : 'A';
    const resolvedCause: DefeatCause = defeatCause ?? 'opponent_ko';
    if (this.collectTelemetry) {
      const loser = this.state.fighters[loserSide];
      if (loser.stats.defeatCause === 'none') {
        loser.stats.defeatCause = resolvedCause;
      }
    }
    const src =
      this.lastDamageSource && this.lastDamageSource.defenderSide === loserSide
        ? this.lastDamageSource
        : undefined;
    this.log('ko', `胜者：${this.state.fighters[winner].def.name}！（${reason}）`, {
      koMeta: {
        winner,
        loserSide,
        defeatCause: resolvedCause,
        sourceLabel: src?.label,
        sourceSkillId: src?.skillId,
      },
    });
  }

  private checkLethal(victim: FighterState): boolean {
    if (this.state.finished) return true;
    if (victim.hp > 0) return false;

    const opp = this.ctx.getOpponent(victim.side);
    if (victim.def.hooks?.onLethal) {
      const evLenBefore = this.currentTurnEvents.length;
      const prevented = victim.def.hooks.onLethal(this.ctx, victim, opp);
      if (this.state.finished) return true;
      if (prevented && (victim.hp > 0 || victim.flags.damageBurnsAtk)) {
        victim.stats.lethalSaves += 1;
        for (let i = this.currentTurnEvents.length - 1; i >= evLenBefore; i--) {
          if (this.currentTurnEvents[i].kind !== 'info') {
            this.currentTurnEvents[i].highlight = 'clutch';
            this.currentTurnEvents[i].lethalSaveMeta = {
              side: victim.side,
              hpAfter: victim.hp,
            };
            break;
          }
        }
        opp.def.hooks?.onOpponentSaved?.(this.ctx, opp, victim);
        return this.state.finished;
      }
    }

    this.forceWin(
      opp.side,
      `${victim.def.name} HP 归零`,
      this.currentDamageIsSelf ? 'fatal_self_damage' : 'opponent_ko',
    );
    return true;
  }

  private heal(
    target: FighterState,
    amount: number,
    source?: string,
    options?: { silent?: boolean },
  ): number {
    if (amount <= 0) return 0;
    const before = target.hp;
    const after = Math.min(target.maxHp, before + amount);
    const healed = Math.max(0, after - before);
    const overheal = Math.max(0, amount - healed);
    target.hp = after;
    target.stats.hpHealed += healed;
    target.stats.overheal += overheal;
    if (!options?.silent && healed > 0) {
      const srcNote = source ? `【${source}】` : '';
      this.log(
        'status',
        `${target.def.name} ${srcNote}回复 ${healed} 点 HP（HP: ${before} → ${after}）`,
      );
    }
    if (healed) target.def.hooks?.onHealing?.(this.ctx, target, healed);
    return healed;
  }

  private areSkillsSealed(fighter: FighterState): boolean {
    return Boolean(fighter.flags.skillsSealedThisTurn || fighter.allSkillsSealedUntilPerception !== undefined);
  }

  // 对手招式引发的反伤保留战报来源，但不在反击方名下创建对方的技能账目。
  private damageCredit(attacker: FighterState, defender: FighterState, skillId?: string) {
    if (!skillId) return this.findActiveSkillFrame(attacker.side)?.skillId;
    if (attacker.def.skills.some(skill => skill.id === skillId)) return skillId;
    return defender.def.skills.some(skill => skill.id === skillId) ? undefined : skillId;
  }

  private recordDealtDamage(
    attacker: FighterState,
    defender: FighterState,
    req: DamageRequest,
    finalHpLoss: number,
    absorbed: number,
    effectiveHpLoss: number,
  ): void {
    if (absorbed > 0) {
      defender.stats.armorAbsorbed += absorbed;
    }
    if (finalHpLoss > 0) {
      defender.stats.totalDamageTaken += finalHpLoss;
      if (req.source === 'self' || attacker.side === defender.side) {
        defender.stats.selfDamageTaken += finalHpLoss;
      }
    }
    if (attacker.side !== defender.side && req.source !== 'self' && finalHpLoss > 0) {
      attacker.stats.totalDamageDealt += finalHpLoss;
      const eff = Math.min(finalHpLoss, Math.max(0, effectiveHpLoss));
      attacker.stats.effectiveDamageDealt += eff;
      attacker.stats.overkillDamage += Math.max(0, finalHpLoss - eff);
      const bucket =
        req.source === 'normal_strike'
          ? 'normal'
          : req.source === 'strike_skill' || req.source === 'throw_skill' ||
              (req.source === 'other' && req.skillId && attacker.def.skills.some(s => s.id === req.skillId && s.category === 'special'))
            ? 'skill'
            : req.source === 'grapple_tick' || req.source === 'grapple_finish'
              ? 'grapple'
              : 'other';
      attacker.stats.damageBySource[bucket] += finalHpLoss;
      if (req.source === 'bleed') {
        attacker.stats.bleedDamageDealt += finalHpLoss;
      }
      const statLabel = req.label.replace(/\([^)]*\d+d\d+[^)]*\)$/, '').trim() || req.label;
      attacker.stats.damageByLabel[statLabel] =
        (attacker.stats.damageByLabel[statLabel] ?? 0) + finalHpLoss;
      const attributedSkillId = this.damageCredit(attacker, defender, req.skillId);
      if (attributedSkillId) {
        attacker.stats.damageBySkillId[attributedSkillId] =
          (attacker.stats.damageBySkillId[attributedSkillId] ?? 0) + finalHpLoss;
      }
      if (this.collectTelemetry) {
        const activeFrame = this.findActiveSkillFrame(attacker.side);
        if (attributedSkillId) {
          const ledger = this.getOrCreateSkillLedger(attacker, attributedSkillId);
          ledger.damageDealt += finalHpLoss;
          ledger.effectiveDamageDealt += eff;
          if (activeFrame && activeFrame.skillId === attributedSkillId) {
            activeFrame.dealtPositiveDamage = true;
          }
        } else if (req.source === 'strike_skill' || req.source === 'throw_skill') {
          attacker.stats.unattributedSkillDamage += finalHpLoss;
        }
      }
      if (!attacker.stats.maxSingleHit || finalHpLoss > attacker.stats.maxSingleHit.amount) {
        attacker.stats.maxSingleHit = {
          amount: finalHpLoss,
          label: req.label,
          turn: this.state.turn,
        };
      }
    }
  }

  private dealDamage(req: DamageRequest): number {
    if (this.state.finished) return 0;

    const attacker = this.state.fighters[req.attackerId];
    const defender = this.state.fighters[req.defenderId];
    if (!req.suppressReactions && attacker !== defender && req.source !== 'self' && req.source !== 'bleed' &&
        (req.source !== 'other' || req.directAttack)) {
      defender.def.hooks?.onIncomingAttack?.(this.ctx, defender, attacker);
      if (this.state.finished) return 0;
    }
    if (!req.suppressReactions && defender.def.hooks?.onOpponentSkillCast && attacker !== defender &&
        (req.skillId || req.source === 'strike_skill' || req.source === 'throw_skill' || req.source === 'other')) {
      this.ctx.observeSkill(attacker, req.skillId ?? '', req.label);
    }

    if (
      !attacker.flags.unavoidableThisTurn && !defender.flags.cannotDodge &&
      !req.unavoidable &&
      (req.source === 'strike_skill' || req.source === 'throw_skill') &&
      defender.def.hooks?.onDirectSkillIncoming?.(this.ctx, defender, attacker, req)
    ) {
      defender.stats.dodges += 1;
      defender.stats.damageCancelled += Math.max(0, req.amount);
      if (this.collectTelemetry) {
        const cancelSkillId = this.damageCredit(attacker, defender, req.skillId);
        if (cancelSkillId) {
          this.getOrCreateSkillLedger(attacker, cancelSkillId).damageCancelledCount += 1;
        }
      }
      this.log('dodge', `${defender.def.name} 回避了 ${attacker.def.name} 的直接伤害技能【${req.label}】！`);
      return 0;
    }

    const isStrikeSource = req.source === 'normal_strike' || req.source === 'strike_skill';
    const consumeFumbleMult =
      this.activeFumbleMultiplier &&
      req.attackerId === this.activeFumbleMultiplier.attackerSide &&
      req.defenderId === this.activeFumbleMultiplier.defenderSide &&
      req.source !== 'self' &&
      req.source !== 'bleed';
    const fumbleMult = consumeFumbleMult ? this.activeFumbleMultiplier!.factor : 1;
    if (consumeFumbleMult) {
      // 仅作用于大失败命中的第一击，后续连击、追击或联动被动不重复享受倍率
      this.activeFumbleMultiplier = undefined;
    }
    const baseMultiplier = (isStrikeSource ? attacker.turnDamageMultiplier : 1) * fumbleMult;
    const baseMultiplierItems: ModifierItem[] = [
      ...(isStrikeSource ? attacker.turnDamageMultiplierItems : []),
      ...(fumbleMult !== 1 ? [{ amount: fumbleMult, source: `大失败×${fumbleMult}` }] : []),
    ];
    let currentPhase: 'attacker' | 'defender' = 'attacker';
    const modCtx: DamageModifyContext = {
      request: {
        ...req,
        skillId: req.skillId ?? (req.source === 'strike_skill' || req.source === 'throw_skill'
          ? this.findActiveSkillFrame(attacker.side)?.skillId : undefined),
      },
      flatBonus: 0,
      flatReduction: 0,
      multiplier: baseMultiplier,
      attackerBonusItems: [],
      attackerReductionItems: [],
      defenderBonusItems: [],
      defenderReductionItems: [],
      multiplierItems: baseMultiplierItems,
      addBonus: (amount, source) => {
        if (amount === 0) return;
        modCtx.flatBonus += amount;
        if (currentPhase === 'attacker') {
          modCtx.attackerBonusItems.push({ amount, source });
        } else {
          modCtx.defenderBonusItems.push({ amount, source });
        }
      },
      addReduction: (amount, source) => {
        if (amount === 0) return;
        modCtx.flatReduction += amount;
        if (currentPhase === 'attacker') {
          modCtx.attackerReductionItems.push({ amount, source });
        } else {
          modCtx.defenderReductionItems.push({ amount, source });
        }
      },
      addMultiplier: (factor, source) => {
        if (factor === 1) return;
        modCtx.multiplier *= factor;
        modCtx.multiplierItems.push({ amount: factor, source });
      },
      setFixed: (amount, source) => {
        modCtx.overrideFixedAmount = amount;
        modCtx.overrideFixedSource = source;
      },
      setHalf: (source) => {
        modCtx.overrideHalf = true;
        modCtx.overrideHalfSource = source;
      },
      setCap: (cap, source) => {
        modCtx.maxDamageCap = cap;
        modCtx.maxDamageCapSource = source;
      },
    };

    let atkFlatBonus = 0;
    let atkFlatReduction = 0;
    let defFlatBonus = 0;
    let defFlatReduction = 0;

    if (req.source !== 'self' && req.source !== 'bleed') {
      currentPhase = 'attacker';
      attacker.def.hooks?.onBeforeDamageApply?.(this.ctx, attacker, defender, modCtx, 'attacker');
      atkFlatBonus = modCtx.flatBonus;
      atkFlatReduction = modCtx.flatReduction;
      const atkBonusAttr = modCtx.attackerBonusItems.reduce((s, x) => s + x.amount, 0);
      if (atkFlatBonus !== atkBonusAttr) {
        modCtx.attackerBonusItems.push({ amount: atkFlatBonus - atkBonusAttr, source: '攻方其他加成' });
      }
      const atkRedAttr = modCtx.attackerReductionItems.reduce((s, x) => s + x.amount, 0);
      if (atkFlatReduction !== atkRedAttr) {
        modCtx.attackerReductionItems.push({ amount: atkFlatReduction - atkRedAttr, source: '攻方其他减免' });
      }

      currentPhase = 'defender';
      defender.def.hooks?.onBeforeDamageApply?.(this.ctx, defender, attacker, modCtx, 'defender');
      defFlatBonus = modCtx.flatBonus - atkFlatBonus;
      defFlatReduction = modCtx.flatReduction - atkFlatReduction;
      const defBonusAttr = modCtx.defenderBonusItems.reduce((s, x) => s + x.amount, 0);
      if (defFlatBonus !== defBonusAttr) {
        modCtx.defenderBonusItems.push({ amount: defFlatBonus - defBonusAttr, source: '守方易伤加成' });
      }
      const defRedAttr = modCtx.defenderReductionItems.reduce((s, x) => s + x.amount, 0);
      if (defFlatReduction !== defRedAttr) {
        modCtx.defenderReductionItems.push({ amount: defFlatReduction - defRedAttr, source: '守方其他减伤' });
      }
    } else if (req.source === 'self' && req.tier && defender.flags.damageBurnsAtk) {
      // Typed self-damage still needs the post-KO tier conversion, without attacker bonuses.
      defender.def.hooks?.onBeforeDamageApply?.(
        this.ctx, defender, this.ctx.getOpponent(defender.side), modCtx, 'defender',
      );
    }

    if (this.state.finished) return 0;

    if (modCtx.cancelDamage) {
      const cancelledAmt = Math.max(0, modCtx.overrideFixedAmount ?? modCtx.request.amount);
      defender.stats.dodges += 1;
      defender.stats.damageCancelled += cancelledAmt;
      if (cancelledAmt > 0 && modCtx.request.source !== 'self' && modCtx.request.source !== 'bleed') {
        defender.stats.passiveMitigated += cancelledAmt;
      }
      if (this.collectTelemetry && modCtx.request.source !== 'self' && attacker.side !== defender.side) {
        const cancelSkillId = this.damageCredit(attacker, defender, modCtx.request.skillId);
        if (cancelSkillId) {
          this.getOrCreateSkillLedger(attacker, cancelSkillId).damageCancelledCount += 1;
        }
      }
      this.log('dodge', `${defender.def.name} 免疫/回避了本次 ${req.label}`);
      if (!req.uncounterable) modCtx.afterCancel?.();
      return 0;
    }

    const rawAmount = modCtx.overrideFixedAmount ?? modCtx.request.amount;
    let computed: number;
    let wasCapped = false;

    if (modCtx.request.isTrueDamage) {
      const outgoingTrue = Math.max(0, Math.floor(rawAmount * modCtx.multiplier));
      if (defender.flags.mitigateTrueDamage && defFlatReduction > 0) {
        computed = Math.max(modCtx.request.minimumDamage ?? 0, outgoingTrue - defFlatReduction);
        const trueSaved = Math.max(0, outgoingTrue - computed);
        if (trueSaved > 0 && modCtx.request.source !== 'self' && modCtx.request.source !== 'bleed') {
          defender.stats.passiveMitigated += trueSaved;
        }
      } else {
        computed = outgoingTrue;
      }
    } else {
      const stage1Base = Math.max(0, rawAmount + atkFlatBonus - atkFlatReduction);
      const outgoing = Math.max(0, Math.floor(stage1Base * modCtx.multiplier));
      const afterHalf = modCtx.overrideHalf ? Math.ceil(outgoing / 2) : outgoing;
      const afterMitigation = Math.max(0, afterHalf + defFlatBonus - defFlatReduction);
      wasCapped = modCtx.maxDamageCap !== undefined && afterMitigation > modCtx.maxDamageCap;
      computed = Math.max(modCtx.request.minimumDamage ?? 0, wasCapped ? modCtx.maxDamageCap! : afterMitigation);
      const passiveSaved = Math.max(0, outgoing - computed);
      if (passiveSaved > 0 && modCtx.request.source !== 'self' && modCtx.request.source !== 'bleed') {
        defender.stats.passiveMitigated += passiveSaved;
      }
    }

    if (defender.flags.capTrueDamage && modCtx.request.isTrueDamage &&
        modCtx.maxDamageCap !== undefined && computed > modCtx.maxDamageCap) {
      defender.stats.passiveMitigated += computed - modCtx.maxDamageCap;
      computed = modCtx.maxDamageCap;
      wasCapped = true;
    }

    const effectiveArmor = modCtx.request.isTrueDamage || modCtx.request.ignoreArmor ? 0 : defender.armor;
    if (!modCtx.request.nonLethal && computed - effectiveArmor >= defender.hp && defender.hp > 0) {
      defender.def.hooks?.onBeforeLethalDamage?.(this.ctx, defender, attacker, computed);
    }

    let remaining = computed;
    let absorbed = 0;
    if (!modCtx.request.isTrueDamage && !modCtx.request.ignoreArmor && defender.armor > 0 && remaining > 0) {
      const remainingBeforeArmor = remaining;
      absorbed = Math.min(defender.armor, remaining);
      defender.armor -= absorbed;
      if (defender.flags.noArmorOverflow) {
        const overflowBlocked = Math.max(0, remainingBeforeArmor - absorbed);
        if (overflowBlocked > 0 && modCtx.request.source !== 'self' && modCtx.request.source !== 'bleed') {
          defender.stats.passiveMitigated += overflowBlocked;
        }
        remaining = 0;
      } else {
        remaining -= absorbed;
      }
    }

    const hpBefore = defender.hp;
    let finalHpLoss = remaining;
    if (modCtx.request.nonLethal && defender.hp - finalHpLoss < 1) {
      finalHpLoss = Math.max(0, defender.hp - 1);
    }

    if (defender.flags.damageBurnsAtk && defender.hp <= 0) {
      const atkBefore = defender.baseAtk;
      const atkLoss = finalHpLoss * 5;
      defender.baseAtk = Math.max(0, defender.baseAtk - atkLoss);
      if (attacker.side !== defender.side) {
        attacker.turnDamageDealt += finalHpLoss;
      }
      this.recordDealtDamage(attacker, defender, req, finalHpLoss, absorbed, finalHpLoss);
      const formula = buildDamageFormula({
        request: modCtx.request,
        rawAmount,
        overrideFixedSource: modCtx.overrideFixedSource,
        attackerBonusItems: modCtx.attackerBonusItems,
        attackerReductionItems: modCtx.attackerReductionItems,
        defenderBonusItems: modCtx.defenderBonusItems,
        defenderReductionItems: modCtx.defenderReductionItems,
        overrideHalf: Boolean(modCtx.overrideHalf),
        overrideHalfSource: modCtx.overrideHalfSource,
        multiplier: modCtx.multiplier,
        multiplierItems: modCtx.multiplierItems,
        maxDamageCap: modCtx.maxDamageCap,
        maxDamageCapSource: modCtx.maxDamageCapSource,
        wasCapped,
        absorbed,
        noArmorOverflow: Boolean(defender.flags.noArmorOverflow),
        finalHpLoss,
        isAtkBurn: true,
        mitigateTrueDamage: Boolean(defender.flags.mitigateTrueDamage),
      });
      this.log(
        'damage',
        `${attacker.def.name} 的 ${modCtx.request.label} 削减了 ${defender.def.name} ${formula.plainText}×5 = ${atkLoss} 点 ATK（ATK: ${atkBefore} → ${defender.baseAtk}）`,
        {
          segments: [
            { type: 'text', text: `${attacker.def.name} 的 ${modCtx.request.label} 削减了 ${defender.def.name} ` },
            { type: 'formula', formula },
            { type: 'text', text: `×5 = ${atkLoss} 点 ATK（ATK: ${atkBefore} → ${defender.baseAtk}）` },
          ],
        },
      );
      if (!req.suppressReactions && modCtx.request.source !== 'self') {
        attacker.def.hooks?.onAfterDamageApply?.(this.ctx, attacker, defender, finalHpLoss, modCtx.request, 'attacker', absorbed);
        defender.def.hooks?.onAfterDamageApply?.(this.ctx, defender, attacker, finalHpLoss, modCtx.request, 'defender', absorbed);
      }
      checkAtkDefeat(this.ctx, defender);
      if (
        modCtx.request.tier &&
        modCtx.request.source !== 'self' &&
        modCtx.request.source !== 'bleed' &&
        !this.state.finished
      ) {
        attacker.def.hooks?.onDamageTierResolved?.(
          this.ctx,
          attacker,
          defender,
          modCtx.request.tier,
          finalHpLoss,
          'attacker',
        );
        if (!this.state.finished) {
          defender.def.hooks?.onDamageTierResolved?.(
            this.ctx,
            defender,
            attacker,
            modCtx.request.tier,
            finalHpLoss,
            'defender',
          );
        }
      }
      return finalHpLoss;
    }

    const burnOverflowOnZero =
      Boolean(defender.flags.overflowDamageBurnsAtk) &&
      !defender.flags.damageBurnsAtk &&
      hpBefore > 0 &&
      finalHpLoss >= hpBefore;
    const atkBurnOverflow = burnOverflowOnZero ? finalHpLoss - hpBefore : 0;

    defender.hp = burnOverflowOnZero ? 0 : defender.hp - finalHpLoss;

    if (attacker.side !== defender.side) {
      attacker.turnDamageDealt += finalHpLoss;
    }
    const effectiveHpLoss = burnOverflowOnZero
      ? finalHpLoss
      : Math.min(finalHpLoss, Math.max(0, hpBefore));
    this.recordDealtDamage(attacker, defender, req, finalHpLoss, absorbed, effectiveHpLoss);

    const formula = buildDamageFormula({
      request: modCtx.request,
      rawAmount,
      overrideFixedSource: modCtx.overrideFixedSource,
      attackerBonusItems: modCtx.attackerBonusItems,
      attackerReductionItems: modCtx.attackerReductionItems,
      defenderBonusItems: modCtx.defenderBonusItems,
      defenderReductionItems: modCtx.defenderReductionItems,
      overrideHalf: Boolean(modCtx.overrideHalf),
      overrideHalfSource: modCtx.overrideHalfSource,
      multiplier: modCtx.multiplier,
      multiplierItems: modCtx.multiplierItems,
      maxDamageCap: modCtx.maxDamageCap,
      maxDamageCapSource: modCtx.maxDamageCapSource,
      wasCapped,
      absorbed,
      noArmorOverflow: Boolean(defender.flags.noArmorOverflow),
      finalHpLoss,
      mitigateTrueDamage: Boolean(defender.flags.mitigateTrueDamage),
    });

    const trueNote = modCtx.request.isTrueDamage ? '[真伤]' : '';
    const prefix = `${attacker.def.name} 的 ${modCtx.request.label}${trueNote} 对 ${defender.def.name} 造成 `;
    const suffix = ` 点伤害（HP: ${hpBefore} → ${defender.hp}）`;
    const resolvedSkillId = modCtx.request.skillId;
    this.lastDamageSource = {
      label: modCtx.request.label,
      skillId: resolvedSkillId,
      attackerSide: attacker.side,
      defenderSide: defender.side,
    };
    this.log('damage', `${prefix}${formula.plainText}${suffix}`, {
      segments: [
        { type: 'text', text: prefix },
        { type: 'formula', formula },
        { type: 'text', text: suffix },
      ],
      damageMeta: {
        attackerSide: attacker.side,
        defenderSide: defender.side,
        source: modCtx.request.source,
        label: modCtx.request.label,
        skillId: resolvedSkillId,
        rawAmount,
        finalHpLoss,
        effectiveHpLoss,
        absorbed,
        hpBefore,
        hpAfter: defender.hp,
        isTrueDamage: modCtx.request.isTrueDamage,
      },
      dodgeMeta:
        modCtx.request.source === 'normal_strike'
          ? {
              attackerSide: attacker.side,
              defenderSide: defender.side,
              evadable: !modCtx.request.unavoidable,
              dodged: false,
            }
          : undefined,
    });

    if (!req.suppressReactions && defender.hp < hpBefore) defender.def.hooks?.onHpLost?.(this.ctx, defender, hpBefore - defender.hp);
    if (this.state.finished) return finalHpLoss;
    if (!req.suppressReactions && modCtx.request.source !== 'self') {
      attacker.def.hooks?.onAfterDamageApply?.(
        this.ctx,
        attacker,
        defender,
        finalHpLoss,
        modCtx.request,
        'attacker',
        absorbed,
      );
      defender.def.hooks?.onAfterDamageApply?.(
        this.ctx,
        defender,
        attacker,
        finalHpLoss,
        modCtx.request,
        'defender',
        absorbed,
      );
    }

    const prevDamageIsSelf = this.currentDamageIsSelf;
    this.currentDamageIsSelf = req.source === 'self' || attacker.side === defender.side;
    try {
      this.checkLethal(defender);
    } finally {
      this.currentDamageIsSelf = prevDamageIsSelf;
    }
    if (
      !this.state.finished &&
      atkBurnOverflow > 0 &&
      defender.flags.damageBurnsAtk
    ) {
      const atkBefore = defender.baseAtk;
      const atkLoss = atkBurnOverflow * 5;
      defender.baseAtk = Math.max(0, defender.baseAtk - atkLoss);
      this.log(
        'damage',
        `【哭泣者】溢出 ${atkBurnOverflow} 点伤害转为削减 ${atkLoss} 点 ATK（ATK: ${atkBefore} → ${defender.baseAtk}）`,
      );
      checkAtkDefeat(this.ctx, defender);
    }
    if (
      modCtx.request.tier &&
      modCtx.request.source !== 'self' &&
      modCtx.request.source !== 'bleed' &&
      !this.state.finished
    ) {
      attacker.def.hooks?.onDamageTierResolved?.(
        this.ctx,
        attacker,
        defender,
        modCtx.request.tier,
        finalHpLoss,
        'attacker',
      );
      if (!this.state.finished) {
        defender.def.hooks?.onDamageTierResolved?.(
          this.ctx,
          defender,
          attacker,
          modCtx.request.tier,
          finalHpLoss,
          'defender',
        );
      }
    }
    return finalHpLoss;
  }

  private applyStun(target: FighterState, source: 'strike' | 'skill' | 'other'): boolean {
    if (this.state.finished) return false;
    if (target.flags.autoCleanseFirstStun) {
      target.flags.autoCleanseFirstStun = false;
      this.log('status', `${target.def.name} 首次眩晕被直接解除！`);
      return false;
    }
    const opp = this.ctx.getOpponent(target.side);
    if (target.def.hooks?.onStunApplied) {
      const allowed = target.def.hooks.onStunApplied(this.ctx, target, opp, source);
      if (!allowed) return false;
    }
    target.stunned = true;
    target.stats.stunsTaken += 1;
    opp.stats.stunsInflicted += 1;
    this.log('status', `${target.def.name} 进入【眩晕】状态！`);
    if (!target.flags._inOnOpponentStunned && opp.def.hooks?.onOpponentStunned) {
      target.flags._inOnOpponentStunned = true;
      try {
        opp.def.hooks.onOpponentStunned(this.ctx, opp, target);
      } finally {
        target.flags._inOnOpponentStunned = false;
      }
    }
    return true;
  }

  private applySevereInjury(target: FighterState): void {
    if (this.state.finished) return;
    target.severeInjuryCount += 1;
    if (target.severeInjuryCount >= 2) {
      target.hp = 0;
      this.log('status', `${target.def.name} 再次重伤，HP 直接归零！`);
      this.checkLethal(target);
      return;
    }

    const willRoll = this.rng.d(100);
    const passed = willRoll > 50;
    this.applyBleed(target, Infinity);
    if (!passed) {
      target.cannotActThisTurn = true;
    }
    this.log(
      'status',
      `${target.def.name} 进入【重伤】状态并附带流血！意志判定【1d100：${willRoll}】${passed ? '通过，仍可行动' : '失败，无法行动'}`,
    );
  }

  private applyBleed(target: FighterState, turns: number, sourceAttacker?: FighterState): void {
    if (target.flags.immuneToBleed) {
      this.log('status', `${target.def.name} 免疫流血效果！`);
      return;
    }
    if (sourceAttacker && (sourceAttacker.counters.bleedDamagePerTick ?? 1) > 1) {
      target.counters.bleedDamagePerTick = Math.max(
        target.counters.bleedDamagePerTick ?? 1,
        sourceAttacker.counters.bleedDamagePerTick,
      );
    }
    if (target.bleedTurns === Infinity) return;
    if (turns === Infinity) {
      target.bleedTurns = Infinity;
    } else {
      target.bleedTurns = Math.max(target.bleedTurns, turns);
    }
    const tickDmg = target.counters.bleedDamagePerTick ?? 1;
    this.log(
      'status',
      `${target.def.name} 陷入【流血】状态（每回合 ${tickDmg} 伤，${turns === Infinity ? '持续至结束' : `${turns} 回合`}）`,
    );
  }

  private startGrapple(
    controller: FighterState,
    victim: FighterState,
    spec: GrappleSpec,
    options?: StartGrappleOptions,
  ): void {
    if (this.state.finished) return;
    if (victim.def.hooks?.onBeforeGrappleStart) {
      const counterSpec = victim.def.hooks.onBeforeGrappleStart(this.ctx, victim, controller, spec);
      if (counterSpec === 'block') {
        controller.stats.grapplesBlockedOrCountered += 1;
        return;
      }
      if (counterSpec) {
        this.ctx.observeSkill(victim, counterSpec.id, counterSpec.name);
        controller.stats.grapplesBlockedOrCountered += 1;
        victim.stats.grapplesInitiated += 1;
        const totalDuration = Number.isFinite(counterSpec.duration)
          ? Math.max(1, counterSpec.duration)
          : Infinity;
        const cmpSymbol = (counterSpec.escapeCompare ?? '>') === '>=' ? '≥' : '>';
        const durText = Number.isFinite(totalDuration) ? `持续 ${totalDuration}T` : '持续至挣脱';
        this.state.activeGrapple = {
          spec: counterSpec,
          controller: victim.side,
          turnsElapsed: 0,
          totalDuration,
          atkLostByVictim: 0,
        };
        this.grappleTriggeredThisTurn = true;
        this.log(
          'grapple',
          `${victim.def.name} 反制组技，抢先以【${counterSpec.name}】压制 ${controller.def.name}（${durText}，挣脱要求 ${cmpSymbol} ${counterSpec.escapeThreshold}）`,
        );
        return;
      }
    }

    this.ctx.observeSkill(controller, spec.id, spec.name);
    const shouldEntryClash =
      !options?.unblockableThisTurn &&
      !options?.skipEntryClash &&
      !spec.forcePerceptionEscapeOnly &&
      Boolean(victim.def.defaultGrapple) &&
      this.getStat(victim, 'grapple', 'anti_grapple') > 0 &&
      !victim.stunned &&
      !victim.cannotActThisTurn;

    if (shouldEntryClash && victim.def.defaultGrapple) {
      const cBd = this.getStatBreakdown(controller, 'grapple', 'anti_grapple');
      const vBd = this.getStatBreakdown(victim, 'grapple', 'anti_grapple');
      const cRoll = this.rng.d(100);
      const vRoll = this.rng.d(100);
      const cFormula = buildSumFormula(
        cBd.base,
        cBd.baseSource,
        cBd.items,
        { roll: cRoll, label: '1d100出目' },
        '组技拼点总值',
      );
      const vFormula = buildSumFormula(
        vBd.base,
        vBd.baseSource,
        vBd.items,
        { roll: vRoll, label: '1d100出目' },
        '组技拼点总值',
      );
      const cTotal = cFormula.result;
      const vTotal = vFormula.result;
      const winnerName = cTotal >= vTotal ? controller.def.name : victim.def.name;
      this.log(
        'grapple',
        `入场组技对拼：${controller.def.name}【${cFormula.plainText}】VS ${victim.def.name}【${vFormula.plainText}】→ ${winnerName} 夺得压制权`,
        {
          segments: [
            { type: 'text', text: `入场组技对拼：${controller.def.name}【` },
            { type: 'formula', formula: cFormula },
            { type: 'text', text: `】VS ${victim.def.name}【` },
            { type: 'formula', formula: vFormula },
            { type: 'text', text: `】→ ${winnerName} 夺得压制权` },
          ],
        },
      );

      if (vTotal > cTotal) {
        controller.stats.grapplesBlockedOrCountered += 1;
        const victimSpec = victim.def.defaultGrapple(this.ctx, victim, controller);
        victim.stats.grapplesInitiated += 1;
        const totalDuration = Number.isFinite(victimSpec.duration)
          ? Math.max(1, victimSpec.duration)
          : Infinity;
        const cmpSymbol = (victimSpec.escapeCompare ?? '>') === '>=' ? '≥' : '>';
        const durText = Number.isFinite(totalDuration) ? `持续 ${totalDuration}T` : '持续至挣脱';
        this.state.activeGrapple = {
          spec: victimSpec,
          controller: victim.side,
          turnsElapsed: 0,
          totalDuration,
          atkLostByVictim: 0,
        };
        this.grappleTriggeredThisTurn = true;
        this.log(
          'grapple',
          `${victim.def.name} 反制压制 ${controller.def.name}，发动组技【${victimSpec.name}】（${durText}，挣脱要求 ${cmpSymbol} ${victimSpec.escapeThreshold}）`,
        );
        if (options?.resolveFirstTickImmediately && !this.state.finished && this.grappleImmediateDepth < 3) {
          this.grappleImmediateDepth += 1;
          let consumed = true;
          try {
            consumed = this.resolveActiveGrapple();
          } finally {
            this.grappleImmediateDepth -= 1;
          }
          if (!consumed && !this.state.finished && !this.state.activeGrapple) {
            this.grappleTriggeredThisTurn = false;
          }
        }
        return;
      }
    }

    controller.stats.grapplesInitiated += 1;
    const totalDuration = Number.isFinite(spec.duration)
      ? Math.max(1, spec.duration + (options?.durationDelta ?? 0))
      : Infinity;
    const cmpSymbol = (spec.escapeCompare ?? '>') === '>=' ? '≥' : '>';
    const durText = Number.isFinite(totalDuration) ? `持续 ${totalDuration}T` : '持续至挣脱';
    this.state.activeGrapple = {
      spec,
      controller: controller.side,
      turnsElapsed: 0,
      totalDuration,
      unblockableThisTurn: options?.unblockableThisTurn,
      atkLostByVictim: 0,
    };
    this.grappleTriggeredThisTurn = true;
    this.log(
      'grapple',
      `${controller.def.name} 对 ${victim.def.name} 发动组技【${spec.name}】（${durText}，挣脱要求 ${cmpSymbol} ${spec.escapeThreshold}）`,
    );

    if (options?.resolveFirstTickImmediately && !this.state.finished && this.grappleImmediateDepth < 3) {
      this.grappleImmediateDepth += 1;
      let consumed = true;
      try {
        consumed = this.resolveActiveGrapple();
      } finally {
        this.grappleImmediateDepth -= 1;
      }
      if (!consumed && !this.state.finished && !this.state.activeGrapple) {
        this.grappleTriggeredThisTurn = false;
      }
    }
  }

  private resolveStrikeAttack(
    attacker: FighterState,
    defender: FighterState,
    options: StrikeAttackOptions = {},
  ): void {
    if (this.state.finished) return;
    const depth = options.recursionDepth ?? 0;
    if (depth >= 5) return;

    if (options.isExtraAttack) {
      const extraCount = attacker.counters._extraAttacksThisTurn ?? 0;
      if (extraCount >= 10) {
        this.log('info', `${attacker.def.name} 本回合追击次数已达上限，停止继续连击`);
        return;
      }
      attacker.counters._extraAttacksThisTurn = extraCount + 1;
    }

    if (!options.isCounter && !options.isExtraAttack && attacker.customAttackOverride) {
      const overrideFn = attacker.customAttackOverride;
      attacker.customAttackOverride = undefined;
      overrideFn(this.ctx, attacker, defender);
      return;
    }

    attacker.stats.normalAttacks += 1;
    if (options.isCounter) attacker.stats.counterAttacks += 1;
    if (options.isExtraAttack) attacker.stats.extraAttacks += 1;

    defender.def.hooks?.onIncomingAttack?.(this.ctx, defender, attacker);
    if (this.state.finished) return;
    attacker.def.hooks?.onBeforeStrikeAttack?.(this.ctx, attacker, defender, options);

    const { finalSlots } = buildEffectiveDamageTable(this.ctx, attacker, defender);
    const rawRoll = this.rng.d(10);
    let finalRoll = rawRoll;

    if (attacker.def.hooks?.onModifyDamageRoll) {
      finalRoll = attacker.def.hooks.onModifyDamageRoll(this.ctx, attacker, defender, finalRoll, 'attacker');
    }
    if (defender.def.hooks?.onModifyDamageRoll) {
      finalRoll = defender.def.hooks.onModifyDamageRoll(this.ctx, defender, attacker, finalRoll, 'defender');
    }

    const selectedSlot = finalSlots[finalRoll - 1];
    const tableDisplay: RollTableDisplay = {
      tableType: 'damage',
      title: `${defender.def.name} 受击表`,
      diceLabel: '1d10',
      rawRoll,
      finalRoll,
      resultLabel: selectedSlot.label,
      slots: finalSlots.map((s) => ({
        index: s.index,
        label: s.label,
        kind: s.kind,
        modifiedBy: s.modifiedBy,
      })),
    };

    const rollNote = rawRoll !== finalRoll ? `${rawRoll} → ${finalRoll}` : `${finalRoll}`;
    this.log(
      'damage_table',
      `${defender.def.name} 的受击表【1d10：${rollNote}】→ ${selectedSlot.label}`,
      { tableDisplay },
    );

    const effectiveKind =
      (options.unavoidable || attacker.flags.unavoidableThisTurn || defender.flags.cannotDodge)
        && selectedSlot.kind === 'dodge' ? 'small' : selectedSlot.kind;

    switch (effectiveKind) {
      case 'dodge': {
        if (attacker.flags.dodgeCountsAsOpponentCrit) {
          defender.stats.crits += 1;
          this.log(
            'crit',
            `${defender.def.name} 掷出回避，受【死神镰刀】效果影响视为 ${defender.def.name} 大成功！`,
          );
          this.resolveStrikeAttack(defender, attacker, {
            isCounter: true,
            recursionDepth: depth + 1,
          });
        } else {
          defender.stats.dodges += 1;
          this.log('dodge', `${defender.def.name} 回避了 ${attacker.def.name} 的攻击！`, {
            dodgeMeta: {
              attackerSide: attacker.side,
              defenderSide: defender.side,
              evadable: true,
              dodged: true,
            },
          });
          attacker.def.hooks?.onBeforeDodgeResolve?.(this.ctx, attacker, defender);
          if (!this.state.finished) {
            attacker.def.hooks?.onDodge?.(this.ctx, attacker, defender, 'attacker');
            defender.def.hooks?.onDodge?.(this.ctx, defender, attacker, 'defender');
          }
        }
        break;
      }
      case 'small':
      case 'medium':
      case 'large':
      case 'xlarge': {
        attacker.stats.normalHits += 1;
        const forcedTier =
          attacker.turnForcedDamageTier ?? (attacker.flags.allHitsAsXlarge ? 'xlarge' : undefined);
        const tier = forcedTier ?? options.forcedTier ?? effectiveKind;
        const baseAmount = TIER_BASE_DAMAGE[tier];
        this.dealDamage({
          attackerId: attacker.side,
          defenderId: defender.side,
          amount: baseAmount,
          tier,
          source: 'normal_strike',
          label: `普通打击（${TIER_LABELS[tier]}）`,
        });
        break;
      }
      case 'random_grapple':
      case 'custom_grapple': {
        if (this.state.activeGrapple) {
          this.dealDamage({
            attackerId: attacker.side,
            defenderId: defender.side,
            amount: TIER_BASE_DAMAGE.large,
            tier: 'large',
            source: 'normal_strike',
            label: `组技转打击（${selectedSlot.label}）`,
          });
          break;
        }
        const customFn =
          selectedSlot.customId && attacker.def.customGrapples?.[selectedSlot.customId];
        const spec = customFn
          ? customFn(this.ctx, attacker, defender)
          : attacker.def.defaultGrapple?.(this.ctx, attacker, defender);
        if (spec) {
          const unblockable = Boolean(attacker.flags.nextGrappleUnblockable);
          attacker.flags.nextGrappleUnblockable = false;
          this.startGrapple(attacker, defender, spec, { unblockableThisTurn: unblockable });
        } else {
          this.dealDamage({
            attackerId: attacker.side,
            defenderId: defender.side,
            amount: TIER_BASE_DAMAGE.large,
            tier: 'large',
            source: 'normal_strike',
            label: '普通打击（大伤害）',
          });
        }
        break;
      }
      case 'custom_skill': {
        if (selectedSlot.customOwner === 'defender') {
          triggerDefensiveSlot(this.ctx, defender, attacker, selectedSlot);
          break;
        }
        this.ctx.observeSkill(attacker, selectedSlot.customId ?? '', selectedSlot.label);
        attacker.def.hooks?.onCustomSlotTriggered?.(
          this.ctx,
          attacker,
          defender,
          selectedSlot.customId ?? selectedSlot.label,
        );
        break;
      }
      case 'force_crit': {
        const rerollCrit = attacker.def.hooks?.onOpponentCrit?.(this.ctx, attacker, defender) ?? false;
        if (rerollCrit) {
          const sub = this.rng.d(2);
          this.log('info', `大成功被强制重判【1d2：${sub}】`);
          if (sub === 1 || defender.flags.fumbleBecomesCrit) {
            defender.stats.crits += 1;
            const note = sub !== 1 ? '（大失败视为大成功）' : '';
            this.log('crit', `${defender.def.name} 再次大成功${note}！顺势反击 ${attacker.def.name}！`);
            this.resolveStrikeAttack(defender, attacker, { isCounter: true, recursionDepth: depth + 1 });
          } else {
            defender.stats.fumbles += 1;
            this.log('fumble', `${defender.def.name} 重判大失败！`);
            resolveFumbleTable(this.ctx, defender, attacker, depth + 1);
          }
        } else {
          defender.stats.crits += 1;
          this.log('crit', `${defender.def.name} 大成功！顺势反击 ${attacker.def.name}！`);
          this.resolveStrikeAttack(defender, attacker, { isCounter: true, recursionDepth: depth + 1 });
        }
        break;
      }
      case 'force_fumble': {
        if (defender.flags.fumbleBecomesCrit) {
          defender.stats.crits += 1;
          this.log('crit', `${defender.def.name} 大失败视为大成功！顺势反击 ${attacker.def.name}！`);
          this.resolveStrikeAttack(defender, attacker, { isCounter: true, recursionDepth: depth + 1 });
          break;
        }
        if (defender.flags.noFumbleThisTurn) {
          defender.stats.dodges += 1;
          this.log('dodge', `${defender.def.name} 本回合无法触发大失败，视为回避！`);
          break;
        }
        defender.stats.fumbles += 1;
        this.log('fumble', `${defender.def.name} 大失败！`);
        resolveFumbleTable(this.ctx, defender, attacker, depth + 1);
        break;
      }
      case 'crit_or_fumble': {
        let sub = this.rng.d(2);
        this.log('info', `大成功/大失败判定【1d2：${sub}】`);
        if (sub === 1 && attacker.def.hooks?.onOpponentCrit?.(this.ctx, attacker, defender)) {
          sub = this.rng.d(2);
          this.log('info', `对手首次大成功重判【1d2：${sub}】`);
        }
        if (sub === 1 || defender.flags.fumbleBecomesCrit) {
          defender.stats.crits += 1;
          const note = sub !== 1 ? '（大失败视为大成功）' : '';
          this.log('crit', `${defender.def.name} 大成功${note}！顺势反击 ${attacker.def.name}！`);
          this.resolveStrikeAttack(defender, attacker, {
            isCounter: true,
            recursionDepth: depth + 1,
          });
        } else if (defender.flags.noFumbleThisTurn) {
          defender.stats.dodges += 1;
          this.log('dodge', `${defender.def.name} 本回合无法触发大失败，视为回避！`);
        } else {
          defender.stats.fumbles += 1;
          this.log('fumble', `${defender.def.name} 大失败！`);
          resolveFumbleTable(this.ctx, defender, attacker, depth + 1);
        }
        break;
      }
      case 'both_small': {
        attacker.stats.normalHits += 1;
        this.dealDamage({
          attackerId: attacker.side,
          defenderId: defender.side,
          amount: 1,
          tier: 'small',
          source: 'normal_strike',
          label: '双方小伤害',
        });
        this.dealDamage({
          attackerId: defender.side,
          defenderId: attacker.side,
          amount: 1,
          tier: 'small',
          source: 'normal_strike',
          label: '双方小伤害',
        });
        break;
      }
      default:
        break;
    }
  }

  private getInitiativeOrder(): [FighterState, FighterState] {
    const a = this.state.fighters.A;
    const b = this.state.fighters.B;
    const percA = this.getStat(a, 'perception', 'normal');
    const percB = this.getStat(b, 'perception', 'normal');
    if (percA !== percB) return percA > percB ? [a, b] : [b, a];
    if (a.baseAtk !== b.baseAtk) return a.baseAtk >= b.baseAtk ? [a, b] : [b, a];
    return [a, b];
  }

  private canContinueTurn(): boolean {
    return !(this.state.finished || this.state.endTurnRequested || this.state.activeGrapple || this.grappleTriggeredThisTurn);
  }

  private runSkillPhase(fighter: FighterState, opponent: FighterState, phase: SkillPhase, escaping = false): void {
    const canCast = () => escaping
      ? !this.state.finished && this.state.activeGrapple?.controller === opponent.side
      : this.canContinueTurn();
    if (!canCast()) return;
    if (fighter.cannotActThisTurn) return;
    if (fighter.stunned && !fighter.def.skills.some(s => s.usableWhileStunned)) return;
    if (fighter.flags.reactiveSkillsOnly) return;

    if (fighter.allSkillsSealedUntilPerception !== undefined && phase === 'status') {
      const check = this.ctx.rollPerceptionFor(fighter, 'anti_skill');
      if (check.total > fighter.allSkillsSealedUntilPerception) {
        fighter.allSkillsSealedUntilPerception = undefined;
        this.log('skill', `${fighter.def.name} 察觉判定【${check.total}】成功解除技能封锁！`);
      } else {
        this.log('skill', `${fighter.def.name} 技能封锁中，察觉判定【${check.total}】未能解除`);
      }
    }

    const candidates = fighter.def.skills
      .filter((skill) => {
        if (skill.passiveOnly || (fighter.stunned && !skill.usableWhileStunned)) return false;
        if (escaping && !skill.usableWhileGrappled) return false;
        if ((skill.phase ?? 'main') !== phase) return false;
        if (isSkillSealed(this.ctx, fighter, skill)) return false;
        if ((fighter.skillCooldowns[skill.id] ?? 0) > 0) return false;
        if (skill.oncePerMatch && (fighter.skillUseCounts[skill.id] ?? 0) > 0) return false;
        return true;
      })
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

    for (const chosen of candidates) {
      if (!canCast()) break;
      // 前一招可能被反制致晕，候选列表建立后需重新检查行动资格。
      if (fighter.cannotActThisTurn) break;
      if (fighter.stunned && !chosen.usableWhileStunned) continue;
      if (chosen.canUse && !chosen.canUse(this.ctx, fighter, opponent)) continue;

      if (this.collectTelemetry) {
        const ledger = this.getOrCreateSkillLedger(fighter, chosen.id);
        ledger.readyChecksPassed += 1;
        if (ledger.firstReadyTurn === null) {
          ledger.firstReadyTurn = this.state.turn;
        }
      }

      this.log('skill', `${fighter.def.name} 发动技能【${chosen.name}】！`);

      const firstCast = !opponent.seenSkillIds.includes(chosen.id);
      if (!chosen.unblockable && opponent.def.hooks?.onBeforeSkillCast) {
        const allow = opponent.def.hooks.onBeforeSkillCast(this.ctx, fighter, opponent, chosen);
        if (!allow) {
          fighter.skillCooldowns[chosen.id] = chosen.ct ?? 1;
          fighter.skillUseCounts[chosen.id] = (fighter.skillUseCounts[chosen.id] ?? 0) + 1;
          fighter.stats.skillsCast += 1;
          fighter.stats.skillsBlocked += 1;
          fighter.stats.skillPerceptionChecksAgainst += 1;
          fighter.stats.skillsPerceivedByOpponent += 1;
          opponent.stats.skillsPerceivedAsDefender += 1;
          if (this.collectTelemetry) {
            this.getOrCreateSkillLedger(fighter, chosen.id).blockedCount += 1;
          }
          continue;
        }
      }

      if (!canCast()) break;
      fighter.skillUseCounts[chosen.id] = (fighter.skillUseCounts[chosen.id] ?? 0) + 1;
      fighter.stats.skillsCast += 1;
      fighter.skillCooldowns[chosen.id] = chosen.ct ?? 1;
      const execFrame: SkillExecutionFrame = {
        casterSide: fighter.side,
        skillId: chosen.id,
        category: chosen.category,
        dealtPositiveDamage: false,
        perceivedInThisExec: false,
      };
      if (this.collectTelemetry) {
        const ledger = this.getOrCreateSkillLedger(fighter, chosen.id);
        ledger.executedCount += 1;
        if (ledger.firstExecutedTurn === null) {
          ledger.firstExecutedTurn = this.state.turn;
        }
      }
      const prevSkillId = this.currentExecutingSkillId;
      const previousFirst = this.firstCastDefender;
      this.firstCastDefender = firstCast ? opponent : undefined;
      this.currentExecutingSkillId = chosen.id;
      this.skillExecStack.push(execFrame);
      try {
        opponent.def.hooks?.onOpponentSkillCast?.(this.ctx, opponent, fighter, chosen);
        opponent.def.hooks?.onOpponentActiveSkill?.(this.ctx, opponent, fighter, chosen);
        if (!this.state.finished) chosen.execute(this.ctx, fighter, opponent);
        if (!this.state.finished && !execFrame.perceivedInThisExec) {
          opponent.def.hooks?.onOpponentSkillResolved?.(this.ctx, opponent, fighter, chosen);
        }
      } finally {
        this.skillExecStack.pop();
        if (this.collectTelemetry) {
          const ledger = this.getOrCreateSkillLedger(fighter, chosen.id);
          if (execFrame.dealtPositiveDamage) {
            ledger.positiveDamageExecutions += 1;
            ledger.effectSuccessExecutions += 1;
          } else if (
            !execFrame.perceivedInThisExec &&
            (execFrame.category === 'status' || execFrame.category === 'grapple')
          ) {
            ledger.effectSuccessExecutions += 1;
          }
        }
        this.currentExecutingSkillId = prevSkillId;
        this.firstCastDefender = previousFirst;
      }
    }
  }

  private resolveActiveGrapple(): boolean {
    const grapple = this.state.activeGrapple;
    if (!grapple || this.state.finished) return false;

    const controller = this.state.fighters[grapple.controller];
    const victim = this.ctx.getOpponent(grapple.controller);
    const controllerCanAct = !controller.stunned && !controller.cannotActThisTurn;
    const victimCanAct = !victim.stunned && !victim.cannotActThisTurn;

    // Controller stunned / cannot act -> cannot maintain grapple, breaks immediately.
    if (!controllerCanAct) {
      const atkLost = grapple.atkLostByVictim;
      this.state.activeGrapple = null;
      this.log(
        'grapple',
        `${controller.def.name} 处于无法行动状态，组技【${grapple.spec.name}】被迫解除！`,
      );
      if (!this.state.finished) {
        victim.def.hooks?.onGrappleEnded?.(this.ctx, victim, controller, atkLost);
      }
      return false;
    }

    if (victimCanAct && victim.def.skills.some(skill => skill.usableWhileGrappled)) {
      this.runSkillPhase(victim, controller, 'status', true);
      if (this.state.finished || this.state.activeGrapple !== grapple) return false;
    }
    // Check escape FIRST at turn start (entry grapple clash already decided controller in startGrapple).
    if (!victimCanAct) {
      grapple.unblockableThisTurn = false;
      this.log('grapple', `${victim.def.name} 处于无法行动状态，本回合无法挣脱组技！`);
    } else if (grapple.unblockableThisTurn) {
      grapple.unblockableThisTurn = false;
      this.log('grapple', `${victim.def.name} 本回合无法察觉该组技，未能挣脱！`);
    } else {
      victim.stats.grappleEscapeAttempts += 1;
      const cmp = grapple.spec.escapeCompare ?? '>';
      const cmpSymbol = cmp === '>=' ? '≥' : '>';
      // Entry uses grapple vs grapple, while an actual escape uses perception.
      const esc = this.rollPerceptionWithFormula(
        victim, 'anti_grapple', victim.counters.grappleEscapeBonus ?? 0, '挣脱加成', victim.flags.doubleEscape,
      );
      const passed =
        cmp === '>=' ? esc.total >= grapple.spec.escapeThreshold : esc.total > grapple.spec.escapeThreshold;
      const customHandler = grapple.spec.onEscapeCheckPassed;
      const pPrefix = `${victim.def.name} 挣脱察觉判定（要求 ${cmpSymbol} ${grapple.spec.escapeThreshold}）：【`;
      const pSuffix = customHandler
        ? `】→ ${passed ? '判定通过！' : '判定未过'}`
        : `】→ ${passed ? '成功挣脱！' : '挣脱失败'}`;
      this.log('grapple', `${pPrefix}${esc.formula.plainText}${pSuffix}`, {
        segments: [
          { type: 'text', text: pPrefix },
          { type: 'formula', formula: esc.formula },
          { type: 'text', text: pSuffix },
        ],
      });

      if (passed) {
        const broken = !customHandler || customHandler(this.ctx, controller, victim);
        if (this.state.finished) return true;
        if (broken) {
          victim.stats.grappleEscapes += 1;
          const atkLost = grapple.atkLostByVictim;
          const escapedSpec = grapple.spec;
          const triggeredBefore = this.grappleTriggeredThisTurn;
          this.state.activeGrapple = null;
          victim.def.hooks?.onGrappleEscaped?.(this.ctx, victim, controller, escapedSpec);
          if (!this.state.finished && !this.state.activeGrapple) {
            escapedSpec.onEscape?.(this.ctx, controller, victim);
          }
          if (!this.state.finished) {
            victim.def.hooks?.onGrappleEnded?.(this.ctx, victim, controller, atkLost);
          }
          if (
            this.state.finished ||
            this.state.activeGrapple !== null ||
            (!triggeredBefore && this.grappleTriggeredThisTurn)
          ) {
            return true;
          }
          return false;
        }
      }
    }

    if (this.state.finished || this.state.activeGrapple !== grapple) return true;

    grapple.turnsElapsed += 1;
    controller.stats.grappleTurnsControlled += 1;
    const durLabel = Number.isFinite(grapple.totalDuration) ? String(grapple.totalDuration) : '∞';
    this.log(
      'grapple',
      `组技进行中【${grapple.spec.name}】（第 ${grapple.turnsElapsed}/${durLabel} 回合）`,
    );
    this.applyGrappleTick(grapple, controller, victim);
    if (this.state.finished) return true;

    if (victim.def.hooks?.onGrappleTicked) {
      const autoEscaped = victim.def.hooks.onGrappleTicked(
        this.ctx,
        victim,
        controller,
        grapple.turnsElapsed,
      );
      if (autoEscaped) {
        victim.stats.grappleEscapes += 1;
        const atkLost = grapple.atkLostByVictim;
        this.state.activeGrapple = null;
        if (!this.state.finished) {
          victim.def.hooks?.onGrappleEnded?.(this.ctx, victim, controller, atkLost);
        }
        return true;
      }
    }

    if (
      !this.state.finished &&
      this.state.activeGrapple === grapple &&
      grapple.turnsElapsed >= grapple.totalDuration
    ) {
      this.finishGrapple(grapple, controller, victim);
    }
    return true;
  }

  private applyGrappleTick(
    grapple: NonNullable<BattleState['activeGrapple']>,
    controller: FighterState,
    victim: FighterState,
  ): void {
    const grappleEffectDelta =
      (controller.counters.grappleEffectBonus ?? 0) - (victim.counters.grappleEffectReduction ?? 0);
    const rawTickDmg = grapple.spec.damagePerTurn ?? 0;
    if (rawTickDmg > 0) {
      const tickDmg = Math.max(0, rawTickDmg + grappleEffectDelta);
      if (tickDmg > 0) {
        this.dealDamage({
          attackerId: controller.side,
          defenderId: victim.side,
          amount: tickDmg,
          source: 'grapple_tick',
          // 持续伤害通常在发动回合之后发生，仅归入压制方已注册的同 ID 组技。
          skillId: controller.def.skills.some(
            skill => skill.id === grapple.spec.id && skill.category === 'grapple',
          ) ? grapple.spec.id : undefined,
          isTrueDamage: grapple.spec.trueDamagePerTurn,
          label: `${grapple.spec.name}（持续伤害）`,
        });
      } else {
        this.log(
          'grapple',
          `【${grapple.spec.name}】本回合持续伤害（${rawTickDmg}）被 ${victim.def.name} 的组技抗性完全抵消！`,
        );
      }
    }
    const rawAtkPen = grapple.spec.atkPenaltyPerTurn ?? 0;
    if (!this.state.finished && rawAtkPen > 0) {
      const effAtkPen = Math.max(0, rawAtkPen + grappleEffectDelta);
      if (effAtkPen > 0) {
        const beforeAtk = victim.baseAtk;
        reduceBaseAtk(this.ctx, victim, effAtkPen);
        const reduced = beforeAtk - victim.baseAtk;
        grapple.atkLostByVictim += reduced;
        if (reduced > 0) {
          controller.stats.grappleAtkDrained += reduced;
        }
        this.log(
          'grapple',
          `${victim.def.name} ATK -${reduced}（当前 ${victim.baseAtk}）`,
        );
        if (reduced > 0) {
          victim.def.hooks?.onGrappleAtkReduced?.(this.ctx, victim, controller, reduced);
        }
      } else {
        this.log(
          'grapple',
          `【${grapple.spec.name}】本回合 ATK 削减（${rawAtkPen}）被 ${victim.def.name} 的组技抗性完全抵消！`,
        );
      }
    }
    if (!this.state.finished && grapple.spec.perceptionPenaltyPerTurn) {
      const nextPerc = victim.basePerception - grapple.spec.perceptionPenaltyPerTurn;
      victim.basePerception = grapple.spec.allowNegativePerception ? nextPerc : Math.max(0, nextPerc);
      this.log(
        'grapple',
        `${victim.def.name} 察觉 -${grapple.spec.perceptionPenaltyPerTurn}（当前 ${victim.basePerception}）`,
      );
    }
    grapple.spec.onTick?.(this.ctx, controller, victim, grapple.turnsElapsed);
  }

  private finishGrapple(
    grapple: NonNullable<BattleState['activeGrapple']>,
    controller: FighterState,
    victim: FighterState,
  ): void {
    this.log('grapple', `组技【${grapple.spec.name}】持续时间结束，触发终结效果！`);
    grapple.spec.onFinish?.(this.ctx, controller, victim);
    if (!this.state.finished && grapple.spec.instantWinOnFinish) {
      if (victim.flags.immuneToGrappleInstantWin) {
        this.log('grapple', `${victim.def.name} 免疫因组技影响而直接失败！`);
      } else {
        this.forceWin(controller.side, `组技【${grapple.spec.name}】终结获胜`);
      }
    }
    const atkLost = grapple.atkLostByVictim;
    this.state.activeGrapple = null;
    if (!this.state.finished) {
      victim.def.hooks?.onGrappleEnded?.(this.ctx, victim, controller, atkLost);
    }
  }

  private runAtkClash(round1PerceptionDefender?: FighterState): ClashOutcome | null {
    if (this.state.endTurnRequested || this.state.fighters.A.flags.skipClashThisTurn ||
        this.state.fighters.B.flags.skipClashThisTurn) return null;
    const res = this.resolveAtkClashInternal(round1PerceptionDefender);
    this.state.fighters.A.nextClashRoll = this.state.fighters.B.nextClashRoll = undefined;
    if (this.state.finished) return null;
    if (res) {
      res.winner.stats.clashWins += 1;
      res.winner.stats.clashTotal += 1;
      res.loser.stats.clashTotal += 1;
      res.winner.def.hooks?.onClashOutcome?.(this.ctx, res.winner, res.loser, true);
      // 保留胜负统计，只取消此次拼点产生的攻击。
      if (res.loser.def.hooks?.onClashOutcome?.(this.ctx, res.loser, res.winner, false) === 'evade') return null;
    }
    return this.state.finished ? null : res;
  }

  private resolveAtkClashInternal(round1PerceptionDefender?: FighterState): ClashOutcome | null {
    const a = this.state.fighters.A;
    const b = this.state.fighters.B;

    const aCanAct = !a.stunned && !a.cannotActThisTurn;
    const bCanAct = !b.stunned && !b.cannotActThisTurn;

    if (!aCanAct && !bCanAct) {
      this.log('info', '双方本回合均无法行动，回合跳过');
      return null;
    }
    if (aCanAct && !bCanAct) {
      b.stats.clashAutoFails += 1;
      this.log('clash', `${b.def.name} 无法行动，${a.def.name} 直接获得本回合攻击权！`);
      return { winner: a, loser: b };
    }
    if (!aCanAct && bCanAct) {
      a.stats.clashAutoFails += 1;
      this.log('clash', `${a.def.name} 无法行动，${b.def.name} 直接获得本回合攻击权！`);
      return { winner: b, loser: a };
    }

    const aAutoWin = Boolean(a.flags.autoWinClashThisTurn);
    const bAutoWin = Boolean(b.flags.autoWinClashThisTurn);
    a.flags.autoWinClashThisTurn = false;
    b.flags.autoWinClashThisTurn = false;
    if (aAutoWin !== bAutoWin) {
      const winner = aAutoWin ? a : b;
      const loser = aAutoWin ? b : a;
      this.log('clash', `${winner.def.name} 技能效果生效，本回合攻击拼点自动获胜！`);
      return { winner, loser };
    }

    const bdA = this.getStatBreakdown(a, 'atk', 'normal');
    const bdB = this.getStatBreakdown(b, 'atk', 'normal');
    const extrasA = [...bdA.items];
    const extrasB = [...bdB.items];
    // 技能内部的对拼与雷神首轮突袭都不直接决定普通打击。
    const normal = !round1PerceptionDefender && !this.skillExecStack.length;
    if (normal && (a.flags.swapClashBase || b.flags.swapClashBase)) {
      extrasA.push({ amount: b.baseAtk - a.baseAtk, source: '方向转换' });
      extrasB.push({ amount: a.baseAtk - b.baseAtk, source: '方向转换' });
    }
    if (round1PerceptionDefender?.side === 'A') {
      const pA = this.getStat(a, 'perception', 'normal');
      if (pA !== 0) extrasA.push({ amount: pA, source: '雷神·察觉加成' });
    }
    if (round1PerceptionDefender?.side === 'B') {
      const pB = this.getStat(b, 'perception', 'normal');
      if (pB !== 0) extrasB.push({ amount: pB, source: '雷神·察觉加成' });
    }

    const baseTotalA = bdA.base + extrasA.reduce((s, x) => s + x.amount, 0);
    const baseTotalB = bdB.base + extrasB.reduce((s, x) => s + x.amount, 0);
    const dieCountA = a.turnClashDice?.count ?? a.def.combatDieCount ?? 1;
    const dieCountB = b.turnClashDice?.count ?? b.def.combatDieCount ?? 1;
    const dieA = a.turnClashDice?.sides ?? a.def.combatDieSides ?? 100;
    const dieB = b.turnClashDice?.sides ?? b.def.combatDieSides ?? 100;

    const maxRollB = b.turnClashDice?.highest ? dieB : dieCountB * dieB;
    const rollDie = (count: number, sides: number, highest?: boolean): number => {
      if (highest) {
        const { rolls } = this.rng.rollDice(count, sides);
        this.log('clash', count + 'd' + sides + ' 取高【' + rolls.join('、') + '】');
        return Math.max(...rolls);
      }
      let sum = 0;
      for (let i = 0; i < count; i++) sum += this.rng.d(sides);
      return sum;
    };
    const hasSpecialClash = Boolean(
        a.def.hooks?.onNormalDice || b.def.hooks?.onNormalDice ||
      a.def.hooks?.onAfterClashRoll ||
        b.def.hooks?.onAfterClashRoll ||
        a.def.hooks?.onPredictClash ||
        b.def.hooks?.onPredictClash ||
        a.def.hooks?.onRerollClash ||
        b.def.hooks?.onRerollClash ||
        a.def.hooks?.onClashDice ||
        b.def.hooks?.onClashDice ||
        a.def.hooks?.onClashRematch || b.def.hooks?.onClashRematch ||
        a.def.hooks?.onClashResolved ||
        b.def.hooks?.onClashResolved,
    );

    const selectA = normal && a.publicDice?.remaining.length ? a.def.hooks?.selectNormalRoll : undefined;
    const selectB = normal && b.publicDice?.remaining.length ? b.def.hooks?.selectNormalRoll : undefined;
    // 公开出目与正式拼点共用同一枚骰。八杰集需先确定另一方的出目才能选骰，
    // 这里只预览，若做局放弃拼点，不消耗公开骰。
    const drawA = () => (normal ? b.counters.lockedOpponentRoll : undefined)
      ?? a.nextClashRoll ?? rollDie(dieCountA, dieA, a.turnClashDice?.highest);
    const drawB = () => (normal ? a.counters.lockedOpponentRoll : undefined)
      ?? b.nextClashRoll ?? rollDie(dieCountB, dieB, b.turnClashDice?.highest);
    const previewA = () => {
      if (selectA) {
        b.nextClashRoll = drawB();
        return selectA(this.ctx, a, b.nextClashRoll, baseTotalA - baseTotalB).roll;
      }
      a.nextClashRoll = drawA();
      return a.nextClashRoll;
    };
    const previewB = () => {
      if (selectB) {
        a.nextClashRoll = drawA();
        return selectB(this.ctx, b, a.nextClashRoll, baseTotalB - baseTotalA).roll;
      }
      b.nextClashRoll = drawB();
      return b.nextClashRoll;
    };
    const overrideA = a.def.hooks?.onResolveClash?.(this.ctx, a, b, previewB);
    if (overrideA) return overrideA;
    const overrideB = b.def.hooks?.onResolveClash?.(this.ctx, b, a, previewA);
    if (overrideB) return overrideB;
    const countA = extrasA.length;
    const countB = extrasB.length;
    for (let attempt = 0; attempt < 5; attempt++) {
      // 平局重试不消耗公开骰，也不累计上一轮的溢出修正。
      extrasA.length = countA;
      extrasB.length = countB;
      let atkA = baseTotalA;
      let atkB = baseTotalB;
      let dieLabelA = `${dieCountA}d${dieA}出目`;
      let dieLabelB = `${dieCountB}d${dieB}出目`;
      if (a.turnClashDice?.highest) dieLabelA += '取高';
      if (b.turnClashDice?.highest) dieLabelB += '取高';
      let preparedB: number | undefined;
      let rawA: number;
      if (selectA && selectB) {
        // 双方均须后选时，同步揭示各自最小骰。
        rawA = Math.min(...a.publicDice!.remaining);
        preparedB = Math.min(...b.publicDice!.remaining);
        dieLabelA = dieLabelB = '公开骰';
      } else if (selectA) {
        const pick = selectA(this.ctx, a, drawB(), atkA - atkB);
        rawA = pick.roll;
        preparedB = pick.otherRoll;
        dieLabelA = pick.label;
        atkA += pick.bonus;
        if (pick.bonus) extrasA.push({ amount: pick.bonus, source: '誓约' });
      } else {
        rawA = drawA();
        if (selectB) {
          const pick = selectB(this.ctx, b, rawA, atkB - atkA);
          rawA = pick.otherRoll;
          preparedB = pick.roll;
          dieLabelB = pick.label;
          atkB += pick.bonus;
          if (pick.bonus) extrasB.push({ amount: pick.bonus, source: '誓约' });
        }
      }
      a.nextClashRoll = undefined;
      let rollA = rawA;
      if (a.turnClashRollFloor) rollA = Math.max(rollA, a.turnClashRollFloor);
      const formulaAInit = buildSumFormula(
        bdA.base,
        bdA.baseSource,
        extrasA,
        { roll: rollA, label: dieLabelA },
        'ATK拼点总值',
      );
      let totalA = formulaAInit.result;

      if (totalA <= atkB && !hasSpecialClash) {
        this.state.lastClashDiff = atkB - totalA;
        const clash: ClashDisplay = {
          winner: 'B',
          autoFailSide: 'A',
          sideA: { atk: atkA, roll: rollA, total: totalA, note: '自动失败', formula: formulaAInit },
          sideB: { atk: atkB, note: '无需掷骰' },
        };
        this.log(
          'clash',
          `${a.def.name} 的攻击【${formulaAInit.plainText}】≤ ${b.def.name} ATK(${atkB})，自动失败！`,
          {
            clash,
            segments: [
              { type: 'text', text: `${a.def.name} 的攻击【` },
              { type: 'formula', formula: formulaAInit },
              { type: 'text', text: `】≤ ${b.def.name} ATK(${atkB})，自动失败！` },
            ],
          },
        );
        return { winner: b, loser: a };
      }

      if (totalA >= atkB + maxRollB && !hasSpecialClash) {
        this.state.lastClashDiff = totalA - atkB;
        const clash: ClashDisplay = {
          winner: 'A',
          autoWinSide: 'A',
          sideA: { atk: atkA, roll: rollA, total: totalA, note: '自动成功', formula: formulaAInit },
          sideB: { atk: atkB, note: '无需掷骰' },
        };
        this.log(
          'clash',
          `${a.def.name} 的攻击【${formulaAInit.plainText}】≥ ${b.def.name} ATK+${maxRollB}，自动成功！`,
          {
            clash,
            segments: [
              { type: 'text', text: `${a.def.name} 的攻击【` },
              { type: 'formula', formula: formulaAInit },
              { type: 'text', text: `】≥ ${b.def.name} ATK+${maxRollB}，自动成功！` },
            ],
          },
        );
        return { winner: a, loser: b };
      }

      const rawB = preparedB ?? drawB();
      b.nextClashRoll = undefined;
      const rawRollsFor = (fighter: FighterState) => {
        if (!normal) return undefined;
        return fighter === a ? { self: rawA, opponent: rawB } : { self: rawB, opponent: rawA };
      };
      let rollB = rawB;
      if (b.turnClashRollFloor) rollB = Math.max(rollB, b.turnClashRollFloor);
      let totalB = atkB + rollB;

      // 双方先读取相同的原始出目，平局重掷时不沿用本次修正。
      const adjA = normal ? a.def.hooks?.onNormalDice?.(this.ctx, a, rawA, rawB) : undefined;
      const adjB = normal ? b.def.hooks?.onNormalDice?.(this.ctx, b, rawB, rawA) : undefined;
      if (adjA?.bonus) { atkA += adjA.bonus.amount; extrasA.push(adjA.bonus); }
      if (adjB?.bonus) { atkB += adjB.bonus.amount; extrasB.push(adjB.bonus); }
      rollA = Math.max(rollA, adjA?.roll ?? rollA);
      rollB = Math.max(rollB, adjB?.roll ?? rollB);
      totalA = atkA + rollA;
      totalB = atkB + rollB;
      const rawPredA = a.def.hooks?.onPredictClash?.(this.ctx, a, b, rollA, rollB) ?? false;
      const rawPredB = b.def.hooks?.onPredictClash?.(this.ctx, b, a, rollA, rollB) ?? false;
      const predA = typeof rawPredA === 'boolean' ? { hit: rawPredA, diff: 0 } : rawPredA;
      const predB = typeof rawPredB === 'boolean' ? { hit: rawPredB, diff: 0 } : rawPredB;

      let predictWinnerSide: Side | null = null;
      let predictBothNote = '';
      if (predA.hit && !predB.hit) {
        predictWinnerSide = 'A';
      } else if (predB.hit && !predA.hit) {
        predictWinnerSide = 'B';
      } else if (predA.hit && predB.hit) {
        if (predA.diff < predB.diff) {
          predictWinnerSide = 'A';
          predictBothNote = `（双方同时命中，${a.def.name} 预判更精准：偏差 ${predA.diff} < ${predB.diff}）`;
        } else if (predB.diff < predA.diff) {
          predictWinnerSide = 'B';
          predictBothNote = `（双方同时命中，${b.def.name} 预判更精准：偏差 ${predB.diff} < ${predA.diff}）`;
        } else {
          this.log('info', `双方【先之先】同时命中且预判偏差相同（${predA.diff}），进入常规拼点！`);
        }
      }

      const forceA = adjA?.decision === 'win' || adjB?.decision === 'lose';
      const forceB = adjB?.decision === 'win' || adjA?.decision === 'lose';
      let reason = '先之先预判';
      if (forceA !== forceB) {
        predictWinnerSide = forceA ? 'A' : 'B';
        reason = adjA?.reason ?? adjB?.reason ?? '直接判定';
      }
      if (predictWinnerSide) {
        const winnerSide: Side = predictWinnerSide;
        const fA = buildSumFormula(bdA.base, bdA.baseSource, extrasA, { roll: rollA, label: dieLabelA }, 'ATK拼点总值');
        const fB = buildSumFormula(bdB.base, bdB.baseSource, extrasB, { roll: rollB, label: dieLabelB }, 'ATK拼点总值');
        const clash: ClashDisplay = {
          winner: winnerSide,
          autoWinSide: winnerSide,
          sideA: { atk: atkA, roll: rollA, total: totalA, formula: fA },
          sideB: { atk: atkB, roll: rollB, total: totalB, formula: fB },
        };
        this.log(
          'clash',
          `${reason}生效：${a.def.name}【${fA.plainText}】VS ${b.def.name}【${fB.plainText}】→ ${this.state.fighters[winnerSide].def.name} 自动胜利${predictBothNote}`,
          {
            clash,
            segments: [
              { type: 'text', text: `${reason}生效：${a.def.name}【` },
              { type: 'formula', formula: fA },
              { type: 'text', text: `】VS ${b.def.name}【` },
              { type: 'formula', formula: fB },
              { type: 'text', text: `】→ ${this.state.fighters[winnerSide].def.name} 自动胜利${predictBothNote}` },
            ],
          },
        );
        this.state.lastClashDiff = Math.abs(totalA - totalB);
        const winner = winnerSide === 'A' ? a : b;
        const loser = winnerSide === 'A' ? b : a;
        winner.stats.clashPredicts += 1;
        const winTotal = winnerSide === 'A' ? totalA : totalB;
        const loseTotal = winnerSide === 'A' ? totalB : totalA;
        const winRoll = winnerSide === 'A' ? rollA : rollB;
        const loseRoll = winnerSide === 'A' ? rollB : rollA;
        winner.def.hooks?.onClashResolved?.(this.ctx, winner, loser, {
          won: true,
          selfTotal: winTotal,
          oppTotal: loseTotal,
          overflow: Math.max(0, winTotal - loseTotal),
          viaPredict: true,
          selfRoll: winRoll,
          oppRoll: loseRoll,
          normalRolls: rawRollsFor(winner),
        });
        loser.def.hooks?.onClashResolved?.(this.ctx, loser, winner, {
          won: false,
          selfTotal: loseTotal,
          oppTotal: winTotal,
          overflow: 0,
          viaPredict: true,
          selfRoll: loseRoll,
          oppRoll: winRoll,
          normalRolls: rawRollsFor(loser),
        });
        const replacementTier = forceA !== forceB ? (forceA ? adjB : adjA)?.lossTier : undefined;
        return { winner, loser, replacementTier };
      }

      // Both reactions see the opponent's original die, independent of side and roll floors.
      const preModTotalA = totalA;
      const preModTotalB = totalB;
      let rerolledA = false;
      let rerolledB = false;
      const revisedA = a.def.hooks?.onClashDice?.(this.ctx, a, rollA, rawB);
      if (this.state.finished) return null;
      const revisedB = b.def.hooks?.onClashDice?.(this.ctx, b, rollB, rawA);
      if (this.state.finished) return null;
      if (revisedA !== undefined) {
        if (typeof revisedA === 'number') {
          a.stats.clashRerolls++;
          rerolledA = true;
          rollA = revisedA;
        } else rollA = revisedA.adjustedRoll;
        totalA = atkA + rollA;
      }
      if (revisedB !== undefined) {
        if (typeof revisedB === 'number') {
          b.stats.clashRerolls++;
          rerolledB = true;
          rollB = revisedB;
        } else rollB = revisedB.adjustedRoll;
        totalB = atkB + rollB;
      }
      if (totalA < totalB && a.def.hooks?.onRerollClash) {
        const nextRollA = a.def.hooks.onRerollClash(this.ctx, a, b, totalA, totalB, rollA);
        if (nextRollA !== undefined) {
          a.stats.clashRerolls += 1;
          rerolledA = true;
          rollA = nextRollA;
          totalA = atkA + rollA;
        }
      } else if (totalB < totalA && b.def.hooks?.onRerollClash) {
        const nextRollB = b.def.hooks.onRerollClash(this.ctx, b, a, totalB, totalA, rollB);
        if (nextRollB !== undefined) {
          b.stats.clashRerolls += 1;
          rerolledB = true;
          rollB = nextRollB;
          totalB = atkB + rollB;
        }
      }

      const clashExtrasA = [...extrasA];
      const clashExtrasB = [...extrasB];
      const modA = a.def.hooks?.onAfterClashRoll?.(this.ctx, a, b, totalA, totalB);
      if (this.state.finished) return null;
      if (modA) {
        if (modA.selfBonus !== 0) clashExtrasA.push({ amount: modA.selfBonus, source: '拼点修正' });
        if (modA.oppBonus !== 0) clashExtrasB.push({ amount: modA.oppBonus, source: '拼点修正' });
        totalA += modA.selfBonus;
        totalB += modA.oppBonus;
      }
      const modB = b.def.hooks?.onAfterClashRoll?.(this.ctx, b, a, totalB, totalA);
      if (this.state.finished) return null;
      if (modB) {
        if (modB.selfBonus !== 0) clashExtrasB.push({ amount: modB.selfBonus, source: '拼点修正' });
        if (modB.oppBonus !== 0) clashExtrasA.push({ amount: modB.oppBonus, source: '拼点修正' });
        totalB += modB.selfBonus;
        totalA += modB.oppBonus;
      }

      if (totalA !== totalB && (a.def.hooks?.onClashRematch || b.def.hooks?.onClashRematch)) {
        const rematch = (self: FighterState, other: FighterState, mine: number, theirs: number,
          selfRoll: number, oppRoll: number) => self.def.hooks?.onClashRematch?.(this.ctx, self, other, {
          won: mine > theirs, selfTotal: mine, oppTotal: theirs, overflow: Math.max(0, mine - theirs),
          viaPredict: false, selfRoll, oppRoll,
        });
        const first = rematch(a, b, totalA, totalB, rollA, rollB);
        const second = first ? undefined : rematch(b, a, totalB, totalA, rollB, rollA);
        if (first || second) {
          const nextA = first?.selfRoll ?? second!.oppRoll;
          const nextB = first?.oppRoll ?? second!.selfRoll;
          totalA += nextA - rollA;
          totalB += nextB - rollB;
          rollA = nextA;
          rollB = nextB;
          dieLabelA = dieLabelB = '底牌';
        }
      }
      if (totalA === totalB) {
        this.log('clash', `ATK 拼点平局（${totalA} = ${totalB}），重新判定`);
        continue;
      }

      const fA = buildSumFormula(bdA.base, bdA.baseSource, clashExtrasA, { roll: rollA, label: dieLabelA }, 'ATK拼点总值');
      const fB = buildSumFormula(bdB.base, bdB.baseSource, clashExtrasB, { roll: rollB, label: dieLabelB }, 'ATK拼点总值');
      this.state.lastClashDiff = Math.abs(totalA - totalB);
      const winnerSide: Side = totalA > totalB ? 'A' : 'B';
      const flippedByMod =
        (winnerSide === 'A' && preModTotalA < preModTotalB) ||
        (winnerSide === 'B' && preModTotalB < preModTotalA);
      const clash: ClashDisplay = {
        winner: winnerSide,
        sideA: { atk: atkA, roll: rollA, total: totalA, formula: fA },
        sideB: { atk: atkB, roll: rollB, total: totalB, formula: fB },
      };
      this.log(
        'clash',
        `ATK 拼点：${a.def.name}【${fA.plainText}】VS ${b.def.name}【${fB.plainText}】→ ${this.state.fighters[winnerSide].def.name} 获胜`,
        {
          clash,
          clashMeta: {
            preModTotalA,
            preModTotalB,
            postModTotalA: totalA,
            postModTotalB: totalB,
            flippedByMod,
            dieLabelA,
            dieLabelB,
            rerolledA: rerolledA || undefined,
            rerolledB: rerolledB || undefined,
          },
          segments: [
            { type: 'text', text: `ATK 拼点：${a.def.name}【` },
            { type: 'formula', formula: fA },
            { type: 'text', text: `】VS ${b.def.name}【` },
            { type: 'formula', formula: fB },
            { type: 'text', text: `】→ ${this.state.fighters[winnerSide].def.name} 获胜` },
          ],
        },
      );
      const winner = winnerSide === 'A' ? a : b;
      const loser = winnerSide === 'A' ? b : a;
      const winTotal = winnerSide === 'A' ? totalA : totalB;
      const loseTotal = winnerSide === 'A' ? totalB : totalA;
      const diff = winTotal - loseTotal;
      winner.stats.clashDiffSum += diff;
      winner.stats.clashDiffCount += 1;
      loser.stats.clashDiffSum -= diff;
      loser.stats.clashDiffCount += 1;
      const winRoll = winnerSide === 'A' ? rollA : rollB;
      const loseRoll = winnerSide === 'A' ? rollB : rollA;
      winner.def.hooks?.onClashResolved?.(this.ctx, winner, loser, {
        won: true,
        selfTotal: winTotal,
        oppTotal: loseTotal,
        overflow: Math.max(0, winTotal - loseTotal),
        viaPredict: false,
        selfRoll: winRoll,
        oppRoll: loseRoll,
        normalRolls: rawRollsFor(winner),
      });
      loser.def.hooks?.onClashResolved?.(this.ctx, loser, winner, {
        won: false,
        selfTotal: loseTotal,
        oppTotal: winTotal,
        overflow: 0,
        viaPredict: false,
        selfRoll: loseRoll,
        oppRoll: winRoll,
        normalRolls: rawRollsFor(loser),
      });
      return { winner, loser };
    }

    this.state.lastClashDiff = 0;
    this.log('clash', 'ATK 拼点连续平局，本回合双方试探交手无果');
    return null;
  }

  stepTurn(): void {
    if (this.state.finished) return;

    this.state.endTurnRequested = false;
    this.state.turn += 1;
    const turn = this.state.turn;
    this.currentTurnEvents = [];
    this.lastClash = undefined;
    this.state.lastClashDiff = 0;
    this.grappleTriggeredThisTurn = false;
    this.log('info', `─── T${turn} ───`);

    const a = this.state.fighters.A;
    const b = this.state.fighters.B;

    // Delayed defeat check (e.g. Gaolang 【泰国的斗神】, Ohma/Niko 【极·傀儡】)
    for (const f of [a, b]) {
      const puppetExpired = f.counters.loseAtTurnStart !== undefined && turn >= f.counters.loseAtTurnStart;
      if (f.flags.loseAtNextTurnStart || puppetExpired) {
        const opp = this.ctx.getOpponent(f.side);
        if (puppetExpired) {
          this.log('status', `【极·傀儡】失效！${f.def.name} 耗尽意志力后倒下！`);
          this.forceWin(opp.side, `${f.def.name}【极·傀儡】失效后倒下`, 'deadline_expired');
        } else {
          this.forceWin(opp.side, `${f.def.name} 耗尽最后一击后倒下`, 'deadline_expired');
        }
        this.recordFormSnapshots(turn);
        this.state.history.push({
          turn,
          events: [...this.currentTurnEvents],
          lastClash: this.lastClash,
          hpA: a.hp,
          hpB: b.hp,
        });
        return;
      }
    }

    for (const f of [a, b]) {
      f.turnBonusAtk = f.nextTurnAtkMod;
      f.turnBonusAtkItems = [...f.nextTurnAtkModItems];
      const other = this.ctx.getOpponent(f.side);
      const intercept = other.def.hooks?.interceptTurnBonus;
      if (intercept) {
        f.turnBonusAtkItems = f.turnBonusAtkItems.filter(item => {
          if (!intercept(this.ctx, other, item.amount, item.source)) return true;
          f.turnBonusAtk -= item.amount;
          return false;
        });
      }
      f.nextTurnAtkMod = 0;
      f.nextTurnAtkModItems = [];
      f.turnDamageMultiplier = 1;
      f.turnDamageMultiplierItems = [];
      f.turnDamageDealt = 0;
      f.turnClashRollFloor = undefined;
      f.turnClashDice = undefined;
      f.turnForcedDamageTier = undefined;
      f.counters._extraAttacksThisTurn = 0;
      f.customAttackOverride = undefined;
      f.cannotActThisTurn = f.cannotActNextTurn;
      f.cannotActNextTurn = false;
      f.flags.autoWinClashThisTurn = false;
      f.flags.skipClashThisTurn = false;
      f.flags.noFumbleThisTurn = false;
      f.flags.skillsSealedThisTurn = Boolean(f.flags.skillsSealedNextTurn);
      f.flags.skillsSealedNextTurn = false;

      if (turn > 1) {
        for (const skill of f.def.skills) {
          const cd = f.skillCooldowns[skill.id] ?? 0;
          if (cd > 0) {
            f.skillCooldowns[skill.id] = cd - 1;
          }
        }
      }

      const due = f.scheduledEffects.filter((e) => e.triggerTurn === turn);
      f.scheduledEffects = f.scheduledEffects.filter((e) => e.triggerTurn > turn);
      for (const eff of due) {
        this.log('info', `延迟效果触发：${eff.label}`);
        eff.apply(this.ctx);
      }
    }

    // Bleed tick
    for (const f of [a, b]) {
      if (this.state.finished) break;
      if (f.bleedTurns > 0) {
        const bleedDmg = Math.max(1, f.counters.bleedDamagePerTick ?? 1);
        this.dealDamage({
          attackerId: this.ctx.getOpponent(f.side).side,
          defenderId: f.side,
          amount: bleedDmg,
          source: 'bleed',
          isTrueDamage: true,
          label: '流血',
        });
        if (Number.isFinite(f.bleedTurns)) {
          f.bleedTurns -= 1;
        }
      }
    }

    if (!this.state.finished) {
      a.def.hooks?.onTurnStart?.(this.ctx, a, b);
      if (!this.state.finished) b.def.hooks?.onTurnStart?.(this.ctx, b, a);
    }

    // Stun recovery check
    for (const f of [a, b]) {
      if (this.state.finished) break;
      if (f.stunned) {
        const requiredChecks = 1 + (f.counters.extraStunChecks ?? 0);
        f.counters.extraStunChecks = 0;
        if (f.flags.autoFailNextStun) {
          f.flags.autoFailNextStun = false;
          this.log('status', `${f.def.name} 受被动负面影响，本次眩晕解除判定自动失败！`);
        } else if (f.flags.cannotWakeFromStunByPerception) {
          this.log('status', `${f.def.name} 无法通过察觉解除眩晕，本回合继续眩晕！`);
        } else {
          const baseThresh = f.flags.flatStunThreshold ? 35 : 35 + Math.max(0, f.maxHp - f.hp);
          const threshold = baseThresh + (f.counters.stunThresholdBonus ?? 0);
          let allPassed = true;
          for (let i = 0; i < requiredChecks; i++) {
            const check = this.rollPerceptionWithFormula(f, 'anti_status');
            if (check.total > threshold) {
              if (i === requiredChecks - 1 && allPassed) {
                f.stunned = false;
                this.log(
                  'status',
                  `${f.def.name} 意志判定${requiredChecks > 1 ? `(${i + 1}/${requiredChecks})` : ''}【${check.formula.plainText} > ${threshold}】，解除眩晕！`,
                  {
                    segments: [
                      {
                        type: 'text',
                        text: `${f.def.name} 意志判定${requiredChecks > 1 ? `(${i + 1}/${requiredChecks})` : ''}【`,
                      },
                      { type: 'formula', formula: check.formula },
                      { type: 'text', text: ` > ${threshold}】，解除眩晕！` },
                    ],
                  },
                );
              } else {
                this.log(
                  'status',
                  `${f.def.name} 意志判定(${i + 1}/${requiredChecks})【${check.formula.plainText} > ${threshold}】通过，仍需后续判定`,
                  {
                    segments: [
                      { type: 'text', text: `${f.def.name} 意志判定(${i + 1}/${requiredChecks})【` },
                      { type: 'formula', formula: check.formula },
                      { type: 'text', text: ` > ${threshold}】通过，仍需后续判定` },
                    ],
                  },
                );
              }
            } else {
              allPassed = false;
              this.log(
                'status',
                `${f.def.name} 眩晕未解除${requiredChecks > 1 ? `(${i + 1}/${requiredChecks})` : ''}【${check.formula.plainText} ≤ ${threshold}】，本回合无法行动`,
                {
                  segments: [
                    {
                      type: 'text',
                      text: `${f.def.name} 眩晕未解除${requiredChecks > 1 ? `(${i + 1}/${requiredChecks})` : ''}【`,
                    },
                    { type: 'formula', formula: check.formula },
                    { type: 'text', text: ` ≤ ${threshold}】，本回合无法行动` },
                  ],
                },
              );
              break;
            }
          }
        }
      }
    }

    // Track turns lost to stun / inability to act (after stun recovery check)
    for (const f of [a, b]) {
      if (!this.state.finished && (f.stunned || f.cannotActThisTurn)) {
        f.stats.turnsLostToStun += 1;
      }
    }

    const grappleConsumedTurn = this.resolveActiveGrapple();

    if (!this.state.finished && !grappleConsumedTurn) {
      const [first, second] = this.getInitiativeOrder();
      const handledCustomFirst = first.def.hooks?.onCustomTurnPhase?.(this.ctx, first, second) ?? false;
      const handledCustomSecond =
        !handledCustomFirst && (second.def.hooks?.onCustomTurnPhase?.(this.ctx, second, first) ?? false);

      if (!handledCustomFirst && !handledCustomSecond) {
        for (const phase of ['status', 'main', 'post_buff'] as SkillPhase[]) {
          if (!this.canContinueTurn()) break;
          const [p1, p2] = this.getInitiativeOrder();
          this.runSkillPhase(p1, p2, phase);
          if (!this.canContinueTurn()) break;
          this.runSkillPhase(p2, p1, phase);
        }

        if (this.canContinueTurn()) {
          const [p1, p2] = this.getInitiativeOrder();
          p1.def.hooks?.onPostSkillPhase?.(this.ctx, p1, p2);
          if (this.canContinueTurn()) {
            p2.def.hooks?.onPostSkillPhase?.(this.ctx, p2, p1);
          }
        }

        if (this.canContinueTurn()) {
          const clashResult = this.runAtkClash();
          if (clashResult) {
            const { winner, loser, replacementTier } = clashResult;
            if (replacementTier) {
              winner.stats.normalAttacks++;
              winner.stats.normalHits++;
              this.dealDamage({ attackerId: winner.side, defenderId: loser.side, source: 'normal_strike',
                amount: TIER_BASE_DAMAGE[replacementTier], tier: replacementTier, label: TIER_LABELS[replacementTier] });
            } else this.resolveStrikeAttack(winner, loser);
            if (!this.state.finished) {
              winner.def.hooks?.afterNormalStrike?.(this.ctx, winner, loser);
            }
          }
        }
      }
    }

    if (!this.state.finished) {
      a.def.hooks?.onTurnEnd?.(this.ctx, a, b);
      b.def.hooks?.onTurnEnd?.(this.ctx, b, a);
    }

    this.recordFormSnapshots(turn);
    this.state.history.push({
      turn,
      events: [...this.currentTurnEvents],
      lastClash: this.lastClash,
      hpA: a.hp,
      hpB: b.hp,
      armorA: a.armor,
      armorB: b.armor,
    });
  }

  runFullBattle(maxTurns = 50): BattleState {
    while (!this.state.finished && this.state.turn < maxTurns) {
      this.stepTurn();
    }
    if (!this.state.finished) {
      this.state.finished = true;
      this.state.winner = 'draw';
      this.state.winReason = `达到最大回合数上限（${maxTurns}T）`;
      if (this.collectTelemetry) {
        this.state.fighters.A.stats.defeatCause = 'draw';
        this.state.fighters.B.stats.defeatCause = 'draw';
      }
      this.log('info', `战斗平局：${this.state.winReason}`);
    }
    return this.state;
  }
}

export function batchSimulate(
  fighterA: FighterDefinition,
  fighterB: FighterDefinition,
  count: number,
  baseSeed = 1000,
): BatchSimulationResult {
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  let totalTurns = 0;

  for (let i = 0; i < count; i++) {
    const engine = new BattleEngine(fighterA, fighterB, baseSeed + i);
    const result = engine.runFullBattle(60);
    totalTurns += result.turn;
    if (result.winner === 'A') winsA++;
    else if (result.winner === 'B') winsB++;
    else draws++;
  }

  return {
    total: count,
    winsA,
    winsB,
    draws,
    avgTurns: Number((totalTurns / Math.max(1, count)).toFixed(2)),
    winRateA: Number(((winsA / Math.max(1, count)) * 100).toFixed(1)),
    winRateB: Number(((winsB / Math.max(1, count)) * 100).toFixed(1)),
  };
}
