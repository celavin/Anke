// @ts-nocheck
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  executeCardSync,
  findFirstDiff,
  normalizeNewlines,
  parseSyncArgs,
} from '../../scripts/sync-cards-lib.mjs';
import { formatFighterCardText } from '../engine/cardExport';
import { FIGHTER_MAP, getManagedCardEntries } from '../fighters';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dirname, '..', '..');
const CACHE_ROOT = resolve(APP_DIR, 'node_modules', '.cache');
const SCRIPT_PATH = resolve(APP_DIR, 'scripts', 'sync-cards.mjs');

const createdDirs = [];

function makeIsolatedDir(prefix = 'vitest-sync-cards-') {
  mkdirSync(CACHE_ROOT, { recursive: true });
  const dir = mkdtempSync(join(CACHE_ROOT, prefix));
  createdDirs.push(dir);
  return dir;
}

function runSyncCli(args) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [SCRIPT_PATH, ...args], {
      cwd: APP_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('close', (code) => {
      resolvePromise({ code: code ?? 1, stdout, stderr });
    });
  });
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('E3 sync-cards multi-agent workflow', () => {
  it('卡文逐条换行，导出时保留原有分行且不带代码注释', () => {
    for (const fighter of Object.values(FIGHTER_MAP)) {
      const card = formatFighterCardText(fighter);
      for (const entry of [...fighter.passives, ...fighter.skills]) {
        const label = `${fighter.name}【${entry.name}】`;
        expect(card, label).toContain(entry.description);
        expect(entry.description, label).not.toMatch(/^\s*\/\/|\/\*|^\s*$/m);
      }
    }
    const kuroki = formatFighterCardText(FIGHTER_MAP.kuroki);
    expect(kuroki).toContain('即将受到特大伤害时发动【三战】。\n');
    expect(kuroki).toContain('若自身能行动，发动【拆招】。\n');
    expect(kuroki).toContain('对手陷入眩晕时发动【正拳六连击】');
    expect(kuroki).toContain('受到打击或投技技能伤害后发动【维持】。\n');
    expect(kuroki).not.toContain('runSkillPhase');
  });

  it('角色规则不得用模糊占位语代替触发条件', () => {
    for (const fighter of Object.values(FIGHTER_MAP)) {
      for (const entry of [...fighter.passives, ...fighter.skills]) {
        expect(entry.description, `${fighter.name}【${entry.name}】`).not.toMatch(/(?:特定|一定)条件/);
      }
    }
  });

  it('parses CLI flags cleanly and rejects unknown or empty flags', () => {
    expect(parseSyncArgs([])).toEqual({ check: false, outDir: null, fighterIds: null, errors: [] });
    expect(parseSyncArgs(['--fighters', 'fei,shen', '--check'])).toEqual({
      check: true,
      outDir: null,
      fighterIds: ['fei', 'shen'],
      errors: [],
    });
    expect(parseSyncArgs(['--fighters=fei, shen'])).toEqual({
      check: false,
      outDir: null,
      fighterIds: ['fei', 'shen'],
      errors: [],
    });
    expect(parseSyncArgs(['--unknown']).errors.length).toBeGreaterThan(0);
    expect(parseSyncArgs(['--fighters']).errors.length).toBeGreaterThan(0);
  });

  it('validates all targets before writing and rejects unknown, unmanaged, duplicate, or path-traversal targets', () => {
    const outDir = makeIsolatedDir();
    const managed = getManagedCardEntries();

    const resUnknown = executeCardSync({
      fighterIds: ['fei', 'unknown_xyz'],
      check: false,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resUnknown.ok).toBe(false);
    expect(resUnknown.exitCode).toBe(1);
    expect(resUnknown.validationErrors.some((e) => e.includes('unknown_xyz'))).toBe(true);
    expect(readdirSync(outDir)).toEqual([]);

    for (const fighterIds of [null, ['fei', 'ohma']]) {
      const resUnmanaged = executeCardSync({
        fighterIds,
        check: false,
        outDir,
        managedEntries: managed.filter(e => e.id !== 'ohma'),
        fighterMap: FIGHTER_MAP,
        formatFighterCardText,
      });
      expect(resUnmanaged.ok).toBe(false);
      expect(resUnmanaged.validationErrors.some((e) => e.includes('ohma'))).toBe(true);
      expect(readdirSync(outDir)).toEqual([]);
    }

    const resUnsafe = executeCardSync({
      fighterIds: null,
      check: false,
      outDir,
      managedEntries: [
        { id: 'fei', filename: '../escape.txt' },
        { id: 'shen', filename: 'dup.txt' },
        { id: 'gojo', filename: 'DUP.txt' },
      ],
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resUnsafe.ok).toBe(false);
    expect(resUnsafe.validationErrors.some((e) => e.includes('越界或非法'))).toBe(true);
    expect(resUnsafe.validationErrors.some((e) => e.includes('重复'))).toBe(true);
    expect(readdirSync(outDir)).toEqual([]);
  });

  it('syncs filtered and full targets, preserves mtime on unchanged files, and normalizes CRLF/LF', () => {
    const outDir = makeIsolatedDir();
    const managed = getManagedCardEntries();

    const resFiltered = executeCardSync({
      fighterIds: ['fei', 'shen'],
      check: false,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resFiltered.ok).toBe(true);
    expect(resFiltered.written).toHaveLength(2);
    expect(readdirSync(outDir).sort()).toEqual(['申武龙.txt', '飞王芳.txt'].sort());

    const feiPath = join(outDir, '飞王芳.txt');
    const shenPath = join(outDir, '申武龙.txt');
    const pastDate = new Date('2024-01-01T00:00:00.000Z');
    utimesSync(feiPath, pastDate, pastDate);
    const feiMtimeBefore = statSync(feiPath).mtimeMs;

    const shenCrlf = normalizeNewlines(readFileSync(shenPath, 'utf8')).replace(/\n/g, '\r\n');
    writeFileSync(shenPath, shenCrlf, 'utf8');
    utimesSync(shenPath, pastDate, pastDate);
    const shenBytesBefore = readFileSync(shenPath);

    const resCheckOk = executeCardSync({
      fighterIds: ['fei', 'shen'],
      check: true,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resCheckOk.ok).toBe(true);
    expect(resCheckOk.exitCode).toBe(0);
    expect(resCheckOk.skipped).toHaveLength(2);
    expect(readFileSync(shenPath)).toEqual(shenBytesBefore);

    const resRerun = executeCardSync({
      fighterIds: ['fei', 'shen'],
      check: false,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resRerun.written).toHaveLength(0);
    expect(resRerun.skipped).toHaveLength(2);
    expect(statSync(feiPath).mtimeMs).toBe(feiMtimeBefore);

    const resFull = executeCardSync({
      fighterIds: null,
      check: false,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resFull.ok).toBe(true);
    expect(resFull.written).toHaveLength(managed.length - 2);
    expect(resFull.skipped).toHaveLength(2);
    expect(readdirSync(outDir)).toHaveLength(managed.length);
  });

  it('reports missing files and first diff line in check mode without altering disk bytes', () => {
    const outDir = makeIsolatedDir();
    const managed = getManagedCardEntries();

    const resMissing = executeCardSync({
      fighterIds: ['fei', 'shen'],
      check: true,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resMissing.ok).toBe(false);
    expect(resMissing.exitCode).toBe(1);
    expect(resMissing.missing).toHaveLength(2);
    expect(readdirSync(outDir)).toEqual([]);

    executeCardSync({
      fighterIds: ['fei'],
      check: false,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    const feiPath = join(outDir, '飞王芳.txt');
    const origLines = normalizeNewlines(readFileSync(feiPath, 'utf8')).split('\n');
    origLines[1] = '被篡改的第二行';
    const corrupted = origLines.join('\n');
    writeFileSync(feiPath, corrupted, 'utf8');
    const corruptedBytes = readFileSync(feiPath);

    const resDiff = executeCardSync({
      fighterIds: ['fei'],
      check: true,
      outDir,
      managedEntries: managed,
      fighterMap: FIGHTER_MAP,
      formatFighterCardText,
    });
    expect(resDiff.ok).toBe(false);
    expect(resDiff.exitCode).toBe(1);
    expect(resDiff.diffs).toHaveLength(1);
    expect(resDiff.diffs[0].filename).toBe('飞王芳.txt');
    expect(resDiff.diffs[0].diff.line).toBe(2);
    expect(readFileSync(feiPath)).toEqual(corruptedBytes);
    expect(findFirstDiff('a\nb', 'a\r\nb')).toBeNull();
  });

  it('supports concurrent CLI runs writing the same target safely with clean temp cleanup', async () => {
    const outDir = makeIsolatedDir();
    const [r1, r2] = await Promise.all([
      runSyncCli(['--fighters', 'fei,shen', '--out-dir', outDir]),
      runSyncCli(['--fighters', 'fei,shen', '--out-dir', outDir]),
    ]);

    expect(r1.code).toBe(0);
    expect(r2.code).toBe(0);

    const files = readdirSync(outDir);
    expect(files.sort()).toEqual(['申武龙.txt', '飞王芳.txt'].sort());
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);

    const rCheck = await runSyncCli(['--fighters', 'fei,shen', '--check', '--out-dir', outDir]);
    expect(rCheck.code).toBe(0);
    expect(existsSync(join(outDir, '飞王芳.txt'))).toBe(true);
    expect(normalizeNewlines(readFileSync(join(outDir, '飞王芳.txt'), 'utf8'))).toBe(
      normalizeNewlines(formatFighterCardText(FIGHTER_MAP.fei)),
    );
  }, 15000);
});
