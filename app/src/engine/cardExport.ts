import type { FighterDefinition, FighterStyle, SkillCategory } from './types';

const STYLE_TEXT: Record<FighterStyle, string> = {
  strike: '打击系选手',
  hybrid: '复合系选手',
  throw: '投系选手',
  grapple: '组系选手',
};

const SKILL_CAT_TEXT: Record<SkillCategory, string> = {
  strike: '打击系技能',
  throw: '投系技能',
  grapple: '组系技能',
  status: '状态系技能',
  special: '特殊系技能',
};

/**
 * 以代码中的 FighterDefinition 为唯一真相源，生成统一格式的人物卡纯文本。
 * 供「人物卡图鉴」复制与 `npm run sync-cards` 同步到 `角色卡/` 共同使用。
 */
export function formatFighterCardText(f: FighterDefinition): string {
  const lines: string[] = [];
  lines.push(`${f.name}${f.title ? `「${f.title}」` : ''}`);
  lines.push(STYLE_TEXT[f.style]);
  lines.push(`ATK：${f.baseAtk}`);
  lines.push(`Hp：${f.maxHp}${f.startingArmor ? `（护甲 ${f.startingArmor}）` : ''}`);
  lines.push(`察觉：${f.basePerception}`);
  lines.push(`组技：${f.baseGrapple}`);
  const dieCount = f.combatDieCount ?? 1;
  const dieSides = f.combatDieSides ?? 100;
  if (dieCount !== 1 || dieSides !== 100) {
    lines.push(`拼点骰：${dieCount}d${dieSides}`);
  }

  lines.push('');
  for (const p of f.passives) {
    lines.push(`【${p.name}】${p.flavor ? p.flavor : ''}`);
    lines.push(p.description);
    lines.push('');
  }

  const activeSkills = f.skills.filter((s) => !s.passiveOnly);
  const passiveSkills = f.skills.filter((s) => s.passiveOnly);

  if (activeSkills.length > 0) {
    lines.push('技能：');
    for (const s of activeSkills) {
      const ctStr = s.ct ? `（CT${s.ct}）` : '';
      lines.push(`【${s.name}】${s.flavor ? s.flavor : ''}`);
      lines.push(`${SKILL_CAT_TEXT[s.category]}${ctStr}`);
      const metaLines: string[] = [];
      if (s.unblockable && !/无法被(回避\/)?(破解|封锁)/.test(s.description)) {
        metaLines.push('无法被封锁/破解。');
      }
      if (s.oncePerMatch && !/一场(比赛)?(只能使用|限)一次/.test(s.description)) {
        metaLines.push('一场比赛只能使用一次。');
      }
      if (s.phase === 'post_buff' && !/(增益|状态).*?之后/.test(s.description)) {
        metaLines.push('在对手状态与常规增益阶段之后发动。');
      }
      if (s.tagNote && !s.description.includes(s.tagNote)) {
        metaLines.push(`${s.tagNote}。`);
      }
      for (const m of metaLines) {
        lines.push(m);
      }
      lines.push(s.description);
      lines.push('');
    }
  }

  if (passiveSkills.length > 0) {
    lines.push('被动触发技能：');
    for (const s of passiveSkills) {
      lines.push(`【${s.name}】${s.flavor ? s.flavor : ''}`);
      lines.push(`${SKILL_CAT_TEXT[s.category]}`);
      lines.push(s.description);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}
