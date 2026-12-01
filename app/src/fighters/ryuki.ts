import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function getGaohThreshold(
  self: FighterState,
  skillId: string,
  baseThreshold: number,
): { threshold: number; firstCast: boolean } {
  const key = `gaohCast_${skillId}`;
  const count = self.counters[key] ?? 0;
  self.counters[key] = count + 1;
  if (count === 0) {
    return { threshold: baseThreshold + 15, firstCast: true };
  }
  return { threshold: Math.max(5, baseThreshold - 5), firstCast: false };
}

function checkMurderousIntent(ctx: CombatContext, self: FighterState): void {
  if (self.flags.ryukiMurderousIntent) return;
  if (self.hp > 0 && self.hp <= 12) {
    self.flags.ryukiMurderousIntent = true;
    self.baseAtk += 10;
    self.basePerception = Math.max(0, self.basePerception - 5);
    ctx.log(
      'status',
      `【杀意解放·罗刹之影】触发！${self.def.name} 基础 ATK +10（当前 ${self.baseAtk}），基础察觉 -5（当前 ${self.basePerception}），所有主动攻击技伤害 +1 并转为真实伤害！`,
    );
  }
}

export const ryukiFighter: FighterDefinition = {
  id: 'ryuki',
  name: '卧王 龙鬼',
  title: '龙王',
  style: 'strike',
  baseAtk: 265,
  maxHp: 21,
  basePerception: 15,
  baseGrapple: 0,
  passives: [
    {
      name: '卧王流暗杀术',
      flavor: '死角之中，一击毙命',
      description:
        '每个主动攻击技能本场首次施放时，对手察觉识破阈值 +15；第 2 次起阈值 -5。自身受到的 1 个中伤害视为回避；自身造成的小伤害视为中伤害，中伤害附加 1 回河流血，大伤害 +2，特大伤害 +1 并附加小型肢体破坏。',
    },
    {
      name: '杀意解放·罗刹之影',
      flavor: '反正……都是“虫”吧？',
      description:
        '当前 HP ≤ 12 时自动进入【杀意】状态：基础 ATK +10、基础察觉 -5，所有主动攻击技能伤害 +1 且转为真实伤害，解除【罗刹掌】回合限制。本场首次致命伤害时强行回避并锁定 1 HP（若未开启【杀意】则同步触发）。',
    },
  ],
  skills: [
    {
      id: 'ryuki_earth_crouching',
      name: '地伏龙',
      flavor: '贴地突进，难以察觉',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，基础 ≥ 70 失败（首次 ≥ 85，后续 ≥ 65）；成功时本回合 ATK +15 并造成 2+1d4 点打击伤害；【杀意】状态下叠加【瞬】，本回合拼点落后可重掷 1 次且伤害 +1 转为真伤。',
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_earth_crouching', 70);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_earth_crouching', name: '地伏龙', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 15, '地伏龙');
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        const killer = Boolean(self.flags.ryukiMurderousIntent);
        if (killer) {
          self.counters.ryukiBlinkRerollLeft = (self.counters.ryukiBlinkRerollLeft ?? 0) + 1;
        }
        ctx.log(
          'skill',
          `${self.def.name} 贴地突进【地伏龙】${firstCast ? '（初见奇袭）' : ''}！ATK +15，【2+1d4(${r})=${raw}】${killer ? '（杀意·瞬：可重掷拼点，真伤+1）' : ''}`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: killer,
          label: killer ? '杀意·地伏龙' : '地伏龙',
        });
      },
    },
    {
      id: 'ryuki_armor_clad_pierce',
      name: '穿铠',
      flavor: '纵使硬如铁甲，亦能贯穿',
      category: 'strike',
      ct: 4,
      priority: 5,
      description:
        '对手进行 1d100 察觉判定，基础 ≥ 70 失败（首次 ≥ 85，后续 ≥ 65）；成功造成 2+1d4 点真实伤害，若对手拥有护甲则击碎至多 3 点护甲并额外造成 1 点真实伤害。',
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_armor_clad_pierce', 70);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_armor_clad_pierce', name: '穿铠', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(4);
        let raw = 2 + r;
        const hadArmor = opponent.armor > 0;
        if (hadArmor) {
          const broken = Math.min(3, opponent.armor);
          opponent.armor -= broken;
          raw += 1;
          ctx.log('status', `【穿铠】击碎 ${opponent.def.name} ${broken} 点护甲（剩余 ${opponent.armor}），伤害额外 +1！`);
        }
        ctx.log('skill', `${self.def.name} 施放【穿铠】${firstCast ? '（初见奇袭）' : ''}！【${raw}】点真实伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '穿铠',
        });
      },
    },
    {
      id: 'ryuki_air_rending',
      name: '空伏龙·萎缩',
      flavor: '步法轻灵，虚实难辨',
      category: 'status',
      phase: 'status',
      ct: 4,
      priority: 7,
      description:
        '本回合自身受到的 1 个中伤害与 1 个大伤害视为回避；本回合自身每次成功回避对手攻击后，立即对对手反刺造成 3 点打击伤害（【杀意】状态下转为真实伤害）。',
      execute: (ctx, self) => {
        self.flags.ryukiAirRendingThisTurn = true;
        ctx.log(
          'skill',
          `${self.def.name} 踏出【空伏龙·萎缩】步法！本回合 1 个中/大伤害视为回避，成功回避后立即反刺 3 点伤害！`,
        );
      },
    },
    {
      id: 'ryuki_rakshasa_palm',
      name: '罗刹掌（狐影融合）',
      flavor: '螺旋劲力，扭曲血肉',
      category: 'strike',
      ct: 5,
      priority: 6,
      description:
        '未进【杀意】需第 4 回合起可用，进入【杀意】后无回合限制；基础 ≥ 75 失败（首次 ≥ 90，后续 ≥ 70）；造成 3+1d3 点真实伤害并附加小型肢体破坏（【杀意】下升级为标准肢体破坏）。',
      canUse: (ctx, self) => Boolean(self.flags.ryukiMurderousIntent) || ctx.state.turn >= 4,
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getGaohThreshold(self, 'ryuki_rakshasa_palm', 75);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_rakshasa_palm', name: '罗刹掌（狐影融合）', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        const killer = Boolean(self.flags.ryukiMurderousIntent);
        ctx.log(
          'skill',
          `${self.def.name} 拍出【罗刹掌（狐影融合）】${firstCast ? '（初见奇袭）' : ''}！【3+1d3(${r})=${raw}】真实伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '罗刹掌（狐影融合）',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, undefined, killer ? 'major' : 'minor');
        }
      },
    },
    {
      id: 'ryuki_water_swallow',
      name: '卧王流·水燕',
      flavor: '不留活口',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      priority: 7,
      description:
        '一场限一次；对手察觉 ≥ 90 才释放失败；本回合 ATK +25，造成 4+1d4 点打击伤害并附加 2 回河流血。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'ryuki_water_swallow', name: '卧王流·水燕', category: 'strike' },
          90,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 25, '卧王流·水燕');
        const r = ctx.rng.d(4);
        const raw = 4 + r;
        const killer = Boolean(self.flags.ryukiMurderousIntent);
        ctx.log('skill', `${self.def.name} 施放必杀连击【卧王流·水燕】！ATK +25，【4+1d4(${r})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: killer,
          label: '卧王流·水燕',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      },
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      self.flags.ryukiAirRendingThisTurn = false;
      self.counters.ryukiBlinkRerollLeft = 0;
      checkMurderousIntent(ctx, self);
    },
    onRerollClash: (ctx, self) => {
      if ((self.counters.ryukiBlinkRerollLeft ?? 0) > 0) {
        self.counters.ryukiBlinkRerollLeft -= 1;
        const reroll = ctx.rng.d(self.def.combatDieSides ?? 100);
        ctx.log('clash', `${self.def.name} 发动狐影流【瞬】重掷拼点 → 新出目 ${reroll}！`);
        return reroll;
      }
      return undefined;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) =>
          s.kind === 'small'
            ? { ...s, kind: 'medium', label: '中伤害（卧王流）', modifiedBy: '卧王流暗杀术' }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      const medIdx = updated.findIndex((s) => s.kind === 'medium');
      if (medIdx >= 0) {
        updated[medIdx] = { ...updated[medIdx], kind: 'dodge', label: '回避（卧王流）', modifiedBy: '卧王流暗杀术' };
      }
      if (self.flags.ryukiAirRendingThisTurn) {
        const medIdx2 = updated.findIndex((s) => s.kind === 'medium');
        if (medIdx2 >= 0) {
          updated[medIdx2] = { ...updated[medIdx2], kind: 'dodge', label: '回避（空伏龙）', modifiedBy: '空伏龙·萎缩' };
        }
        const lgIdx = updated.findIndex((s) => s.kind === 'large');
        if (lgIdx >= 0) {
          updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（空伏龙）', modifiedBy: '空伏龙·萎缩' };
        }
      }
      return updated;
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role !== 'defender' || !self.flags.ryukiAirRendingThisTurn || ctx.state.finished) return;
      const killer = Boolean(self.flags.ryukiMurderousIntent);
      ctx.log(
        'skill',
        `【空伏龙·萎缩】回避瞬间反刺！对 ${opponent.def.name} 造成 3 点${killer ? '真实' : '打击'}伤害！`,
      );
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: 3,
        source: 'other',
        isTrueDamage: killer,
        label: '空伏龙·萎缩（反刺）',
      });
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'attacker') return;
      if (modCtx.request.tier === 'large') {
        modCtx.addBonus(2, '卧王流暗杀术');
      } else if (modCtx.request.tier === 'xlarge') {
        modCtx.addBonus(1, '卧王流暗杀术');
      }
      if (self.flags.ryukiMurderousIntent && modCtx.request.source === 'strike_skill') {
        modCtx.addBonus(1, '杀意解放');
        modCtx.request.isTrueDamage = true;
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'medium') {
        ctx.applyBleed(opponent, 1, self);
      } else if (tier === 'xlarge') {
        ctx.log('limb_break', `【卧王流暗杀术】致命要害打击，触发小型肢体破坏！`);
        ctx.applyLimbBreak(opponent, undefined, 'minor');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _finalDamage, _req, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        checkMurderousIntent(ctx, self);
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.ryukiLethalSaved) return false;
      self.flags.ryukiLethalSaved = true;
      self.hp = 1;
      ctx.log('status', `【杀意解放·罗刹之影】发动！${self.def.name} 强行回避致命伤害，锁定 1 HP！`);
      checkMurderousIntent(ctx, self);
      return true;
    },
  },
};
