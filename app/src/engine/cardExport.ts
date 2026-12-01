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
      const tags: string[] = [];
      if (s.ct) tags.push(`CT${s.ct}`);
      if (s.phase === 'post_buff') tags.push('后置反制');
      if (s.oncePerMatch) tags.push('一场限一次');
      if (s.unblockable) tags.push('无法被封锁/破解');
      if (s.tagNote) tags.push(s.tagNote);
      const tagStr = tags.length > 0 ? `（${tags.join('，')}）` : '';
      lines.push(`【${s.name}】${s.flavor ? s.flavor : ''}`);
      lines.push(`${SKILL_CAT_TEXT[s.category]}${tagStr}`);
      lines.push(s.description);
      lines.push('');
    }
  }

  if (passiveSkills.length > 0) {
    lines.push('被动触发技能：');
    for (const s of passiveSkills) {
      const trig = s.triggerLabel ? `（${s.triggerLabel}）` : '';
      lines.push(`【${s.name}】${s.flavor ? s.flavor : ''}`);
      lines.push(`${SKILL_CAT_TEXT[s.category]}${trig}`);
      lines.push(s.description);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}
