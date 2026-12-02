import { readFileSync } from 'node:fs';

const DEFAULT_STRONG_FIGHTERS = new Set([
  // 原著 32 强（kat32）核心强手
  '黑木玄斋',
  '加纳咢',
  '吴雷庵',
  '十鬼蛇王马',
  '若槻武士',
  '尤里乌斯·莱因哈特',
  '加奥朗·温萨瓦多',
  '初见泉',
  '桐生刹那',
  // 进化 / 外传 / 拳愿奥米伽
  '加纳咢（武）',
  '加纳咢（无形×武）',
  '十鬼蛇二虎',
  '岚山十郎太',
  '罗伦·多纳尔',
  '飞王芳',
  '申武龙',
  // 跨作品联动
  '五条悟',
  '两面宿傩',
]);

function normalizeName(name) {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, '');
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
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
  return opts;
}

function parseNameList(raw) {
  return String(raw)
    .split(/[,，、]/)
    .map((s) => normalizeName(s))
    .filter(Boolean);
}

function formatFighterCell(name, hp, strongSet) {
  const isStrong = strongSet.has(normalizeName(name));
  const label = isStrong ? `**${name}**` : name;
  return hp !== undefined ? `${label}（${hp}）` : label;
}

function groupMatches(matches) {
  const groups = new Map();
  for (const m of matches) {
    let title;
    if (m.half === '左' || m.half === '右') {
      title = m.quarter ? `${m.half}半区 · ${m.quarter} 区` : `${m.half}半区`;
    } else {
      title = '首轮对阵';
    }
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(m);
  }
  return groups;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rawInput = opts.input
    ? readFileSync(String(opts.input), 'utf8')
    : readFileSync(0, 'utf8');

  const trimmed = rawInput.trim();
  if (!trimmed) {
    console.error('未接收到 draw JSON 输入（请通过管道传入 tourney-cli.mjs draw 的输出，或使用 --input <文件路径>）');
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(trimmed);
  } catch (err) {
    console.error(`解析 draw JSON 失败：${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const matches = Array.isArray(data.r1) ? data.r1 : [];
  if (matches.length === 0) {
    console.error('输入 JSON 中缺少有效的 r1 对阵列表');
    process.exit(1);
  }

  let strongSet;
  if (opts.bold) {
    strongSet = new Set(parseNameList(opts.bold));
  } else {
    strongSet = new Set(DEFAULT_STRONG_FIGHTERS);
    if (opts['extra-bold']) {
      for (const n of parseNameList(opts['extra-bold'])) strongSet.add(n);
    }
  }

  const hasHp = matches.some((m) => typeof m.startHp === 'string' && m.startHp.includes(':'));
  const lines = [];

  if (!opts['no-meta']) {
    const presetLabel = data.preset === 'kengan' ? '拳愿正统动态池 (kengan)' : '原著 32 强 (kat32)';
    const dmgLabel = data.battleDamage ? '开启' : '关闭';
    const sizeLabel = data.size ? `${data.size}人` : `${matches.length * 2}人`;
    lines.push(`> 赛制：${presetLabel}（${sizeLabel}）｜战损：${dmgLabel}｜种子：\`${data.seed ?? '-'}\``);
    lines.push('');
  }

  const groups = groupMatches(matches);
  const redCol = hasHp ? '红方（HP）' : '红方';
  const blueCol = hasHp ? '蓝方（HP）' : '蓝方';

  let first = true;
  for (const [title, list] of groups.entries()) {
    if (!first) lines.push('');
    first = false;
    lines.push(title);
    lines.push('');
    lines.push(`| 场次 | ${redCol} | vs | ${blueCol} | 次轮去向 |`);
    lines.push('| :--- | :--- | :---: | :--- | :--- |');
    for (const m of list) {
      let hpA;
      let hpB;
      if (hasHp && typeof m.startHp === 'string' && m.startHp.includes(':')) {
        [hpA, hpB] = m.startHp.split(':');
      }
      const cellA = formatFighterCell(m.a, hpA, strongSet);
      const cellB = formatFighterCell(m.b, hpB, strongSet);
      const nextCell = m.next ? `\`${m.next}\`` : '-';
      lines.push(`| \`${m.id}\` | ${cellA} | vs | ${cellB} | ${nextCell} |`);
    }
  }

  console.log(lines.join('\n'));
}

main();
