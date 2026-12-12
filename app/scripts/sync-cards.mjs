import { execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(__dirname, '..');
const rawDir = resolve(appDir, '..', '角色卡');

// 仅同步由代码作为唯一真相源维护的自创/续作角色卡，不覆盖原帖摘录的旧卡
const MANAGED_CARDS = [
  { id: 'raian_kure', filename: '吴雷庵【吴一族传承】.txt' },
  { id: 'koga', filename: '成岛光我.txt' },
  { id: 'ryuki', filename: '卧王龙鬼.txt' },
  { id: 'jurota', filename: '岚山十郎太.txt' },
  { id: 'rolon', filename: '罗伦多纳尔.txt' },
  { id: 'fei', filename: '飞王芳.txt' },
  { id: 'shen', filename: '申武龙.txt' },
  { id: 'gojo', filename: '五条悟.txt' },
  { id: 'sukuna', filename: '两面宿傩.txt' },
  { id: 'ryu', filename: '隆.txt' },
  { id: 'mai', filename: '不知火舞.txt' },
  { id: 'ken', filename: '肯.txt' },
  { id: 'chunli', filename: '春丽.txt' },
  { id: 'bison', filename: '维加.txt' },
  { id: 'retsu', filename: '烈海王.txt' },
  { id: 'musashi', filename: '宫本武藏.txt' },
];

const tmpEntry = resolve(appDir, '.sync-cards-entry.tmp.ts');
const tmpBundle = resolve(appDir, '.sync-cards-bundle.tmp.mjs');

try {
  writeFileSync(
    tmpEntry,
    `export { FIGHTER_MAP } from './src/fighters/index';\nexport { formatFighterCardText } from './src/engine/cardExport';\n`,
    'utf8',
  );
  const esbuildBin = resolve(appDir, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
  execFileSync(esbuildBin, [tmpEntry, '--bundle', '--platform=node', '--format=esm', `--outfile=${tmpBundle}`], {
    cwd: appDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  const mod = await import(pathToFileURL(tmpBundle).href);
  for (const { id, filename } of MANAGED_CARDS) {
    const def = mod.FIGHTER_MAP[id];
    if (!def) {
      console.warn(`跳过未知角色 id: ${id}`);
      continue;
    }
    const text = mod.formatFighterCardText(def);
    const outPath = resolve(rawDir, filename);
    writeFileSync(outPath, text, 'utf8');
    console.log(`已同步: ${filename} (${id})`);
  }
} finally {
  try { unlinkSync(tmpEntry); } catch {}
  try { unlinkSync(tmpBundle); } catch {}
}
