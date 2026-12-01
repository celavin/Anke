import { execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(__dirname, '..');

const NON_KAT32_IDS = new Set([
  'kanoh_martial',
  'kanoh_wu',
  'niko',
  'yumigahama',
  'koga',
  'ryuki',
  'jurota',
  'rolon',
  'fei',
  'shen',
  'gojo',
  'sukuna',
]);

const OMEGA_IDS = new Set(['koga', 'ryuki', 'jurota', 'rolon', 'fei', 'shen']);
const EXTRA_IDS = new Set(['kanoh_martial', 'kanoh_wu', 'niko', 'yumigahama', 'gojo', 'sukuna']);

function printHelp() {
  console.log(`用法（在 app/ 目录下执行）：
  node scripts/flavor-cli.mjs [选项]

选项：
  --pool <kat32|omega|extra|all>   按角色池批量输出（默认：kat32 原著32强）
  --fighters <名单>                指定角色，逗号分隔，支持 ID、中文名或模糊匹配
                                   示例：--fighters 黑木,初见,加纳 或 --fighters kuroki,hatsumi
  --include-empty                  同时列出暂无风味文本的特性/技能（指定 --fighters 时默认开启）
  -h, --help                       显示此帮助`);
}

function parseArgs(argv) {
  const opts = {
    pool: 'kat32',
    fighters: null,
    includeEmpty: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--pool') {
      opts.pool = (argv[++i] ?? 'kat32').toLowerCase();
    } else if (arg.startsWith('--pool=')) {
      opts.pool = arg.slice('--pool='.length).toLowerCase();
    } else if (arg === '--fighters') {
      opts.fighters = argv[++i] ?? '';
    } else if (arg.startsWith('--fighters=')) {
      opts.fighters = arg.slice('--fighters='.length);
    } else if (arg === '--include-empty') {
      opts.includeEmpty = true;
    }
  }
  return opts;
}

function normalizeName(str) {
  return String(str ?? '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function resolveFighters(allFighters, opts) {
  if (opts.fighters !== null) {
    const queries = opts.fighters
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const picked = [];
    const seen = new Set();
    const unmatched = [];

    for (const q of queries) {
      const nq = normalizeName(q);
      const exact = allFighters.find(
        (f) =>
          f.id.toLowerCase() === nq ||
          normalizeName(f.name) === nq ||
          normalizeName(f.title) === nq,
      );
      const matches = exact
        ? [exact]
        : allFighters.filter(
            (f) =>
              f.id.toLowerCase().includes(nq) ||
              normalizeName(f.name).includes(nq) ||
              normalizeName(f.title).includes(nq),
          );
      if (matches.length === 0) {
        unmatched.push(q);
      } else {
        for (const m of matches) {
          if (!seen.has(m.id)) {
            seen.add(m.id);
            picked.push(m);
          }
        }
      }
    }
    if (unmatched.length > 0) {
      console.error(`未匹配到角色：${unmatched.join('、')}`);
    }
    return picked;
  }

  switch (opts.pool) {
    case 'kat32':
      return allFighters.filter((f) => !NON_KAT32_IDS.has(f.id));
    case 'omega':
      return allFighters.filter((f) => OMEGA_IDS.has(f.id));
    case 'extra':
      return allFighters.filter((f) => EXTRA_IDS.has(f.id));
    case 'all':
      return allFighters;
    default:
      console.error(`未知角色池：${opts.pool}（可选：kat32 / omega / extra / all）`);
      process.exit(1);
  }
}

function formatFighterFlavors(fighter, includeEmpty) {
  const lines = [];
  const titlePart = fighter.title ? `「${fighter.title}」` : '';
  lines.push(`=== ${fighter.name}${titlePart} (${fighter.id}) ===`);

  for (const p of fighter.passives ?? []) {
    const fl = p.flavor?.trim();
    if (fl) {
      lines.push(`[特性] 【${p.name}】${fl}`);
    } else if (includeEmpty) {
      lines.push(`[特性] 【${p.name}】（无）`);
    }
  }

  for (const s of fighter.skills ?? []) {
    const fl = s.flavor?.trim();
    const tag = s.passiveOnly ? '被动技' : '技能';
    if (fl) {
      lines.push(`[${tag}] 【${s.name}】${fl}`);
    } else if (includeEmpty) {
      lines.push(`[${tag}] 【${s.name}】（无）`);
    }
  }

  return lines.join('\n');
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  printHelp();
  process.exit(0);
}

const pid = process.pid;
const tmpEntry = resolve(appDir, `.flavor-cli-entry.${pid}.tmp.ts`);
const tmpBundle = resolve(appDir, `.flavor-cli-bundle.${pid}.tmp.mjs`);

try {
  writeFileSync(tmpEntry, `export { STARTER_FIGHTERS } from './src/fighters/index';\n`, 'utf8');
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
  const fighters = resolveFighters(mod.STARTER_FIGHTERS, opts);
  const includeEmpty = opts.includeEmpty || opts.fighters !== null;

  if (fighters.length === 0) {
    process.exit(1);
  }

  const output = fighters.map((f) => formatFighterFlavors(f, includeEmpty)).join('\n\n');
  console.log(output);
} finally {
  try {
    unlinkSync(tmpEntry);
  } catch {}
  try {
    unlinkSync(tmpBundle);
  } catch {}
}
