import { useMemo, useState } from 'react';
import { FighterAvatar } from './FighterAvatar';
import { formatFighterCardText } from '../engine';
import {
  FIGHTER_MAP,
  MECHANIC_TAG_META,
  STARTER_FIGHTERS,
  WORK_META,
  getFighterMetadata,
} from '../fighters';
import { SKILL_CAT_LABELS, STYLE_LABELS, copyTextToClipboard } from './BattleShared';

type SortKey = 'default' | 'atk' | 'hp' | 'perception' | 'grapple';

export function FighterCodexView({
  onSelectForArena,
}: {
  onSelectForArena: (side: 'A' | 'B', fighterId: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(STARTER_FIGHTERS[0].id);
  const [search, setSearch] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'strike' | 'hybrid' | 'throw' | 'grapple'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('default');
  const [copied, setCopied] = useState(false);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = STARTER_FIGHTERS.filter((f) => {
      if (styleFilter !== 'all' && f.style !== styleFilter) return false;
      if (q) {
        const meta = getFighterMetadata(f.id);
        const workLabel = meta ? WORK_META[meta.work].label : '';
        const affiliation = meta?.affiliation ?? '';
        const matchesBasic =
          f.name.toLowerCase().includes(q) ||
          (f.title ?? '').toLowerCase().includes(q) ||
          workLabel.toLowerCase().includes(q) ||
          affiliation.toLowerCase().includes(q);
        if (!matchesBasic) return false;
      }
      return true;
    });
    if (sortBy === 'default') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'atk') return b.baseAtk - a.baseAtk;
      if (sortBy === 'hp') return b.maxHp - a.maxHp;
      if (sortBy === 'perception') return b.basePerception - a.basePerception;
      return b.baseGrapple - a.baseGrapple;
    });
  }, [search, styleFilter, sortBy]);

  const fighter = FIGHTER_MAP[selectedId] ?? STARTER_FIGHTERS[0];
  const fighterMeta = getFighterMetadata(fighter.id);
  const activeSkills = fighter.skills.filter((s) => !s.passiveOnly);
  const passiveSkills = fighter.skills.filter((s) => s.passiveOnly);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(formatFighterCardText(fighter));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="codex-layout">
      <aside className={`codex-sidebar ${mobilePickerOpen ? 'mobile-open' : 'mobile-closed'}`}>
        <div className="codex-mobile-bar">
          <div className="codex-mobile-current">
            <i className={`style-dot style-dot-${fighter.style}`} />
            <strong>{fighter.name}</strong>
            <span className="codex-mobile-meta">
              {fighter.baseAtk} / {fighter.maxHp}HP
            </span>
          </div>
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={() => setMobilePickerOpen((v) => !v)}
          >
            {mobilePickerOpen ? '收起列表 ▴' : `切换斗技者 (${filteredList.length}) ▾`}
          </button>
        </div>

        <div className="codex-sidebar-body">
          <div className="codex-sidebar-controls">
            <input
              type="text"
              className="codex-search"
              placeholder={`搜索 ${STARTER_FIGHTERS.length} 名斗技者...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="codex-filter-row">
              <div className="size-pills">
                {(
                  [
                    ['all', '全'],
                    ['strike', '打'],
                    ['hybrid', '复'],
                    ['throw', '投'],
                    ['grapple', '组'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn-pill ${styleFilter === key ? 'active' : ''}`}
                    onClick={() => setStyleFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <select
                className="codex-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="排序方式"
              >
                <option value="default">默认排序</option>
                <option value="atk">按 ATK</option>
                <option value="hp">按 HP</option>
                <option value="perception">按察觉</option>
                <option value="grapple">按组技</option>
              </select>
            </div>
          </div>

          <div className="codex-list">
            {filteredList.map((f) => {
              const active = f.id === fighter.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`codex-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedId(f.id);
                    setMobilePickerOpen(false);
                  }}
                >
                  <FighterAvatar id={f.id} />
                  <div className="codex-item-top">
                    <span className="codex-item-name">
                      <i className={`style-dot style-dot-${f.style}`} />
                      {f.name}
                    </span>
                    <span className="codex-item-meta">
                      {f.baseAtk} / {f.maxHp}HP
                    </span>
                  </div>
                  {f.title && <div className="codex-item-title">{f.title}</div>}
                </button>
              );
            })}
            {filteredList.length === 0 && (
              <div className="codex-empty-hint">无匹配斗技者</div>
            )}
          </div>
        </div>
      </aside>

      <section className="codex-detail">
        <div className="codex-card-header">
          <FighterAvatar id={fighter.id} />
          <div className="codex-identity">
            <div className="codex-title-line">
              <h2>{fighter.name}</h2>
              {fighter.title && <span className="fighter-title">「{fighter.title}」</span>}
              <span className={`style-tag style-${fighter.style}`}>{STYLE_LABELS[fighter.style]}</span>
              {((fighter.combatDieCount && fighter.combatDieCount !== 1) ||
                (fighter.combatDieSides && fighter.combatDieSides !== 100)) && (
                <span className="codex-meta-pill">
                  拼点 {fighter.combatDieCount ?? 1}d{fighter.combatDieSides ?? 100}
                </span>
              )}
              {fighter.startingArmor && fighter.startingArmor > 0 && (
                <span className="armor-badge">初始护甲 {fighter.startingArmor}</span>
              )}
            </div>
            {fighterMeta && (
              <div className="codex-title-line" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                <span className="codex-meta-pill">{WORK_META[fighterMeta.work].label}</span>
                <span className="codex-meta-pill">{fighterMeta.affiliation}</span>
                {fighterMeta.variantOf && (
                  <span className="codex-meta-pill">
                    变体来源：{FIGHTER_MAP[fighterMeta.variantOf]?.name ?? fighterMeta.variantOf}
                  </span>
                )}
                {fighterMeta.mechanicTags.map((tagId) => (
                  <span
                    key={tagId}
                    className="codex-meta-pill"
                    title={MECHANIC_TAG_META[tagId].description}
                  >
                    {MECHANIC_TAG_META[tagId].label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="codex-actions">
            <button
              type="button"
              className="btn-primary btn-xs"
              onClick={() => onSelectForArena('A', fighter.id)}
            >
              设为选手 A
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => onSelectForArena('B', fighter.id)}
            >
              设为选手 B
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={handleCopy}
            >
              {copied ? '已复制 ✓' : '复制卡片文本'}
            </button>
          </div>
        </div>

        <div className="codex-stats-row">
          <div className="codex-stat-tile">
            <span>基础 ATK</span>
            <strong>{fighter.baseAtk}</strong>
          </div>
          <div className="codex-stat-tile">
            <span>最大 HP</span>
            <strong>
              {fighter.maxHp}
              {fighter.startingArmor ? <small> (+{fighter.startingArmor}甲)</small> : null}
            </strong>
          </div>
          <div className="codex-stat-tile">
            <span>基础察觉</span>
            <strong>{fighter.basePerception}</strong>
          </div>
          <div className="codex-stat-tile">
            <span>基础组技</span>
            <strong>{fighter.baseGrapple}</strong>
          </div>
          <div className="codex-stat-tile">
            <span>拼点骰面</span>
            <strong>
              {fighter.combatDieCount ?? 1}d{fighter.combatDieSides ?? 100}
            </strong>
          </div>
        </div>

        <div className="codex-section">
          <h3>被动特性（{fighter.passives.length}）</h3>
          <div className="codex-passive-list">
            {fighter.passives.map((p) => (
              <div key={p.name} className="codex-passive-card">
                <div className="codex-passive-head">
                  <span className="codex-passive-name">【{p.name}】</span>
                  {p.flavor && <span className="codex-flavor">「{p.flavor}」</span>}
                </div>
                <p>{p.description}</p>
              </div>
            ))}
          </div>
        </div>

        {activeSkills.length > 0 && (
          <div className="codex-section">
            <h3>主动技能（{activeSkills.length}）</h3>
            <div className="codex-skill-grid">
              {activeSkills.map((s) => (
                <div key={s.id} className="codex-skill-card">
                  <div className="codex-skill-head">
                    <strong>【{s.name}】</strong>
                    <div className="codex-skill-badges">
                      <span className="codex-cat-badge">{SKILL_CAT_LABELS[s.category] ?? s.category}</span>
                      {s.ct ? <span className="codex-ct-badge">CT{s.ct}</span> : null}
                      {s.oncePerMatch && <span className="codex-flag-badge">限1次</span>}
                      {s.unblockable && <span className="codex-flag-badge is-gold">免封锁·免拆招</span>}
                    </div>
                  </div>
                  {s.flavor && <div className="codex-flavor">{s.flavor}</div>}
                  <p>{s.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {passiveSkills.length > 0 && (
          <div className="codex-section">
            <h3>派生 / 被动触发技（{passiveSkills.length}）</h3>
            <div className="codex-skill-grid">
              {passiveSkills.map((s) => (
                <div key={s.id} className="codex-skill-card is-passive">
                  <div className="codex-skill-head">
                    <strong>【{s.name}】</strong>
                    <div className="codex-skill-badges">
                      <span className="codex-cat-badge">{SKILL_CAT_LABELS[s.category] ?? s.category}</span>
                      {s.triggerLabel && <span className="codex-flag-badge">{s.triggerLabel}</span>}
                    </div>
                  </div>
                  {s.flavor && <div className="codex-flavor">{s.flavor}</div>}
                  <p>{s.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
