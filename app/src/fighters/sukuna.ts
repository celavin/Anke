import type { FighterDefinition } from '../engine/types';
import {
  resolveDomainExpansion,
  runJujutsuTurnStart,
  tickDomainOrBurnoutAtTurnEnd,
} from './jujutsu';

export const sukunaFighter: FighterDefinition = {
  id: 'sukuna',
  name: '两面宿傩',
  title: '诅咒之王',
  style: 'hybrid',
  baseAtk: 276,
  maxHp: 24,
  basePerception: 20,
  baseGrapple: 0,
  passives: [
    {
      name: '生得术式·御厨子',
      flavor: '饿了便吃，碍眼便杀。',
      description:
        '每回合首次以普通打击对对手造成实际伤害后，若对手尚未流血，追加【解】。若命中前对手已在流血，改为追加【捌】。\n以本次普通打击结算前的流血状态为准。追加效果不触发自身。术式熔断时无法追加，也无法使用主动技能。',
    },
  ],
  skills: [
    {
      id: 'sukuna_dismantle',
      name: '解·连斩',
      flavor: '我许你抬头了么？',
      category: 'strike',
      ct: 3,
      priority: 5,
      description:
        '对手进行一次 1d100 察觉判定，≥80 则释放失败。\n对对手造成 2+1d3 点打击伤害。造成实际伤害后，使对手流血 2 回合。',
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
        const dmg = 2 + d3;
        ctx.log('skill', `【解·连斩】飞斩撕裂！造成【2+1d3(${d3})=${dmg}】点打击伤害`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '解·连斩',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      },
    },
    {
      id: 'sukuna_malevolent_shrine',
      name: '领域展开·伏魔御厨子',
      flavor: '不借画布，凭空作画。',
      category: 'status',
      phase: 'status',
      ct: 6,
      oncePerMatch: true,
      priority: 10,
      unblockable: true,
      description:
        '一场比赛只能使用一次。状态阶段发动，无法被封锁，免除对手察觉判定。\n展开持续 2 回合的【伏魔御厨子】（展开当回合计为第 1 回合）。领域对拼时自身判定值 +5。\n每回合结束时对对手造成 2 点真实伤害。首次结算后，解锁【灶】。\n双方领域重叠时立即对拼（1d100 + 当前察觉 + 领域加成，平手由后展开者胜）；败方领域立即解除且不结算当回合末效果，胜方保留原有剩余回合数。领域自然结束或对拼落败后进入术式熔断，立即生效，持续至随后第 2 个回合结束（进入熔断当回合不扣减持续时间）。',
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
      flavor: '来，咒灵。就用你最拿手的火吧。',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 9,
      description:
        '一场比赛只能使用一次。仅在【伏魔御厨子】首次结算后、领域仍存在时可用，优先于【解·连斩】发动。\n对手进行一次 1d100 察觉判定，≥85 则释放失败。\n对对手造成 5+1d4 点真实伤害。领域解除或对拼落败时立即失去使用资格。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        (self.counters.domainTurns ?? 0) > 0 &&
        Boolean(self.flags.sukunaFugaUnlocked),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'sukuna_fuga', name: '灶·「开」', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const d4 = ctx.rng.d(4);
        const dmg = 5 + d4;
        ctx.log('skill', `【灶·「开」】烈焰箭矢引爆！造成【5+1d4(${d4})=${dmg}】点真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '灶·「开」',
        });
      },
    },
    {
      id: 'sukuna_dismantle_slot',
      name: '解',
      flavor: '宿傩尚未抬手。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·御厨子',
      description: '免除对手察觉判定。使对手流血 2 回合，不追加直接伤害。',
      execute: () => {},
    },
    {
      id: 'sukuna_cleave_slot',
      name: '捌',
      flavor: '哦？倒是有副好筋骨。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·御厨子',
      description: '免除对手察觉判定。对对手造成 2 点无视护甲的打击伤害，不刷新流血。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.counters.domainUses = 0;
      self.flags.sukunaFugaUnlocked = false;
      self.flags.sukunaKitchenUsedThisTurn = false;
      self.flags.sukunaOppBleedBeforeNormalStrike = false;
    },
    onTurnStart: (_ctx, self) => {
      runJujutsuTurnStart(self);
      self.flags.sukunaKitchenUsedThisTurn = false;
      self.flags.sukunaOppBleedBeforeNormalStrike = false;
    },
    onBeforeDamageApply: (_ctx, self, opponent, modCtx, role) => {
      if (role !== 'attacker') return;
      if (modCtx.request.source === 'normal_strike') {
        self.flags.sukunaOppBleedBeforeNormalStrike = opponent.bleedTurns > 0;
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDmg, req, role) => {
      if (ctx.state.finished || role !== 'attacker') return;
      if (req.source !== 'normal_strike' || finalDmg <= 0) return;
      if (self.flags.sukunaKitchenUsedThisTurn) return;
      if ((self.counters.burnoutTurns ?? 0) > 0) return;

      self.flags.sukunaKitchenUsedThisTurn = true;
      if (self.flags.sukunaOppBleedBeforeNormalStrike) {
        ctx.log('skill', `【生得术式·御厨子】目标已在流血，追加【捌】！（2 点无视护甲打击伤害）`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          ignoreArmor: true,
          label: '捌',
          skillId: 'sukuna_cleave_slot',
        });
      } else {
        ctx.log('skill', `【生得术式·御厨子】追加【解】！使 ${opponent.def.name} 流血 2 回合`);
        ctx.applyBleed(opponent, 2, self);
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      tickDomainOrBurnoutAtTurnEnd(ctx, self, opponent, () => {
        ctx.log('skill', `【伏魔御厨子】必中斩击覆盖万物！造成 2 点真实伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          isTrueDamage: true,
          label: '伏魔御厨子·必中斩击',
        });
        if (!self.flags.sukunaFugaUnlocked) {
          self.flags.sukunaFugaUnlocked = true;
          if (!ctx.state.finished) {
            ctx.log('status', `【伏魔御厨子】首次结算完成，解锁【灶·「开」】！`);
          }
        }
      });
    },
  },
};
