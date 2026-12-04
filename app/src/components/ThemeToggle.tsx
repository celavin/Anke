import { useCallback, useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemePreference = 'dark' | 'light' | 'system';

const STORAGE_KEY = 'agy-anke-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStored(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    /* localStorage 不可用时退回默认 */
  }
  return 'dark';
}

function resolve(pref: ThemePreference): 'dark' | 'light' {
  if (pref !== 'system') return pref;
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function apply(pref: ThemePreference): void {
  document.documentElement.setAttribute('data-theme', resolve(pref));
  document.documentElement.setAttribute('data-theme-pref', pref);
}

/** 主题偏好（深 / 浅 / 跟随系统），写入 <html data-theme> */
export function useTheme(): {
  preference: ThemePreference;
  resolved: 'dark' | 'light';
  setPreference: (next: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readStored());
  const [resolved, setResolved] = useState<'dark' | 'light'>(() => resolve(readStored()));

  useEffect(() => {
    apply(preference);
    setResolved(resolve(preference));
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      /* 忽略写入失败 */
    }
  }, [preference]);

  // 跟随系统时监听系统主题变化
  useEffect(() => {
    if (preference !== 'system') return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => {
      apply('system');
      setResolved(resolve('system'));
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => setPreferenceState(next), []);

  return { preference, resolved, setPreference };
}

const OPTIONS: Array<{ value: ThemePreference; label: string; Icon: typeof Sun }> = [
  { value: 'dark', label: '深色', Icon: Moon },
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'system', label: '跟随系统', Icon: Monitor },
];

export function ThemeToggle() {
  const { preference, setPreference } = useTheme();

  return (
    <div className="theme-switch" role="group" aria-label="主题">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className={`theme-switch-btn ${preference === value ? 'active' : ''}`}
          onClick={() => setPreference(value)}
          aria-pressed={preference === value}
          title={label}
        >
          <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
