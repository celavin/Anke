import type { SeededRng } from './rng';

export type Side = 'A' | 'B';

export type FighterStyle = 'strike' | 'hybrid' | 'throw' | 'grapple';

export type SkillCategory = 'strike' | 'throw' | 'grapple' | 'status' | 'special';

export type SkillPhase = 'status' | 'main' | 'post_buff';

export type DamageTier = 'small' | 'medium' | 'large' | 'xlarge';

export type DamageSlotKind =
  | 'dodge'
  | 'small'
  | 'medium'
  | 'large'
  | 'xlarge'
  | 'crit_or_fumble'
  | 'force_crit'
  | 'force_fumble'
  | 'random_grapple'
  | 'custom_grapple'
  | 'custom_skill'
  | 'both_small';

export interface DamageSlot {
  index: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  kind: DamageSlotKind;
  label: string;
  customId?: string;
  customOwner?: 'defender';
  modifiedBy?: string;
}

export interface RollTableSlot {
  index: number;
  label: string;
  kind?: string;
  modifiedBy?: string;
}

export interface RollTableDisplay {
  tableType: 'damage' | 'fumble' | 'limb_break' | 'grapple_pool' | 'custom';
  title: string;
  diceLabel: string;
  rawRoll: number;
  finalRoll: number;
  resultLabel: string;
  slots: RollTableSlot[];
}

export type DamageSource =
  | 'normal_strike'
  | 'strike_skill'
  | 'throw_skill'
  | 'grapple_tick'
  | 'grapple_finish'
  | 'bleed'
  | 'self'
  | 'other';

export interface DamageRequest {
  attackerId: Side;
  defenderId: Side;
  amount: number;
  tier?: DamageTier;
  source: DamageSource;
  /** other 中的直接进攻也触发首次受击反应，肢破附伤等不触发。 */
  directAttack?: boolean;
  isTrueDamage?: boolean;
  /** 跳过受击反应，保留伤害结算与濒死保命。 */
  suppressReactions?: boolean;
  nonLethal?: boolean;
  ignoreArmor?: boolean;
  /** 禁止反击打断，仍允许普通回避与减伤。 */
  uncounterable?: boolean;
  /** 减伤后、护甲吸收前的下限。 */
  minimumDamage?: number;
  unavoidable?: boolean;
  label: string;
  /** Optional explicit skill id for exact per-skill damage attribution */
  skillId?: string;
}

export interface CalcToken {
  text: string;
  source?: string;
  tone?: 'base' | 'bonus' | 'penalty' | 'mult' | 'dice' | 'result' | 'armor' | 'op';
}

export interface CalcFormulaDisplay {
  tokens: CalcToken[];
  plainText: string;
  result: number;
}

export type BattleEventSegment =
  | { type: 'text'; text: string }
  | { type: 'formula'; formula: CalcFormulaDisplay };

export interface ModifierItem {
  amount: number;
  source: string;
}

export interface DamageModifyContext {
  request: DamageRequest;
  flatBonus: number;
  flatReduction: number;
  multiplier: number;
  attackerBonusItems: ModifierItem[];
  attackerReductionItems: ModifierItem[];
  defenderBonusItems: ModifierItem[];
  defenderReductionItems: ModifierItem[];
  multiplierItems: ModifierItem[];
  overrideHalf?: boolean;
  overrideHalfSource?: string;
  overrideFixedAmount?: number;
  overrideFixedSource?: string;
  maxDamageCap?: number;
  maxDamageCapSource?: string;
  cancelDamage?: boolean;
  afterCancel?: () => void;
  addBonus: (amount: number, source: string) => void;
  addReduction: (amount: number, source: string) => void;
  addMultiplier: (factor: number, source: string) => void;
  setFixed: (amount: number, source: string) => void;
  setHalf: (source: string) => void;
  setCap: (cap: number, source: string) => void;
}

export interface GrappleSpec {
  id: string;
  name: string;
  flavor?: string;
  duration: number;
  escapeThreshold: number;
  escapeCompare?: '>' | '>=';
  damagePerTurn?: number;
  trueDamagePerTurn?: boolean;
  atkPenaltyPerTurn?: number;
  perceptionPenaltyPerTurn?: number;
  allowNegativePerception?: boolean;
  instantWinOnFinish?: boolean;
  forcePerceptionEscapeOnly?: boolean;
  /**
   * Optional custom handler when the victim passes the escape perception check.
   * Return `true` if the grapple is broken, or `false` to keep the grapple active
   * (e.g. Meguro's 柔道骑乘 deals 1 counter damage and only breaks after 3 hits).
   */
  onEscapeCheckPassed?: (
    ctx: CombatContext,
    controller: FighterState,
    victim: FighterState,
  ) => boolean;
  onTick?: (
    ctx: CombatContext,
    controller: FighterState,
    victim: FighterState,
    turnsElapsed: number,
  ) => void;
  onEscape?: (ctx: CombatContext, controller: FighterState, victim: FighterState) => void;
  onFinish?: (ctx: CombatContext, controller: FighterState, victim: FighterState) => void;
}

export interface StartGrappleOptions {
  unblockableThisTurn?: boolean;
  durationDelta?: number;
  skipEntryClash?: boolean;
  resolveFirstTickImmediately?: boolean;
}

export interface ActiveGrappleState {
  spec: GrappleSpec;
  controller: Side;
  turnsElapsed: number;
  totalDuration: number;
  unblockableThisTurn?: boolean;
  atkLostByVictim: number;
}

export type LimbPart = 'left_arm' | 'right_arm' | 'left_leg' | 'right_leg' | 'face';

export type LimbBreakSeverity = 'minor' | 'major';

export type StatKind = 'atk' | 'perception' | 'grapple';

export type StatReason = 'normal' | 'anti_status' | 'anti_grapple' | 'anti_skill';

export interface ScheduledEffect {
  triggerTurn: number;
  label: string;
  apply: (ctx: CombatContext) => void;
}

export interface SkillDefinition {
  usableWhileGrappled?: boolean;
  usableWhileStunned?: boolean;
  id: string;
  name: string;
  flavor?: string;
  category: SkillCategory;
  phase?: SkillPhase;
  ct?: number;
  oncePerMatch?: boolean;
  priority?: number;
  passiveOnly?: boolean;
  unblockable?: boolean;
  triggerLabel?: string;
  tagNote?: string;
  description: string;
  canUse?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => boolean;
  execute: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
}

export interface PassiveInfo {
  name: string;
  flavor?: string;
  description: string;
}

export interface ClashOutcome {
  replacementTier?: DamageTier;
  winner: FighterState;
  loser: FighterState;
}

export type PredictClashResult = boolean | { hit: boolean; diff: number };

export interface ClashResolvedInfo {
  won: boolean;
  selfTotal: number;
  oppTotal: number;
  overflow: number;
  viaPredict: boolean;
  selfRoll?: number;
  oppRoll?: number;
}

export interface FighterHooks {
  onNormalDice?: (ctx: CombatContext, self: FighterState, own: number, other: number) =>
    { bonus?: ModifierItem; roll?: number; decision?: 'win' | 'lose'; reason?: string; lossTier?: DamageTier };
  afterNormalStrike?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  onReplaceLimbBreak?: (ctx: CombatContext, self: FighterState) => boolean;
  onOpponentSaved?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  interceptTurnBonus?: (ctx: CombatContext, self: FighterState, amount: number, source: string) => boolean;
  selectNormalRoll?: (ctx: CombatContext, self: FighterState, otherRoll: number, atkLead: number) =>
    { roll: number; otherRoll: number; bonus: number; label: string };
  onIncomingAttack?: (ctx: CombatContext, self: FighterState, attacker: FighterState) => void;
  onHealing?: (ctx: CombatContext, self: FighterState, healed: number) => void;
  onLimbInjury?: (ctx: CombatContext, self: FighterState, part: LimbPart) => void;
  onLimbAtkLoss?: (self: FighterState, part: LimbPart, loss: number) => void;
  onOpponentLimbInjury?: (ctx: CombatContext, self: FighterState, victim: FighterState, part: LimbPart) => void;
  onOpponentActiveSkill?: (ctx: CombatContext, self: FighterState, caster: FighterState, skill: SkillDefinition) => void;
  onTimeStopCounter?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  onOpponentSkillCast?: (ctx: CombatContext, self: FighterState, caster: FighterState, skill: SkillDefinition) => void;
  onClashDice?: (ctx: CombatContext, self: FighterState, roll: number, opponentRaw: number) => number | { adjustedRoll: number } | undefined;
  onClashOutcome?: (ctx: CombatContext, self: FighterState, opponent: FighterState, won: boolean) => void | 'evade';
  onBattleStart?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  onTurnStart?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  onCustomTurnPhase?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => boolean;
  onPostSkillPhase?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
  getEffectiveStat?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    stat: StatKind,
    currentValue: number,
    reason: StatReason,
    onTerm?: (amount: number, source: string) => void,
  ) => number;
  onBeforeSkillCast?: (
    ctx: CombatContext,
    caster: FighterState,
    defender: FighterState,
    skill: SkillDefinition,
  ) => boolean;
  onExtraPerceptionCheck?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    skillId: string,
  ) => boolean;
  onSkillPerceived?: (
    ctx: CombatContext,
    self: FighterState,
    caster: FighterState,
    skillCategory: SkillCategory,
    skillName: string,
    skillId?: string,
  ) => void;
  onResolveClash?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    previewOpponent: () => number,
  ) => ClashOutcome | null | undefined;
  onPredictClash?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    rollA: number,
    rollB: number,
  ) => PredictClashResult;
  onClashResolved?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    info: ClashResolvedInfo & { normalRolls?: { self: number; opponent: number } },
  ) => void;
  onBeforeStrikeAttack?: (
    ctx: CombatContext,
    attacker: FighterState,
    defender: FighterState,
    options: StrikeAttackOptions,
  ) => void;
  onAfterClashRoll?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    selfTotal: number,
    oppTotal: number,
  ) => { selfBonus: number; oppBonus: number } | void;
  onRerollClash?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    selfTotal: number,
    oppTotal: number,
    selfRoll?: number,
  ) => number | undefined;
  onOpponentCrit?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
  ) => boolean;
  onBeforeLethalDamage?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    incomingDamage: number,
  ) => void;
  onBeforeGrappleStart?: (
    ctx: CombatContext,
    victim: FighterState,
    controller: FighterState,
    spec: GrappleSpec,
  ) => GrappleSpec | 'block' | null;
  onGrappleAtkReduced?: (
    ctx: CombatContext,
    victim: FighterState,
    controller: FighterState,
    amount: number,
  ) => void;
  onDirectSkillIncoming?: (
    ctx: CombatContext,
    defender: FighterState,
    attacker: FighterState,
    req: DamageRequest,
  ) => boolean;
  onModifyDamageTable?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    slots: DamageSlot[],
    role: 'attacker' | 'defender',
  ) => DamageSlot[];
  onModifyDamageRoll?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    roll: number,
    role: 'attacker' | 'defender',
  ) => number;
  onCustomSlotTriggered?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    customId: string,
  ) => void;
  onBeforeDodgeResolve?: (
    ctx: CombatContext,
    attacker: FighterState,
    defender: FighterState,
  ) => void;
  onBeforeDamageApply?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    modCtx: DamageModifyContext,
    role: 'attacker' | 'defender',
  ) => void;
  /** HP 实际减少后触发，包括自伤与流血。 */
  onHpLost?: (ctx: CombatContext, self: FighterState, lost: number) => void;
  onLimbBroken?: (ctx: CombatContext, self: FighterState, part: LimbPart) => void;
  onOpponentSkillResolved?: (ctx: CombatContext, self: FighterState, caster: FighterState, skill: SkillDefinition) => void;
  /** 双方拼点修正结束后，用预先保存的出目替换本次拼点骰。 */
  onClashRematch?: (ctx: CombatContext, self: FighterState, opponent: FighterState,
    info: Required<ClashResolvedInfo>) => { selfRoll: number; oppRoll: number } | undefined;
  onAfterDamageApply?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    finalDamage: number,
    request: DamageRequest,
    role: 'attacker' | 'defender',
    absorbed: number,
  ) => void;
  onDamageTierResolved?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    tier: DamageTier,
    dealtDamage: number,
    role: 'attacker' | 'defender',
  ) => void;
  onDodge?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    role: 'attacker' | 'defender',
  ) => void;
  onStunApplied?: (
    ctx: CombatContext,
    self: FighterState,
    opponent: FighterState,
    source: 'strike' | 'skill' | 'other',
  ) => boolean;
  onOpponentStunned?: (
    ctx: CombatContext,
    self: FighterState,
    stunnedOpponent: FighterState,
  ) => void;
  onGrappleTicked?: (
    ctx: CombatContext,
    victim: FighterState,
    controller: FighterState,
    turnsElapsed: number,
  ) => boolean;
  onGrappleEscaped?: (
    ctx: CombatContext,
    victim: FighterState,
    controller: FighterState,
    escapedSpec: GrappleSpec,
  ) => void;
  onGrappleEnded?: (
    ctx: CombatContext,
    victim: FighterState,
    controller: FighterState,
    atkLost: number,
  ) => void;
  onLethal?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => boolean;
  onTurnEnd?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
}

export interface FighterDefinition {
  /** 拥有投技减伤能力（含条件触发），与战斗中当前是否触发减伤无关。 */
  hasThrowResistance?: boolean;
  id: string;
  name: string;
  title?: string;
  style: FighterStyle;
  baseAtk: number;
  maxHp: number;
  startingArmor?: number;
  combatDieCount?: number;
  combatDieSides?: number;
  basePerception: number;
  baseGrapple: number;
  passives: PassiveInfo[];
  skills: SkillDefinition[];
  defaultGrapple?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => GrappleSpec;
  customGrapples?: Record<string, (ctx: CombatContext, self: FighterState, opponent: FighterState) => GrappleSpec>;
  hooks?: FighterHooks;
}

export interface SkillBattleLedger {
  /** 通过实际可用检查（含 canUse）的次数 */
  readyChecksPassed: number;
  /** 本局首次通过可用检查的回合（未通过为 null） */
  firstReadyTurn: number | null;
  /** 被 onBeforeSkillCast 封锁/拆招的次数 */
  blockedCount: number;
  /** 真正进入 execute 的次数（不含被 onBeforeSkillCast 封锁的施放） */
  executedCount: number;
  /** 本局首次进入 execute 的回合（未执行为 null） */
  firstExecutedTurn: number | null;
  /** 实际触发察觉判定（rollPerception）的次数 */
  perceptionChecks: number;
  /** 被常规察觉判定识破的次数（与 blockedCount 分列） */
  perceivedCount: number;
  /** 免察觉次数（如对手眩晕/无法行动或 neverPerceiveDirectSkills） */
  perceptionBypassedCount: number;
  /** 执行期间伤害被取消或直接回避的次数 */
  damageCancelledCount: number;
  /** 造成正数对敌伤害的执行次数（多段按同一次执行去重） */
  positiveDamageExecutions: number;
  /** 效果成功执行次数（辅助/组技未被识破，或伤害技造成正数对敌伤害） */
  effectSuccessExecutions: number;
  /** 归属该技能的对敌总伤害（含溢出） */
  damageDealt: number;
  /** 归属该技能的对敌有效伤害（不含溢出） */
  effectiveDamageDealt: number;
}

export interface FormBattleLedger {
  formKey: string;
  label: string;
  /** 本局首次在回合末快照中观察到激活的回合（未激活为 null） */
  firstActiveTurn: number | null;
  /** 在回合末固定时点处于激活状态的快照数 */
  activeSnapshots: number;
}

export type DefeatCause =
  | 'none'
  | 'opponent_ko'
  | 'fatal_self_damage'
  | 'deadline_expired'
  | 'draw';

export interface FighterBattleStats {
  totalDamageDealt: number;
  effectiveDamageDealt: number;
  overkillDamage: number;
  totalDamageTaken: number;
  selfDamageTaken: number;
  hpHealed: number;
  overheal: number;
  damageBySource: {
    normal: number;
    skill: number;
    grapple: number;
    other: number;
  };
  bleedDamageDealt: number;
  damageByLabel: Record<string, number>;
  damageBySkillId: Record<string, number>;
  /** 属于技能伤害桶（strike_skill/throw_skill）但无法归属到具体技能 ID 的伤害 */
  unattributedSkillDamage: number;
  /** 按技能 ID 记账的详细执行、察觉与收益台账（优先覆盖主动技能） */
  skillLedger: Record<string, SkillBattleLedger>;
  /** 本局回合末形态有效快照总次数 */
  formSnapshotsTotal: number;
  /** 按形态键记账的开启与持续覆盖台账 */
  formLedger: Record<string, FormBattleLedger>;
  /** 败局直接原因分类（区分致命自伤、期限判负、对手击倒与平局） */
  defeatCause: DefeatCause;
  maxSingleHit: { amount: number; label: string; turn: number } | null;
  armorAbsorbed: number;
  passiveMitigated: number;
  damageCancelled: number;
  lethalSaves: number;
  clashWins: number;
  clashTotal: number;
  clashDiffSum: number;
  clashDiffCount: number;
  clashAutoFails: number;
  clashPredicts: number;
  clashRerolls: number;
  normalAttacks: number;
  normalHits: number;
  counterAttacks: number;
  extraAttacks: number;
  dodges: number;
  crits: number;
  fumbles: number;
  skillsCast: number;
  skillsBlocked: number;
  skillPerceptionChecksAgainst: number;
  skillsPerceivedByOpponent: number;
  skillsPerceivedAsDefender: number;
  grapplesInitiated: number;
  grappleTurnsControlled: number;
  grappleEscapeAttempts: number;
  grappleEscapes: number;
  grappleAtkDrained: number;
  grapplesBlockedOrCountered: number;
  stunsInflicted: number;
  stunsTaken: number;
  turnsLostToStun: number;
  limbBreaksInflicted: number;
  limbBreaksTaken: number;
}

export interface FighterState {
  side: Side;
  def: FighterDefinition;
  initialHp: number;
  hp: number;
  maxHp: number;
  armor: number;
  baseAtk: number;
  basePerception: number;
  baseGrapple: number;
  turnBonusAtk: number;
  turnBonusAtkItems: ModifierItem[];
  nextTurnAtkMod: number;
  nextTurnAtkModItems: ModifierItem[];
  turnDamageMultiplier: number;
  turnDamageMultiplierItems: ModifierItem[];
  turnClashRollFloor?: number;
  turnClashDice?: { count: number; sides: number; highest?: boolean };
  nextClashRoll?: number;
  turnForcedDamageTier?: DamageTier;
  stunned: boolean;
  cannotActThisTurn: boolean;
  cannotActNextTurn: boolean;
  severeInjuryCount: number;
  bleedTurns: number;
  brokenLimbs: LimbPart[];
  sealedSkillIds: string[];
  seenSkillIds: string[];
  allSkillsSealedUntilPerception?: number;
  skillCooldowns: Record<string, number>;
  skillUseCounts: Record<string, number>;
  turnDamageDealt: number;
  stats: FighterBattleStats;
  flags: Record<string, boolean>;
  counters: Record<string, number>;
  publicDice?: { remaining: number[]; heaven: number[]; earth: number[] };
  scheduledEffects: ScheduledEffect[];
  customAttackOverride?: (ctx: CombatContext, self: FighterState, opponent: FighterState) => void;
}

export type BattleEventKind =
  | 'info'
  | 'skill'
  | 'clash'
  | 'damage_table'
  | 'damage'
  | 'dodge'
  | 'crit'
  | 'fumble'
  | 'status'
  | 'grapple'
  | 'limb_break'
  | 'ko';

export interface ClashDisplay {
  winner: Side | 'draw';
  autoFailSide?: Side;
  autoWinSide?: Side;
  sideA: { atk: number; roll?: number; total?: number; note?: string; formula?: CalcFormulaDisplay };
  sideB: { atk: number; roll?: number; total?: number; note?: string; formula?: CalcFormulaDisplay };
}

export type BattleHighlightKind =
  | 'crit'
  | 'fumble'
  | 'limb_break'
  | 'ko'
  | 'clutch'
  | 'comeback_clash'
  | 'one_hp_survive'
  | 'dodge_streak'
  | 'max_turn_damage'
  | 'first_transform'
  | 'finisher'
  | 'low_prob';

export interface BattleEventStateSnapshot {
  turn: number;
  hpA: number;
  hpB: number;
  maxHpA: number;
  maxHpB: number;
  armorA: number;
  armorB: number;
  atkA: number;
  atkB: number;
  stunA?: boolean;
  stunB?: boolean;
  bleedA?: number;
  bleedB?: number;
  grappleLabel?: string;
  grappleController?: Side;
}

export interface BattleEventClashMeta {
  preModTotalA: number;
  preModTotalB: number;
  postModTotalA: number;
  postModTotalB: number;
  flippedByMod: boolean;
  dieLabelA: string;
  dieLabelB: string;
  rerolledA?: boolean;
  rerolledB?: boolean;
}

export interface BattleEventPerceptionMeta {
  defenderSide: Side;
  casterSide: Side;
  skillId: string;
  skillName: string;
  base: number;
  effectiveBase: number;
  dieSides: number;
  roll: number;
  total: number;
  threshold: number;
  failIf: '>=' | '>';
  perceived: boolean;
  rerolled?: boolean;
}

export interface BattleEventDamageMeta {
  attackerSide: Side;
  defenderSide: Side;
  source: DamageSource;
  label: string;
  skillId?: string;
  rawAmount: number;
  finalHpLoss: number;
  effectiveHpLoss: number;
  absorbed: number;
  hpBefore: number;
  hpAfter: number;
  isTrueDamage?: boolean;
}

export interface BattleEventDodgeMeta {
  attackerSide: Side;
  defenderSide: Side;
  evadable: boolean;
  dodged: boolean;
}

export interface BattleEventLethalSaveMeta {
  side: Side;
  hpAfter: number;
  label?: string;
}

export interface BattleEventKoMeta {
  winner?: Side | 'draw';
  loserSide?: Side;
  defeatCause?: DefeatCause;
  sourceLabel?: string;
  sourceSkillId?: string;
}

export interface BattleEvent {
  turn: number;
  kind: BattleEventKind;
  text: string;
  segments?: BattleEventSegment[];
  clash?: ClashDisplay;
  tableDisplay?: RollTableDisplay;
  /** Optional explicit highlight marker for structured recap extraction */
  highlight?: BattleHighlightKind;
  /** Optional lightweight fighter state snapshot captured right after this event */
  stateAfter?: BattleEventStateSnapshot;
  /** Optional structured clash metadata for reveal & comeback highlight */
  clashMeta?: BattleEventClashMeta;
  /** Optional structured perception check metadata for reveal & probability highlight */
  perceptionMeta?: BattleEventPerceptionMeta;
  /** Optional structured damage metadata for reveal & damage/survival highlights */
  damageMeta?: BattleEventDamageMeta;
  /** Optional structured dodge/hit metadata for consecutive dodge tracking */
  dodgeMeta?: BattleEventDodgeMeta;
  /** Optional structured lethal save metadata */
  lethalSaveMeta?: BattleEventLethalSaveMeta;
  /** Optional structured KO / finish metadata */
  koMeta?: BattleEventKoMeta;
}

export interface TurnSnapshot {
  turn: number;
  events: BattleEvent[];
  lastClash?: ClashDisplay;
  hpA: number;
  hpB: number;
  armorA?: number;
  armorB?: number;
}

export interface BattleState {
  endTurnRequested?: boolean;
  turn: number;
  finished: boolean;
  winner?: Side | 'draw';
  winReason?: string;
  lastClashDiff: number;
  fighters: Record<Side, FighterState>;
  activeGrapple: ActiveGrappleState | null;
  history: TurnSnapshot[];
  events: BattleEvent[];
}

export interface StrikeAttackOptions {
  isCounter?: boolean;
  isExtraAttack?: boolean;
  unavoidable?: boolean;
  recursionDepth?: number;
  forcedTier?: DamageTier;
}

export interface CombatContext {
  /** Report a triggered skill outside the regular skill phase, without spending CT. */
  observeSkill: (caster: FighterState, id: string, name?: string) => void;
  state: BattleState;
  rng: SeededRng;
  getOpponent: (side: Side) => FighterState;
  getStat: (fighter: FighterState, stat: StatKind, reason?: StatReason) => number;
  log: (kind: BattleEventKind, text: string, extra?: Partial<BattleEvent>) => void;
  dealDamage: (req: DamageRequest) => number;
  heal: (
    target: FighterState,
    amount: number,
    source?: string,
    options?: { silent?: boolean },
  ) => number;
  applyStun: (target: FighterState, source: 'strike' | 'skill' | 'other') => boolean;
  applySevereInjury: (target: FighterState) => void;
  applyBleed: (target: FighterState, turns: number, sourceAttacker?: FighterState) => void;
  applyLimbBreak: (target: FighterState, part?: LimbPart, severity?: LimbBreakSeverity) => void;
  startGrapple: (
    controller: FighterState,
    victim: FighterState,
    spec: GrappleSpec,
    options?: StartGrappleOptions,
  ) => void;
  resolveStrikeAttack: (
    attacker: FighterState,
    defender: FighterState,
    options?: StrikeAttackOptions,
  ) => void;
  runSkillPhaseFor: (fighter: FighterState, opponent: FighterState, phase: SkillPhase) => void;
  isTurnInterruptedByGrapple: () => boolean;
  runAtkClash: (round1PerceptionBonusForDefender?: FighterState) => ClashOutcome | null;
  forceWin: (winner: Side, reason: string) => void;
  rollPerceptionFor: (
    fighter: FighterState,
    reason?: StatReason,
    bonus?: number,
    bonusSource?: string,
  ) => { base: number; dieSides: number; roll: number; total: number; formula: CalcFormulaDisplay };
  checkSkillPerception: (
    caster: FighterState,
    defender: FighterState,
    skill: Pick<SkillDefinition, 'id' | 'name' | 'category'>,
    threshold: number,
    failIf: '>=' | '>',
  ) => boolean;
  areSkillsSealed: (fighter: FighterState) => boolean;
  addTurnBonusAtk: (fighter: FighterState, amount: number, source: string) => void;
  addNextTurnAtkMod: (fighter: FighterState, amount: number, source: string) => void;
  addTurnDamageMultiplier: (fighter: FighterState, factor: number, source: string) => void;
  clearTurnBonusAtk: (fighter: FighterState) => void;
  withFumbleMultiplier: <T>(
    attacker: FighterState,
    defender: FighterState,
    factor: number,
    fn: () => T,
  ) => T;
}
