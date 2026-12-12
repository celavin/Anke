import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { executeCardSync, parseSyncArgs } from './sync-cards-lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(__dirname, '..');
const defaultRawDir = resolve(appDir, '..', '角色卡');

const parsed = parseSyncArgs(process.argv.slice(2));
if (parsed.errors.length > 0) {
  for (const err of parsed.errors) {
    console.error(`[sync-cards] 参数错误: ${err}`);
  }
  process.exit(1);
}

const outDir = parsed.outDir ? resolve(process.cwd(), parsed.outDir) : defaultRawDir;
const cacheRoot = resolve(appDir, 'node_modules', '.cache');
mkdirSync(cacheRoot, { recursive: true });
const runTmpDir = mkdtempSync(join(cacheRoot, 'agy-sync-cards-'));
const tmpEntry = join(runTmpDir, 'entry.ts');
const tmpBundle = join(runTmpDir, 'bundle.mjs');

const toImportPath = (absPath) => absPath.replace(/\\/g, '/');

try {
  const fightersIndexPath = toImportPath(resolve(appDir, 'src', 'fighters', 'index.ts'));
  const cardExportPath = toImportPath(resolve(appDir, 'src', 'engine', 'cardExport.ts'));

  writeFileSync(
    tmpEntry,
    [
      `export { FIGHTER_MAP, getManagedCardEntries } from '${fightersIndexPath}';`,
      `export { formatFighterCardText } from '${cardExportPath}';`,
      '',
    ].join('\n'),
    'utf8',
  );

  const esbuildBin = resolve(
    appDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild',
  );
  execFileSync(
    esbuildBin,
    [tmpEntry, '--bundle', '--platform=node', '--format=esm', `--outfile=${tmpBundle}`],
    {
      cwd: appDir,
      stdio: 'pipe',
      shell: process.platform === 'win32',
    },
  );

  const mod = await import(pathToFileURL(tmpBundle).href);
  const managedEntries = mod.getManagedCardEntries();

  const result = executeCardSync({
    fighterIds: parsed.fighterIds,
    check: parsed.check,
    outDir,
    managedEntries,
    fighterMap: mod.FIGHTER_MAP,
    formatFighterCardText: mod.formatFighterCardText,
  });

  if (result.validationErrors.length > 0) {
    for (const err of result.validationErrors) {
      console.error(`[sync-cards] 校验失败: ${err}`);
    }
    process.exit(result.exitCode);
  }

  if (parsed.check) {
    for (const item of result.missing) {
      console.error(`[sync-cards] 缺失: ${item.filename} (${item.id})`);
    }
    for (const item of result.diffs) {
      console.error(
        `[sync-cards] 差异: ${item.filename} (${item.id}) 第 ${item.diff.line} 行\n  期望: ${item.diff.expected}\n  实际: ${item.diff.actual}`,
      );
    }
    if (result.ok) {
      console.log(`[sync-cards] 检查通过：${result.skipped.length} 份托管人物卡全部一致`);
    } else {
      console.error(
        `[sync-cards] 检查失败：缺失 ${result.missing.length} 份，差异 ${result.diffs.length} 份，一致 ${result.skipped.length} 份`,
      );
    }
    process.exit(result.exitCode);
  }

  for (const item of result.written) {
    console.log(`已同步: ${item.filename} (${item.id})`);
  }
  console.log(
    `[sync-cards] 完成：写入 ${result.written.length} 份，跳过未变更 ${result.skipped.length} 份`,
  );
  process.exit(result.exitCode);
} finally {
  try {
    rmSync(runTmpDir, { recursive: true, force: true });
  } catch {
    // ignore temp cleanup errors
  }
}
