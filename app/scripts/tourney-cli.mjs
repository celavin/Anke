import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(__dirname, '..');
const cacheDir = resolve(appDir, 'node_modules', '.cache');
const bundlePath = resolve(cacheDir, 'tourney-cli.bundle.mjs');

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
  const needBuild = forceRebuild || !existsSync(bundlePath) || statSync(bundlePath).mtimeMs < srcLatest;
  if (!needBuild) return;

  const tmpEntry = resolve(cacheDir, 'tourney-cli.entry.tmp.ts');
  try {
    writeFileSync(
      tmpEntry,
      [
        `export { FIGHTER_MAP, STARTER_FIGHTERS } from '../../src/fighters/index';`,
        `export {`,
        `  listPresetFighters,`,
        `  drawTournamentStateless,`,
        `  simulateTournamentStateless,`,
        `  getTournamentMatchDetailStateless,`,
        `} from '../../src/engine/tournamentApi';`,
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
    try { unlinkSync(tmpEntry); } catch {}
  }
}

function parseArgs(argv) {
  const cmd = argv[0] || 'help';
  const opts = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        opts[key] = next;
        i++;
      } else {
        opts[key] = true;
      }
    }
  }
  return { cmd, opts };
}

function printUsage() {
  console.log(
    JSON.stringify(
      {
        usage: 'node scripts/tourney-cli.mjs <fighters|draw|simulate|status|match|export> [options]',
        presets: ['kat32 (原著32强)', 'kengan (正统动态池抽签)'],
        examples: [
          'node scripts/tourney-cli.mjs fighters --preset kengan',
          'node scripts/tourney-cli.mjs draw --preset kengan',
          'node scripts/tourney-cli.mjs simulate --preset kengan --seed s1 --up-to-round 1',
          'node scripts/tourney-cli.mjs status --preset kengan --seed s1 --up-to-round 2 --round 2',
          'node scripts/tourney-cli.mjs match --preset kengan --seed s1 --match R1-M1 --detail summary',
          'node scripts/tourney-cli.mjs match --preset kengan --seed s1 --match R1-M1 --detail full --format anke',
          'node scripts/tourney-cli.mjs export --preset kengan --seed s1 --match R1-M1 --tag 精彩逆转',
        ],
      },
      null,
      2,
    ),
  );
}

const { cmd, opts } = parseArgs(process.argv.slice(2));
if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  printUsage();
  process.exit(0);
}

try {
  ensureBundle(Boolean(opts.rebuild));
  const api = await import(pathToFileURL(bundlePath).href);
  const preset = opts.preset === 'kengan' ? 'kengan' : 'kat32';
  const size = opts.size ? Number(opts.size) : 32;
  const wantRandomSeed = opts.seed === 'random' || (cmd === 'draw' && !opts.seed);
  const seed = wantRandomSeed ? randomBytes(4).toString('hex') : String(opts.seed || 'tourney2026');
  const shuffle = opts['no-shuffle'] ? false : true;
  const battleDamage = opts['no-battle-damage'] ? false : true;
  const exclude = opts.exclude
    ? String(opts.exclude).split(/[,，]/).map((s) => s.trim()).filter(Boolean)
    : undefined;
  const include = opts.include
    ? String(opts.include).split(/[,，]/).map((s) => s.trim()).filter(Boolean)
    : undefined;

  let result;
  if (cmd === 'fighters') {
    result = api.listPresetFighters(preset, api.STARTER_FIGHTERS, api.FIGHTER_MAP, { exclude, include });
  } else if (cmd === 'draw') {
    result = api.drawTournamentStateless(
      { preset, size, seed, shuffle, battleDamage, exclude, include },
      api.STARTER_FIGHTERS,
      api.FIGHTER_MAP,
    );
  } else if (cmd === 'simulate' || cmd === 'status') {
    const upToRound = opts['up-to-round'] !== undefined ? Number(opts['up-to-round']) : undefined;
    const round = opts.round !== undefined ? Number(opts.round) : undefined;
    result = api.simulateTournamentStateless(
      { preset, size, seed, shuffle, battleDamage, exclude, include, upToRound, round },
      api.STARTER_FIGHTERS,
      api.FIGHTER_MAP,
    );
  } else if (cmd === 'match') {
    if (!opts.match) {
      throw new Error('缺少必填参数 --match（例如 --match R1-M1）');
    }
    const detail = opts.detail || 'summary';
    const format = opts.format || 'anke';
    result = api.getTournamentMatchDetailStateless(
      { preset, size, seed, shuffle, battleDamage, exclude, include, matchId: String(opts.match), detail, format },
      api.STARTER_FIGHTERS,
      api.FIGHTER_MAP,
    );
  } else if (cmd === 'export') {
    if (!opts.match) {
      throw new Error('缺少必填参数 --match（例如 --match R1-M1）');
    }
    const format = opts.format || 'anke';
    const detailRes = api.getTournamentMatchDetailStateless(
      { preset, size, seed, shuffle, battleDamage, exclude, include, matchId: String(opts.match), detail: 'full', format },
      api.STARTER_FIGHTERS,
      api.FIGHTER_MAP,
    );
    const cleanPart = (s) => String(s).replace(/[\\/:*?"<>|\s·]+/g, '');
    const ext = format === 'markdown' ? 'md' : format === 'json' ? 'json' : 'txt';
    const tagPart = opts.tag ? `_${cleanPart(opts.tag)}` : '';
    const fileName = `${cleanPart(detailRes.seed)}-${detailRes.matchId}_${cleanPart(detailRes.a)}_vs_${cleanPart(detailRes.b)}${tagPart}.${ext}`;
    const outDir = opts['out-dir'] ? resolve(String(opts['out-dir'])) : resolve(appDir, '..', '战斗记录');
    mkdirSync(outDir, { recursive: true });
    const outPath = resolve(outDir, fileName);
    const content = format === 'json' ? JSON.stringify(detailRes.report, null, 2) : String(detailRes.report);
    writeFileSync(outPath, content, 'utf8');
    result = {
      ok: true,
      matchId: detailRes.matchId,
      seed: detailRes.seed,
      roundName: detailRes.roundName,
      a: detailRes.a,
      b: detailRes.b,
      format,
      path: outPath,
      bytes: Buffer.byteLength(content, 'utf8'),
    };
  } else {
    throw new Error(`未知子命令：${cmd}`);
  }

  // When detail=full and format is text (anke/markdown), output raw text directly for readability
  if (cmd === 'match' && opts.detail === 'full' && (opts.format || 'anke') !== 'json') {
    console.log(result.report);
  } else {
    console.log(JSON.stringify(result));
  }
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
}
