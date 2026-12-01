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

  return {
    overpowered,
    underpowered,
    deadSkills,
    clashWinDivergence,
    topDmgPerTurn,
    highestTakenPerTurn,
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
      'avgDamageDealtPerTurn',
      'avgDamageTakenPerMatch',
      'avgDamageTakenPerTurn',
      'avgArmorAbsorbedPerMatch',
      'clashWinRate',
      'avgClashesPerMatch',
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
      'avgStunsInflictedPerMatch',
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
        p.avgDamageDealtPerTurn,
        p.avgDamageTakenPerMatch,
        p.avgDamageTakenPerTurn,
        p.avgArmorAbsorbedPerMatch,
        p.clashWinRate,
        p.avgClashesPerMatch,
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
        p.avgStunsInflictedPerMatch,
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
    '| 斗技者 | 打击% | 技能% | 组技% | 其他% | 护甲承伤/场 | 发起组技/场 | 致晕/场 | 肢破/场 | 胜场均残血 | 主要胜因分布 |',
  );
  lines.push(
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |',
  );
  for (const p of orderedProfiles) {
    lines.push(
      `| ${p.name} | ${p.damageSharePct.normal}% | ${p.damageSharePct.skill}% | ${p.damageSharePct.grapple}% | ${p.damageSharePct.other}% | ${p.avgArmorAbsorbedPerMatch} | ${p.avgGrapplesInitiatedPerMatch} | ${p.avgStunsInflictedPerMatch} | ${p.avgLimbBreaksInflictedPerMatch} | ${p.avgRemainingHpOnWin} | ${formatWinReasonSummary(p.winReasons)} |`,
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
    `> - **综合评级与胜率**：${p.tier} | 总胜率 **${p.winRate}%**（${p.wins}胜 ${p.losses}负 ${p.draws}平）`,
  );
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
    `| 回避 / 大成 / 大败 (场均) | ${p.avgDodgesPerMatch} / ${p.avgCritsPerMatch} / ${p.avgFumblesPerMatch} | 护甲吸收 / 最高单击 | ${p.avgArmorAbsorbedPerMatch}/场 · ${p.peakSingleHit ? `${p.peakSingleHit.amount} (${p.peakSingleHit.label})` : '-'} |`,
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
    lines.push('| 技能名 | 分类 | CT / 限制 | 总发动 | 场均发动 | 每T频率 | 累计伤害 | 单次均伤 |');
    lines.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const sk of p.perSkillStats) {
      const limitStr = [sk.ct ? `CT${sk.ct}` : '-', sk.oncePerMatch ? '限1次' : '']
        .filter(Boolean)
        .join(' ');
      lines.push(
        `| ${sk.name}${sk.totalCasts === 0 ? ' (零触发)' : ''} | ${sk.category} | ${limitStr} | ${sk.totalCasts} | ${sk.avgCastsPerMatch} | ${sk.castsPerTurn} | ${sk.totalDamage} | ${sk.avgDamagePerCast} |`,
      );
    }
  }
  lines.push('');

  lines.push('## 全对手对位胜率表');
  lines.push('');
  lines.push('| 对手 | 流派 | 战绩 (胜-负-平) | 胜率 | 均回合 |');
  lines.push('| :--- | :---: | :---: | :---: | :---: |');
  for (const o of result.opponentBreakdown) {
    lines.push(
      `| ${o.name} | ${STYLE_LABELS[o.style]} | ${o.wins}-${o.losses}-${o.draws} | ${o.winRate}% | ${o.avgTurns}T |`,
    );
  }
  lines.push('');

  return lines.join('\n').trimEnd() + '\n';
}
