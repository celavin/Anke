/**
 * 统一角色资料与选池单一真相源（SSOT）。
 * 纯数据与纯函数模块：无 React、无浏览器 API、无引擎/赛事循环依赖。
 */

export type FighterWorkId =
  | 'kengan_ashura'
  | 'kengan_omega'
  | 'jujutsu_kaisen'
  | 'street_fighter'
  | 'jojo'
  | 'kaiji'
  | 'kof'
  | 'fatal_fury'
  | 'baki'
  | 'hajime_no_ippo'
  | 'strike_it_rich'
  | 'sekiro';

export type FighterPoolPreset = 'kat32' | 'kengan' | 'all';

export type MechanicTagId =
  | 'safeguard'
  | 'counter'
  | 'form_change'
  | 'grapple'
  | 'high_armor'
  | 'perception'
  | 'limb_break'
  | 'bleed_dot'
  | 'stun_control'
  | 'multi_hit'
  | 'self_damage'
  | 'scaling'
  | 'domain_special';

export interface WorkMeta {
  id: FighterWorkId;
  label: string;
}

export interface MechanicTagMeta {
  id: MechanicTagId;
  label: string;
  description: string;
}

export interface FighterMetadata {
  /** 稳定角色 ID，与 FighterDefinition.id 一致 */
  id: string;
  /** 所属作品 */
  work: FighterWorkId;
  /** 所属阵营/流派/组织 */
  affiliation: string;
  /** 同角色变体的基础角色 ID（例如 kanoh_martial -> kanoh） */
  variantOf?: string;
  /** 是否属于「拳愿正统」选池（不含跨作品联动与同角色进化/传承变体） */
  inKenganCanonPool: boolean;
  /** 是否属于原著 32 强（固定成员与顺序见 KAT32_CANONICAL_IDS） */
  inKat32?: boolean;
  /** 显式声明的机制标签（用于统计与图鉴，不参与战斗判定） */
  mechanicTags: readonly MechanicTagId[];
  /** 每名注册角色对应的唯一 TXT 文件名，位于 角色卡/ */
  managedCardFilename: string;
}

export interface ManagedCardEntry {
  id: string;
  filename: string;
}

export const WORK_META: Record<FighterWorkId, WorkMeta> = {
  kengan_ashura: { id: 'kengan_ashura', label: '拳愿阿修罗' },
  kengan_omega: { id: 'kengan_omega', label: '拳愿奥米伽' },
  jujutsu_kaisen: { id: 'jujutsu_kaisen', label: '咒术回战' },
  street_fighter: { id: 'street_fighter', label: '街头霸王' },
  kof: { id: 'kof', label: '拳皇' },
  fatal_fury: { id: 'fatal_fury', label: '饿狼传说' },
  jojo: { id: 'jojo', label: 'JOJO的奇妙冒险' },
  kaiji: { id: 'kaiji', label: '赌博默示录' },
  baki: { id: 'baki', label: '刃牙' },
  hajime_no_ippo: { id: 'hajime_no_ippo', label: '第一神拳' },
  strike_it_rich: { id: 'strike_it_rich', label: '一胜千金' },
  sekiro: { id: 'sekiro', label: '只狼：影逝二度' },
};

export const MECHANIC_TAG_META: Record<MechanicTagId, MechanicTagMeta> = {
  safeguard: { id: 'safeguard', label: '一次性保命', description: '拥有锁血、免死、复活或濒死反制机制' },
  counter: { id: 'counter', label: '反击/反制', description: '拥有受击反打、拼点反制或迎击机制' },
  form_change: { id: 'form_change', label: '形态变化', description: '拥有可开启的变身、解放、架势或模式切换' },
  grapple: { id: 'grapple', label: '组技专精', description: '核心输出或控制依赖组技与地面缠斗' },
  high_armor: { id: 'high_armor', label: '护甲/减伤', description: '拥有初始护甲、叠甲或显著硬减伤能力' },
  perception: { id: 'perception', label: '先之先/察觉', description: '拥有高察觉、先读识破或初见加成' },
  limb_break: { id: 'limb_break', label: '肢体破坏', description: '拥有主动或高概率触发肢体破坏的手段' },
  bleed_dot: { id: 'bleed_dot', label: '流血/持续伤害', description: '拥有流血、中毒或延时引爆等持续伤害' },
  stun_control: { id: 'stun_control', label: '眩晕控制', description: '拥有高概率眩晕或行动封锁手段' },
  multi_hit: { id: 'multi_hit', label: '多段连击', description: '拥有追击、连段或额外攻击机制' },
  self_damage: { id: 'self_damage', label: '自伤代价', description: '强力形态或技能伴随自伤、反噬或回合限制' },
  scaling: { id: 'scaling', label: '越战越强', description: '随回合推进、受击或识破累积属性与收益' },
  domain_special: { id: 'domain_special', label: '特殊领域', description: '拥有领域展开、幻象、特殊骰面或规则改写' },
};

export const MECHANIC_TAG_LIST: readonly MechanicTagMeta[] = Object.values(MECHANIC_TAG_META);

/** 原著拳愿淘汰赛 32 强固定成员与顺序（与 tournament.ts 的 CANONICAL_KAT_32_IDS 严格一致） */
export const KAT32_CANONICAL_IDS: readonly string[] = [
  'adam',
  'wakatsuki',
  'gaolang',
  'murobuchi',
  'akoya',
  'kiozan',
  'meguro',
  'ohma',
  'sekibayashi',
  'chiba',
  'nikaido',
  'inaba',
  'kiryu',
  'bando',
  'nezu',
  'raian',
  'muteba',
  'hatsumi',
  'mikazuchi',
  'mokichi',
  'okubo',
  'kuroki',
  'hanafusa',
  'kaneda',
  'sawada',
  'saw_paing',
  'haruo',
  'cosmo',
  'karo',
  'julius',
  'rihito',
  'kanoh',
];

export const FIGHTER_METADATA_LIST: readonly FighterMetadata[] = [
  // === 拳愿阿修罗：原著 32 强 ===
  { id: 'ohma', work: 'kengan_ashura', affiliation: '乃木集团 / 二虎流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'counter', 'form_change', 'grapple', 'self_damage'], managedCardFilename: '十鬼蛇王马.txt' },
  { id: 'kanoh', work: 'kengan_ashura', affiliation: '大日本银行 / 灭堂之牙', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'form_change', 'scaling', 'perception'], managedCardFilename: '加纳咢.txt' },
  { id: 'kuroki', work: 'kengan_ashura', affiliation: '摩托头汽车 / 怪腕流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'counter', 'perception', 'bleed_dot'], managedCardFilename: '黑木.txt' },
  { id: 'wakatsuki', work: 'kengan_ashura', affiliation: '古海制药 / 全接触空手道', inKenganCanonPool: true, inKat32: true, mechanicTags: ['high_armor', 'scaling'], managedCardFilename: '若槻武士.txt' },
  { id: 'gaolang', work: 'kengan_ashura', affiliation: '八咫贸易 / 泰拳·拳击', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'multi_hit', 'counter'], managedCardFilename: '加奥朗.txt' },
  { id: 'hatsumi', work: 'kengan_ashura', affiliation: '乃木集团 / 初见流合气道', inKenganCanonPool: true, inKat32: true, mechanicTags: ['counter', 'perception', 'limb_break'], managedCardFilename: '初见泉.txt' },
  { id: 'raian', work: 'kengan_ashura', affiliation: '义武房地产 / 吴一族', inKenganCanonPool: true, inKat32: true, mechanicTags: ['form_change', 'multi_hit', 'self_damage'], managedCardFilename: '吴雷庵.txt' },
  { id: 'mikazuchi', work: 'kengan_ashura', affiliation: '皇樱学园 / 雷心流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['multi_hit', 'stun_control'], managedCardFilename: '杀人拳御雷.txt' },
  { id: 'akoya', work: 'kengan_ashura', affiliation: '若樱生命 / 泰穗流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['high_armor', 'counter', 'perception'], managedCardFilename: '阿古谷清秋.txt' },
  { id: 'julius', work: 'kengan_ashura', affiliation: '东洋电力 / 绝对力量', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'high_armor'], managedCardFilename: '尤里乌斯.txt' },
  { id: 'cosmo', work: 'kengan_ashura', affiliation: '西品治警备 / 巴西柔术', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'grapple', 'perception'], managedCardFilename: '今井小宇宙.txt' },
  { id: 'meguro', work: 'kengan_ashura', affiliation: '东洋电力 / 柔道', inKenganCanonPool: true, inKat32: true, mechanicTags: ['grapple', 'scaling'], managedCardFilename: '目黑正树.txt' },
  { id: 'murobuchi', work: 'kengan_ashura', affiliation: '联合证券 / 十项全能', inKenganCanonPool: true, inKat32: true, mechanicTags: ['scaling'], managedCardFilename: '室渊刚三.txt' },
  { id: 'adam', work: 'kengan_ashura', affiliation: 'BOSS汉堡 / 街头斗殴', inKenganCanonPool: true, inKat32: true, mechanicTags: ['stun_control'], managedCardFilename: '亚当达多利.txt' },
  { id: 'rihito', work: 'kengan_ashura', affiliation: 'SF冷机 / 理人流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'bleed_dot'], managedCardFilename: '中田一郎.txt' },
  { id: 'kiozan', work: 'kengan_ashura', affiliation: '麻古美堂 / 古相扑', inKenganCanonPool: true, inKat32: true, mechanicTags: ['high_armor', 'stun_control'], managedCardFilename: '鬼王山尊.txt' },
  { id: 'sekibayashi', work: 'kengan_ashura', affiliation: '犍陀罗 / 职业摔角', inKenganCanonPool: true, inKat32: true, mechanicTags: ['high_armor', 'counter'], managedCardFilename: '关林纯.txt' },
  { id: 'chiba', work: 'kengan_ashura', affiliation: '青木演艺 / 无形模仿', inKenganCanonPool: true, inKat32: true, mechanicTags: ['scaling', 'domain_special'], managedCardFilename: '千叶贵之.txt' },
  { id: 'nikaido', work: 'kengan_ashura', affiliation: '东洋电力 / 天狼拳', inKenganCanonPool: true, inKat32: true, mechanicTags: ['counter', 'stun_control'], managedCardFilename: '二阶堂莲.txt' },
  { id: 'inaba', work: 'kengan_ashura', affiliation: '奔雷建设 / 因幡流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['grapple', 'form_change'], managedCardFilename: '因番良.txt' },
  { id: 'kiryu', work: 'kengan_ashura', affiliation: '皇樱学园 / 狐影流·二虎流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'form_change', 'limb_break'], managedCardFilename: '桐生刹那.txt' },
  { id: 'bando', work: 'kengan_ashura', affiliation: '帝都大学 / 极柔韧体', inKenganCanonPool: true, inKat32: true, mechanicTags: ['high_armor', 'stun_control'], managedCardFilename: '坂东洋平.txt' },
  { id: 'nezu', work: 'kengan_ashura', affiliation: '十王通信 / 毘沙门', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard'], managedCardFilename: '根津正巳.txt' },
  { id: 'muteba', work: 'kengan_ashura', affiliation: '岩美重工 / 雇佣兵杀术', inKenganCanonPool: true, inKat32: true, mechanicTags: ['perception', 'limb_break', 'bleed_dot'], managedCardFilename: '穆特巴.txt' },
  { id: 'mokichi', work: 'kengan_ashura', affiliation: '战神金融 / 巴顿术', inKenganCanonPool: true, inKat32: true, mechanicTags: ['counter', 'grapple'], managedCardFilename: '茂吉罗宾逊.txt' },
  { id: 'okubo', work: 'kengan_ashura', affiliation: '木户武道具 / 综合格斗', inKenganCanonPool: true, inKat32: true, mechanicTags: ['grapple', 'scaling'], managedCardFilename: '大久保直也.txt' },
  { id: 'hanafusa', work: 'kengan_ashura', affiliation: '帝都大学 / 改造人体', inKenganCanonPool: true, inKat32: true, mechanicTags: ['bleed_dot', 'domain_special'], managedCardFilename: '英初.txt' },
  { id: 'kaneda', work: 'kengan_ashura', affiliation: '义武房地产 / 久新流', inKenganCanonPool: true, inKat32: true, mechanicTags: ['perception', 'counter', 'scaling'], managedCardFilename: '金田末吉.txt' },
  { id: 'sawada', work: 'kengan_ashura', affiliation: '谋杀音乐 / 芭蕾踢技', inKenganCanonPool: true, inKat32: true, mechanicTags: ['counter', 'stun_control'], managedCardFilename: '泽田庆三郎.txt' },
  { id: 'saw_paing', work: 'kengan_ashura', affiliation: '村雨商会 / 缅甸拳', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'high_armor', 'stun_control'], managedCardFilename: '铠逐萨帕因.txt' },
  { id: 'haruo', work: 'kengan_ashura', affiliation: 'NENTENDO / 廓尔喀', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'form_change', 'scaling'], managedCardFilename: '河野春男.txt' },
  { id: 'karo', work: 'kengan_ashura', affiliation: '网代水产 / 海人之魂', inKenganCanonPool: true, inKat32: true, mechanicTags: ['safeguard', 'stun_control'], managedCardFilename: '贺露吉成.txt' },

  // === 拳愿阿修罗：外传/候补与进化变体 ===
  { id: 'niko', work: 'kengan_ashura', affiliation: '二虎流', inKenganCanonPool: true, mechanicTags: ['safeguard', 'counter', 'high_armor', 'perception'], managedCardFilename: '十鬼蛇二虎.txt' },
  { id: 'kanoh_martial', work: 'kengan_ashura', affiliation: '大日本银行 / 灭堂之牙', variantOf: 'kanoh', inKenganCanonPool: false, mechanicTags: ['safeguard', 'counter', 'perception', 'form_change'], managedCardFilename: '加纳咢【武】.txt' },
  { id: 'kanoh_wu', work: 'kengan_ashura', affiliation: '大日本银行 / 灭堂之牙', variantOf: 'kanoh', inKenganCanonPool: false, mechanicTags: ['safeguard', 'counter', 'perception', 'form_change', 'scaling'], managedCardFilename: '加纳咢【武·无形】.txt' },
  { id: 'raian_kure', work: 'kengan_ashura', affiliation: '吴一族', variantOf: 'raian', inKenganCanonPool: false, mechanicTags: ['form_change', 'multi_hit', 'self_damage', 'counter'], managedCardFilename: '吴雷庵【吴一族传承】.txt' },

  // === 拳愿奥米伽 ===
  { id: 'yumigahama', work: 'kengan_omega', affiliation: '炼狱 / 第六代灭堂之牙', inKenganCanonPool: true, mechanicTags: ['form_change', 'bleed_dot'], managedCardFilename: '弓浜光.txt' },
  { id: 'koga', work: 'kengan_omega', affiliation: '拳愿会 / 成岛流·二虎流', inKenganCanonPool: true, mechanicTags: ['perception', 'scaling', 'counter'], managedCardFilename: '成岛光我.txt' },
  { id: 'ryuki', work: 'kengan_omega', affiliation: '拳愿会 / 卧王流·狐影流', inKenganCanonPool: true, mechanicTags: ['form_change', 'limb_break', 'scaling'], managedCardFilename: '卧王龙鬼.txt' },
  { id: 'jurota', work: 'kengan_omega', affiliation: '炼狱 / 柔道', inKenganCanonPool: true, mechanicTags: ['safeguard', 'form_change', 'counter', 'stun_control'], managedCardFilename: '岚山十郎太.txt' },
  { id: 'rolon', work: 'kengan_omega', affiliation: '炼狱 / 马来短棍·近身格斗', inKenganCanonPool: true, mechanicTags: ['safeguard', 'perception', 'counter', 'multi_hit'], managedCardFilename: '罗伦多纳尔.txt' },
  { id: 'fei', work: 'kengan_omega', affiliation: '虫 / 炼狱 / 二虎流', inKenganCanonPool: true, mechanicTags: ['form_change', 'self_damage', 'multi_hit', 'counter'], managedCardFilename: '飞王芳.txt' },
  { id: 'shen', work: 'kengan_omega', affiliation: '虫 / 联系者', inKenganCanonPool: true, mechanicTags: ['perception', 'counter', 'scaling', 'domain_special'], managedCardFilename: '申武龙.txt' },

  // === 跨作品联动 ===
  { id: 'gojo', work: 'jujutsu_kaisen', affiliation: '东京都立咒术高等专门学校', inKenganCanonPool: false, mechanicTags: ['high_armor', 'domain_special', 'stun_control'], managedCardFilename: '五条悟.txt' },
  { id: 'sukuna', work: 'jujutsu_kaisen', affiliation: '诅咒之王', inKenganCanonPool: false, mechanicTags: ['domain_special', 'bleed_dot', 'limb_break', 'multi_hit'], managedCardFilename: '两面宿傩.txt' },
  { id: 'ryu', work: 'street_fighter', affiliation: '波动流暗杀拳', inKenganCanonPool: false, mechanicTags: ['safeguard', 'form_change', 'counter'], managedCardFilename: '隆.txt' },
  { id: 'orochi', work: 'kof', affiliation: '大蛇一族', inKenganCanonPool: false, mechanicTags: ['counter', 'multi_hit', 'scaling', 'domain_special'], managedCardFilename: '大蛇.txt' },
  { id: 'kyo', work: 'kof', affiliation: '草薙流古武术', inKenganCanonPool: false, mechanicTags: ['multi_hit', 'counter'], managedCardFilename: '草薙京.txt' },
  { id: 'chris', work: 'kof', affiliation: '新面孔队', inKenganCanonPool: false, mechanicTags: ['counter', 'multi_hit', 'stun_control'], managedCardFilename: '克里斯.txt' },
  { id: 'mai', work: 'fatal_fury', affiliation: '不知火流忍术', inKenganCanonPool: false, mechanicTags: ['form_change', 'multi_hit', 'bleed_dot'], managedCardFilename: '不知火舞.txt' },
  { id: 'ken', work: 'street_fighter', affiliation: '波动流暗杀拳', inKenganCanonPool: false, mechanicTags: ['safeguard', 'form_change', 'multi_hit'], managedCardFilename: '肯.txt' },
  { id: 'chunli', work: 'street_fighter', affiliation: '国际刑警 / 中国拳法', inKenganCanonPool: false, mechanicTags: ['multi_hit', 'counter', 'perception'], managedCardFilename: '春丽.txt' },
  { id: 'bison', work: 'street_fighter', affiliation: '影罗 / 精神力量', inKenganCanonPool: false, mechanicTags: ['safeguard', 'bleed_dot', 'domain_special'], managedCardFilename: '维加.txt' },
  { id: 'retsu', work: 'baki', affiliation: '白林寺 / 中国四千年武术', inKenganCanonPool: false, mechanicTags: ['counter', 'multi_hit', 'perception'], managedCardFilename: '烈海王.txt' },
  { id: 'diego', work: 'jojo', affiliation: 'SBR / 骇人恶兽', inKenganCanonPool: false, mechanicTags: ['form_change', 'perception', 'counter', 'limb_break', 'bleed_dot', 'safeguard', 'stun_control'], managedCardFilename: '迪亚哥·布兰度.txt' },
  { id: 'dio', work: 'jojo', affiliation: '吸血鬼 / 世界', inKenganCanonPool: false, mechanicTags: ['counter', 'multi_hit', 'limb_break', 'scaling', 'domain_special'], managedCardFilename: 'DIO.txt' },
  { id: 'jotaro', work: 'jojo', affiliation: '星尘十字军', inKenganCanonPool: false, mechanicTags: ['perception', 'counter', 'multi_hit', 'domain_special'], managedCardFilename: '空条承太郎.txt' },
  { id: 'johnny', work: 'jojo', affiliation: 'Steel Ball Run', inKenganCanonPool: false, mechanicTags: ['form_change', 'counter', 'self_damage'], managedCardFilename: '乔尼·乔斯达.txt' },
  { id: 'reiji', work: 'kaiji', affiliation: '帝爱集团地下赌局（原创）', inKenganCanonPool: false, mechanicTags: ['self_damage', 'limb_break', 'domain_special'], managedCardFilename: '神代零次.txt' },
  { id: 'musashi', work: 'baki', affiliation: '二天一流', inKenganCanonPool: false, mechanicTags: ['perception', 'bleed_dot', 'domain_special', 'counter'], managedCardFilename: '宫本武藏.txt' },
  { id: 'yujiro', work: 'baki', affiliation: '范马一族', inKenganCanonPool: false, mechanicTags: ['form_change', 'grapple', 'counter', 'perception'], managedCardFilename: '范马勇次郎.txt' },
  { id: 'yuzuha', work: 'strike_it_rich', affiliation: '女武神 / 珍意六合拳', inKenganCanonPool: false, mechanicTags: ['counter', 'high_armor', 'limb_break', 'multi_hit', 'stun_control'], managedCardFilename: '李柚巴.txt' },
  { id: 'sekiro', work: 'sekiro', affiliation: '苇名 / 忍者', inKenganCanonPool: false, mechanicTags: ['safeguard', 'counter', 'bleed_dot', 'self_damage', 'domain_special'], managedCardFilename: '狼.txt' },
  { id: 'ippo', work: 'hajime_no_ippo', affiliation: '鸭川拳击馆 / 拳击', inKenganCanonPool: false, mechanicTags: ['safeguard', 'counter', 'multi_hit', 'stun_control'], managedCardFilename: '幕之内一步.txt' },
];

export const FIGHTER_METADATA_MAP: Record<string, FighterMetadata> = Object.fromEntries(
  FIGHTER_METADATA_LIST.map((m) => [m.id, m]),
);

/** 非拳愿正统池排除名单（由资料表派生，保留给兼容调用方） */
export const NON_CANON_POOL_EXCLUDED_IDS: ReadonlySet<string> = new Set(
  FIGHTER_METADATA_LIST.filter((m) => !m.inKenganCanonPool).map((m) => m.id),
);

export function getFighterMetadata(
  id: string,
  metadataMap: Record<string, FighterMetadata> = FIGHTER_METADATA_MAP,
): FighterMetadata | undefined {
  return metadataMap[id];
}

export function getPresetPoolIds(
  preset: FighterPoolPreset,
  orderedFighterIds: readonly string[],
  options?: {
    metadataMap?: Record<string, FighterMetadata>;
    kat32Ids?: readonly string[];
  },
): string[] {
  const metadataMap = options?.metadataMap ?? FIGHTER_METADATA_MAP;
  const registeredSet = new Set(orderedFighterIds);
  if (preset === 'kat32') {
    const baseKat32 = options?.kat32Ids ?? KAT32_CANONICAL_IDS;
    return baseKat32.filter((id) => registeredSet.has(id));
  }
  if (preset === 'kengan') {
    return orderedFighterIds.filter((id) => Boolean(metadataMap[id]?.inKenganCanonPool));
  }
  return [...orderedFighterIds];
}

export function getManagedCardEntries(
  metadataList: readonly FighterMetadata[] = FIGHTER_METADATA_LIST,
): ManagedCardEntry[] {
  return metadataList.map((m) => ({ id: m.id, filename: m.managedCardFilename }));
}

export function getFighterVariants(
  baseId: string,
  metadataList: readonly FighterMetadata[] = FIGHTER_METADATA_LIST,
): FighterMetadata[] {
  return metadataList.filter((m) => m.variantOf === baseId);
}

export function getFighterIdsByMechanicTag(
  tag: MechanicTagId,
  orderedFighterIds: readonly string[],
  metadataMap: Record<string, FighterMetadata> = FIGHTER_METADATA_MAP,
): string[] {
  return orderedFighterIds.filter((id) => metadataMap[id]?.mechanicTags.includes(tag));
}

export function validateFighterMetadata(
  registeredIds: readonly string[],
  metadataList: readonly FighterMetadata[] = FIGHTER_METADATA_LIST,
  kat32Ids: readonly string[] = KAT32_CANONICAL_IDS,
): string[] {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenFilenames = new Map<string, string>();
  const registeredSet = new Set(registeredIds);
  const kat32Set = new Set(kat32Ids);
  const byId = new Map<string, FighterMetadata>();

  for (const meta of metadataList) {
    if (seenIds.has(meta.id)) {
      errors.push(`重复的角色资料 ID: ${meta.id}`);
    } else {
      seenIds.add(meta.id);
      byId.set(meta.id, meta);
    }

    if (!registeredSet.has(meta.id)) {
      errors.push(`资料中的角色未注册: ${meta.id}`);
    }

    if (!WORK_META[meta.work]) {
      errors.push(`角色 ${meta.id} 的作品标识无效: ${meta.work}`);
    }

    if (!meta.affiliation.trim()) {
      errors.push(`角色 ${meta.id} 缺少所属说明`);
    }

    const seenTags = new Set<string>();
    for (const tag of meta.mechanicTags) {
      if (!MECHANIC_TAG_META[tag]) {
        errors.push(`角色 ${meta.id} 包含未知机制标签: ${tag}`);
      }
      if (seenTags.has(tag)) {
        errors.push(`角色 ${meta.id} 包含重复机制标签: ${tag}`);
      }
      seenTags.add(tag);
    }

    if (meta.inKat32 && !kat32Set.has(meta.id)) {
      errors.push(`角色 ${meta.id} 标记为 inKat32 但不在 KAT32_CANONICAL_IDS 中`);
    }
    if (!meta.inKat32 && kat32Set.has(meta.id)) {
      errors.push(`角色 ${meta.id} 在 KAT32_CANONICAL_IDS 中但未标记 inKat32`);
    }
    if (meta.inKat32 && !meta.inKenganCanonPool) {
      errors.push(`角色 ${meta.id} 属于原著 32 强，必须同时属于拳愿正统池`);
    }

    if (!meta.managedCardFilename) {
      errors.push(`角色 ${meta.id} 缺少托管文件名`);
    } else {
      const fn = meta.managedCardFilename;
      if (!fn.trim() || fn.includes('/') || fn.includes('\\') || fn.includes('..') || !fn.endsWith('.txt')) {
        errors.push(`角色 ${meta.id} 的托管文件名非法: ${fn}`);
      } else {
        const lower = fn.toLowerCase();
        const prev = seenFilenames.get(lower);
        if (prev) {
          errors.push(`托管文件名冲突: ${fn}（${prev} 与 ${meta.id}）`);
        } else {
          seenFilenames.set(lower, meta.id);
        }
      }
    }
  }

  for (const id of registeredIds) {
    if (!seenIds.has(id)) {
      errors.push(`已注册角色缺少资料条目: ${id}`);
    }
  }

  for (const id of kat32Ids) {
    if (!registeredSet.has(id)) {
      errors.push(`KAT32_CANONICAL_IDS 中的角色未注册: ${id}`);
    }
  }

  for (const meta of metadataList) {
    if (meta.variantOf) {
      if (meta.variantOf === meta.id) {
        errors.push(`角色 ${meta.id} 的 variantOf 不能指向自身`);
      } else {
        const parent = byId.get(meta.variantOf);
        if (!parent) {
          errors.push(`角色 ${meta.id} 的 variantOf 指向不存在的角色: ${meta.variantOf}`);
        } else if (parent.variantOf) {
          errors.push(`角色 ${meta.id} 的 variantOf 不能指向另一个变体: ${meta.variantOf}`);
        }
      }
    }
  }

  return errors;
}
