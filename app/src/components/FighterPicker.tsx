import { useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { FIGHTER_MAP, STARTER_FIGHTERS, WORK_META, getFighterMetadata } from '../fighters';
import { STYLE_LABELS } from './BattleShared';
import { FighterAvatar } from './FighterAvatar';

const works = Object.values(WORK_META);
const normalize = (text: string) => text.toLowerCase().replace(/\s/g, '');

export function FighterPicker({ id, side, onSelect }: {
  id: string;
  side: string;
  onSelect: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [work, setWork] = useState(getFighterMetadata(id)?.work);
  const [style, setStyle] = useState('');
  const [search, setSearch] = useState('');
  const query = normalize(search);
  const group = open ? STARTER_FIGHTERS.filter(f => {
    if (query) return [f.name, f.title ?? '', f.id].some(value => normalize(value).includes(query));
    return getFighterMetadata(f.id)?.work === work;
  }) : [];
  const results = group.filter(f => !style || f.style === style);

  return (
    <>
      <button type="button" className="fighter-name-select" aria-haspopup="dialog"
        aria-label={`选择选手 ${side}，当前${FIGHTER_MAP[id].name}`}
        onClick={() => {
          setWork(getFighterMetadata(id)?.work);
          setStyle('');
          setSearch('');
          setOpen(true);
          dialog.current?.showModal();
        }}>
        {FIGHTER_MAP[id].name} <ChevronDown size={16} />
      </button>
      <dialog ref={dialog} className="fighter-menu" aria-label={`选择选手 ${side}`}
        onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
        <div className="fighter-menu-body">
          <div className="fighter-menu-bar">
            <strong>选择选手 {side}</strong>
            <button type="button" className="btn-ghost" aria-label="关闭" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
          <input type="search" aria-label="跨作品搜索" placeholder="搜索全部作品中的姓名、称号或 ID"
            value={search} onChange={e => { setSearch(e.target.value); setStyle(''); }} />
          <div className="fighter-menu-works">
            {works.map(w => (
              <button type="button" key={w.id} aria-pressed={!query && w.id === work}
                onClick={() => { setWork(w.id); setSearch(''); setStyle(''); }}>
                {w.label}
              </button>
            ))}
          </div>
          <div className="fighter-menu-styles">
            {['', ...new Set(group.map(f => f.style))].map(key => (
              <button type="button" className="btn-pill" key={key} aria-pressed={style === key}
                onClick={() => setStyle(key)}>{key ? STYLE_LABELS[key] : '全部'}</button>
            ))}
          </div>
          <div className="fighter-menu-list" key={`${work}-${style}-${query}`}>
            {results.map(f => (
              <button type="button" key={f.id} aria-pressed={f.id === id} onClick={() => {
                dialog.current?.close();
                if (id !== f.id) onSelect(f.id);
              }}>
                <FighterAvatar id={f.id} />
                <span>{f.name}<small>{STYLE_LABELS[f.style]}</small></span>
                {id === f.id && <Check size={16} />}
              </button>
            ))}
            {open && !results.length && <p role="status">未找到匹配的选手</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}
