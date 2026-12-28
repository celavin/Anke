import { describe, expect, it } from 'vitest';
import {
  CANONICAL_KAT_32_IDS,
  NON_CANON_POOL_EXCLUDED_IDS,
  drawTournamentStateless,
  resolvePresetPoolIds,
} from '../engine';
import {
  ALL_FIGHTER_IDS,
  FIGHTER_MAP,
  FIGHTER_METADATA_LIST,
  FIGHTER_METADATA_MAP,
  KAT32_CANONICAL_IDS,
  STARTER_FIGHTERS,
  getFighterIdsByMechanicTag,
  getFighterMetadata,
  getFighterVariants,
  getManagedCardEntries,
  getPresetPoolIds,
  validateFighterMetadata,
} from '../fighters';
import type { FighterMetadata } from '../fighters';

const LEGACY_NON_CANON_IDS = [
  'gojo',
  'sukuna',
  'ryu',
  'kyo',
  'mai',
  'chris',
  'orochi',
  'ken',
  'chunli',
  'bison',
  'retsu',
  'diego',
  'dio',
  'jotaro',
  'johnny',
  'reiji',
  'musashi',
  'yuzuha',
  'sekiro',
  'ippo',
  'yujiro',
  'kanoh_martial',
  'kanoh_wu',
  'raian_kure',
];

const LEGACY_MANAGED_CARDS = [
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
  { id: 'orochi', filename: '大蛇.txt' },
  { id: 'chris', filename: '克里斯.txt' },
  { id: 'kyo', filename: '草薙京.txt' },
  { id: 'mai', filename: '不知火舞.txt' },
  { id: 'ken', filename: '肯.txt' },
  { id: 'chunli', filename: '春丽.txt' },
  { id: 'bison', filename: '维加.txt' },
  { id: 'retsu', filename: '烈海王.txt' },
  { id: 'diego', filename: '迪亚哥·布兰度.txt' },
  { id: 'dio', filename: 'DIO.txt' },
  { id: 'jotaro', filename: '空条承太郎.txt' },
  { id: 'johnny', filename: '乔尼·乔斯达.txt' },
  { id: 'reiji', filename: '神代零次.txt' },
  { id: 'musashi', filename: '宫本武藏.txt' },
  { id: 'yuzuha', filename: '李柚巴.txt' },
  { id: 'sekiro', filename: '狼.txt' },
  { id: 'ippo', filename: '幕之内一步.txt' },
  { id: 'yujiro', filename: '范马勇次郎.txt' },
];

describe('E1 Unified Fighter Metadata & Pool Registry', () => {
  it('validates all registered fighters with zero errors', () => {
    expect(validateFighterMetadata(ALL_FIGHTER_IDS)).toEqual([]);
    expect(FIGHTER_METADATA_LIST).toHaveLength(STARTER_FIGHTERS.length);
  });

  it('preserves exact preset pool membership and ordering for kat32, kengan, and all', () => {
    expect(KAT32_CANONICAL_IDS).toEqual(CANONICAL_KAT_32_IDS);
    expect(getPresetPoolIds('kat32', ALL_FIGHTER_IDS)).toEqual([...CANONICAL_KAT_32_IDS]);

    const legacyExcluded = new Set(LEGACY_NON_CANON_IDS);
    expect([...NON_CANON_POOL_EXCLUDED_IDS].sort()).toEqual([...LEGACY_NON_CANON_IDS].sort());

    const expectedKenganOrder = ALL_FIGHTER_IDS.filter((id) => !legacyExcluded.has(id));
    expect(getPresetPoolIds('kengan', ALL_FIGHTER_IDS)).toEqual(expectedKenganOrder);
    expect(resolvePresetPoolIds('kengan', STARTER_FIGHTERS)).toEqual(expectedKenganOrder);
    expect(getPresetPoolIds('all', ALL_FIGHTER_IDS)).toEqual([...ALL_FIGHTER_IDS]);
  });

  it('keeps fixed-seed tournament draw identical for kat32 and kengan presets', () => {
    const drawKat = drawTournamentStateless(
      { preset: 'kat32', size: 32, seed: 'e1-meta-draw', shuffle: true },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    const drawKengan = drawTournamentStateless(
      { preset: 'kengan', size: 16, seed: 'e1-meta-draw', shuffle: true },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(drawKat.poolSize).toBe(32);
    expect(drawKat.r1).toHaveLength(16);
    expect(drawKengan.poolSize).toBe(ALL_FIGHTER_IDS.length - LEGACY_NON_CANON_IDS.length);
    expect(drawKengan.r1).toHaveLength(8);
  });

  it('manages one TXT per registered fighter and preserves existing filenames', () => {
    const entries = getManagedCardEntries();
    expect(entries.map(e => e.id).sort()).toEqual([...ALL_FIGHTER_IDS].sort());
    expect(new Set(entries.map(e => e.filename.toLowerCase())).size).toBe(entries.length);
    expect(entries).toEqual(expect.arrayContaining(LEGACY_MANAGED_CARDS));
    expect(getFighterMetadata('ohma')?.managedCardFilename).toBe('十鬼蛇王马.txt');
    expect(getFighterMetadata('kanoh')?.managedCardFilename).toBe('加纳咢.txt');
    expect(getFighterMetadata('kuroki')?.managedCardFilename).toBe('黑木.txt');
    expect(getFighterVariants('kanoh').map((v) => v.id)).toEqual(['kanoh_martial', 'kanoh_wu']);
    expect(getFighterVariants('raian').map((v) => v.id)).toEqual(['raian_kure']);
  });

  it('detects duplicate IDs, invalid variantOf, unregistered targets, filename conflicts, and missing entries', () => {
    const brokenList: FighterMetadata[] = [
      ...FIGHTER_METADATA_LIST,
      // Duplicate ID
      {
        id: 'ohma',
        work: 'kengan_ashura',
        affiliation: '重复',
        managedCardFilename: '重复.txt',
        inKenganCanonPool: true,
        mechanicTags: [],
      },
      // Unregistered target + filename conflict + invalid variantOf
      {
        id: 'ghost_fighter',
        work: 'kengan_omega',
        affiliation: '测试',
        variantOf: 'non_existent_base',
        inKenganCanonPool: false,
        mechanicTags: [],
        managedCardFilename: '飞王芳.txt',
      },
      // Self-referencing variant + path traversal filename
      {
        id: 'self_var',
        work: 'kengan_omega',
        affiliation: '测试',
        variantOf: 'self_var',
        inKenganCanonPool: false,
        mechanicTags: [],
        managedCardFilename: '../evil.txt',
      },
    ];

    const errors = validateFighterMetadata([...ALL_FIGHTER_IDS, 'missing_meta_fighter'], brokenList);
    expect(errors.some((e) => e.includes('重复的角色资料 ID: ohma'))).toBe(true);
    expect(errors.some((e) => e.includes('资料中的角色未注册: ghost_fighter'))).toBe(true);
    expect(errors.some((e) => e.includes('托管文件名冲突: 飞王芳.txt'))).toBe(true);
    expect(errors.some((e) => e.includes('variantOf 指向不存在的角色: non_existent_base'))).toBe(true);
    expect(errors.some((e) => e.includes('variantOf 不能指向自身'))).toBe(true);
    expect(errors.some((e) => e.includes('托管文件名非法: ../evil.txt'))).toBe(true);
    expect(errors.some((e) => e.includes('已注册角色缺少资料条目: missing_meta_fighter'))).toBe(true);
  });

  it('synchronously recognizes a newly added synthetic fighter across all metadata entrypoints', () => {
    const testMeta: FighterMetadata = {
      id: 'test_newcomer',
      work: 'kengan_omega',
      affiliation: '测试流派',
      inKenganCanonPool: true,
      mechanicTags: ['safeguard', 'counter'],
      managedCardFilename: '测试新人.txt',
    };
    const extendedIds = [...ALL_FIGHTER_IDS, testMeta.id];
    const extendedList = [...FIGHTER_METADATA_LIST, testMeta];
    const extendedMap = { ...FIGHTER_METADATA_MAP, [testMeta.id]: testMeta };

    expect(validateFighterMetadata(extendedIds, extendedList)).toEqual([]);
    expect(getFighterMetadata(testMeta.id, extendedMap)).toEqual(testMeta);
    expect(getPresetPoolIds('kengan', extendedIds, { metadataMap: extendedMap })).toContain(testMeta.id);
    expect(getPresetPoolIds('all', extendedIds, { metadataMap: extendedMap })).toContain(testMeta.id);
    expect(getPresetPoolIds('kat32', extendedIds, { metadataMap: extendedMap })).not.toContain(testMeta.id);
    expect(getManagedCardEntries(extendedList)).toContainEqual({
      id: 'test_newcomer',
      filename: '测试新人.txt',
    });
    expect(getFighterIdsByMechanicTag('safeguard', extendedIds, extendedMap)).toContain(testMeta.id);
    expect(getFighterIdsByMechanicTag('counter', extendedIds, extendedMap)).toContain(testMeta.id);
  });
});
