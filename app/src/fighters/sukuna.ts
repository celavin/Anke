import type { FighterDefinition } from '../engine/types';
import {
  grantSukunaAdaptation,
  resolveDomainExpansion,
  runJujutsuTurnStart,
  tickDomainOrBurnoutAtTurnEnd,
} from './jujutsu';

export const sukunaFighter: FighterDefinition = {
  id: 'sukuna',
  name: '两面宿傩',
  title: '诅咒之王',
  style: 'hybrid',
  baseAtk: 287,
  maxHp: 25,
  basePerception: 26,
  baseGrapple: 0,
  passives: [
    {
      name: '生得术式·御厨子',
      flavor: '众生皆为砧板上的食材',
      description:
        '自身攻击时，对手受击表中的小伤害格替换为【解】（造成 3 点打击伤害并附加 2 回合流血），大伤害格替换为【捌】（造成 3+对手护甲 点无视护甲打击伤害）；自身对处于流血状态的对手造成的所有伤害 +1。',
    },
    {
      name: '诅咒之王·反转术式与受肉',
      flavor: '这才是诅咒之王真正的姿态。',
      description:
        '开场拥有 3 层反转术式出力；回合开始时若自身受损，消耗 1 层出力恢复 2 点 HP、清除流血并减少 1 层重伤；每场首次受到致命伤害时触发【受肉完全恢复】：HP 恢复至 8、基础 ATK 永久 +3 并清除负面状态。',
    },
    {
      name: '魔虚罗适应·空间解析',
      flavor: '法轮已转，你的把戏看腻了。',
      description:
        '自身攻击被对手回避或拦截、自身受到对手打击系或投系技能伤害、或自身触发【黑闪】时，均积累 1 层空间解析；累计满 5 层时解锁必杀技【世界斩击】（无视不可侵与减伤的必中真实伤害）。',
    },
  ],
  skills: [
    {
      id: 'sukuna_dismantle',
      name: '解·连斩',
      flavor: '切碎成几块才好呢？',
      category: 'strike',
      ct: 3,
      priority: 5,
      description:
        '非术式熔断状态可用。对手进行 1d100 察觉判定，若 ≥ 80 则本次技能释放失败；释放成功时自身本回合获得 +15 额外 ATK，对对手造成 3+1d3 点打击伤害并在造成伤害后附加 3 回合【流血】。',
      canUse: (_ctx, self) => (self.counters.burnoutTurns ?? 0) <= 0,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sukuna_dismantle', name: '解·连斩', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const d3 = ctx.rng.d(3);
        const dmg = 3 + d3;
        ctx.addTurnBonusAtk(self, 15, '解·连斩');
        ctx.log('skill', `【解·连斩】飞斩撕裂！造成【3+1d3(${d3})=${dmg}】点打击伤害并附加 3T【流血】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '解·连斩',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 3, self);
        }
      },
    },
    {
      id: 'sukuna_domain_amp',
      name: '领域展延·破防强袭',
      flavor: '区区术式，直接碾过去便是。',
      category: 'status',
      phase: 'status',
      ct: 4,
      priority: 8,
      description: '本回合中和对手的防御性术式（如无下限·不可侵），自身本回合造成的所有伤害无视护甲，且自身本回合获得 +15 额外 ATK。',
      execute: (ctx, self) => {
        self.flags.domainAmplificationThisTurn = true;
        ctx.addTurnBonusAtk(self, 15, '领域展延');
        ctx.log('skill', `【领域展延·破防强袭】展开！本回合中和对手术式防御、攻击无视护甲，额外 ATK +15`);
      },
    },
    {
      id: 'sukuna_malevolent_shrine',
      name: '领域展开·伏魔御厨子',
      flavor: '犹如在虚空中作画般的神技',
      category: 'status',
      phase: 'status',
      ct: 7,
      priority: 10,
      unblockable: true,
      description:
        '非术式熔断、未处于领域中且每场限用 1 次，无法被封锁。展开无封闭结界领域（领域对拼额外 +5），持续 2 回合（结束后进入 2 回合术式熔断）；回合末对手未展开领域时，对对手造成 2+1d2 点必中真实伤害并附加 2 回合【流血】。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        (self.counters.domainTurns ?? 0) <= 0 &&
        (self.counters.domainUses ?? 0) < 1,
      execute: (ctx, self, opponent) => {
        resolveDomainExpansion(ctx, self, opponent, {
          domainName: '伏魔御厨子',
          openBarrierBonus: 5,
        });
      },
    },
    {
      id: 'sukuna_fuga',
      name: '灶·「开」',
      flavor: '到此为止了，化作灰烬吧。',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      priority: 9,
      description:
        '每场限一次（非术式熔断且已展开过领域或第 5 回合及以后可用）。对手进行 1d100 察觉判定，若 ≥ 86 则本次技能释放失败；释放成功时对对手造成 7+1d4 点打击伤害（自身处于领域内时强化为 8+1d4 点无视护甲真实伤害）。',
      canUse: (ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        ((self.counters.domainUses ?? 0) >= 1 || ctx.state.turn >= 5),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sukuna_fuga', name: '灶·「开」', category: 'strike' },
          86,
          '>=',
        );
        if (perceived) return;
        const inDomain = (self.counters.domainTurns ?? 0) > 0;
        const base = inDomain ? 8 : 7;
        const d4 = ctx.rng.d(4);
        const dmg = base + d4;
        ctx.log(
          'skill',
          `【灶·「开」】烈焰箭矢引爆！造成【${base}+1d4(${d4})=${dmg}】点${inDomain ? '领域真伤' : '打击伤害'}！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: inDomain,
          ignoreArmor: inDomain,
          label: '灶·「开」',
        });
      },
    },
    {
      id: 'sukuna_world_slash',
      name: '世界斩击',
      flavor: '我斩断的，是这个世界本身。',
      category: 'strike',
      ct: 5,
      priority: 11,
      description:
        '非术式熔断且空间解析 ≥ 5 层时可用。消耗 5 层空间解析，对对手造成 6+1d3 点无视护甲的必中真实伤害并附加【肢体破坏】。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 && (self.counters.adaptationStacks ?? 0) >= 5,
      execute: (ctx, self, opponent) => {
        self.counters.adaptationStacks -= 5;
        const d3 = ctx.rng.d(3);
        const dmg = 6 + d3;
        ctx.log(
          'skill',
          `【世界斩击】扩展术式对象！造成【6+1d3(${d3})=${dmg}】点必中真实伤害并附加【肢体破坏】！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '世界斩击',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent);
        }
      },
    },
    {
      id: 'sukuna_dismantle_slot',
      name: '解',
      flavor: '无形的斩击',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·小伤害',
      description: '对对手造成 3 点打击伤害，并附加 2 回合流血。',
      execute: () => {},
    },
    {
      id: 'sukuna_cleave_slot',
      name: '捌',
      flavor: '看人下菜碟',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·大伤害',
      description: '对对手造成（3 + 对手当前护甲）点无视护甲的打击伤害。',
      execute: () => {},
    },
    {
      id: 'sukuna_black_flash',
      name: '黑闪·诅咒震荡',
      flavor: '诅咒的狂欢',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·打击/特大',
      description: '追加 2 点伤害，自身基础 ATK 永久 +4，并积累 1 层空间解析。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.counters.rctCharges = 3;
      self.counters.domainUses = 0;
      self.counters.adaptationStacks = 0;
      self.counters.blackFlashCount = 0;
    },
    onTurnStart: (ctx, self) => {
      runJujutsuTurnStart(ctx, self);
    },
    onModifyDamageTable: (_ctx, _self, _opponent, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) => {
        if (s.kind === 'small') {
          return {
            ...s,
            kind: 'custom_skill',
            label: '解',
            customId: 'sukuna_dismantle_slot',
            modifiedBy: '御厨子',
          };
        }
        if (s.kind === 'large') {
          return {
            ...s,
            kind: 'custom_skill',
            label: '捌',
            customId: 'sukuna_cleave_slot',
            modifiedBy: '御厨子',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'sukuna_dismantle_slot') {
        ctx.log('skill', `【解】远程斩击命中，造成 3 点打击伤害并附加 2T【流血】！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          label: '解',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      } else if (customId === 'sukuna_cleave_slot') {
        const dmg = 3 + opponent.armor;
        ctx.log('skill', `【捌】贴身适配斩击命中！造成 3+${opponent.armor}(护甲)=${dmg} 点无视护甲伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          ignoreArmor: true,
          label: '捌',
        });
      }
    },
    onBeforeDamageApply: (_ctx, self, opponent, modCtx, role) => {
      if (role !== 'attacker') return;
      if (opponent.bleedTurns > 0) {
        modCtx.addBonus(1, '御厨子·血腥追伤');
      }
      if (self.flags.domainAmplificationThisTurn) {
        modCtx.request.ignoreArmor = true;
      }
    },
    onAfterDamageApply: (ctx, self, _opponent, finalDmg, req, role) => {
      if (ctx.state.finished || role !== 'defender') return;
      if ((req.source === 'strike_skill' || req.source === 'throw_skill') && finalDmg > 0) {
        grantSukunaAdaptation(ctx, self, `承受【${req.label}】`);
      }
    },
    onDodge: (ctx, self, _opponent, role) => {
      if (ctx.state.finished || role !== 'attacker') return;
      grantSukunaAdaptation(ctx, self, '攻击被回避/不可侵弹开');
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (ctx.state.finished || role !== 'attacker') return;
      if (tier === 'xlarge' || ctx.rng.d(5) === 5) {
        self.counters.blackFlashCount = (self.counters.blackFlashCount ?? 0) + 1;
        self.baseAtk += 4;
        ctx.log('crit', `【黑闪】诅咒震荡！${self.def.name} 基础 ATK +4（当前 ${self.baseAtk}）并追加 2 点伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '黑闪·诅咒震荡',
        });
        if (!ctx.state.finished) {
          grantSukunaAdaptation(ctx, self, '黑闪顿悟');
        }
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.sukunaIncarnationUsed) return false;
      self.flags.sukunaIncarnationUsed = true;
      self.hp = 8;
      self.baseAtk += 3;
      self.stunned = false;
      self.cannotActThisTurn = false;
      self.cannotActNextTurn = false;
      self.bleedTurns = 0;
      self.severeInjuryCount = 0;
      ctx.log(
        'status',
        `【受肉完全恢复】两面宿傩显现平安时代四手真身！HP 恢复至 8，基础 ATK +3，清除全部负面状态！`,
      );
      return true;
    },
    onTurnEnd: (ctx, self, opponent) => {
      tickDomainOrBurnoutAtTurnEnd(ctx, self, opponent, () => {
        const d2 = ctx.rng.d(2);
        const dmg = 2 + d2;
        ctx.log('skill', `【伏魔御厨子】必中斩击覆盖万物！造成【2+1d2(${d2})=${dmg}】点真实伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'other',
          isTrueDamage: true,
          label: '伏魔御厨子·必中斩击',
        });
        if (!ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      });
    },
  },
};
