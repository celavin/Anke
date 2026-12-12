import type {
  FighterTelemetryProfile,
  MatchupMatrixResult,
  SingleFighterTelemetryResult,
  WinReasonCategory,
} from './analytics';
import type { FighterStyle } from './types';

export type TelemetryExportFormat = 'json' | 'csv' | 'markdown';

const STYLE_LABELS: Record<FighterStyle, string> = {
  strike: '打击系',
  hybrid: '复合系',
  throw: '投系',
  grapple: '组系',
};

const WIN_REASON_LABELS: Record<WinReasonCategory, string> = {
  hp_zero: 'HP归零',
  grapple_finish: '组技终结',
  severe_injury: '重伤致死',
  limb_break: '肢体破坏失能',
  atk_burn: 'ATK耗尽',
  draw: '平局',
  other: '其他',
};

export interface RosterDiagnostics {
  overpowered: Array<{
    fighterId: string;
    name: string;
    winRate: number;
    dmgPerTurn: number;
    clashWinRate: number;
  }>;
  underpowered: Array<{
    fighterId: string;
    name: string;
    winRate: number;
    takenPerTurn: number;
    clashWinRate: number;
  }>;
  deadSkills: Array<{
    fighterId: string;
    fighterName: string;
    skillId: string;
    skillName: string;
    ct?: number;
  }>;
  clashWinDivergence: Array<{
    fighterId: string;
    name: string;
    winRate: number;
    clashWinRate: number;
    diff: number;
  }>;
  topDmgPerTurn: Array<{ fighterId: string; name: string; dmgPerTurn: number; winRate: number }>;
  highestTakenPerTurn: Array<{ fighterId: string; name: string; takenPerTurn: number; winRate: number }>;
  lowEfficiencySkills: Array<{
    fighterId: string;
    fighterName: string;
    skillId: string;
    skillName: string;
    avgCastsPerMatch: number;
    avgDamagePerCast: number;
  }>;
  highSustainTanks: Array<{
    fighterId: string;
    name: string;
    sustainPerMatch: number;
    passiveMitigated: number;
    armorAbsorbed: number;
    hpHealed: number;
    lethalSaves: number;
    winRate: number;
  }>;
  grappleEscapeAnomalies: Array<{
    fighterId: string;
    name: string;
    grappleEscapeRate: number;
    attempts: number;
  }>;
}

export function buildRosterDiagnostics(profiles: FighterTelemetryProfile[]): RosterDiagnostics {
  const overpowered = profiles
    .filter((p) => p.winRate >= 72)
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      winRate: p.winRate,
      dmgPerTurn: p.avgDamageDealtPerTurn,
      clashWinRate: p.clashWinRate,
    }));

  const underpowered = profiles
    .filter((p) => p.winRate <= 28)
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      winRate: p.winRate,
      takenPerTurn: p.avgDamageTakenPerTurn,
      clashWinRate: p.clashWinRate,
    }));

  const deadSkills: RosterDiagnostics['deadSkills'] = [];
  for (const p of profiles) {
    for (const sk of p.perSkillStats) {
      if (sk.totalCasts === 0) {
        deadSkills.push({
          fighterId: p.fighterId,
          fighterName: p.name,
          skillId: sk.skillId,
          skillName: sk.name,
          ct: sk.ct,
        });
      }
    }
  }

  const clashWinDivergence = profiles
    .filter((p) => Math.abs(p.winRate - p.clashWinRate) >= 18)
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      winRate: p.winRate,
      clashWinRate: p.clashWinRate,
      diff: Number((p.winRate - p.clashWinRate).toFixed(1)),
    }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const topDmgPerTurn = [...profiles]
    .sort((a, b) => b.avgDamageDealtPerTurn - a.avgDamageDealtPerTurn)
    .slice(0, 5)
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      dmgPerTurn: p.avgDamageDealtPerTurn,
      winRate: p.winRate,
    }));

  const highestTakenPerTurn = [...profiles]
    .sort((a, b) => b.avgDamageTakenPerTurn - a.avgDamageTakenPerTurn)
    .slice(0, 5)
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      takenPerTurn: p.avgDamageTakenPerTurn,
      winRate: p.winRate,
    }));

  const lowEfficiencySkills: RosterDiagnostics['lowEfficiencySkills'] = [];
  for (const p of profiles) {
    for (const sk of p.perSkillStats) {
      if (
        (sk.category === 'strike' || sk.category === 'throw') &&
        sk.avgCastsPerMatch >= 1 &&
        sk.avgDamagePerCast < 1.2
      ) {
        lowEfficiencySkills.push({
          fighterId: p.fighterId,
          fighterName: p.name,
          skillId: sk.skillId,
          skillName: sk.name,
          avgCastsPerMatch: sk.avgCastsPerMatch,
          avgDamagePerCast: sk.avgDamagePerCast,
        });
      }
    }
  }
  lowEfficiencySkills.sort((a, b) => a.avgDamagePerCast - b.avgDamagePerCast);

  const highSustainTanks = profiles
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      sustainPerMatch: Number(
        (p.avgArmorAbsorbedPerMatch + p.avgPassiveMitigatedPerMatch + p.avgHpHealedPerMatch).toFixed(2),
      ),
      passiveMitigated: p.avgPassiveMitigatedPerMatch,
      armorAbsorbed: p.avgArmorAbsorbedPerMatch,
      hpHealed: p.avgHpHealedPerMatch,
      lethalSaves: p.avgLethalSavesPerMatch,
      winRate: p.winRate,
    }))
    .filter((x) => x.sustainPerMatch >= 6 || x.lethalSaves >= 0.4)
    .sort((a, b) => b.sustainPerMatch - a.sustainPerMatch)
    .slice(0, 8);

  const grappleEscapeAnomalies = profiles
    .filter(
      (p) =>
        p.grappleEscapeAttemptsTotal >= 10 &&
        (p.grappleEscapeRate <= 15 || p.grappleEscapeRate >= 75),
    )
    .map((p) => ({
      fighterId: p.fighterId,
      name: p.name,
      grappleEscapeRate: p.grappleEscapeRate,
      attempts: p.grappleEscapeAttemptsTotal,
    }))
    .sort((a, b) => a.grappleEscapeRate - b.grappleEscapeRate);

  return {
    overpowered,
    underpowered,
    deadSkills,
    clashWinDivergence,
    topDmgPerTurn,
    highestTakenPerTurn,
    lowEfficiencySkills,
    highSustainTanks,
    grappleEscapeAnomalies,
  };
}

function csvCell(v: string | number | boolean | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatWinReasonSummary(reasons: Record<WinReasonCategory, number>): string {
  const entries = (Object.entries(reasons) as Array<[WinReasonCategory, number]>)
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return '-';
  return entries.map(([k, cnt]) => `${WIN_REASON_LABELS[k]}:${cnt}`).join(' / ');
}

export function exportRosterTelemetry(
  matrix: MatchupMatrixResult,
  format: TelemetryExportFormat,
  options?: { includePairwiseMatrix?: boolean },
): string {
  const orderedProfiles = matrix.fighterIds
    .map((id) => matrix.telemetry[id])
    .filter((p): p is FighterTelemetryProfile => Boolean(p));

  const diagnostics = buildRosterDiagnostics(orderedProfiles);

  if (format === 'json') {
    let pairwiseWinRateMatrix: Record<string, Record<string, number>> | undefined;
    if (options?.includePairwiseMatrix) {
      pairwiseWinRateMatrix = {};
      for (const rowId of matrix.fighterIds) {
        pairwiseWinRateMatrix[rowId] = {};
        for (const colId of matrix.fighterIds) {
          if (rowId === colId) continue;
          const cell = matrix.cells[rowId]?.[colId];
          if (cell) pairwiseWinRateMatrix[rowId][colId] = cell.winRateA;
        }
      }
    }

    return JSON.stringify(
      {
        schemaVersion: '1.0',
        kind: 'kengan_anke_roster_telemetry',
        meta: {
          fighterCount: orderedProfiles.length,
          matchesPerPair: matrix.matchesPerPair,
          totalBattles: matrix.totalBattles,
          baseSeed: matrix.baseSeed,
        },
        diagnostics,
        fighters: orderedProfiles,
        ...(pairwiseWinRateMatrix ? { pairwiseWinRateMatrix } : {}),
      },
      null,
      2,
    );
  }

  if (format === 'csv') {
    const headers = [
      'fighterId',
      'name',
      'style',
      'tier',
      'baseAtk',
      'maxHp',
      'startingArmor',
      'combatDieSides',
      'basePerception',
      'baseGrapple',
      'matches',
      'winRate',
      'avgTurns',
      'avgWinTurns',
      'avgLossTurns',
      'avgRemainingHpOnWin',
      'avgDamageDealtPerMatch',
      'avgEffectiveDamageDealtPerMatch',
      'avgOverkillDamagePerMatch',
      'avgDamageDealtPerTurn',
      'avgDamageTakenPerMatch',
      'avgDamageTakenPerTurn',
      'avgHpHealedPerMatch',
      'avgArmorAbsorbedPerMatch',
      'avgPassiveMitigatedPerMatch',
      'avgLethalSavesPerMatch',
      'clashWinRate',
      'avgClashesPerMatch',
      'avgClashDiff',
      'avgNormalAttacksPerMatch',
      'avgNormalAttacksPerTurn',
      'normalHitRate',
      'avgSkillsCastPerMatch',
      'skillsCastPerTurn',
      'skillPerceivedByOpponentRate',
      'avgDodgesPerMatch',
      'avgCritsPerMatch',
      'avgFumblesPerMatch',
      'avgGrapplesInitiatedPerMatch',
      'avgGrappleTurnsControlledPerMatch',
      'grappleEscapeRate',
      'avgStunsInflictedPerMatch',
      'avgTurnsLostToStunPerMatch',
      'avgLimbBreaksInflictedPerMatch',
      'normalDmgPct',
      'skillDmgPct',
      'grappleDmgPct',
      'otherDmgPct',
    ];

    const rows = orderedProfiles.map((p) =>
      [
        p.fighterId,
        p.name,
        p.style,
        p.tier,
        p.baseAtk,
        p.maxHp,
        p.startingArmor,
        p.combatDieSides,
        p.basePerception,
        p.baseGrapple,
        p.matches,
        p.winRate,
        p.avgTurns,
        p.avgWinTurns,
        p.avgLossTurns,
        p.avgRemainingHpOnWin,
        p.avgDamageDealtPerMatch,
        p.avgEffectiveDamageDealtPerMatch,
        p.avgOverkillDamagePerMatch,
        p.avgDamageDealtPerTurn,
        p.avgDamageTakenPerMatch,
        p.avgDamageTakenPerTurn,
        p.avgHpHealedPerMatch,
        p.avgArmorAbsorbedPerMatch,
        p.avgPassiveMitigatedPerMatch,
        p.avgLethalSavesPerMatch,
        p.clashWinRate,
        p.avgClashesPerMatch,
        p.avgClashDiff,
        p.avgNormalAttacksPerMatch,
        p.avgNormalAttacksPerTurn,
        p.normalHitRate,
        p.avgSkillsCastPerMatch,
        p.skillsCastPerTurn,
        p.skillPerceivedByOpponentRate,
        p.avgDodgesPerMatch,
        p.avgCritsPerMatch,
        p.avgFumblesPerMatch,
        p.avgGrapplesInitiatedPerMatch,
        p.avgGrappleTurnsControlledPerMatch,
        p.grappleEscapeRate,
        p.avgStunsInflictedPerMatch,
        p.avgTurnsLostToStunPerMatch,
        p.avgLimbBreaksInflictedPerMatch,
        p.damageSharePct.normal,
        p.damageSharePct.skill,
        p.damageSharePct.grapple,
        p.damageSharePct.other,
      ]
        .map(csvCell)
        .join(','),
    );

    return `\uFEFF${[headers.join(','), ...rows].join('\n')}\n`;
  }

  // Markdown diagnostic report
  const lines: string[] = [];
  lines.push('# 拳愿安科引擎 · 全角色多维数据与平衡性诊断报告');
  lines.push('');
  lines.push(
    `> - **样本规模**：${orderedProfiles.length} 名角色，每对交手 ${matrix.matchesPerPair} 场，累计 ${matrix.totalBattles} 场对战`,
  );
  lines.push(`> - **基准种子**：\`${matrix.baseSeed}\``);
  lines.push('');

  lines.push('## 自动异常与平衡诊断');
  lines.push('');
  lines.push(
    `- **高胜率梯队（>= 72%）**：${
      diagnostics.overpowered.length > 0
        ? diagnostics.overpowered
            .map((x) => `${x.name} (${x.winRate}%, ${x.dmgPerTurn}伤/T, 拼点${x.clashWinRate}%)`)
            .join('；')
        : '无'
    }`,
  );
  lines.push(
    `- **弱势梯队（<= 28%）**：${
      diagnostics.underpowered.length > 0
        ? diagnostics.underpowered
            .map((x) => `${x.name} (${x.winRate}%, 掉血${x.takenPerTurn}/T, 拼点${x.clashWinRate}%)`)
            .join('；')
        : '无'
    }`,
  );
  lines.push(
    `- **零触发主动技能（共 ${diagnostics.deadSkills.length} 个）**：${
      diagnostics.deadSkills.length > 0
        ? diagnostics.deadSkills
            .map((s) => `${s.fighterName}【${s.skillName}】${s.ct ? `(CT${s.ct})` : ''}`)
            .join('；')
        : '无'
    }`,
  );
  lines.push(
    `- **胜率与拼点显著背离（|差值| >= 18%）**：${
      diagnostics.clashWinDivergence.length > 0
        ? diagnostics.clashWinDivergence
            .map((d) => `${d.name} (胜率${d.winRate}% vs 拼点${d.clashWinRate}%, 差${d.diff > 0 ? `+${d.diff}` : d.diff}%)`)
            .join('；')
        : '无'
    }`,
  );
  lines.push(
    `- **每回合输出 Top 5**：${diagnostics.topDmgPerTurn
      .map((x) => `${x.name}(${x.dmgPerTurn}/T)`)
      .join('、')}`,
  );
  lines.push(
    `- **每回合掉血 Top 5**：${diagnostics.highestTakenPerTurn
      .map((x) => `${x.name}(${x.takenPerTurn}/T)`)
      .join('、')}`,
  );
  if (diagnostics.lowEfficiencySkills.length > 0) {
    lines.push(
      `- **高频低收益输出技（场均 ≥ 1 次且均伤 < 1.2）**：${diagnostics.lowEfficiencySkills
        .slice(0, 8)
        .map((s) => `${s.fighterName}【${s.skillName}】(${s.avgCastsPerMatch}次/场, 均伤${s.avgDamagePerCast})`)
        .join('；')}`,
    );
  }
  if (diagnostics.highSustainTanks.length > 0) {
    lines.push(
      `- **高坦度/续命构成告警**：${diagnostics.highSustainTanks
        .map((x) => `${x.name}(总减免+回血 ${x.sustainPerMatch}/场, 续命 ${x.lethalSaves}/场, 胜率${x.winRate}%)`)
        .join('；')}`,
    );
  }
  if (diagnostics.grappleEscapeAnomalies.length > 0) {
    lines.push(
      `- **组技挣脱率异常（≤ 15% 或 ≥ 75%）**：${diagnostics.grappleEscapeAnomalies
        .map((x) => `${x.name}(${x.grappleEscapeRate}%, n=${x.attempts})`)
        .join('；')}`,
    );
  }
  lines.push('');

  lines.push('## 全员核心战斗指标总表');
  lines.push('');
  lines.push(
    '| # | 评级 | 斗技者 | 流派 | 胜率 | 均回合 | 每T输出 | 每T掉血 | 拼点胜率 | 普攻(场/T) | 普攻命中 | 技能(场/T) | 被识破率 | 闪避/场 | 大成/大败 |',
  );
  lines.push(
    '| :---: | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  );
  orderedProfiles.forEach((p, idx) => {
    lines.push(
      `| ${idx + 1} | ${p.tier} | ${p.name} | ${STYLE_LABELS[p.style]} | ${p.winRate}% | ${p.avgTurns}T | ${p.avgDamageDealtPerTurn} | ${p.avgDamageTakenPerTurn} | ${p.clashWinRate}% | ${p.avgNormalAttacksPerMatch} / ${p.avgNormalAttacksPerTurn} | ${p.normalHitRate}% | ${p.avgSkillsCastPerMatch} / ${p.skillsCastPerTurn} | ${p.skillPerceivedByOpponentRate}% | ${p.avgDodgesPerMatch} | ${p.avgCritsPerMatch} / ${p.avgFumblesPerMatch} |`,
    );
  });
  lines.push('');

  lines.push('## 输出构成与控制统计表');
  lines.push('');
  lines.push(
    '| 斗技者 | 打击% | 技能% | 组技% | 其他% | 减免(甲+被动)/场 | 回复/续命 | 组技(起/压T/挣脱%) | 致晕/失T | 肢破/场 | 胜场均残血 | 主要胜因分布 |',
  );
  lines.push(
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |',
  );
  for (const p of orderedProfiles) {
    const mitTotal = Number((p.avgArmorAbsorbedPerMatch + p.avgPassiveMitigatedPerMatch).toFixed(2));
    lines.push(
      `| ${p.name} | ${p.damageSharePct.normal}% | ${p.damageSharePct.skill}% | ${p.damageSharePct.grapple}% | ${p.damageSharePct.other}% | ${mitTotal} (${p.avgArmorAbsorbedPerMatch}+${p.avgPassiveMitigatedPerMatch}) | +${p.avgHpHealedPerMatch} / ${p.avgLethalSavesPerMatch} | ${p.avgGrapplesInitiatedPerMatch}/${p.avgGrappleTurnsControlledPerMatch}T/${p.grappleEscapeRate}% | ${p.avgStunsInflictedPerMatch}/${p.avgTurnsLostToStunPerMatch}T | ${p.avgLimbBreaksInflictedPerMatch} | ${p.avgRemainingHpOnWin} | ${formatWinReasonSummary(p.winReasons)} |`,
    );
  }
  lines.push('');

  return lines.join('\n').trimEnd() + '\n';
}

export function exportSingleFighterTelemetry(
  result: SingleFighterTelemetryResult,
  format: TelemetryExportFormat,
): string {
  const p = result.profile;

  if (format === 'json') {
    return JSON.stringify(
      {
        schemaVersion: '1.0',
        kind: 'kengan_anke_single_fighter_telemetry',
        meta: {
          fighterId: result.fighterId,
          matchesPerOpponent: result.matchesPerOpponent,
          totalBattles: result.totalBattles,
          baseSeed: result.baseSeed,
        },
        profile: p,
        opponentBreakdown: result.opponentBreakdown,
      },
      null,
      2,
    );
  }

  if (format === 'csv') {
    const headers = [
      'fighterId',
      'fighterName',
      'opponentId',
      'opponentName',
      'opponentStyle',
      'matches',
      'wins',
      'losses',
      'draws',
      'winRate',
      'avgTurns',
    ];
    const rows = result.opponentBreakdown.map((o) =>
      [
        p.fighterId,
        p.name,
        o.opponentId,
        o.name,
        o.style,
        o.total,
        o.wins,
        o.losses,
        o.draws,
        o.winRate,
        o.avgTurns,
      ]
        .map(csvCell)
        .join(','),
    );
    return `\uFEFF${[headers.join(','), ...rows].join('\n')}\n`;
  }

  const lines: string[] = [];
  lines.push(`# 单选手深度体检报告：${p.name}${p.title ? `「${p.title}」` : ''}`);
  lines.push('');
  lines.push(
    `> - **流派与面板**：${STYLE_LABELS[p.style]} | ATK ${p.baseAtk} | HP ${p.maxHp}${p.startingArmor > 0 ? ` | 护甲 ${p.startingArmor}` : ''} | 拼点 1d${p.combatDieSides} | 察觉 ${p.basePerception} | 组技 ${p.baseGrapple}`,
  );
  lines.push(
    `> - **样本**：对战 ${result.opponentBreakdown.length} 名对手，每人 ${result.matchesPerOpponent} 场，合计 ${result.totalBattles} 场（种子 \`${result.baseSeed}\`）`,
  );
  lines.push(
    `> - **综合评级与胜率**：${p.tier} | 总胜率 **${p.winRate}%**（${p.wins}胜 ${p.losses}负 ${p.draws}平）${result.wilson95 ? ` · 95% Wilson 区间 [${result.wilson95.lowerPct}%, ${result.wilson95.upperPct}%]` : ''}`,
  );
  if (result.sideA && result.sideB) {
    lines.push(
      `> - **A/B 站位与回合分布**：A侧 ${result.sideA.winRatePct ?? '-'}%（${result.sideA.total}局） | B侧 ${result.sideB.winRatePct ?? '-'}%（${result.sideB.total}局） | 回合均值 ${result.turnStats?.mean ?? p.avgTurns}T / 中位数 ${result.turnStats?.median ?? '-'}T`,
    );
  }
  lines.push('');

  lines.push('## 核心表现指标');
  lines.push('');
  lines.push('| 指标 | 数值 | 指标 | 数值 |');
  lines.push('| :--- | :--- | :--- | :--- |');
  lines.push(
    `| 每回合平均输出 | ${p.avgDamageDealtPerTurn} (${p.avgDamageDealtPerMatch}/场) | 每回合平均掉血 | ${p.avgDamageTakenPerTurn} (${p.avgDamageTakenPerMatch}/场) |`,
  );
  lines.push(
    `| ATK 拼点成功率 | ${p.clashWinRate}% (${p.avgClashWinsPerMatch}/${p.avgClashesPerMatch}场) | 普攻出手与命中 | ${p.avgNormalAttacksPerMatch}/场 (${p.avgNormalAttacksPerTurn}/T) · 命中 ${p.normalHitRate}% |`,
  );
  lines.push(
    `| 技能发动频率 | ${p.avgSkillsCastPerMatch}/场 (${p.skillsCastPerTurn}/T) | 技能被识破率 | ${p.skillPerceivedByOpponentRate}% |`,
  );
  lines.push(
    `| 平均对局回合 | ${p.avgTurns}T (胜 ${p.avgWinTurns}T / 负 ${p.avgLossTurns}T) | 胜场平均残血 | ${p.avgRemainingHpOnWin} HP |`,
  );
  lines.push(
    `| 回避 / 大成 / 大败 (场均) | ${p.avgDodgesPerMatch} / ${p.avgCritsPerMatch} / ${p.avgFumblesPerMatch} | 减免（甲+被动） / 回复 | ${Number((p.avgArmorAbsorbedPerMatch + p.avgPassiveMitigatedPerMatch).toFixed(2))} (${p.avgArmorAbsorbedPerMatch}+${p.avgPassiveMitigatedPerMatch}) · 回复 +${p.avgHpHealedPerMatch} · 续命 ${p.avgLethalSavesPerMatch} |`,
  );
  lines.push(
    `| 组技压制 / 挣脱率 / 扣攻 | ${p.avgGrapplesInitiatedPerMatch}起 (${p.avgGrappleTurnsControlledPerMatch}T/场) · 挣脱 ${p.grappleEscapeRate}% · 扣攻 ${p.avgGrappleAtkDrainedPerMatch} | 拼点均差 / 眩晕失T / 最高单击 | ${p.avgClashDiff >= 0 ? `+${p.avgClashDiff}` : p.avgClashDiff} · 失${p.avgTurnsLostToStunPerMatch}T · ${p.peakSingleHit ? `${p.peakSingleHit.amount} (${p.peakSingleHit.label})` : '-'} |`,
  );
  lines.push(
    `| 伤害来源占比 | 打击 ${p.damageSharePct.normal}% / 技能 ${p.damageSharePct.skill}% / 组技 ${p.damageSharePct.grapple}% / 其他 ${p.damageSharePct.other}% | 胜因 / 败因 | 胜：${formatWinReasonSummary(p.winReasons)} ｜ 负：${formatWinReasonSummary(p.lossReasons)} |`,
  );
  lines.push('');

  lines.push('## 逐技能发动与输出明细');
  lines.push('');
  if (p.perSkillStats.length === 0) {
    lines.push('该角色无主动配置技能。');
  } else {
    lines.push('| 技能名 | 分类 | CT / 限制 | 总发动 | 封锁/执行 | 可用局率 | 可用后出手率 | 察觉识破率 | 正伤/有效率 | 累计伤害(占比) | 单次均伤 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const sk of p.perSkillStats) {
      const limitStr = [sk.ct ? `CT${sk.ct}` : '-', sk.oncePerMatch ? '限1次' : '']
        .filter(Boolean)
        .join(' ');
      const readyRate = sk.readyMatchRatePct !== null ? `${sk.readyMatchRatePct}%` : '-';
      const execRate = sk.executeGivenReadyRatePct !== null ? `${sk.executeGivenReadyRatePct}%` : '-';
      const percRate = sk.perceivedRatePct !== null ? `${sk.perceivedRatePct}%` : '-';
      const hitRate =
        sk.positiveDamageRatePct !== null
          ? `${sk.positiveDamageRatePct}%`
          : sk.effectSuccessRatePct !== null
            ? `${sk.effectSuccessRatePct}%(辅)`
            : '-';
      const shareStr = sk.damageShareOfTotalPct !== null ? `${sk.damageShareOfTotalPct}%` : '-';
      lines.push(
        `| ${sk.name}${sk.totalCasts === 0 ? ' (零触发)' : ''} | ${sk.category} | ${limitStr} | ${sk.totalCasts} | ${sk.blockedCount}/${sk.executedCount} | ${readyRate} | ${execRate} | ${percRate} | ${hitRate} | ${sk.totalDamage} (${shareStr}) | ${sk.avgDamagePerCast} |`,
      );
    }
    if (p.unattributedSkillDamageTotal > 0) {
      lines.push('');
      lines.push(`> 无法归属到具体技能 ID 的技能伤害桶总计：${p.unattributedSkillDamageTotal}（场均 ${p.avgUnattributedSkillDamagePerMatch}）`);
    }
    if (p.untrackedSkills.length > 0) {
      lines.push('');
      lines.push(
        `> 未纳入主动台账的被动/派生技：${p.untrackedSkills.map((u) => `${u.name}(${u.skillId})`).join('、')}`,
      );
    }
  }
  lines.push('');

  if (p.formStats.length > 0) {
    lines.push('## 形态开启与回合末覆盖率');
    lines.push('');
    lines.push('| 形态 | 开启局数 | 开启率 | 首次开启中位回合 | 回合末激活快照 / 总快照 | 覆盖率 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
    for (const f of p.formStats) {
      lines.push(
        `| ${f.label} | ${f.matchesActivated} | ${f.activationRatePct !== null ? `${f.activationRatePct}%` : '-'} | ${f.firstActiveTurnStats.median !== null ? `T${f.firstActiveTurnStats.median}` : '-'} | ${f.activeSnapshots} / ${f.totalSnapshots} | ${f.coverageRatePct !== null ? `${f.coverageRatePct}%` : '-'} |`,
      );
    }
    lines.push('');
  }

  lines.push('## 败局原因细分');
  lines.push('');
  lines.push(
    `- 对手击倒：${p.defeatCauses.opponentKo} 局（其中含普通自伤 ${p.defeatCauses.lossesWithOrdinarySelfDamage} 局） | 致命自伤败局：${p.defeatCauses.fatalSelfDamage} 局（占败局 ${p.defeatCauses.fatalSelfDamageLossRatePct ?? '-'}%） | 期限判负：${p.defeatCauses.deadlineExpired} 局（占败局 ${p.defeatCauses.deadlineLossRatePct ?? '-'}%） | 平局：${p.defeatCauses.draws} 局`,
  );
  lines.push('');

  lines.push('## 全对手对位胜率表');
  lines.push('');
  lines.push('| 对手 | 流派 | 战绩 (胜-负-平) | 胜率 | 95% Wilson | 均回合 |');
  lines.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
  for (const o of result.opponentBreakdown) {
    const ci = o.wilson95 ? `[${o.wilson95.lowerPct}%, ${o.wilson95.upperPct}%]` : '-';
    lines.push(
      `| ${o.name} | ${STYLE_LABELS[o.style]} | ${o.wins}-${o.losses}-${o.draws} | ${o.winRate}% | ${ci} | ${o.avgTurns}T |`,
    );
  }
  lines.push('');

  return lines.join('\n').trimEnd() + '\n';
}
