import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(__dirname, '..');
const repoRoot = resolve(appDir, '..');
const cacheDir = resolve(appDir, 'node_modules', '.cache');
const bundlePath = resolve(cacheDir, 'balance-cli.bundle.mjs');

function getLatestMtime(dir) {
  let latest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = getLatestMtime(full);
      if (sub > latest) latest = sub;
    } else if (entry.name.endsWith('.ts')) {
      const mt = statSync(full).mtimeMs;
      if (mt > latest) latest = mt;
    }
  }
  return latest;
}

function ensureBundle(forceRebuild) {
  if (!existsSync(cacheDir)) {
    mkdirSync(cacheDir, { recursive: true });
  }
  const srcLatest = Math.max(
    getLatestMtime(resolve(appDir, 'src', 'engine')),
    getLatestMtime(resolve(appDir, 'src', 'fighters')),
  );
  const needBuild =
    forceRebuild || !existsSync(bundlePath) || statSync(bundlePath).mtimeMs < srcLatest;
  if (!needBuild) return;

  const tmpEntry = resolve(cacheDir, `balance-cli.entry.${process.pid}.tmp.ts`);
  try {
    writeFileSync(
      tmpEntry,
      [
        `export { FIGHTER_MAP, STARTER_FIGHTERS } from '../../src/fighters/index';`,
        `export {`,
        `  runSingleFighterBalanceExperiment,`,
        `  compareBalanceResults,`,
        `  formatComparisonReport,`,
        `  BALANCE_SCHEMA_VERSION,`,
        `} from '../../src/engine/balanceLab';`,
        `export { formatPctOrDash, formatWilsonRange } from '../../src/engine/balanceStats';`,
        `export { replayAndVerifyAnomaly, ANOMALY_CATEGORY_LABELS } from '../../src/engine/matchAnomalies';`,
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
      [tmpEntry, '--bundle', '--platform=node', '--format=esm', `--outfile=${bundlePath}`],
      {
        cwd: appDir,
        stdio: 'pipe',
        shell: process.platform === 'win32',
      },
    );
  } finally {
    try {
      unlinkSync(tmpEntry);
    } catch {}
  }
}

function getGitMetadata() {
  let codeVersion = 'unknown';
  let gitDirty = null;
  try {
    codeVersion = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {}
  try {
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    gitDirty = status.length > 0;
  } catch {}
  return { codeVersion, gitDirty };
}

function getAppVersion() {
  try {
    const pkg = JSON.parse(readFileSync(resolve(appDir, 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

function parseCliArgs(argv) {
  const opts = {};
  const compareFiles = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--compare') {
      const a = argv[i + 1];
      const b = argv[i + 2];
      if (!a || a.startsWith('--') || !b || b.startsWith('--')) {
        throw new Error('--compare 需要提供两个结果文件路径：<baseline.json> <candidate.json>');
      }
      compareFiles.push(a, b);
      i += 2;
      continue;
    }
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        opts[key] = next;
        i += 1;
      } else {
        opts[key] = true;
      }
    } else {
      throw new Error(`无法识别的位置参数：${arg}`);
    }
  }
  return { opts, compareFiles };
}

function printUsage() {
  console.log(
    [
      '用法：',
      '  1) 运行单人平衡性实验：',
      '     npm.cmd run balance -- --fighter <id> [--pool kat32|kengan|all | --opponents id1,id2] --matches <N> --seed <seed> [--out <file.json>] [选项]',
      '     选项：',
      '       --max-turns <N>     回合上限（默认 60）',
      '       --summaries         记录逐局摘要（用于双版本逐局胜负翻转分析）',
      '       --name <label>      实验名称标注',
      '       --seed-number       将 --seed 解析为数字类型保留',
      '       --rebuild           强制重新打包脚本缓存',
      '',
      '  2) 对比两份实验结果（纯读文件）：',
      '     npm.cmd run balance -- --compare <baseline.json> <candidate.json> [--common-only] [--json]',
      '',
      '  3) 验证并回放结果文件中的典型异常样本（A4）：',
      '     npm.cmd run balance -- --replay <result.json> [--category fastest_win|longest_match|lowest_hp_win|core_skill_unused_loss|rare_skill_trigger|fatal_self_damage_loss|biggest_comeback] [--index 0]',
    ].join('\n'),
  );
}

function validateOutPath(outRaw) {
  if (typeof outRaw !== 'string' || outRaw.trim().length === 0) {
    throw new Error('输出路径（--out）不能为空');
  }
  const abs = resolve(process.cwd(), outRaw.trim());
  if (existsSync(abs) && statSync(abs).isDirectory()) {
    throw new Error(`输出路径指向已存在的目录：${abs}`);
  }
  const parent = dirname(abs);
  if (!existsSync(parent)) {
    mkdirSync(parent, { recursive: true });
  }
  return abs;
}

async function main() {
  const { opts, compareFiles } = parseCliArgs(process.argv.slice(2));
  if (opts.help || (compareFiles.length === 0 && Object.keys(opts).length === 0)) {
    printUsage();
    process.exit(0);
  }

  ensureBundle(Boolean(opts.rebuild));
  const api = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);

  if (typeof opts.replay === 'string') {
    const resPath = resolve(process.cwd(), opts.replay);
    if (!existsSync(resPath)) {
      throw new Error(`找不到结果文件：${resPath}`);
    }
    const parsed = JSON.parse(readFileSync(resPath, 'utf8'));
    const categories = parsed?.anomalies?.categories;
    if (!categories || typeof categories !== 'object') {
      throw new Error('该结果文件不含 anomalies 回放索引');
    }
    const cat = typeof opts.category === 'string' ? opts.category : 'fastest_win';
    const list = categories[cat];
    if (!Array.isArray(list) || list.length === 0) {
      const available = Object.entries(categories)
        .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
        .map(([k, arr]) => `${k}(${arr.length})`);
      throw new Error(`类别 ${cat} 无可用样本。可用类别：${available.join(', ') || '无'}`);
    }
    const idx = opts.index !== undefined ? Number(opts.index) : 0;
    if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
      throw new Error(`--index 越界：${idx}（该类别共 ${list.length} 条）`);
    }
    const { codeVersion } = getGitMetadata();
    const verification = api.replayAndVerifyAnomaly(list[idx], api.FIGHTER_MAP, codeVersion);
    const e = verification.entry;
    const s = verification.replayedState;
    console.log(
      [
        `=== 异常样本回放验证 ===`,
        `类别: ${e.categoryLabel} (${e.category}) #${idx}`,
        `对阵: A=${e.fighterAId} vs B=${e.fighterBId} (目标 ${e.targetId} 在 ${e.targetSide} 侧) | seed=${e.seed}`,
        `指标: ${e.metricLabel} = ${e.metricValue}${e.detailNote ? ` (${e.detailNote})` : ''}`,
        `预期: 胜者=${e.expected.winner} | ${e.expected.turns}T | HP A=${e.expected.finalHpA} B=${e.expected.finalHpB}`,
        `实测: 胜者=${s.winner ?? 'draw'} | ${s.turn}T | HP A=${s.fighters.A.hp} B=${s.fighters.B.hp}`,
        `校验结果: ${verification.matched ? '完全一致' : '存在差异'}`,
        ...(verification.diffs.length > 0 ? [`差异提示:\n  - ${verification.diffs.join('\n  - ')}`] : []),
      ].join('\n'),
    );
    if (!verification.matched) {
      process.exit(3);
    }
    return;
  }

  if (compareFiles.length === 2) {
    const [basePathRaw, candPathRaw] = compareFiles;
    const basePath = resolve(process.cwd(), basePathRaw);
    const candPath = resolve(process.cwd(), candPathRaw);
    if (!existsSync(basePath)) {
      throw new Error(`找不到 baseline 文件：${basePath}`);
    }
    if (!existsSync(candPath)) {
      throw new Error(`找不到 candidate 文件：${candPath}`);
    }
    const baseJson = JSON.parse(readFileSync(basePath, 'utf8'));
    const candJson = JSON.parse(readFileSync(candPath, 'utf8'));
    const comparison = api.compareBalanceResults(baseJson, candJson, {
      commonOnly: Boolean(opts['common-only']),
    });

    if (opts.json) {
      console.log(JSON.stringify(comparison, null, 2));
    } else {
      console.log(api.formatComparisonReport(comparison));
    }
    if (!comparison.compatible) {
      process.exit(2);
    }
    return;
  }

  // Run mode
  if (typeof opts.fighter !== 'string' || !opts.fighter.trim()) {
    throw new Error('必须指定 --fighter <id>');
  }
  if (opts.matches === undefined || opts.matches === true) {
    throw new Error('必须指定 --matches <正整数>');
  }
  const matches = Number(opts.matches);
  if (!Number.isInteger(matches) || matches <= 0) {
    throw new Error(`--matches 必须为正整数，当前值：${String(opts.matches)}`);
  }

  if (opts.seed === undefined || opts.seed === true || String(opts.seed).trim() === '') {
    throw new Error('必须指定非空 --seed <seed>');
  }
  let seed = String(opts.seed);
  if (opts['seed-number']) {
    const numSeed = Number(opts.seed);
    if (!Number.isFinite(numSeed)) {
      throw new Error(`--seed-number 模式下 --seed 必须为有效数字，当前值：${String(opts.seed)}`);
    }
    seed = numSeed;
  }

  let maxTurns = 60;
  if (opts['max-turns'] !== undefined) {
    maxTurns = Number(opts['max-turns']);
    if (!Number.isInteger(maxTurns) || maxTurns <= 0) {
      throw new Error(`--max-turns 必须为正整数，当前值：${String(opts['max-turns'])}`);
    }
  }

  let opponentIds;
  if (typeof opts.opponents === 'string') {
    opponentIds = opts.opponents.split(',');
  } else if (opts.opponents === true) {
    throw new Error('--opponents 不能为空');
  }

  const outPath = opts.out !== undefined ? validateOutPath(opts.out) : null;
  const { codeVersion, gitDirty } = getGitMetadata();
  const appVersion = getAppVersion();

  const result = api.runSingleFighterBalanceExperiment(
    {
      targetId: opts.fighter,
      pool: typeof opts.pool === 'string' ? opts.pool : undefined,
      opponentIds,
      matchesPerOpponent: matches,
      seed,
      maxTurns,
      includeMatchSummaries: Boolean(opts.summaries),
      experimentName: typeof opts.name === 'string' ? opts.name : undefined,
      codeVersion,
      gitDirty,
      appVersion,
    },
    api.FIGHTER_MAP,
    api.STARTER_FIGHTERS,
  );

  if (outPath) {
    writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  }

  const summaryLine = [
    `目标: ${result.config.targetName} (${result.config.targetId})`,
    `对手池: ${result.config.poolLabel} (${result.config.opponentIds.length} 人)`,
    `场次: 每人 ${result.config.matchesPerOpponent} 局，共 ${result.config.totalBattles} 局`,
    `种子: ${String(result.config.seed)} (${result.config.seedType} / ${result.config.seedAlgorithm})`,
    `战绩: ${result.summary.total.wins}胜 ${result.summary.total.losses}负 ${result.summary.total.draws}平 | 胜率 ${api.formatPctOrDash(result.summary.winRatePct)} 95%CI ${api.formatWilsonRange(result.summary.wilson95)}`,
    `站位: A侧 ${api.formatPctOrDash(result.summary.sideA.winRatePct)} (${result.summary.sideA.total}局) | B侧 ${api.formatPctOrDash(result.summary.sideB.winRatePct)} (${result.summary.sideB.total}局)`,
    `回合: 均值 ${result.summary.turns.mean ?? '—'} | 中位数 ${result.summary.turns.median ?? '—'}`,
    `代码: ${result.meta.codeVersion}${result.meta.gitDirty ? ' (工作区有未提交改动)' : ''}`,
    ...(outPath ? [`已保存: ${outPath}`] : []),
  ];
  console.log(summaryLine.join('\n'));
}

main().catch((err) => {
  console.error(`[balance-cli] 错误: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
