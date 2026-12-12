import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

export function normalizeNewlines(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function findFirstDiff(expectedText, actualText) {
  const expLines = normalizeNewlines(expectedText).split('\n');
  const actLines = normalizeNewlines(actualText).split('\n');
  const maxLen = Math.max(expLines.length, actLines.length);
  for (let i = 0; i < maxLen; i++) {
    const e = expLines[i];
    const a = actLines[i];
    if (e !== a) {
      return {
        line: i + 1,
        expected: e === undefined ? '<EOF>' : e,
        actual: a === undefined ? '<EOF>' : a,
      };
    }
  }
  return null;
}

export function parseSyncArgs(argv) {
  let check = false;
  let outDir = null;
  let hasFightersFlag = false;
  const fighterIds = [];
  const errors = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--fighters') {
      hasFightersFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        errors.push('参数 --fighters 缺少角色 ID 列表（示例：--fighters fei,shen）');
      } else {
        i++;
        for (const token of next.split(',')) {
          const trimmed = token.trim();
          if (trimmed) fighterIds.push(trimmed);
        }
      }
    } else if (arg.startsWith('--fighters=')) {
      hasFightersFlag = true;
      const val = arg.slice('--fighters='.length);
      for (const token of val.split(',')) {
        const trimmed = token.trim();
        if (trimmed) fighterIds.push(trimmed);
      }
    } else if (arg === '--out-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        errors.push('参数 --out-dir 缺少目录路径');
      } else {
        i++;
        outDir = next;
      }
    } else if (arg.startsWith('--out-dir=')) {
      outDir = arg.slice('--out-dir='.length);
    } else if (arg === '--') {
      continue;
    } else {
      errors.push(`未知参数: ${arg}`);
    }
  }

  if (hasFightersFlag && fighterIds.length === 0 && errors.length === 0) {
    errors.push('参数 --fighters 未提供有效角色 ID');
  }

  return {
    check,
    outDir,
    fighterIds: hasFightersFlag ? fighterIds : null,
    errors,
  };
}

function isSafeFilename(outDir, filename) {
  if (!filename || typeof filename !== 'string') return false;
  if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) return false;
  const resolvedOut = resolve(outDir);
  const resolvedTarget = resolve(outDir, filename);
  return dirname(resolvedTarget) === resolvedOut;
}

export function validateSyncTargets({
  fighterIds,
  managedEntries,
  fighterMap,
  outDir,
}) {
  const errors = [];
  const managedById = new Map();
  for (const entry of managedEntries) {
    if (managedById.has(entry.id)) {
      errors.push(`托管名单存在重复角色 ID: ${entry.id}`);
    } else {
      managedById.set(entry.id, entry);
    }
  }

  let selectedEntries = [];
  if (fighterIds === null) {
    for (const id of Object.keys(fighterMap)) {
      if (!managedById.has(id)) errors.push(`角色 ${id} 缺少托管记录`);
    }
    selectedEntries = [...managedEntries];
  } else {
    const seenRequested = new Set();
    for (const id of fighterIds) {
      if (seenRequested.has(id)) continue;
      seenRequested.add(id);
      if (!fighterMap[id]) {
        errors.push(`未知角色 ID: ${id}`);
        continue;
      }
      const entry = managedById.get(id);
      if (!entry) {
        errors.push(`角色 ${id}（${fighterMap[id].name}）缺少托管记录`);
        continue;
      }
      selectedEntries.push(entry);
    }
  }

  const seenFilenames = new Map();
  const validated = [];
  for (const entry of selectedEntries) {
    if (!fighterMap[entry.id]) {
      errors.push(`托管目标未在 FIGHTER_MAP 中注册: ${entry.id}`);
      continue;
    }
    if (!isSafeFilename(outDir, entry.filename)) {
      errors.push(`目标文件名越界或非法: ${entry.filename} (${entry.id})`);
      continue;
    }
    const lower = entry.filename.toLowerCase();
    if (seenFilenames.has(lower)) {
      errors.push(`目标文件名重复: ${entry.filename}（${seenFilenames.get(lower)} 与 ${entry.id}）`);
      continue;
    }
    seenFilenames.set(lower, entry.id);
    validated.push({
      id: entry.id,
      filename: entry.filename,
      outPath: resolve(outDir, entry.filename),
      def: fighterMap[entry.id],
    });
  }

  return { targets: validated, errors };
}

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const view = new Int32Array(buf);
  Atomics.wait(view, 0, 0, ms);
}

function writeFileAtomic(targetPath, content) {
  const dir = dirname(targetPath);
  mkdirSync(dir, { recursive: true });
  const uniqueSuffix = `${process.pid}-${Date.now()}-${randomBytes(4).toString('hex')}`;
  const tmpPath = `${targetPath}.${uniqueSuffix}.tmp`;

  try {
    writeFileSync(tmpPath, content, 'utf8');
    let lastErr = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        renameSync(tmpPath, targetPath);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const code = err && typeof err === 'object' ? err.code : '';
        if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
          sleepSync(15 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
    if (lastErr) {
      throw lastErr;
    }
  } finally {
    if (existsSync(tmpPath)) {
      try {
        unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error if already moved
      }
    }
  }
}

export function executeCardSync({
  fighterIds,
  check,
  outDir,
  managedEntries,
  fighterMap,
  formatFighterCardText,
}) {
  const { targets, errors } = validateSyncTargets({
    fighterIds,
    managedEntries,
    fighterMap,
    outDir,
  });

  if (errors.length > 0) {
    return {
      ok: false,
      exitCode: 1,
      validationErrors: errors,
      written: [],
      skipped: [],
      missing: [],
      diffs: [],
    };
  }

  const written = [];
  const skipped = [];
  const missing = [];
  const diffs = [];

  for (const target of targets) {
    const generated = formatFighterCardText(target.def);
    const normalizedGenerated = normalizeNewlines(generated);
    const exists = existsSync(target.outPath);

    if (!exists) {
      if (check) {
        missing.push({ id: target.id, filename: target.filename });
      } else {
        writeFileAtomic(target.outPath, normalizedGenerated);
        written.push({ id: target.id, filename: target.filename });
      }
      continue;
    }

    const existingRaw = readFileSync(target.outPath, 'utf8');
    const diff = findFirstDiff(normalizedGenerated, existingRaw);
    if (!diff) {
      skipped.push({ id: target.id, filename: target.filename });
      continue;
    }

    if (check) {
      diffs.push({ id: target.id, filename: target.filename, diff });
    } else {
      const usesCrlf = existingRaw.includes('\r\n');
      const outputContent = usesCrlf
        ? normalizedGenerated.replace(/\n/g, '\r\n')
        : normalizedGenerated;
      writeFileAtomic(target.outPath, outputContent);
      written.push({ id: target.id, filename: target.filename });
    }
  }

  const hasCheckFailure = check && (missing.length > 0 || diffs.length > 0);
  return {
    ok: !hasCheckFailure,
    exitCode: hasCheckFailure ? 1 : 0,
    validationErrors: [],
    written,
    skipped,
    missing,
    diffs,
  };
}
