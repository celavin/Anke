import { canSealSkill } from '../engine/skillSeal';
import { reduceBaseAtk } from '../engine/baseAtk';
import type {
  CombatContext,
  DamageTier,
  FighterDefinition,
  FighterState,
  GrappleSpec,
} from '../engine/types';

function createKanohMartialGrapple(): GrappleSpec {
  return {
    id: 'kanoh_martial_grapple',
    name: '综合组技',
    duration: 5,
    escapeThreshold: 70,
    damagePerTurn: 2,
    atkPenaltyPerTurn: 3,
    onFinish: (ctx: CombatContext, controller: FighterState, victim: FighterState) => {
      ctx.dealDamage({
        attackerId: controller.side,
        defenderId: victim.side,
        amount: 8,
        source: 'grapple_finish',
        label: '综合组技（终结）',
      });
      if (!ctx.state.finished) {
        reduceBaseAtk(ctx, victim, 10);
        ctx.log('grapple', `【综合组技】终结，${victim.def.name} 基础 ATK -10（当前 ${victim.baseAtk}）！`);
      }
    },
  };
}

function getWeakpointKey(tier: DamageTier): string {
  return `kanohMartialWeakpoint_${tier}`;
}

function getTierLabel(tier: DamageTier): string {
  switch (tier) {
    case 'small':
      return '小伤害';
    case 'medium':
      return '中伤害';
    case 'large':
      return '大伤害';
    case 'xlarge':
      return '特大伤害';
  }
}

// 只比较主动技能的剩余冷却。并列时按技能列表顺序取第一项，无候选则跳过。
function advanceNextSkillCooldown(ctx: CombatContext, self: FighterState): void {
  const candidates = self.def.skills
    .filter((s) => !s.passiveOnly && (self.skillCooldowns[s.id] ?? 0) > 0)
    .sort((a, b) => (self.skillCooldowns[a.id] ?? 0) - (self.skillCooldowns[b.id] ?? 0));

  if (candidates.length === 0) return;
  const target = candidates[0];
  const prev = self.skillCooldowns[target.id] ?? 0;
  self.skillCooldowns[target.id] = Math.max(0, prev - 1);
  ctx.log(
    'skill',
    `【武】小伤害节奏衔接！${self.def.name} 的【${target.name}】冷却提前 1 回合（${prev} → ${self.skillCooldowns[target.id]}）！`,
  );
}

function triggerPassiveDragonShot(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  incomingName: string,
): boolean {
  if (ctx.state.finished) return false;
  if (self.flags.kanohMartialDragonShotPassiveUsed) return false;
  if (ctx.areSkillsSealed(self) || self.sealedSkillIds.includes('kanoh_martial_dragon_shot')) {
    return false;
  }

  self.flags.kanohMartialDragonShotPassiveUsed = true;
  const isFirstEver = !self.flags.kanohMartialDragonShotUsedOnce;
  self.flags.kanohMartialDragonShotUsedOnce = true;

  ctx.log(
    'skill',
    `${self.def.name} 面对【${incomingName}】近身反击，被动发动【龙弹】！`,
  );

  if (isFirstEver) {
    if (!opponent.seenSkillIds.includes('kanoh_martial_dragon_shot')) {
      opponent.seenSkillIds.push('kanoh_martial_dragon_shot');
    }
    ctx.log('skill', `【龙弹】首次发动无法被察觉！`);
  } else {
    const perceived = ctx.checkSkillPerception(
      self,
      opponent,
      { id: 'kanoh_martial_dragon_shot', name: '龙弹', category: 'strike' },
      80,
      '>=',
    );
    if (perceived) {
      ctx.log('skill', `被动【龙弹】被 ${opponent.def.name} 识破避开，未能打断【${incomingName}】！`);
      return false;
    }
  }

  ctx.log('skill', `被动【龙弹】零距离命中，造成 6 点伤害并强行中断【${incomingName}】！`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 6,
    source: 'strike_skill',
    label: '龙弹（反击）',
  });
  return true;
}

export const kanohMartialFighter: FighterDefinition = {
  id: 'kanoh_martial',
  hasThrowResistance: true,
  name: '加纳 咢【武】',
  title: '道之极致',
  style: 'hybrid',
  baseAtk: 280,
  maxHp: 30, // 26 (+4)
  basePerception: 25, // 20 (+5)
  baseGrapple: 60,
  passives: [
    {
      name: '第五代灭堂之牙',
      flavor: '最强之牙',
      description: [
        '最大 HP +4（已计入面板）。',
        '自身造成的所有伤害 +1，受到的所有伤害 -1。',
        '当前 HP ≥ 16 时，每次受击前获得 1 点护甲。',
        '首次陷入眩晕时直接解除。',
        '首次即将受到致命伤害前获得 4 点护甲，随后每次受到致命伤害前获得 1 点护甲。',
        '每次因对手组技降低 ATK 时，自身基础 ATK +2。',
        '受到打击或投技技能伤害时，伤害额外 -1 并在受击后获得 1 点护甲。',
      ].join('\n'),
    },
    {
      name: '无形',
      flavor: '应激反应',
      description: [
        '获得【量身定制·无形】。',
        '受到打击或投技技能影响 3 回合后，基础 ATK +3（首次适应额外对技能察觉 +10）。',
      ].join('\n'),
    },
    {
      name: '武',
      flavor: '道之极致',
      description: [
        '基础察觉 +5（已计入面板）。',
        '拼点胜利时，下回合 ATK 加上本次拼点的胜负差值。',
        '拼点失败时，对手下回合 ATK -10。',
        '小伤害 +1，并使冷却中最先就绪的主动技能提前 1 回合。',
        '中伤害 +2，对手基础察觉和基础 ATK 永久 -2。',
        '大伤害 +3，下回合【先之先】的判定范围扩大至 15。',
        '特大伤害改为发动【战垒·无形】。',
        '获得【先之先】【龙弹】。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createKanohMartialGrapple(),
  customGrapples: {
    kanoh_martial_grapple: () => createKanohMartialGrapple(),
  },
  skills: [
    {
      id: 'kanoh_martial_pre_initiative',
      name: '先之先',
      flavor: '掌握最正确的答案',
      category: 'status',
      passiveOnly: true,
      unblockable: true,
      triggerLabel: '常驻被动·无法封锁',
      description: [
        '对看过一次的对手技能，自身察觉 +10。',
        '拼点前掷 1d100，若出目与任一方 ATK 出目相差 ≤ 12（大伤害后下回合扩至 15）则自动胜利。',
        '当对手本回合获得额外 ATK 时，获得 +20 额外 ATK。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kanoh_martial_weakpoint',
      name: '弱点抓捕·无形',
      flavor: '比起自我的蛮力，不如对技与心的信念。',
      category: 'status',
      phase: 'status',
      ct: 5,
      priority: 6,
      description: [
        '降低对手本回合 40 点 ATK。',
        '本回合成功打击对手后，使对手本场后续受到该档位打击的伤害永久 +1（可叠加）。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(opponent, -40, '弱点抓捕·无形');
        self.flags.weakpointCaptureThisTurn = true;
        ctx.log(
          'skill',
          `【弱点抓捕·无形】发动！${opponent.def.name} 本回合 ATK -40，且本回合受击档位将永久易伤 +1！`,
        );
      },
    },
    {
      id: 'kanoh_martial_dragon_shot',
      name: '龙弹',
      flavor: '被龙所吞噬吧',
      category: 'strike',
      phase: 'main',
      ct: 9,
      priority: 8,
      description: [
        '首次发动时无法被察觉（后续需对手察觉 ≥ 80 识破）。',
        '本场首次受到投/组系技能影响时可被动反击造成 6 点伤害并中断对手技能。',
        '主动发动造成 9 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const isFirstEver = !self.flags.kanohMartialDragonShotUsedOnce;
        self.flags.kanohMartialDragonShotUsedOnce = true;

        if (isFirstEver) {
          if (!opponent.seenSkillIds.includes('kanoh_martial_dragon_shot')) {
            opponent.seenSkillIds.push('kanoh_martial_dragon_shot');
          }
          ctx.log('skill', `【龙弹】首次主动击发，无法被常规察觉！`);
        } else {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'kanoh_martial_dragon_shot', name: '龙弹', category: 'strike' },
            80,
            '>=',
          );
          if (perceived) return;
        }

        ctx.log('skill', `【龙弹】零距离爆发！（9 点真实伤害）`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 9,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '龙弹',
        });
      },
    },
    {
      id: 'kanoh_martial_tailor_made',
      name: '量身定制·无形',
      flavor: '完美掌控',
      category: 'status',
      phase: 'main',
      oncePerMatch: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '第 10 回合起可用。',
        '随机封印对手 1 个可封锁的主动技能，持续至本场结束。',
        '自身基础 ATK +20，造成 3+1d6 点打击伤害。',
      ].join('\n'),
      canUse: (ctx) => ctx.state.turn >= 10,
      execute: (ctx, self, opponent) => {
        const sealable = opponent.def.skills.filter(
          (s) => canSealSkill(opponent, s),
        );
        if (sealable.length > 0) {
          const picked = sealable[ctx.rng.d(sealable.length) - 1];
          opponent.sealedSkillIds.push(picked.id);
          ctx.log('skill', `【量身定制·无形】封印了 ${opponent.def.name} 的【${picked.name}】！`);
        }
        self.baseAtk += 20;
        const dmg = 3 + ctx.rng.d(6);
        ctx.log('skill', `${self.def.name} 基础 ATK +20（${self.baseAtk}），量身反击造成 ${dmg} 点伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '量身定制·无形',
        });
      },
    },
    {
      id: 'kanoh_martial_fortress',
      name: '战垒·无形',
      flavor: '进攻就是最好的防守',
      category: 'status',
      passiveOnly: true,
      unblockable: true,
      triggerLabel: '【武】判定·特大伤害',
      description: [
        '使对手基础 ATK -5。',
        '若自身 HP > 对手，造成 4 点打击技能伤害。',
        '否则自身获得 4 点护甲。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kanoh_martial_grapple',
      name: '综合组技',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '默认组技',
      description: [
        '持续 5 回合。对手察觉判定 > 70 时挣脱。',
        '每回合造成 2 点伤害，对手基础 ATK -3。',
        '完整终结时造成 8 点伤害，对手基础 ATK -10。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.autoCleanseFirstStun = true;
      self.flags.senseFirstSeenBonus = true;
      self.counters.senseFirstSeenBonusAmount = 10;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.weakpointCaptureThisTurn = false;
      self.flags.preInitiativeRange15ThisTurn = Boolean(self.flags.nextTurnPreInitiativeRange15);
      self.flags.nextTurnPreInitiativeRange15 = false;
    },
    onPostSkillPhase: (ctx, self, opponent) => {
      const hasNonPreInitBonus = opponent.turnBonusAtkItems.some(
        (item) => item.amount > 0 && !item.source.startsWith('先之先'),
      );
      if (hasNonPreInitBonus) {
        ctx.addTurnBonusAtk(self, 20, '先之先·应敌加攻');
        ctx.log('skill', `【先之先】看穿对手增益，${self.def.name} 本回合额外 ATK +20！`);
      }
    },
    onPredictClash: (ctx, self, _opp, rollA, rollB) => {
      ctx.observeSkill(self, 'kanoh_martial_pre_initiative');
      const range = self.flags.preInitiativeRange15ThisTurn ? 15 : 12;
      const pred = ctx.rng.d(100);
      const diff = Math.min(Math.abs(pred - rollA), Math.abs(pred - rollB));
      if (diff <= range) {
        ctx.log(
          'info',
          `${self.def.name}【先之先】预测骰【1d100：${pred}】命中出目（${rollA} / ${rollB}，相差≤${range}）！`,
        );
        return { hit: true, diff };
      }
      ctx.log(
        'info',
        `${self.def.name}【先之先】预测骰【1d100：${pred}】未命中（${rollA} / ${rollB}，范围≤${range}）`,
      );
      return { hit: false, diff };
    },
    onClashResolved: (ctx, self, opponent, info) => {
      if (info.won) {
        if (info.overflow > 0) {
          ctx.addNextTurnAtkMod(self, info.overflow, '武（溢出ATK）');
          ctx.log(
            'info',
            `【武】拼点获胜，${self.def.name} 下回合继承溢出 ATK +${info.overflow}！`,
          );
        }
      } else {
        ctx.addNextTurnAtkMod(opponent, -10, '武（反制降攻）');
        ctx.log(
          'info',
          `【武】以退为进，${opponent.def.name} 下回合 ATK -10！`,
        );
      }
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) => {
        if (s.kind === 'xlarge') {
          return {
            ...s,
            kind: 'custom_skill',
            label: '战垒·无形',
            customId: 'kanoh_martial_fortress',
            modifiedBy: '武',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'kanoh_martial_fortress') {
        reduceBaseAtk(ctx, opponent, 5);
        if (self.hp > opponent.hp) {
          ctx.log(
            'skill',
            `【战垒·无形】发动！${opponent.def.name} 基础 ATK -5（当前 ${opponent.baseAtk}），${self.def.name} 血量占优，追击造成 4 点伤害！`,
          );
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 4,
            source: 'strike_skill',
            label: '战垒·无形',
          });
        } else {
          self.armor += 4;
          ctx.log(
            'skill',
            `【战垒·无形】发动！${opponent.def.name} 基础 ATK -5（当前 ${opponent.baseAtk}），${self.def.name} 获得 4 点护甲（当前 ${self.armor}）！`,
          );
        }
      }
    },
    onBeforeSkillCast: (ctx, caster, self, skill) => {
      if (skill.category === 'throw' || skill.category === 'grapple') {
        const blocked = triggerPassiveDragonShot(ctx, self, caster, skill.name);
        if (blocked) return false;
      }
      return true;
    },
    onBeforeGrappleStart: (ctx, self, controller, spec) => {
      const blocked = triggerPassiveDragonShot(ctx, self, controller, spec.name);
      if (blocked) return 'block';
      return null;
    },
    onDirectSkillIncoming: (ctx, self, attacker, req) => {
      if (req.source === 'throw_skill' && !req.uncounterable) {
        const blocked = triggerPassiveDragonShot(ctx, self, attacker, req.label);
        if (blocked) return true;
      }
      return false;
    },
    onBeforeLethalDamage: (ctx, self) => {
      if (!self.flags.kanohPreLethalArmorUsed) {
        self.flags.kanohPreLethalArmorUsed = true;
        self.armor += 4;
        ctx.log('status', `【第五代灭堂之牙】首次致命危机前获得 +4 护甲（当前 ${self.armor}）！`);
      } else {
        self.armor += 1;
        ctx.log('status', `【第五代灭堂之牙】致命危机前获得 +1 护甲（当前 ${self.armor}）！`);
      }
    },
    onGrappleAtkReduced: (ctx, self) => {
      self.baseAtk += 2;
      ctx.log('info', `【第五代灭堂之牙】在绞技中适应，基础 ATK +2（当前 ${self.baseAtk}）`);
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        modCtx.addBonus(1, '第五代灭堂之牙·全伤加成');
        const tier = modCtx.request.tier;
        if (tier) {
          if (tier === 'small') modCtx.addBonus(1, '武·小伤加伤');
          else if (tier === 'medium') modCtx.addBonus(2, '武·中伤加伤');
          else if (tier === 'large') modCtx.addBonus(3, '武·大伤加伤');

          const wpStacks = opponent.counters[getWeakpointKey(tier)] ?? 0;
          if (wpStacks > 0) {
            modCtx.addBonus(wpStacks, '弱点抓捕·无形');
          }
        }
      }
      if (role === 'defender') {
        if (self.hp >= 16) {
          self.armor += 1;
          ctx.log('status', `【第五代灭堂之牙】HP(${self.hp}) ≥ 16，受击前获得 +1 护甲（当前 ${self.armor}）`);
        }
        modCtx.addReduction(1, '第五代灭堂之牙·全伤减免');
        if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
          modCtx.addReduction(1, '第五代灭堂之牙·技能减免');
        }
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _dmg, req, role) => {
      if (
        role === 'defender' &&
        (req.source === 'strike_skill' || req.source === 'throw_skill')
      ) {
        self.armor += 1;
        ctx.log('status', `【第五代灭堂之牙】承受技能攻击后获得 +1 护甲（当前 ${self.armor}）`);
        if (!self.flags.kanohAdaptedPerc) {
          self.flags.kanohAdaptedPerc = true;
          self.scheduledEffects.push({
            triggerTurn: ctx.state.turn + 3,
            label: `【无形】适应对手技能，${self.def.name} 基础 ATK +3，对技能察觉 +10`,
            apply: () => {
              self.baseAtk += 3;
              self.counters.skillPerceptionBonus = (self.counters.skillPerceptionBonus ?? 0) + 10;
            },
          });
        } else {
          self.scheduledEffects.push({
            triggerTurn: ctx.state.turn + 3,
            label: `【无形】适应对手技能，${self.def.name} 基础 ATK +3`,
            apply: () => {
              self.baseAtk += 3;
            },
          });
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;

      if (self.flags.weakpointCaptureThisTurn) {
        const key = getWeakpointKey(tier);
        opponent.counters[key] = (opponent.counters[key] ?? 0) + 1;
        ctx.log(
          'status',
          `【弱点抓捕·无形】生效！${opponent.def.name} 后续受到${getTierLabel(tier)}额外 +1（累计 +${opponent.counters[key]}）`,
        );
      }

      if (tier === 'small') {
        advanceNextSkillCooldown(ctx, self);
      } else if (tier === 'medium') {
        opponent.basePerception = Math.max(0, opponent.basePerception - 2);
        reduceBaseAtk(ctx, opponent, 2);
        ctx.log(
          'status',
          `【武】中伤害压制！${opponent.def.name} 基础察觉 -2（当前 ${opponent.basePerception}），基础 ATK -2（当前 ${opponent.baseAtk}）！`,
        );
      } else if (tier === 'large') {
        self.flags.nextTurnPreInitiativeRange15 = true;
        ctx.log('status', `【武】大伤害掌握节奏！下回合 ${self.def.name} 的【先之先】判定范围扩大至 15！`);
      }
    },
  },
};
