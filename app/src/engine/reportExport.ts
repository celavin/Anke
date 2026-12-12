import { summarizeBattle } from './analytics';
import type { SideRecap } from './analytics';
import { BattleEngine } from './combatEngine';
import { getMatchInitOptions } from './tournament';
import type { TournamentMatch, TournamentState } from './tournament';
import type { BattleEvent, BattleState, FighterDefinition, FighterStyle } from './types';

export type ReportFormat = 'anke' | 'markdown' | 'json';
export type ReportVerbosity = 'digest' | 'standard' | 'debug';

const DIGEST_STATUS_RE = /开启|解禁|解除|觉醒|锁|复活|免死|眩晕|重伤|流血|护甲|领域/;

export function filterEventsForVerbosity(
  events: readonly BattleEvent[],
  verbosity: ReportVerbosity,
): BattleEvent[] {
  if (verbosity === 'debug') return [...events];

  if (verbosity === 'standard') {
    return events.filter((ev) => {
      if (ev.text.startsWith('─── T')) return true;
      if (ev.text.includes('未能躲开')) return false;
      if (ev.kind === 'info' && ev.text.includes('未命中')) return false;
      return true;
    });
  }

  // digest: high-signal plot events only
  return events.filter((ev) => {
    if (ev.text.startsWith('─── T')) return true;
    if (ev.tableDisplay) return false;
    if (ev.text.includes('未能躲开') || ev.text.includes('未命中')) return false;
    if (
      ev.kind === 'ko' ||
      ev.kind === 'damage' ||
      ev.kind === 'crit' ||
      ev.kind === 'fumble' ||
      ev.kind === 'limb_break' ||
      ev.kind === 'grapple' ||
      ev.kind === 'dodge'
    ) {
      return true;
    }
    if (ev.kind === 'status' && DIGEST_STATUS_RE.test(ev.text)) {
      return true;
    }
    if (ev.kind === 'skill' && (ev.text.includes('识破') || ev.text.includes('破解') || ev.text.includes('奥义'))) {
      return true;
    }
    return false;
  });
}

const STYLE_LABELS: Record<FighterStyle, string> = {
  strike: '打击系',
  hybrid: '复合系',
  throw: '投系',
  grapple: '组系',
};

function formatFighterHeader(name: string, title?: string): string {
  return title ? `${name}「${title}」` : name;
}

function formatEventLine(ev: BattleEvent): string {
  if (ev.tableDisplay) {
    const td = ev.tableDisplay;
    const rollText =
      td.rawRoll !== td.finalRoll ? `${td.rawRoll} → ${td.finalRoll}` : `${td.finalRoll}`;
    const hitSlot = td.slots.find((s) => s.index === td.finalRoll);
    const modNote = hitSlot?.modifiedBy ? `（由【${hitSlot.modifiedBy}】修改）` : '';
    return `[判定表] ${td.title}【${td.diceLabel}：${rollText}】→ ${td.resultLabel}${modNote}`;
  }
  return ev.text;
}

const LIMB_SHORT_LABELS: Record<string, string> = {
  left_arm: '左臂',
  right_arm: '右臂',
  left_leg: '左腿',
  right_leg: '右腿',
  face: '面部',
};

function formatSideStatsSummary(side: SideRecap): string {
  const s = side.stats;
  const breakdown = side.damageBreakdown
    .filter((b) => b.amount > 0)
    .map((b) => `${b.label} ${b.amount} (${b.pct}%)`)
    .join(' / ');
  const mvp = side.mvpMove ? `${side.mvpMove.label} (${side.mvpMove.damage}伤)` : '无';
  const maxHit = s.maxSingleHit
    ? `${s.maxSingleHit.amount} (${s.maxSingleHit.label}, T${s.maxSingleHit.turn})`
    : '0';
  const atkDelta = side.finalAtk - side.baseAtk;
  const atkNote = atkDelta !== 0 ? ` (${atkDelta > 0 ? `+${atkDelta}` : atkDelta})` : '';
  const totalMit = s.armorAbsorbed + s.passiveMitigated;
  const extras: string[] = [];
  if (s.hpHealed > 0) extras.push(`回复 +${s.hpHealed}`);
  if (s.selfDamageTaken > 0) extras.push(`自伤 -${s.selfDamageTaken}`);
  if (s.lethalSaves > 0) extras.push(`濒死续命 ${s.lethalSaves}次`);
  if (s.skillsPerceivedAsDefender > 0) extras.push(`识破对手 ${s.skillsPerceivedAsDefender}`);
  if (s.extraAttacks > 0) extras.push(`追击 ${s.extraAttacks}`);
  if (s.counterAttacks > 0) extras.push(`反击 ${s.counterAttacks}`);
  if (s.grapplesInitiated > 0) extras.push(`组技 ${s.grapplesInitiated}(压制${s.grappleTurnsControlled}T)`);
  if (s.stunsInflicted > 0) extras.push(`致晕 ${s.stunsInflicted}`);
  if (s.limbBreaksInflicted > 0) extras.push(`肢破 ${s.limbBreaksInflicted}`);
  if (side.brokenLimbs.length > 0) {
    extras.push(`受损:${side.brokenLimbs.map((l) => LIMB_SHORT_LABELS[l] ?? l).join('/')}`);
  }
  if (side.severeInjuryCount > 0) extras.push(`重伤 ${side.severeInjuryCount}`);

  const lines = [
    `【${side.side} · ${side.name}】HP ${side.finalHp}/${side.maxHp}${side.finalArmor > 0 ? ` · 护甲 ${side.finalArmor}` : ''} · ATK ${side.finalAtk}${atkNote}`,
    `  总输出 ${s.totalDamageDealt}${s.overkillDamage > 0 ? `(实伤${s.effectiveDamageDealt}/溢伤${s.overkillDamage})` : ''}${breakdown ? `（${breakdown}）` : ''} | 拼点 ${s.clashWins}/${s.clashTotal} (${side.clashWinRate}%)`,
    `  回避 ${s.dodges} · 大成功 ${s.crits} · 大失败 ${s.fumbles} · 技能 ${s.skillsCast}次${s.skillsPerceivedByOpponent > 0 ? `(被破${s.skillsPerceivedByOpponent})` : ''} · 减免 ${totalMit}(甲${s.armorAbsorbed}+被动${s.passiveMitigated})`,
    `  单次最高 ${maxHit} · MVP 招式：${mvp}`,
  ];
  if (extras.length > 0) {
    lines.push(`  关键表现：${extras.join(' · ')}`);
  }
  return lines.join('\n');
}

function groupEventsByTurn(events: readonly BattleEvent[]): Array<{ turn: number; items: BattleEvent[] }> {
  const map = new Map<number, BattleEvent[]>();
  for (const ev of events) {
    const arr = map.get(ev.turn) ?? [];
    arr.push(ev);
    map.set(ev.turn, arr);
  }
  return Array.from(map.entries()).map(([turn, items]) => ({ turn, items }));
}

export function exportBattleReport(
  state: BattleState,
  seed: string | number,
  format: ReportFormat = 'anke',
  verbosity: ReportVerbosity = 'debug',
): string {
  const recap = summarizeBattle(state);
  const fA = state.fighters.A;
  const fB = state.fighters.B;
  const nameA = formatFighterHeader(fA.def.name, fA.def.title);
  const nameB = formatFighterHeader(fB.def.name, fB.def.title);

  const outcomeLine = state.finished
    ? state.winner === 'draw'
      ? `平局（${state.winReason ?? '达到回合上限'}）`
      : `胜者：${state.fighters[state.winner!].def.name}（${state.winReason ?? ''}）`
    : `进行中（当前 T${state.turn}）`;

  const snapshotMap = new Map<number, { hpA: number; hpB: number }>();
  for (const snap of state.history) {
    snapshotMap.set(snap.turn, { hpA: snap.hpA, hpB: snap.hpB });
  }
  const filteredEvents = filterEventsForVerbosity(state.events, verbosity);
  const turnGroups = groupEventsByTurn(filteredEvents);

  if (format === 'json') {
    return JSON.stringify(
      {
        schemaVersion: '1.0',
        kind: 'kengan_anke_single_battle',
        seed,
        verbosity,
        recap,
        turnSnapshots: state.history.map((h) => ({ turn: h.turn, hpA: h.hpA, hpB: h.hpB })),
        events: filteredEvents.map((e) => ({
          turn: e.turn,
          kind: e.kind,
          text: formatEventLine(e),
        })),
      },
      null,
      2,
    );
  }

  if (format === 'markdown') {
    const lines: string[] = [];
    lines.push(`# 战报：${fA.def.name} VS ${fB.def.name}`);
    lines.push('');
    lines.push(`> - **对阵双方**：${nameA}（${STYLE_LABELS[fA.def.style]}） VS ${nameB}（${STYLE_LABELS[fB.def.style]}）`);
    lines.push(`> - **随机种子**：\`${seed}\``);
    lines.push(`> - **总回合数**：T${state.turn}`);
    lines.push(`> - **对局结果**：${outcomeLine}`);
    if (recap.battleTags.length > 0) {
      lines.push(`> - **战局特征**：${recap.battleTags.join(' · ')}`);
    }
    lines.push('');

    lines.push('## 战后数据复盘');
    lines.push('');
    lines.push(`| 统计项 | ${fA.def.name} (A) | ${fB.def.name} (B) |`);
    lines.push('| :--- | :--- | :--- |');
    lines.push(
      `| 剩余 HP / 护甲 | ${recap.sideA.finalHp}/${recap.sideA.maxHp}${recap.sideA.finalArmor > 0 ? ` (甲 ${recap.sideA.finalArmor})` : ''} | ${recap.sideB.finalHp}/${recap.sideB.maxHp}${recap.sideB.finalArmor > 0 ? ` (甲 ${recap.sideB.finalArmor})` : ''} |`,
    );
    lines.push(`| 最终 ATK | ${recap.sideA.finalAtk} (初 ${recap.sideA.baseAtk}) | ${recap.sideB.finalAtk} (初 ${recap.sideB.baseAtk}) |`);
    lines.push(
      `| 总有效输出 | ${recap.sideA.stats.totalDamageDealt}${recap.sideA.stats.overkillDamage > 0 ? ` (溢伤 ${recap.sideA.stats.overkillDamage})` : ''} | ${recap.sideB.stats.totalDamageDealt}${recap.sideB.stats.overkillDamage > 0 ? ` (溢伤 ${recap.sideB.stats.overkillDamage})` : ''} |`,
    );
    lines.push(
      `| 输出构成 | ${recap.sideA.damageBreakdown.map((b) => `${b.label}:${b.amount}`).join(' / ')} | ${recap.sideB.damageBreakdown.map((b) => `${b.label}:${b.amount}`).join(' / ')} |`,
    );
    lines.push(
      `| 拼点胜率 | ${recap.sideA.stats.clashWins}/${recap.sideA.stats.clashTotal} (${recap.sideA.clashWinRate}%) | ${recap.sideB.stats.clashWins}/${recap.sideB.stats.clashTotal} (${recap.sideB.clashWinRate}%) |`,
    );
    lines.push(
      `| 回避 / 大成 / 大败 | ${recap.sideA.stats.dodges} / ${recap.sideA.stats.crits} / ${recap.sideA.stats.fumbles} | ${recap.sideB.stats.dodges} / ${recap.sideB.stats.crits} / ${recap.sideB.stats.fumbles} |`,
    );
    lines.push(
      `| 技能释放 / 被识破 / 识破 | ${recap.sideA.stats.skillsCast} / ${recap.sideA.stats.skillsPerceivedByOpponent} / ${recap.sideA.stats.skillsPerceivedAsDefender} | ${recap.sideB.stats.skillsCast} / ${recap.sideB.stats.skillsPerceivedByOpponent} / ${recap.sideB.stats.skillsPerceivedAsDefender} |`,
    );
    lines.push(
      `| 总减免（甲+被动） / 回复 | ${recap.sideA.stats.armorAbsorbed + recap.sideA.stats.passiveMitigated} (${recap.sideA.stats.armorAbsorbed}+${recap.sideA.stats.passiveMitigated}) / +${recap.sideA.stats.hpHealed} | ${recap.sideB.stats.armorAbsorbed + recap.sideB.stats.passiveMitigated} (${recap.sideB.stats.armorAbsorbed}+${recap.sideB.stats.passiveMitigated}) / +${recap.sideB.stats.hpHealed} |`,
    );
    lines.push(
      `| 组技 / 致晕 / 肢破 / 续命 | ${recap.sideA.stats.grapplesInitiated} / ${recap.sideA.stats.stunsInflicted} / ${recap.sideA.stats.limbBreaksInflicted} / ${recap.sideA.stats.lethalSaves} | ${recap.sideB.stats.grapplesInitiated} / ${recap.sideB.stats.stunsInflicted} / ${recap.sideB.stats.limbBreaksInflicted} / ${recap.sideB.stats.lethalSaves} |`,
    );
    lines.push(
      `| 单次最高伤害 | ${recap.sideA.stats.maxSingleHit ? `${recap.sideA.stats.maxSingleHit.amount} (${recap.sideA.stats.maxSingleHit.label}, T${recap.sideA.stats.maxSingleHit.turn})` : '0'} | ${recap.sideB.stats.maxSingleHit ? `${recap.sideB.stats.maxSingleHit.amount} (${recap.sideB.stats.maxSingleHit.label}, T${recap.sideB.stats.maxSingleHit.turn})` : '0'} |`,
    );
    lines.push(
      `| MVP 招式 | ${recap.sideA.mvpMove ? `${recap.sideA.mvpMove.label} (${recap.sideA.mvpMove.damage})` : '-'} | ${recap.sideB.mvpMove ? `${recap.sideB.mvpMove.label} (${recap.sideB.mvpMove.damage})` : '-'} |`,
    );
    lines.push('');

    if (recap.highlights.length > 0) {
      lines.push('## 名场面集锦');
      lines.push('');
      for (const h of recap.highlights) {
        lines.push(`- **T${h.turn}**：${h.text}`);
      }
      lines.push('');
    }

    lines.push('## 逐回合战报');
    lines.push('');
    for (const group of turnGroups) {
      const snap = snapshotMap.get(group.turn);
      const hpTail = snap ? `（回合末 HP：${fA.def.name} ${snap.hpA} / ${fB.def.name} ${snap.hpB}）` : '';
      lines.push(`### ${group.turn === 0 ? '开战准备' : `第 ${group.turn} 回合`}${hpTail}`);
      lines.push('');
      for (const ev of group.items) {
        if (ev.turn > 0 && ev.text.startsWith('─── T')) continue;
        lines.push(`- ${formatEventLine(ev)}`);
      }
      lines.push('');
    }
    return lines.join('\n').trimEnd() + '\n';
  }

  // Anke (贴吧安科风)
  const lines: string[] = [];
  lines.push('【平行世界的拳愿淘汰赛 · 安科战报】');
  lines.push(`对阵：${nameA}（${STYLE_LABELS[fA.def.style]}） VS ${nameB}（${STYLE_LABELS[fB.def.style]}）`);
  lines.push(`种子：${seed} | 回合数：T${state.turn} | 结果：${outcomeLine}`);
  if (recap.battleTags.length > 0) {
    lines.push(`战局标签：${recap.battleTags.map((t) => `[${t}]`).join(' ')}`);
  }
  lines.push(
    `终局状态：${fA.def.name} HP ${fA.hp}/${fA.maxHp}（ATK ${fA.baseAtk}） ｜ ${fB.def.name} HP ${fB.hp}/${fB.maxHp}（ATK ${fB.baseAtk}）`,
  );
  lines.push('');

  if (recap.highlights.length > 0) {
    lines.push('【名场面集锦】');
    for (const h of recap.highlights) {
      lines.push(`★ [T${h.turn}] ${h.text}`);
    }
    lines.push('');
  }

  lines.push('【战后数据复盘】');
  lines.push(formatSideStatsSummary(recap.sideA));
  lines.push(formatSideStatsSummary(recap.sideB));
  lines.push('');

  lines.push('【逐回合完整实况】');
  for (const group of turnGroups) {
    const snap = snapshotMap.get(group.turn);
    const header =
      group.turn === 0
        ? '========== 开战准备 =========='
        : `========== 第 ${group.turn} 回合${snap ? `（结束时 HP：${fA.def.name} ${snap.hpA} vs ${fB.def.name} ${snap.hpB}）` : ''} ==========`;
    lines.push(header);
    for (const ev of group.items) {
      if (ev.turn > 0 && ev.text.startsWith('─── T')) continue;
      lines.push(`  · ${formatEventLine(ev)}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

function getMatchTags(
  m: TournamentMatch,
  fighterMap: Record<string, FighterDefinition>,
): string[] {
  const tags: string[] = [];
  if (m.winnerId && m.loserId) {
    const w = fighterMap[m.winnerId];
    const l = fighterMap[m.loserId];
    if (w && l && l.baseAtk - w.baseAtk >= 10) {
      tags.push('⭐爆冷');
    }
  }
  if (m.turns >= 12) {
    tags.push('🔥鏖战');
  }
  return tags;
}

function getChampionPath(
  bracket: TournamentState,
  championId: string,
  fighterMap: Record<string, FighterDefinition>,
): string {
  const steps: string[] = [];
  for (let r = 0; r < bracket.rounds.length; r++) {
    const match = bracket.rounds[r].find((m) => m.winnerId === championId);
    if (!match || !match.loserId) continue;
    const loserName = fighterMap[match.loserId]?.name ?? match.loserId;
    steps.push(`${bracket.roundNames[r]} 胜 ${loserName}（${match.turns}T）`);
  }
  return steps.join(' → ');
}

export function exportTournamentReport(
  bracket: TournamentState,
  fighterMap: Record<string, FighterDefinition>,
  format: ReportFormat = 'anke',
  options?: { includeFinalFullLog?: boolean },
): string {
  const allMatches = bracket.rounds.flat();
  const finishedCount = allMatches.filter((m) => m.status === 'finished').length;
  const champion = bracket.championId ? fighterMap[bracket.championId] : null;
  const championPath =
    bracket.championId && champion ? getChampionPath(bracket, bracket.championId, fighterMap) : '';

  const finalRound = bracket.rounds[bracket.rounds.length - 1];
  const finalMatch = finalRound?.[0];
  let finalFullReport = '';
  if (
    options?.includeFinalFullLog &&
    finalMatch &&
    finalMatch.status === 'finished' &&
    finalMatch.fighterAId &&
    finalMatch.fighterBId
  ) {
    const fA = fighterMap[finalMatch.fighterAId];
    const fB = fighterMap[finalMatch.fighterBId];
    if (fA && fB) {
      const initOptions = bracket.battleDamage ? getMatchInitOptions(finalMatch) : undefined;
      const battleState = new BattleEngine(fA, fB, finalMatch.seed, initOptions).runFullBattle(60);
      finalFullReport = exportBattleReport(battleState, finalMatch.seed, format);
    }
  }

  if (format === 'json') {
    return JSON.stringify(
      {
        schemaVersion: '1.0',
        kind: 'kengan_anke_tournament',
        size: bracket.size,
        seed: bracket.seed,
        battleDamage: Boolean(bracket.battleDamage),
        championId: bracket.championId,
        roundNames: bracket.roundNames,
        rounds: bracket.rounds,
        ...(finalFullReport ? { finalBattle: JSON.parse(finalFullReport) } : {}),
      },
      null,
      2,
    );
  }

  if (format === 'markdown') {
    const lines: string[] = [];
    lines.push(`# ${bracket.size}人淘汰赛战报（种子：\`${bracket.seed}\`）`);
    lines.push('');
    lines.push(`> - **赛程进度**：已完成 ${finishedCount} / ${allMatches.length} 场`);
    if (champion) {
      lines.push(`> - **总冠军**：**${formatFighterHeader(champion.name, champion.title)}**（${STYLE_LABELS[champion.style]}）`);
      if (championPath) {
        lines.push(`> - **夺冠之路**：${championPath}`);
      }
    } else {
      lines.push('> - **总冠军**：尚未决出');
    }
    lines.push('');

    for (let r = 0; r < bracket.rounds.length; r++) {
      lines.push(`## ${bracket.roundNames[r]}`);
      lines.push('');
      lines.push('| 场次 | 对阵双方 | 胜者 | 回合 | 终局 HP | 胜因 / 看点 |');
      lines.push('| :--- | :--- | :--- | :---: | :---: | :--- |');
      for (const m of bracket.rounds[r]) {
        const nameA = m.fighterAId ? (fighterMap[m.fighterAId]?.name ?? m.fighterAId) : '待定';
        const nameB = m.fighterBId ? (fighterMap[m.fighterBId]?.name ?? m.fighterBId) : '待定';
        if (m.status !== 'finished') {
          lines.push(`| ${m.id} | ${nameA} VS ${nameB} | - | - | - | ${m.status === 'ready' ? '待战' : '待晋级'} |`);
          continue;
        }
        const winnerName = m.winnerId ? (fighterMap[m.winnerId]?.name ?? m.winnerId) : '-';
        const hpStr =
          m.finalHpA !== undefined && m.finalHpB !== undefined ? `${m.finalHpA} : ${m.finalHpB}` : '-';
        const tags = getMatchTags(m, fighterMap);
        const note = `${m.winReason}${tags.length > 0 ? ` ${tags.join(' ')}` : ''}`;
        lines.push(`| ${m.id} | ${nameA} VS ${nameB} | **${winnerName}** | T${m.turns} | ${hpStr} | ${note} |`);
      }
      lines.push('');
    }

    if (finalFullReport) {
      lines.push('---');
      lines.push('');
      lines.push('## 决赛完整战报实况');
      lines.push('');
      lines.push(finalFullReport);
    }

    return lines.join('\n').trimEnd() + '\n';
  }

  // Anke format
  const lines: string[] = [];
  lines.push(`【平行世界的拳愿淘汰赛 · ${bracket.size}人淘汰赛战报】`);
  lines.push(`赛事种子：${bracket.seed} | 进度：${finishedCount}/${allMatches.length} 场`);
  if (champion) {
    lines.push(`🏆 总冠军：${formatFighterHeader(champion.name, champion.title)}（${STYLE_LABELS[champion.style]}）`);
    if (championPath) {
      lines.push(`夺冠之路：${championPath}`);
    }
  } else {
    lines.push('总冠军：尚未决出');
  }
  lines.push('');

  for (let r = 0; r < bracket.rounds.length; r++) {
    lines.push(`=== ${bracket.roundNames[r]} ===`);
    for (const m of bracket.rounds[r]) {
      const nameA = m.fighterAId ? (fighterMap[m.fighterAId]?.name ?? m.fighterAId) : '待定';
      const nameB = m.fighterBId ? (fighterMap[m.fighterBId]?.name ?? m.fighterBId) : '待定';
      if (m.status !== 'finished') {
        lines.push(`  [${m.id}] ${nameA} VS ${nameB} → ${m.status === 'ready' ? '待战' : '待晋级'}`);
        continue;
      }
      const winnerName = m.winnerId ? (fighterMap[m.winnerId]?.name ?? m.winnerId) : '-';
      const hpStr =
        m.finalHpA !== undefined && m.finalHpB !== undefined ? `HP ${m.finalHpA}:${m.finalHpB}` : '';
      const tags = getMatchTags(m, fighterMap);
      const tagStr = tags.length > 0 ? ` [${tags.join(' ')}]` : '';
      lines.push(
        `  [${m.id}] ${nameA} VS ${nameB} → 胜者：${winnerName}（${m.turns}T, ${hpStr}, ${m.winReason}）${tagStr}`,
      );
    }
    lines.push('');
  }

  if (finalFullReport) {
    lines.push('==================== 决赛完整战报实况 ====================');
    lines.push('');
    lines.push(finalFullReport);
  }

  return lines.join('\n').trimEnd() + '\n';
}
