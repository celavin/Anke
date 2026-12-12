import { canSealSkill } from '../engine/skillSeal';
import { reduceBaseAtk } from '../engine/baseAtk';
import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

function createKanohGrapple(): GrappleSpec {
  return {
    id: 'kanoh_formless_grapple',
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

export const kanohFighter: FighterDefinition = {
  id: 'kanoh',
  hasThrowResistance: true,
  name: '加纳 咢',
  title: '第五代灭堂之牙',
  style: 'hybrid',
  baseAtk: 280,
  maxHp: 30, // 26 (+4)
  basePerception: 20,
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
        '首次即将受到致命伤害前获得 3 点护甲。',
        '每次因对手组技降低 ATK 时，自身基础 ATK +2。',
        '受到打击或投技技能伤害时，伤害额外 -1 并在受击后获得 1 点护甲。',
      ].join('\n'),
    },
    {
      name: '无形',
      flavor: '心理创伤',
      description: [
        '造成小伤害时改为发动【复合流打击】。',
        '造成中伤害时改为发动【综合组技】。',
        '造成大伤害时改为发动【投摔】。',
        '特大伤害 +1，若对手察觉判定 < 65，使其眩晕。',
        '受到打击或投技技能伤害 3 回合后，基础 ATK +3。首次适应时另获对技能察觉 +10。',
      ].join('\n'),
    },
  ],
  defaultGrapple: () => createKanohGrapple(),
  customGrapples: {
    kanoh_formless_grapple: () => createKanohGrapple(),
  },
  skills: [
    {
      id: 'kanoh_distortion',
      name: '扭曲·无形',
      flavor: '动真格',
      category: 'status',
      phase: 'status',
      ct: 6,
      priority: 5,
      description: '自身获得 2 点护甲，本回合额外 ATK +40，且本回合自身造成的所有伤害 +1。',
      execute: (ctx, self) => {
        self.armor += 2;
        ctx.addTurnBonusAtk(self, 40, '扭曲·无形');
        self.flags.distortionBuffThisTurn = true;
        ctx.log('skill', `【扭曲·无形】动真格！护甲 +2，本回合额外 ATK +40，所有伤害 +1！`);
      },
    },
    {
      id: 'kanoh_tailor_made',
      name: '量身定制·无形',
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
      id: 'kanoh_hybrid_strike',
      name: '复合流打击',
      flavor: '下一招是？什么！',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·小伤害',
      description: '造成 2+1d2 点打击伤害。',
      execute: () => {},
    },
    {
      id: 'kanoh_formless_grapple',
      name: '综合组技',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技 / 中伤害触发',
      description: [
        '持续 5 回合。对手察觉判定 > 70 时挣脱。',
        '每回合造成 2 点伤害，对手基础 ATK -3。',
        '完整终结时造成 8 点伤害，对手基础 ATK -10。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'kanoh_throw',
      name: '投摔',
      flavor: '专门对付大块头',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '判定触发·大伤害',
      description: '造成 1+1d4 点投技伤害。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.autoCleanseFirstStun = true;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.distortionBuffThisTurn = false;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) => {
        if (s.kind === 'small') {
          return {
            ...s,
            kind: 'custom_skill',
            label: '复合流打击',
            customId: 'kanoh_hybrid_strike',
            modifiedBy: '无形',
          };
        }
        if (s.kind === 'medium') {
          return {
            ...s,
            kind: 'custom_grapple',
            label: '综合组技',
            customId: 'kanoh_formless_grapple',
            modifiedBy: '无形',
          };
        }
        if (s.kind === 'large') {
          return {
            ...s,
            kind: 'custom_skill',
            label: '投摔',
            customId: 'kanoh_throw',
            modifiedBy: '无形',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'kanoh_hybrid_strike') {
        const dmg = 2 + ctx.rng.d(2);
        ctx.log('skill', `【复合流打击】命中，造成 ${dmg} 点打击伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '复合流打击',
        });
      } else if (customId === 'kanoh_throw') {
        const dmg = 1 + ctx.rng.d(4);
        ctx.log('skill', `【投摔】命中，造成 ${dmg} 点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'throw_skill',
          label: '投摔',
        });
      }
    },
    onBeforeLethalDamage: (ctx, self) => {
      if (!self.flags.kanohPreLethalArmorUsed) {
        self.flags.kanohPreLethalArmorUsed = true;
        self.armor += 3;
        ctx.log('status', `【第五代灭堂之牙】致命危机前获得 +3 护甲（当前 ${self.armor}）！`);
      }
    },
    onGrappleAtkReduced: (ctx, self) => {
      self.baseAtk += 2;
      ctx.log('info', `【第五代灭堂之牙】在绞技中适应，基础 ATK +2（当前 ${self.baseAtk}）`);
    },
    onBeforeDamageApply: (ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        modCtx.addBonus(1, '第五代灭堂之牙·全伤加成');
        if (self.flags.distortionBuffThisTurn) {
          modCtx.addBonus(1, '扭曲·无形');
        }
        if (modCtx.request.tier === 'xlarge') {
          modCtx.addBonus(1, '无形·特大加伤');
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
    // 受击加甲与延迟适应共用判定。护甲吸收计入受击，完全减免不计。仅首次排入的适应额外提高察觉。
    onAfterDamageApply: (ctx, self, _opp, damage, req, role, absorbed) => {
      if (
        damage + absorbed > 0 &&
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
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role === 'attacker' && tier === 'xlarge') {
        const check = ctx.rollPerceptionFor(opponent, 'anti_status');
        ctx.log('info', `【无形】特大伤害眩晕判定：${opponent.def.name} 察觉【${check.total}】`);
        if (check.total < 65) {
          ctx.applyStun(opponent, 'strike');
        }
      }
    },
  },
};
