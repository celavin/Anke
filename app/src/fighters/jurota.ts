import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createJurotaTriangleGrapple(): GrappleSpec {
  return {
    id: 'jurota_triangle_choke',
    name: '柔道三角绞',
    duration: 3,
    escapeThreshold: 75,
    damagePerTurn: 2,
    atkPenaltyPerTurn: 4,
    onFinish: (ctx, controller, victim) => {
      if (ctx.state.finished) return;
      ctx.log('grapple', `【柔道三角绞】完整锁死！对 ${victim.def.name} 造成 6 点终结伤害并附加标准肢体破坏！`);
      ctx.dealDamage({
        attackerId: controller.side,
        defenderId: victim.side,
        amount: 6,
        source: 'grapple_finish',
        label: '柔道三角绞（终结）',
      });
      if (!ctx.state.finished) {
        ctx.applyLimbBreak(victim, undefined, 'major');
      }
    },
  };
}

function checkHybridMode(ctx: CombatContext, self: FighterState): void {
  if (self.flags.jurotaHybridMode) return;
  if ((self.hp > 0 && self.hp <= 14) || ctx.state.turn >= 6) {
    self.flags.jurotaHybridMode = true;
    self.baseAtk += 8;
    self.basePerception += 5;
    ctx.log(
      'status',
      `【柔打结合】解禁！${self.def.name} 基础 ATK +8（当前 ${self.baseAtk}），基础察觉 +5（当前 ${self.basePerception}），投技被识破时将顺势挥拳追击！`,
    );
  }
}

function triggerHybridFollowUp(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (!self.flags.jurotaHybridMode || self.flags.jurotaHybridStrikeUsedThisTurn || ctx.state.finished) {
    return;
  }
  self.flags.jurotaHybridStrikeUsedThisTurn = true;
  ctx.addTurnBonusAtk(self, 15, '柔打结合');
  ctx.log(
    'skill',
    `【柔打结合】发动！${self.def.name} 投技被防瞬间顺势挥拳，对 ${opponent.def.name} 造成 3 点打击伤害并获得 +15 本回合额外 ATK！`,
  );
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 3,
    source: 'other',
    label: '柔打结合（顺势挥拳）',
  });
}

function triggerCounterThrow(ctx: CombatContext, self: FighterState, opponent: FighterState, reason: string): void {
  if (!self.flags.jurotaCounterThrowThisTurn || self.flags.jurotaCounterThrowTriggered || ctx.state.finished) {
    return;
  }
  self.flags.jurotaCounterThrowTriggered = true;
  ctx.log(
    'skill',
    `【以静制动·反振】${reason}触发反摔！对 ${opponent.def.name} 造成 3 点投技伤害并使对手下回合 ATK -10！`,
  );
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 3,
    source: 'other',
    label: '以静制动·反振（反摔）',
  });
  if (!ctx.state.finished) {
    ctx.addNextTurnAtkMod(opponent, -10, '以静制动·反振');
  }
}

export const jurotaFighter: FighterDefinition = {
  id: 'jurota',
  name: '岚山 十郎太',
  title: '柔和之王',
  style: 'throw',
  baseAtk: 280,
  maxHp: 25,
  basePerception: 20,
  baseGrapple: 70,
  passives: [
    {
      name: '柔和之王·振',
      flavor: '指尖触及的瞬间，大地便已翻转',
      description:
        '自身投系技能伤害 +1，受到投技/组技伤害 -2；小伤害视为发动【轻振】；中伤害 +1 且使对手下回合 ATK -10；大伤害视为发动【重振】；特大伤害 +2 且对手抗异常察觉 ≤ 65 则眩晕，若未眩晕则永久降低对手 5 点基础 ATK。',
    },
    {
      name: '极速反振·铁壁体格',
      flavor: '纵受重击，柔道家的脊梁绝不弯曲',
      description:
        '受到的 1 个大伤害视为中伤害；对手回避自身攻击时视为发动【轻振】；本场首次 HP 归零时强行锁定 1 HP 并反摔对手造成 3 点无法回避的投技伤害。',
    },
    {
      name: '柔打结合',
      flavor: '为了胜利，我也将挥出拳头',
      description:
        '当自身 HP ≤ 14 或第 6 回合开始时自动解禁：基础 ATK +8、基础察觉 +5；投系技能被识破时改为顺势挥拳造成 3 点打击伤害并使本回合自身 ATK +15。',
    },
  ],
  defaultGrapple: () => createJurotaTriangleGrapple(),
  skills: [
    {
      id: 'jurota_swing',
      name: '神速之振',
      flavor: '连拳眼都无法捕捉的一瞬',
      category: 'throw',
      ct: 3,
      priority: 6,
      description:
        '本场首次施放不可被识破；后续施放时对手察觉 ≥ 85 才释放失败；造成 2+1d4 点投技伤害（计入被动后为 3+1d4）；【柔打结合】状态下本回合额外 +10 ATK。',
      execute: (ctx, self, opponent) => {
        const firstCast = !self.flags.jurotaSwingCastOnce;
        self.flags.jurotaSwingCastOnce = true;
        if (!firstCast) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'jurota_swing', name: '神速之振', category: 'throw' },
            85,
            '>=',
          );
          if (perceived) {
            triggerHybridFollowUp(ctx, self, opponent);
            return;
          }
        }
        if (self.flags.jurotaHybridMode) {
          ctx.addTurnBonusAtk(self, 10, '神速之振·柔打');
        }
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log(
          'skill',
          `${self.def.name} 指尖轻触发动【神速之振】${firstCast ? '（无起手首振）' : ''}！【2+1d4(${r})=${raw}】`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '神速之振',
        });
      },
    },
    {
      id: 'jurota_counter_swing',
      name: '以静制动·反振',
      flavor: '你先出手，我后发先至',
      category: 'status',
      phase: 'status',
      ct: 4,
      priority: 7,
      description:
        '本回合自身获得 1 点护甲且受到敌方非流血伤害 -1；若本回合对手打击/投系技能命中自身，或本回合拼点失利，立即反摔造成 3 点投技伤害并使对手下回合 ATK -10（每回合限 1 次）。',
      execute: (ctx, self) => {
        self.flags.jurotaCounterThrowThisTurn = true;
        self.armor += 1;
        ctx.log(
          'skill',
          `${self.def.name} 摆出【以静制动·反振】！获得 1 点护甲（当前 ${self.armor}），本回合敌方非流血伤害 -1，伺机反摔！`,
        );
      },
    },
    {
      id: 'jurota_hell_swing',
      name: '地狱之振',
      flavor: '全力扣摔，震碎意志',
      category: 'throw',
      ct: 5,
      priority: 5,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 85 则释放失败；成功时本回合 ATK +30 并造成 3+1d4 点投技伤害（计入被动后为 4+1d4）；若实际伤害 ≥ 7，使对手察觉 ≤ 60 时眩晕且下回合 ATK -15。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'jurota_hell_swing', name: '地狱之振', category: 'throw' },
          85,
          '>=',
        );
        if (perceived) {
          triggerHybridFollowUp(ctx, self, opponent);
          return;
        }
        ctx.addTurnBonusAtk(self, 30, '地狱之振');
        const r = ctx.rng.d(4);
        const raw = 3 + r;
        ctx.log('skill', `${self.def.name} 全力扣摔【地狱之振】！本回合 ATK +30，【3+1d4(${r})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '地狱之振',
        });
        if (dealt >= 7 && !ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -15, '地狱之振·震荡');
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 60) {
            ctx.log('status', `【地狱之振】重摔震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'jurota_triangle_choke',
      name: '柔道三角绞',
      flavor: '地面之上，同样无人能敌',
      category: 'grapple',
      ct: 6,
      priority: 4,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 70 则释放失败；成功拖入【柔道三角绞】持续 3 回合（挣脱阈值 75），每回合造成 2 点伤害并降低对手 4 点基础 ATK，完整结束时造成 6 点伤害并附加标准肢体破坏。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'jurota_triangle_choke', name: '柔道三角绞', category: 'grapple' },
          70,
          '>=',
        );
        if (perceived) return;
        ctx.startGrapple(self, opponent, createJurotaTriangleGrapple());
      },
    },
    {
      id: 'jurota_unpredictable_swing',
      name: '柔和之极·无拍子之振',
      flavor: '无起手、无预兆，柔和之极境',
      category: 'throw',
      ct: 8,
      oncePerMatch: true,
      unblockable: true,
      priority: 8,
      description:
        '一场限一次，无法被封锁/破解且免除对手察觉判定；造成 6+1d4 点真实投技伤害，并使自身本回合 ATK 拼点自动胜利。',
      execute: (ctx, self, opponent) => {
        const r = ctx.rng.d(4);
        const raw = 6 + r;
        self.flags.autoWinClashThisTurn = true;
        ctx.log('skill', `${self.def.name} 发动奥义【柔和之极·无拍子之振】！必定命中【6+1d4(${r})=${raw}】真伤，本回合拼点自动胜利！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          isTrueDamage: true,
          label: '柔和之极·无拍子之振',
        });
      },
    },
    {
      id: 'jurota_light_swing',
      name: '轻振',
      flavor: '顺势一拂，已失重心',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·小伤害 / 对手回避',
      description: '瞬发摔投，对对手造成 2 点无法回避的投技伤害。',
      execute: () => {},
    },
    {
      id: 'jurota_heavy_swing',
      name: '重振',
      flavor: '倾尽柔道之重',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·大伤害',
      description: '猛烈砸地，对对手造成 4 点投技伤害；随后对手进行抗异常察觉判定，≤ 55 则陷入眩晕。',
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      self.flags.jurotaCounterThrowThisTurn = false;
      self.flags.jurotaCounterThrowTriggered = false;
      self.flags.jurotaHybridStrikeUsedThisTurn = false;
      checkHybridMode(ctx, self);
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) => {
          if (s.kind === 'small') {
            return { ...s, kind: 'custom_skill', customId: 'jurota_light_swing', label: '轻振（2点投技）', modifiedBy: '柔和之王·振' };
          }
          if (s.kind === 'large') {
            return { ...s, kind: 'custom_skill', customId: 'jurota_heavy_swing', label: '重振（4点投技+眩晕）', modifiedBy: '柔和之王·振' };
          }
          return s;
        });
      }
      const updated = slots.map((s) => ({ ...s }));
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'medium', label: '中伤害（受身卸力）', modifiedBy: '极速反振·铁壁体格' };
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (ctx.state.finished) return;
      if (customId === 'jurota_light_swing') {
        ctx.log('skill', `【柔和之王·轻振】瞬发摔投，对 ${opponent.def.name} 造成 2 点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '轻振',
        });
      } else if (customId === 'jurota_heavy_swing') {
        ctx.log('skill', `【柔和之王·重振】猛烈砸地，对 ${opponent.def.name} 造成 4 点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'other',
          label: '柔和之王·重振',
        });
        if (!ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 55) {
            ctx.log('status', `【重振】震晕判定：${opponent.def.name} 察觉【${check.total} ≤ 55】，陷入眩晕！`);
            ctx.applyStun(opponent, 'strike');
          }
        }
      }
    },
    onBeforeDodgeResolve: (ctx, attacker, defender) => {
      if (ctx.state.finished) return;
      ctx.log('skill', `【极速反振】${attacker.def.name} 顺势抓住衣领发动【轻振】，对 ${defender.def.name} 造成 2 点投技伤害！`);
      ctx.dealDamage({
        attackerId: attacker.side,
        defenderId: defender.side,
        amount: 2,
        source: 'other',
        label: '极速反振·衣领轻振',
      });
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.source === 'throw_skill') {
          modCtx.addBonus(1, '柔和之王·振');
        }
        if (modCtx.request.tier === 'medium') {
          modCtx.addBonus(1, '柔和之王·振');
        } else if (modCtx.request.tier === 'xlarge') {
          modCtx.addBonus(2, '柔和之王·振');
        }
        return;
      }
      if (
        modCtx.request.source === 'throw_skill' ||
        modCtx.request.source === 'grapple_tick' ||
        modCtx.request.source === 'grapple_finish'
      ) {
        modCtx.addReduction(2, '柔和之王·柔道抗性');
      }
      if (
        self.flags.jurotaCounterThrowThisTurn &&
        modCtx.request.source !== 'bleed' &&
        modCtx.request.source !== 'self'
      ) {
        modCtx.addReduction(1, '以静制动·反振');
      }
    },
    onClashResolved: (ctx, self, opponent, info) => {
      if (!info.won) {
        triggerCounterThrow(ctx, self, opponent, '拼点失利');
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (role !== 'defender' || ctx.state.finished) return;
      checkHybridMode(ctx, self);
      if ((request.source === 'strike_skill' || request.source === 'throw_skill') && finalDamage > 0) {
        triggerCounterThrow(ctx, self, opponent, '硬吃技能');
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'medium') {
        ctx.addNextTurnAtkMod(opponent, -10, '柔和之王·失衡');
      } else if (tier === 'xlarge') {
        const check = ctx.rollPerceptionFor(opponent, 'anti_status');
        if (check.total <= 65) {
          ctx.log('status', `【柔和之王·振】重摔震晕：${opponent.def.name} 察觉【${check.total} ≤ 65】，陷入眩晕！`);
          ctx.applyStun(opponent, 'strike');
        } else {
          opponent.baseAtk = Math.max(1, opponent.baseAtk - 5);
          ctx.log('status', `【柔和之王·振】重摔挫伤：${opponent.def.name} 基础 ATK 永久 -5（当前 ${opponent.baseAtk}）！`);
        }
      }
    },
    onLethal: (ctx, self, opponent) => {
      if (self.flags.jurotaLethalSaved) return false;
      self.flags.jurotaLethalSaved = true;
      self.hp = 1;
      ctx.log('status', `【极速反振·执念】${self.def.name} 濒死强行锁定 1 HP，并反手发动【神速之振】（3 点投技伤害）！`);
      checkHybridMode(ctx, self);
      if (!ctx.state.finished) {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'other',
          label: '神速之振（执念反振）',
        });
      }
      return true;
    },
  },
};
