/**
 * 机制对位汇总模块（任务 A5）
 *
 * 按共享角色资料中的机制标签对单人对位结果进行分组汇总。
 * 约定：
 * - 同一对手可属于多个标签，组间数据不可相加。
 * - 标签表示对手「具备该机制能力」，而非「本局实际触发该机制」。
 * - 保留逐人成员结果与未标注人数，避免仅凭标签归因因果。
 */

import { computeWilsonInterval, computeWinRatePct } from './balanceStats';
import type { WilsonInterval } from './balanceStats';

export interface MechanicTagInfo {
  id: string;
  label: string;
  description: string;
}

export interface OpponentMatchupInput {
  opponentId: string;
  name: string;
  wins: number;
  losses: number;
  draws: number;
  total: number;
  avgTurns: number;
}

export interface MechanicTagMemberRow extends OpponentMatchupInput {
  winRatePct: number | null;
  wilson95: WilsonInterval | null;
}

export interface MechanicTagGroupSummary {
  tagId: string;
  label: string;
  description: string;
  memberCount: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number | null;
  wilson95: WilsonInterval | null;
  members: MechanicTagMemberRow[];
}

export interface MechanicTagMatchupReport {
  totalOpponents: number;
  untaggedCount: number;
  untaggedMembers: MechanicTagMemberRow[];
  groups: MechanicTagGroupSummary[];
  /** 明确提示：同一对手可归属多个标签，组间不可相加，且仅代表具备能力 */
  overlapNote: string;
  capabilityNote: string;
}

export function aggregateMatchupsByMechanicTags(
  opponents: readonly OpponentMatchupInput[],
  tagCatalog: readonly MechanicTagInfo[],
  getTagsForFighter: (fighterId: string) => readonly string[] | undefined,
): MechanicTagMatchupReport {
  const tagMetaMap = new Map<string, MechanicTagInfo>(tagCatalog.map((t) => [t.id, t]));
  const bucketMap = new Map<string, OpponentMatchupInput[]>();
  const untaggedMembers: MechanicTagMemberRow[] = [];

  const toMemberRow = (o: OpponentMatchupInput): MechanicTagMemberRow => ({
    ...o,
    winRatePct: computeWinRatePct(o.wins, o.total, 1),
    wilson95: computeWilsonInterval(o.wins, o.total),
  });

  for (const opp of opponents) {
    const rawTags = getTagsForFighter(opp.opponentId) ?? [];
    const uniqueTags = Array.from(new Set(rawTags.filter((t) => t.trim().length > 0)));
    if (uniqueTags.length === 0) {
      untaggedMembers.push(toMemberRow(opp));
      continue;
    }
    for (const tagId of uniqueTags) {
      let list = bucketMap.get(tagId);
      if (!list) {
        list = [];
        bucketMap.set(tagId, list);
      }
      list.push(opp);
    }
  }

  const groups: MechanicTagGroupSummary[] = [];
  for (const [tagId, membersRaw] of bucketMap.entries()) {
    const meta = tagMetaMap.get(tagId) ?? {
      id: tagId,
      label: tagId,
      description: '',
    };
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let totalMatches = 0;
    const members = membersRaw.map((m) => {
      wins += m.wins;
      losses += m.losses;
      draws += m.draws;
      totalMatches += m.total;
      return toMemberRow(m);
    });
    members.sort((a, b) => (b.winRatePct ?? -1) - (a.winRatePct ?? -1) || a.opponentId.localeCompare(b.opponentId));

    groups.push({
      tagId,
      label: meta.label,
      description: meta.description,
      memberCount: members.length,
      totalMatches,
      wins,
      losses,
      draws,
      winRatePct: computeWinRatePct(wins, totalMatches, 1),
      wilson95: computeWilsonInterval(wins, totalMatches),
      members,
    });
  }

  groups.sort((a, b) => (a.winRatePct ?? 101) - (b.winRatePct ?? 101) || b.memberCount - a.memberCount);

  return {
    totalOpponents: opponents.length,
    untaggedCount: untaggedMembers.length,
    untaggedMembers,
    groups,
    overlapNote: '同一对手可能同时带有多个机制标签，不同标签组的场次与胜负不可直接相加。',
    capabilityNote: '标签仅代表对手角色具备该机制能力，不代表每局均实际触发；请展开查看具体对手并结合战报核实因果。',
  };
}
