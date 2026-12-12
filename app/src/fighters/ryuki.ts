import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

const GAOH_ATTACK_SKILL_IDS = [
  'ryuki_earth_crouching',
  'ryuki_armor_clad_pierce',
  'ryuki_rakshasa_water_swallow',
] as const;

function getGaohThreshold(
  self: FighterState,
  skillId: string,
  baseThreshold: number,
): { threshold: number; firstCast: boolean } {
  const key = `gaohCast_${skillId}`;
  const count = self.counters[key] ?? 0;
  self.counters[key] = count + 1;
  if (count === 0) {
    return { threshold: baseThreshold + 20, firstCast: true };
  }
  return { threshold: Math.max(45, baseThreshold - 10 * count), firstCast: false };
}

function checkMurderousIntent(ctx: CombatContext, self: FighterState, reason?: string): void {
  if (self.flags.ryukiMurderousIntent) return;
  const lowHp = self.hp > 0 && self.hp <= 10;
  const perceivedTwice = (self.counters.ryukiPerceivedCount ?? 0) >= 2;
  if (lowHp || perceivedTwice) {
    self.flags.ryukiMurderousIntent = true;
    self.baseAtk += 10;
    self.basePerception = Math.max(0, self.basePerception - 10);
    const triggerText = reason ?? (perceivedTwice ? '主动攻击技累计被识破 2 次' : 'HP ≤ 10');
    ctx.log(
      'status',
      `【杀意·狐影破戒】触发（${triggerText}）！${self.def.name} 失去受击回避，基础察觉 -10（当前 ${self.basePerception}），基础 ATK +10（当前 ${self.baseAtk}），全部卧王流攻击技转为真实伤害并开始蚀刻对手受击表！`,
    );
  }
}

function onAttackSkillPerceived(ctx: CombatContext, self: FighterState): void {
  self.counters.ryukiPerceivedCount = (self.counters.ryukiPerceivedCount ?? 0) + 1;
  self.counters.ryukiVulnThisTurn = (self.counters.ryukiVulnThisTurn ?? 0) + 1;
  ctx.addNextTurnAtkMod(self, -15, '卧王流·招式看破');
  ctx.log(
    'status',
    `【卧王流暗杀术】招式被识破反噬！${self.def.name} 本回合受到的伤害 +1，下回合 ATK -15（累计被识破 ${self.counters.ryukiPerceivedCount} 次）！`,
  );
  checkMurderousIntent(ctx, self, '主动攻击技累计被识破 2 次');
}

function etchOpponentTable(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  count: number,
  reason: string,
): void {
  if (count <= 0 || ctx.state.finished) return;
  const prev = self.counters.ryukiEtchedSlots ?? 0;
  const next = Math.min(8, prev + count);
  if (next > prev) {
    self.counters.ryukiEtchedSlots = next;
    ctx.log(
      'status',
      `【${reason}】永久蚀刻 ${opponent.def.name} 受击表第 ${prev + 2}${next > prev + 1 ? `~${next + 1}` : ''} 格为【罗刹螺旋】（已蚀刻 ${next}/8 格）！`,
    );
  }
}

export const ryukiFighter: FighterDefinition = {
  id: 'ryuki',
  name: '卧王 龙鬼',
  title: '龙王',
  style: 'strike',
  baseAtk: 260,
  maxHp: 20,
  basePerception: 15,
  baseGrapple: 0,
  passives: [
    {
      name: '卧王流暗杀术',
      flavor: '本就不是为了比武而存在的武术',
      description: [
        '自身每个主动攻击技能本场首次施放（或经【空伏龙·萎缩】重置后首次施放）时，对手察觉识破阈值 +20。',
        '此后每重复施放过 1 次，该技能的识破阈值永久 -10（最低不低于 45）。',
        '自身主动攻击技能被对手识破时，本回合自身受到的伤害 +1，且下回合自身 ATK -15。',
        '未进入【杀意】状态时，自身受到的 1 个中伤害视为回避。',
      ].join('\n'),
    },
    {
      name: '杀意·狐影破戒',
      flavor: '果然……还是直接杀掉比较快。',
      description: [
        '基础 ATK +10，卧王流主动攻击技能转为真实伤害。',
        '每次主动攻击技能命中，将对手受击表中的 1 格改为发动【罗刹螺旋】。',
        '从第 2 格到第 9 格依次替换，跳过已替换的格位。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'ryuki_earth_crouching',
      name: '地伏龙',
      flavor: '来自视野最底部的突袭',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥65 则释放失败。',
        '释放成功时本回合获得 +15 额外 ATK，并造成 3+1d4 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_earth_crouching', 65);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_earth_crouching', name: '地伏龙', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) {
          onAttackSkillPerceived(ctx, self);
          return;
        }
        ctx.addTurnBonusAtk(self, 15, '地伏龙');
        const r = ctx.rng.d(4);
        const raw = 3 + r;
        const killer = Boolean(self.flags.ryukiMurderousIntent);
        ctx.log(
          'skill',
          `${self.def.name} 贴地突进【地伏龙】${firstCast ? '（初见奇袭）' : ''}！ATK +15，【3+1d4(${r})=${raw}】${killer ? '（杀意真伤）' : ''}`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: killer,
          label: killer ? '杀意·地伏龙' : '地伏龙',
        });
        if (killer && dealt > 0) {
          etchOpponentTable(ctx, self, opponent, 1, '杀意·狐影破戒');
        }
      },
    },
    {
      id: 'ryuki_armor_clad_pierce',
      name: '穿铠',
      flavor: '在零距离贯穿防御的寸劲',
      category: 'strike',
      ct: 4,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥65 则释放失败。',
        '释放成功造成 2+1d4 点真实伤害。',
        '若对手当前拥有护甲，击碎至多 3 点护甲并额外造成 2 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_armor_clad_pierce', 65);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_armor_clad_pierce', name: '穿铠', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) {
          onAttackSkillPerceived(ctx, self);
          return;
        }
        const r = ctx.rng.d(4);
        let raw = 2 + r;
        if (opponent.armor > 0) {
          const broken = Math.min(3, opponent.armor);
          opponent.armor -= broken;
          raw += 2;
          ctx.log('status', `【穿铠】击碎 ${opponent.def.name} ${broken} 点护甲（剩余 ${opponent.armor}），额外造成 2 点真实伤害！`);
        }
        ctx.log('skill', `${self.def.name} 施放【穿铠】${firstCast ? '（初见奇袭）' : ''}！【${raw}】点真实伤害`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '穿铠',
        });
        if (self.flags.ryukiMurderousIntent && dealt > 0) {
          etchOpponentTable(ctx, self, opponent, 1, '杀意·狐影破戒');
        }
      },
    },
    {
      id: 'ryuki_air_rending',
      name: '空伏龙·萎缩',
      flavor: '明明打中了……人呢？',
      category: 'status',
      phase: 'status',
      ct: 4,
      priority: 7,
      description: [
        '本回合受到的 1 个大伤害格和 1 个特大伤害格视为回避。',
        '若本回合成功回避，或未受到对手的非流血伤害，回合末获得以下效果。',
        '随机选 1 个已用过的卧王流主动攻击技能，下次施放视为首次施放。',
        '若尚未进入【杀意】，下回合额外 ATK +10。',
      ].join('\n'),
      execute: (ctx, self) => {
        self.flags.ryukiAirRendingThisTurn = true;
        ctx.log(
          'skill',
          `${self.def.name} 踏出【空伏龙·萎缩】步法！本回合 1 个大伤害与 1 个特大伤害视为回避！`,
        );
      },
    },
    {
      id: 'ryuki_rakshasa_water_swallow',
      name: '罗刹掌·水燕',
      flavor: '扭曲，然后折断。',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '仅在【杀意】下可用。',
        '对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '本回合额外 ATK +20，造成 5+1d4 点真实伤害，附加 2 回合流血和 1 次标准肢体破坏。',
        '额外将对手受击表的 2 个未替换格位改为发动【罗刹螺旋】。',
      ].join('\n'),
      canUse: (_ctx, self) => Boolean(self.flags.ryukiMurderousIntent),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_rakshasa_water_swallow', 70);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_rakshasa_water_swallow', name: '罗刹掌·水燕', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) {
          onAttackSkillPerceived(ctx, self);
          return;
        }
        ctx.addTurnBonusAtk(self, 20, '罗刹掌·水燕');
        const r = ctx.rng.d(4);
        const raw = 5 + r;
        ctx.log(
          'skill',
          `${self.def.name} 施放杀招【罗刹掌·水燕】${firstCast ? '（初见奇袭）' : ''}！ATK +20，【5+1d4(${r})=${raw}】真实伤害！`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '罗刹掌·水燕',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
          ctx.applyLimbBreak(opponent, undefined, 'major');
          etchOpponentTable(ctx, self, opponent, 3, '罗刹掌·水燕');
        }
      },
    },
    {
      id: 'ryuki_rakshasa_spiral',
      name: '罗刹螺旋',
      flavor: '残忍的螺旋',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·受击表替换',
      description: '造成 3 点真实伤害，并附加一次小型肢体破坏。',
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      self.flags.ryukiAirRendingThisTurn = false;
      self.flags.ryukiTookNonBleedDamageThisTurn = false;
      self.flags.ryukiDodgedThisTurn = false;
      self.counters.ryukiVulnThisTurn = 0;
      checkMurderousIntent(ctx, self);
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker') {
        const etched = Math.min(8, self.counters.ryukiEtchedSlots ?? 0);
        if (etched <= 0) return slots;
        const updated = slots.map((s) => ({ ...s }));
        for (let i = 0; i < etched; i++) {
          const idx = 1 + i; // slots 2..9
          updated[idx] = {
            ...updated[idx],
            kind: 'custom_skill',
            customId: 'ryuki_rakshasa_spiral',
            label: '罗刹螺旋',
            modifiedBy: '杀意·狐影破戒',
          };
        }
        return updated;
      }

      const updated = slots.map((s) => ({ ...s }));
      if (!self.flags.ryukiMurderousIntent) {
        const medIdx = updated.findIndex((s) => s.kind === 'medium');
        if (medIdx >= 0) {
          updated[medIdx] = {
            ...updated[medIdx],
            kind: 'dodge',
            label: '回避（卧王流）',
            modifiedBy: '卧王流暗杀术',
          };
        }
      }
      if (self.flags.ryukiAirRendingThisTurn) {
        const lgIdx = updated.findIndex((s) => s.kind === 'large');
        if (lgIdx >= 0) {
          updated[lgIdx] = {
            ...updated[lgIdx],
            kind: 'dodge',
            label: '回避（空伏龙）',
            modifiedBy: '空伏龙·萎缩',
          };
        }
        const xlIdx = updated.findIndex((s) => s.kind === 'xlarge');
        if (xlIdx >= 0) {
          updated[xlIdx] = {
            ...updated[xlIdx],
            kind: 'dodge',
            label: '回避（空伏龙）',
            modifiedBy: '空伏龙·萎缩',
          };
        }
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (ctx.state.finished || customId !== 'ryuki_rakshasa_spiral') return;
      ctx.log('skill', `【罗刹螺旋】蚀刻触发！对 ${opponent.def.name} 造成 3 点真实伤害并附加小型肢体破坏！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: 3,
        source: 'other',
        isTrueDamage: true,
        label: '罗刹螺旋',
      });
      if (!ctx.state.finished) {
        ctx.applyLimbBreak(opponent, undefined, 'minor');
      }
    },
    onDodge: (_ctx, self, _opp, role) => {
      if (role === 'defender') {
        self.flags.ryukiDodgedThisTurn = true;
      }
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'defender') return;
      const vuln = self.counters.ryukiVulnThisTurn ?? 0;
      if (vuln > 0) {
        modCtx.addBonus(vuln, '卧王流·招式看破');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (role !== 'defender' || ctx.state.finished) return;
      if (finalDamage > 0 && request.source !== 'bleed' && request.source !== 'self') {
        self.flags.ryukiTookNonBleedDamageThisTurn = true;
      }
      checkMurderousIntent(ctx, self);
    },
    // 空伏龙的随机重置与未进入杀意时的加攻共用回合末条件。没有可重置的技能时仍能获得加攻。
    onTurnEnd: (ctx, self) => {
      if (
        self.flags.ryukiAirRendingThisTurn &&
        (!self.flags.ryukiTookNonBleedDamageThisTurn || self.flags.ryukiDodgedThisTurn) &&
        !ctx.state.finished
      ) {
        const usedIds = GAOH_ATTACK_SKILL_IDS.filter(
          (id) => (self.counters[`gaohCast_${id}`] ?? 0) > 0,
        );
        if (usedIds.length > 0) {
          const pickedId = usedIds[ctx.rng.d(usedIds.length) - 1];
          self.counters[`gaohCast_${pickedId}`] = 0;
          const skillName = self.def.skills.find((s) => s.id === pickedId)?.name ?? pickedId;
          ctx.log(
            'status',
            `【空伏龙·萎缩】隐匿身形重置了【${skillName}】的“首次施放”状态（恢复初见 +20 识破阈值）！`,
          );
        }
        if (!self.flags.ryukiMurderousIntent) {
          ctx.addNextTurnAtkMod(self, 10, '空伏龙·萎缩');
          ctx.log('status', `【空伏龙·萎缩】蓄势待发，${self.def.name} 下回合获得 +10 额外 ATK！`);
        }
      }
    },
  },
};
