import type { FighterState } from '../engine/types';

export type FighterStatusKind = 'safeguard' | 'form' | 'resource' | 'debuff';
export type FighterStatusPlacement = 'pill' | 'tracker';
export type FighterStatusTone = 'form' | 'warn' | 'danger' | 'avail' | 'spent';

export interface FighterDisplayStatusItem {
  /** 稳定键，例如 kuroki:survived、kaneda:foresight */
  key: string;
  /** 已格式化展示文案（非空） */
  label: string;
  /** 状态类别 */
  kind: FighterStatusKind;
  /** 展示区域：顶部状态胶囊（pill）或下方追踪栏（tracker） */
  placement: FighterStatusPlacement;
  /** 视觉样式 */
  tone: FighterStatusTone;
  /** 当前数值（可选） */
  value?: number;
  /** 上限数值（可选） */
  max?: number;
  /** 是否可用/就绪（可选） */
  available?: boolean;
}

export type FighterStatusProvider = (
  fighter: Readonly<FighterState>,
  opponent: Readonly<FighterState>,
) => FighterDisplayStatusItem[];

const YUMI_WEAPON_LABELS: Record<number, string> = {
  1: '上条流枪术',
  2: '黑鬼二刀流',
  3: '破魔流拳法',
  4: '裂森流居合',
};

function safeguardItem(key: string, label: string, available: boolean): FighterDisplayStatusItem {
  return {
    key,
    label: `${label}：${available ? '可用' : '已触发'}`,
    kind: 'safeguard',
    placement: 'tracker',
    tone: available ? 'avail' : 'spent',
    available,
  };
}

function formPill(key: string, label: string, tone: 'form' | 'warn' = 'form'): FighterDisplayStatusItem {
  return {
    key,
    label,
    kind: 'form',
    placement: 'pill',
    tone,
    available: true,
  };
}

export const FIGHTER_STATUS_PROVIDERS: Record<string, FighterStatusProvider> = {
  diego: (f) => [
    formPill('diego:form', f.flags.dinosaur ? '恐龙化' : '骑师 · 上次出目 ' + (f.counters.lastRoll ?? '—')),
    safeguardItem('diego:hunger', '饥饿精神', !f.flags.hungerUsed),
    { key: 'diego:tail', kind: 'resource', placement: 'tracker', tone: 'avail',
      label: '断尾剩余 ' + (2 - (f.skillUseCounts.diego_tail ?? 0)) + ' 次' },
  ],
  dio: (f) => [
    { key: 'dio:world', kind: 'resource', placement: 'tracker', tone: 'form',
      label: `世界 ${f.counters.worldSeconds ?? 5} 秒 · ${f.counters.worldWait ? '冷却 ' + f.counters.worldWait + ' 回合' : '就绪'}` },
    { key: 'dio:blood', kind: 'resource', placement: 'tracker', tone: 'avail',
      label: f.flags.high ? '最高到 HIGH！' : `吸血 ${f.counters.blood ?? 0}/10` },
    { key: 'dio:regen', kind: 'resource', placement: 'tracker', tone: f.counters.regenLock ? 'warn' : 'form',
      label: f.counters.regenLock ? `再生暂停 ${f.counters.regenLock} 回合` : `肢体修复 ${f.counters.repair ?? 0}/5` },
  ],
  johnny: (f) => {
    const act = f.counters.act ?? 1;
    const detail = act === 1 ? '爪弹 ' + (f.counters.nails ?? 0) + '/2'
      : act === 2 ? (f.flags.hole ? '已有弹孔' : '无弹孔')
      : act === 3 ? '第五课 +' + (f.counters.lessonBonus ?? 0)
      : '无限回转 ' + (f.counters.spin ?? 0);
    return [{ key: 'johnny:act', kind: 'form', placement: 'pill', tone: 'form',
      label: '牙 ACT' + act + ' · ' + detail }];
  },
  jotaro: (f) => {
    const value = f.counters.rage ?? 0;
    const rest = f.counters.timeStopRest ?? 0;
    return [{
      key: 'jotaro:rage', kind: 'resource', placement: 'tracker',
      label: `愤怒 ${value}/8${rest ? ' · 冷却 ' + rest + ' 回合' : ''}`,
      value, max: 8, tone: rest ? 'spent' : 'avail', available: !rest,
    }];
  },
  reiji: (f) => {
    const debt = f.counters.debt ?? 0;
    const limit = f.flags.creditClosed ? 0 : f.flags.mortgaged ? 60 : 40;
    return [{
      key: 'reiji:debt', kind: 'resource', placement: 'tracker',
      label: `负债 ${debt}/70 · ${limit ? '额度 ' + limit * (f.flags.doubleBet ? 2 : 1) : '停贷'}`,
      value: debt, max: 70, tone: debt || !limit ? 'spent' : 'avail', available: !debt && !!limit,
    }];
  },
  kuroki: (f) => [safeguardItem('kuroki:survived', '首次锁1血', !f.flags.kurokiSurvived)],

  cosmo: (f) => [safeguardItem('cosmo:revived', '濒死复活3HP', !f.flags.cosmoRevived)],

  ohma: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('ohma:puppet', '极·傀儡续命', !f.flags.ohmaPuppetUsed),
      safeguardItem('ohma:first_dodge', '极·缩地免首击', !f.flags.ohmaFirstStrikeSkillDodged),
      safeguardItem('ohma:demonsbane', '奥义·鬼鏖', !f.flags.ohmaDemonsbaneUsed),
      safeguardItem('ohma:ashura_reroll', '阿修罗重判大成', !f.flags.ashuraCritRerolled),
    ];
    if (f.flags.advanceActive) {
      items.push(formPill('ohma:advance', '预借'));
    }
    return items;
  },

  gaolang: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('gaolang:final_blow', '斗神最后反击', !f.flags.gaolangFinalBlow),
    ];
    if (f.flags.muayThaiAnnounced) {
      items.push(formPill('gaolang:muay_thai', '新式泰拳'));
    }
    return items;
  },

  rihito: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('rihito:final_razor', '濒死剃刀反杀', !f.flags.rihitoFinalRazor),
    ];
    const bleedCount = f.counters.rihitoBleedInflicted ?? 0;
    if (bleedCount > 0) {
      const capped = Math.min(3, bleedCount);
      items.push({
        key: 'rihito:bleed_stack',
        label: `剃刀累计流血：${capped}/3`,
        kind: 'resource',
        placement: 'tracker',
        tone: 'avail',
        value: capped,
        max: 3,
        available: true,
      });
    }
    return items;
  },

  kanoh: (f) => [
    safeguardItem('kanoh:cleanse_stun', '首次免眩晕', Boolean(f.flags.autoCleanseFirstStun)),
    safeguardItem('kanoh:pre_lethal_armor', '致命前+3甲', !f.flags.kanohPreLethalArmorUsed),
  ],

  kanoh_martial: (f) => [
    safeguardItem('kanoh_martial:cleanse_stun', '首次免眩晕', Boolean(f.flags.autoCleanseFirstStun)),
    safeguardItem('kanoh_martial:pre_lethal_armor', '首致命+4甲', !f.flags.kanohPreLethalArmorUsed),
    safeguardItem('kanoh_martial:dragon_passive', '龙弹被动反制', !f.flags.kanohMartialDragonShotPassiveUsed),
    safeguardItem('kanoh_martial:dragon_once', '龙弹首次不可察觉', !f.flags.kanohMartialDragonShotUsedOnce),
  ],

  kanoh_wu: (f) => [
    safeguardItem('kanoh_wu:cleanse_stun', '首次免眩晕', Boolean(f.flags.autoCleanseFirstStun)),
    safeguardItem('kanoh_wu:pre_lethal_armor', '首致命+4甲', !f.flags.kanohPreLethalArmorUsed),
    safeguardItem('kanoh_wu:dragon_passive', '龙弹被动反制', !f.flags.kanohWuDragonShotPassiveUsed),
    safeguardItem('kanoh_wu:dragon_once', '龙弹首次不可察觉', !f.flags.kanohWuDragonShotUsedOnce),
  ],

  kiryu: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('kiryu:lethal_save', '美兽首次免死', !f.flags.kiryuLethalSavedOnce),
    ];
    if (f.flags.fallenDemonActive) {
      const turns = f.counters.fallenDemonTurns ?? 0;
      items.push({
        key: 'kiryu:fallen_demon',
        label: `降魔 (${turns}T)`,
        kind: 'form',
        placement: 'pill',
        tone: 'form',
        value: turns,
        available: true,
      });
    }
    return items;
  },

  haruo: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('haruo:indra_block', '因陀罗格挡致命', !f.flags.indraBlockUsed),
    ];
    if (f.flags.indraAwakened) {
      items.push(formPill('haruo:indra', '因陀罗觉醒'));
    }
    return items;
  },

  niko: (f) => [
    safeguardItem('niko:puppet', '极·傀儡续命', !f.flags.nikoPuppetUsed),
    safeguardItem('niko:first_dodge', '极·缩地免首击', !f.flags.nikoFirstStrikeSkillDodged),
    safeguardItem('niko:demonsbane', '奥义·鬼鏖', !f.flags.nikoDemonsbaneUsed),
  ],

  nezu: (f) => [safeguardItem('nezu:first_grapple', '首次破组技', !f.flags.nezuBrokeFirstGrapple)],

  saw_paing: (f) => [safeguardItem('saw_paing:elbow', '抵抗性肘击', !f.flags.sawPaingElbowUsed)],

  julius: (f) => [safeguardItem('julius:brutal_slam', '暴虐重击', !f.flags.juliusBrutalSlamUsed)],

  karo: (f) => [safeguardItem('karo:stun_buff', '海人之魂免晕', !f.flags.karoStunBuffUsed)],

  akoya: (f) => (f.flags.akoyaKillingMode ? [formPill('akoya:killing', '杀戮模式')] : []),

  raian: (f) => (f.flags.removalActive ? [formPill('raian:removal', '百分百解放')] : []),

  raian_kure: (f) => (f.flags.removalActive ? [formPill('raian_kure:removal', '百分百解放')] : []),

  meguro: (f) => (f.flags.damageBurnsAtk ? [formPill('meguro:burns_atk', '哭泣者·ATK承伤')] : []),

  hatsumi: (f) => (!f.flags.hatsumiDamaged ? [formPill('hatsumi:unscathed', '浮云·无伤')] : []),

  hanafusa: (f) => (f.flags.boneBladesActive ? [formPill('hanafusa:bone_blades', '骨剑')] : []),

  nikaido: (f) => (f.flags.nikaidoCounterReady ? [formPill('nikaido:counter', '反击蓄势')] : []),

  sawada: (f) => (f.flags.sawadaCounterReady ? [formPill('sawada:counter', '反击蓄势')] : []),

  murobuchi: (f) => {
    const stored = f.counters.storedDamage ?? 0;
    if (stored <= 0) return [];
    return [
      {
        key: 'murobuchi:stored_damage',
        label: `奥林匹克蓄伤：+${stored}`,
        kind: 'resource',
        placement: 'tracker',
        tone: 'avail',
        value: stored,
        available: true,
      },
    ];
  },

  kaneda: (f) => {
    const count = f.counters.kanedaForesightCount ?? 0;
    const ready = count >= 4;
    const items: FighterDisplayStatusItem[] = [
      {
        key: 'kaneda:foresight',
        label: `极限预读：${count}/4${ready ? '（阴阳交叉构就绪）' : ''}`,
        kind: 'resource',
        placement: 'tracker',
        tone: ready ? 'avail' : 'spent',
        value: count,
        max: 4,
        available: ready,
      },
    ];
    if (f.flags.kanedaCrossStance) {
      items.push(formPill('kaneda:cross_stance', '阴阳交叉构'));
    }
    return items;
  },

  inaba: (f) => {
    const escapes = f.counters.inabaHairEscapes ?? 0;
    const active = escapes < 3;
    const items: FighterDisplayStatusItem[] = [
      {
        key: 'inaba:hair_escapes',
        label: `发锁挣脱：${escapes}/3${!active ? '（已失效）' : ''}`,
        kind: 'resource',
        placement: 'tracker',
        tone: active ? 'avail' : 'spent',
        value: escapes,
        max: 3,
        available: active,
      },
    ];
    if (f.flags.inabaEdgingActive) {
      items.push(formPill('inaba:edging', '躪步·无伤'));
    }
    return items;
  },

  yumigahama: (f) => {
    const style = f.counters.yumiWeaponStyle ?? 0;
    if (style <= 0 || !YUMI_WEAPON_LABELS[style]) return [];
    return [formPill('yumi:weapon', `以人化物：${YUMI_WEAPON_LABELS[style]}`)];
  },

  jurota: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('jurota:first_swing', '首振免察觉', !f.flags.jurotaSwingCastOnce),
    ];
    if (f.flags.jurotaHybridMode) {
      items.push(formPill('jurota:hybrid', '柔打结合'));
    }
    return items;
  },

  rolon: (f) => [safeguardItem('rolon:first_elbow', '首肘免察觉', !f.flags.rolonElbowCastOnce)],

  ryuki: (f) => {
    const items: FighterDisplayStatusItem[] = [];
    if (f.flags.ryukiMurderousIntent) {
      items.push(formPill('ryuki:murderous', '杀意·狐影破戒'));
      const etched = f.counters.ryukiEtchedSlots ?? 0;
      items.push({
        key: 'ryuki:etched',
        label: `罗刹螺旋蚀刻：${etched}/8 格`,
        kind: 'resource',
        placement: 'tracker',
        tone: 'avail',
        value: etched,
        max: 8,
        available: true,
      });
    } else {
      const perceived = f.counters.ryukiPerceivedCount ?? 0;
      items.push({
        key: 'ryuki:intent_trigger',
        label: `杀意触发：被识破 ${perceived}/2（或 HP≤10）`,
        kind: 'resource',
        placement: 'tracker',
        tone: 'spent',
        value: perceived,
        max: 2,
        available: false,
      });
    }
    return items;
  },

  fei: (f) => {
    if (!f.flags.feiDivineDemon) return [];
    return [
      formPill(
        'fei:divine_demon',
        `神魔${f.flags.feiSelfDamageStopped ? '·最大出力倒计时' : ''}`,
      ),
    ];
  },

  shen: (f) => {
    const breaks = f.counters.shenLimitBreaks ?? 0;
    const items: FighterDisplayStatusItem[] = [
      {
        key: 'shen:limit_breaks',
        label: `手下留情·限制解除：${breaks}/3`,
        kind: 'resource',
        placement: 'tracker',
        tone: breaks > 0 ? 'avail' : 'spent',
        value: breaks,
        max: 3,
        available: breaks > 0,
      },
    ];
    if (f.flags.shenRetryReady) {
      items.push({
        key: 'shen:retry_ready',
        label: '再来一次就绪',
        kind: 'safeguard',
        placement: 'tracker',
        tone: 'avail',
        available: true,
      });
    }
    return items;
  },

  gojo: (f, opp) => {
    const items: FighterDisplayStatusItem[] = [];
    const burnout = f.counters.burnoutTurns ?? 0;
    const oppDomain = opp.counters.domainTurns ?? 0;
    const infinityActive = burnout <= 0 && !opp.flags.domainAmplificationThisTurn && oppDomain <= 0;
    if (infinityActive) {
      items.push(formPill('gojo:infinity_pill', '无下限·不可侵'));
    }

    const domainUses = f.counters.domainUses ?? 0;
    items.push({
      key: 'gojo:domain_uses',
      label: `领域展开：${domainUses}/1`,
      kind: 'resource',
      placement: 'tracker',
      tone: domainUses < 1 ? 'avail' : 'spent',
      value: domainUses,
      max: 1,
      available: domainUses < 1,
    });

    const infinityDisabled = burnout > 0 || oppDomain > 0;
    const infinityReady = !infinityDisabled && !f.flags.infinityUsedThisTurn;
    items.push({
      key: 'gojo:infinity_tracker',
      label: `不可侵：${infinityDisabled ? '失效' : f.flags.infinityUsedThisTurn ? '本回合已用' : '就绪'}`,
      kind: 'form',
      placement: 'tracker',
      tone: infinityReady ? 'avail' : 'spent',
      available: infinityReady,
    });

    const purpleReady = Boolean(f.flags.gojoCastBlue && f.flags.gojoCastRed);
    items.push({
      key: 'gojo:purple',
      label: `六眼·茈：${f.flags.gojoCastBlue ? '苍✓' : '苍×'}/${f.flags.gojoCastRed ? '赫✓' : '赫×'}`,
      kind: 'resource',
      placement: 'tracker',
      tone: purpleReady ? 'avail' : 'spent',
      available: purpleReady,
    });

    return items;
  },

  sukuna: (f) => {
    const domainUses = f.counters.domainUses ?? 0;
    const fugaReady = Boolean(f.flags.sukunaFugaUnlocked && (f.counters.domainTurns ?? 0) > 0);
    return [
      {
        key: 'sukuna:domain_uses',
        label: `领域展开：${domainUses}/1`,
        kind: 'resource',
        placement: 'tracker',
        tone: domainUses < 1 ? 'avail' : 'spent',
        value: domainUses,
        max: 1,
        available: domainUses < 1,
      },
      {
        key: 'sukuna:fuga',
        label: `灶·「开」：${fugaReady ? '窗口就绪' : '未就绪'}`,
        kind: 'form',
        placement: 'tracker',
        tone: fugaReady ? 'avail' : 'spent',
        available: fugaReady,
      },
    ];
  },

  kyo: (f) => {
    const items: FighterDisplayStatusItem[] = [];
    if (f.counters.kyoDue) items.push(formPill('kyo:roll', '预掷骰 ' + f.counters.kyoRoll));
    if (f.flags.kyoReady) items.push(formPill('kyo:mu', '无式就绪'));
    return items;
  },
  ryu: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('ryu:stance', '架势（限一次）', !f.flags.ryuStanceUsed),
    ];
    if (f.flags.denjinCharge) {
      items.push(formPill('ryu:denjin', '电刃炼气'));
    }
    return items;
  },

  ken: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('ken:saved', '首次重击反制', !f.flags.saved),
    ];
    const run = f.counters.run ?? 0;
    if (run > 0) {
      items.push({
        key: 'ken:run',
        label: `疾驱 (+${run} ATK)`,
        kind: 'resource',
        placement: 'pill',
        tone: 'form',
        value: run,
        available: true,
      });
    }
    return items;
  },

  bison: (f) => {
    const items: FighterDisplayStatusItem[] = [
      safeguardItem('bison:saved', '不灭的恶意', !f.flags.saved),
    ];
    const timer = f.counters.timer ?? 0;
    if (timer > 0) {
      items.push({
        key: 'bison:bomb',
        label: `精神炸弹 (${timer}T)`,
        kind: 'resource',
        placement: 'pill',
        tone: 'form',
        value: timer,
        available: true,
      });
    }
    return items;
  },

  orochi: (f) => {
    const dice = f.publicDice;
    if (!dice) return [];
    const items = [
      formPill('orochi:cycle', '轮回 ' + (f.counters.cycles ?? 0) + '/3'),
      formPill('orochi:cap', dice.earth.length < 4 ? '伤害上限 ' + (5 + dice.earth.length) : '降临失稳', dice.earth.length < 4 ? 'form' : 'warn'),
    ];
    for (const [name, rolls] of [['八杰集', dice.remaining], ['天', dice.heaven], ['地', dice.earth]] as const) {
      items.push({ key: 'orochi:' + name, kind: 'resource', placement: 'tracker', tone: name === '地' ? 'warn' : 'form',
        label: name + ' · ' + (rolls.join(' / ') || '空') });
    }
    return items;
  },

  chris: (f) => {
    const c = f.counters;
    const shadows = [c.shadow, c.secondShadow].filter(Number.isFinite).join('、');
    const items = [formPill('chris:shadow', '残影 ' + (shadows || '无'))];
    if (c.moon) items.push(formPill('chris:moon', '月亮的空气 ' + c.moon + 'T'));
    if (c.twist) items.push(formPill('chris:twist', '扭曲的舞步 ' + c.twist + 'T · 锁定 ' + (c.lockedOpponentRoll ?? '待定')));
    if (f.flags.speedNext) items.push(formPill('chris:speed', '下回合 1d120'));
    if (f.flags.reverseNext) items.push(formPill('chris:reverse', '下回合交换基础 ATK'));
    if (f.flags.chrisUnavoidable) items.push(formPill('chris:shoot', '下次普通打击无法回避'));
    return items;
  },

  mai: (f) => {
    const items: FighterDisplayStatusItem[] = [];
    const flame = f.counters.flame ?? 0;
    if (flame > 0) {
      items.push({
        key: 'mai:flame',
        label: `焰 ×${flame}`,
        kind: 'resource',
        placement: 'pill',
        tone: 'form',
        value: flame,
        available: true,
      });
    }
    const kagerou = f.counters.kagerouBuffTurns ?? 0;
    if (kagerou > 0) {
      items.push({
        key: 'mai:kagerou',
        label: `阳炎余焰 (${kagerou}T)`,
        kind: 'form',
        placement: 'pill',
        tone: 'form',
        value: kagerou,
        available: true,
      });
    }
    return items;
  },

  retsu: (f) => (f.flags.shaoriReady ? [formPill('retsu:shaori', '消力')] : []),
  yujiro: (f) => [f.flags.demonBack ? formPill('yujiro:back', '鬼背') : formPill('yujiro:ease', '强者的余裕')],

  musashi: (f) => {
    const items: FighterDisplayStatusItem[] = [];
    if (f.flags.serious) {
      items.push(formPill('musashi:serious', '认真'));
    }
    const illusion = f.counters.musashiIllusion ?? 0;
    if (illusion > 0) {
      items.push({
        key: 'musashi:illusion',
        label: `斩击幻象 ×${illusion}`,
        kind: 'resource',
        placement: 'pill',
        tone: 'form',
        value: illusion,
        available: true,
      });
    }
    return items;
  },

  yuzuha: (f, opp) => {
    const items: FighterDisplayStatusItem[] = [];
    const legBroken = f.brokenLimbs.some((part) => part.endsWith('_leg'));
    const huajinReady = !legBroken && !f.flags.yuzuhaHuajinUsedThisTurn;
    items.push({
      key: 'yuzuha:huajin',
      label: `化劲：${legBroken ? '已失效（腿部受损）' : f.flags.yuzuhaHuajinUsedThisTurn ? '本回合已用' : '就绪'}`,
      kind: 'form',
      placement: 'tracker',
      tone: huajinReady ? 'avail' : 'spent',
      available: huajinReady,
    });
    const hpDiff = opp.maxHp - f.maxHp;
    if (hpDiff >= 5) {
      const atkBonus = Math.min(20, Math.floor(hpDiff / 5) * 5);
      items.push({
        key: 'yuzuha:queen_atk',
        label: `地下格斗女王 (+${atkBonus} ATK)`,
        kind: 'resource',
        placement: 'pill',
        tone: 'form',
        value: atkBonus,
        max: 20,
        available: true,
      });
    }
    return items;
  },

  ippo: (f) => {
    const items = [safeguardItem('ippo:challenge', '挑战者', !f.flags.ippoSaved)];
    if (f.flags.ippoRoll) items.push({
      key: 'ippo:roll', label: f.flags.ippoBrake ? '新型轮摆（急停可用）' : '轮摆',
      kind: 'form', placement: 'pill', tone: 'form',
    });
    return items;
  },

  sekiro: (f) => {
    const posture = f.counters.sekiroPosture ?? 0;
    const used = f.counters.sekiroResurrectCount ?? 0;
    const locked = Boolean(f.flags.sekiroResurrectLocked);
    const resurrectReady = used < 2 && !locked;
    const resurrectLabel =
      used >= 2
        ? '龙胤回生：已耗尽'
        : locked
          ? '龙胤回生：锁定中（需忍杀解锁）'
          : `龙胤回生：可用（剩余 ${2 - used} 次）`;
    return [
      {
        key: 'sekiro:posture',
        label: `躯干：${posture}/10`,
        kind: 'resource',
        placement: 'tracker',
        tone: posture >= 7 ? 'warn' : 'avail',
        value: posture,
        max: 10,
        available: posture < 10,
      },
      {
        key: 'sekiro:resurrect',
        label: resurrectLabel,
        kind: 'safeguard',
        placement: 'tracker',
        tone: resurrectReady ? 'avail' : used >= 2 ? 'spent' : 'warn',
        value: Math.max(0, 2 - used),
        max: 2,
        available: resurrectReady,
      },
    ];
  },
};

/** 跨角色或可能由对手施加的状态（例如领域、术式熔断、光我破绽） */
function getCrossFighterStatusItems(fighter: Readonly<FighterState>): FighterDisplayStatusItem[] {
  const items: FighterDisplayStatusItem[] = [];
  if (fighter.counters.infection) items.push({
    key: 'shared:infection', label: '感染 ' + fighter.counters.infection + '/5',
    kind: 'debuff', placement: 'pill', tone: 'warn', value: fighter.counters.infection, max: 5,
  });
  const domainTurns = fighter.counters.domainTurns ?? 0;
  if (domainTurns > 0) {
    items.push({
      key: 'shared:domain',
      label: `领域：${fighter.def.id === 'gojo' ? '无量空处' : '伏魔御厨子'} (${domainTurns}T)`,
      kind: 'form',
      placement: 'pill',
      tone: 'form',
      value: domainTurns,
      available: true,
    });
  }
  const burnoutTurns = fighter.counters.burnoutTurns ?? 0;
  if (burnoutTurns > 0) {
    items.push({
      key: 'shared:burnout',
      label: `术式熔断 (${burnoutTurns}T)`,
      kind: 'debuff',
      placement: 'pill',
      tone: 'warn',
      value: burnoutTurns,
      available: false,
    });
  }
  const kogaFlaw = fighter.counters.kogaFlawStacks ?? 0;
  if (kogaFlaw > 0) {
    items.push({
      key: 'shared:koga_flaw',
      label: `破绽 ×${kogaFlaw}`,
      kind: 'debuff',
      placement: 'pill',
      tone: 'warn',
      value: kogaFlaw,
      available: false,
    });
  }
  if (fighter.flags.sekiroPostureActive && fighter.def.id !== 'sekiro') {
    const posture = fighter.counters.sekiroPosture ?? 0;
    items.push({
      key: 'shared:sekiro_posture',
      label: `躯干：${posture}/10`,
      kind: 'resource',
      placement: 'tracker',
      tone: posture >= 7 ? 'warn' : 'avail',
      value: posture,
      max: 10,
      available: posture < 10,
    });
  }
  return items;
}

/**
 * 统一只读入口：根据自身与对手状态提取所有角色专属展示项。
 * 不改变战斗状态、不调用 canUse、不消耗随机数。
 */
export function getFighterStatusItems(
  fighter: Readonly<FighterState>,
  opponent: Readonly<FighterState>,
  providers: Record<string, FighterStatusProvider> = FIGHTER_STATUS_PROVIDERS,
): FighterDisplayStatusItem[] {
  const provider = providers[fighter.def.id];
  const raw: FighterDisplayStatusItem[] = [
    ...(provider ? provider(fighter, opponent) : []),
    ...getCrossFighterStatusItems(fighter),
  ];

  const seen = new Set<string>();
  const deduped: FighterDisplayStatusItem[] = [];
  for (const item of raw) {
    const label = item.label.trim();
    if (!label || seen.has(item.key)) continue;
    seen.add(item.key);
    deduped.push({ ...item, label });
  }
  return deduped;
}
