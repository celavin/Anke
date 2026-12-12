import type { FighterDefinition } from '../engine/types';
import {
  isInfinityActive,
  resolveDomainExpansion,
  runJujutsuTurnStart,
  tickDomainOrBurnoutAtTurnEnd,
} from './jujutsu';

export const gojoFighter: FighterDefinition = {
  id: 'gojo',
  name: '五条 悟',
  title: '现代最强术师',
  style: 'strike',
  baseAtk: 270,
  maxHp: 21,
  basePerception: 25,
  baseGrapple: 0,
  passives: [
    {
      name: '无下限术式·不可侵',
      flavor: '来，手伸出来。对，就这样碰我试试。',
      description:
        '每回合自动截停下列事件中最先发生的一次，次数共用。\n普通打击的小伤害、打击系或投系技能的直接伤害、对手对自身发动的组技起手。\n截停伤害只使该段伤害归零。截停组技则本次组技不成立。\n真实伤害与无视护甲伤害可穿过，不消耗次数。自身术式熔断或身处对手领域时失效。',
    },
    {
      name: '六眼',
      flavor: '这双眼睛告诉我，你就是夏油杰。……你到底是谁？',
      description:
        '对已见过的技能进行察觉判定时，察觉 +20。\n本场分别施展过【苍】与【赫】后，解锁【茈】。被对手察觉仍计入，施展前被封锁则不计入。\n术式熔断时仍保留察觉加成与施展记录，无法施展主动技能。',
    },
  ],
  skills: [
    {
      id: 'gojo_blue',
      name: '术式顺转·苍',
      flavor: '挨了五条老师一拳的感想？两名学生异口同声：「吐了。」',
      category: 'strike',
      ct: 3,
      priority: 5,
      description:
        '对手进行一次 1d100 察觉判定，≥80 则释放失败。\n本回合自身获得 +15 额外 ATK，对对手造成 2+1d3 点打击伤害。',
      canUse: (_ctx, self) => (self.counters.burnoutTurns ?? 0) <= 0,
      execute: (ctx, self, opponent) => {
        self.flags.gojoCastBlue = true;
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gojo_blue', name: '术式顺转·苍', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const d3 = ctx.rng.d(3);
        const dmg = 2 + d3;
        ctx.addTurnBonusAtk(self, 15, '术式顺转·苍');
        ctx.log('skill', `【术式顺转·苍】引力轰击！本回合 ATK +15，造成【2+1d3(${d3})=${dmg}】点打击伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: '术式顺转·苍',
        });
      },
    },
    {
      id: 'gojo_red',
      name: '术式反转·赫',
      flavor: '啊……原来是这么一回事啊。',
      category: 'strike',
      ct: 4,
      priority: 7,
      description:
        '对手进行一次 1d100 察觉判定，≥82 则释放失败。\n对对手造成 3+1d3 点无视护甲的打击伤害。',
      canUse: (_ctx, self) => (self.counters.burnoutTurns ?? 0) <= 0,
      execute: (ctx, self, opponent) => {
        self.flags.gojoCastRed = true;
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gojo_red', name: '术式反转·赫', category: 'strike' },
          82,
          '>=',
        );
        if (perceived) return;
        const d3 = ctx.rng.d(3);
        const dmg = 3 + d3;
        ctx.log('skill', `【术式反转·赫】爆裂轰飞！造成【3+1d3(${d3})=${dmg}】点无视护甲打击伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          ignoreArmor: true,
          label: '术式反转·赫',
        });
      },
    },
    {
      id: 'gojo_hollow_purple',
      name: '虚式·茈',
      flavor: '那年夏天，「最强」渐渐成了一个人的称呼。',
      category: 'strike',
      ct: 5,
      oncePerMatch: true,
      priority: 9,
      description:
        '一场比赛只能使用一次。仅在【六眼】解锁后可用。\n对手进行一次 1d100 察觉判定，≥85 则释放失败。\n对对手造成 6+1d4 点真实伤害。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        Boolean(self.flags.gojoCastBlue) &&
        Boolean(self.flags.gojoCastRed),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gojo_hollow_purple', name: '虚式·茈', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const d4 = ctx.rng.d(4);
        const dmg = 6 + d4;
        ctx.log('skill', `【虚式·茈】湮灭虚数质量！造成【6+1d4(${d4})=${dmg}】点真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '虚式·茈',
        });
      },
    },
    {
      id: 'gojo_unlimited_void',
      name: '领域展开·无量空处',
      flavor: '悠仁，靠近点。接下来这部分很重要。',
      category: 'status',
      phase: 'status',
      ct: 6,
      oncePerMatch: true,
      priority: 10,
      unblockable: true,
      description:
        '一场比赛只能使用一次。状态阶段发动，无法被封锁，免除对手察觉判定。\n展开持续 2 回合的【无量空处】（展开当回合计为第 1 回合）。每回合结束时，使对手下回合 ATK -35。\n双方领域重叠时立即对拼（1d100 + 当前察觉 + 领域加成，平手由后展开者胜）；败方领域立即解除且不结算当回合末效果，胜方保留原有剩余回合数。领域自然结束或对拼落败后进入术式熔断，立即生效，持续至随后第 2 个回合结束（进入熔断当回合不扣减持续时间）。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        (self.counters.domainTurns ?? 0) <= 0 &&
        (self.counters.domainUses ?? 0) < 1,
      execute: (ctx, self, opponent) => {
        resolveDomainExpansion(ctx, self, opponent, { domainName: '无量空处' });
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.senseFirstSeenBonus = true;
      self.flags.infinityUsedThisTurn = false;
      self.flags.gojoCastBlue = false;
      self.flags.gojoCastRed = false;
      self.counters.domainUses = 0;
    },
    onTurnStart: (_ctx, self) => {
      runJujutsuTurnStart(self);
      self.flags.infinityUsedThisTurn = false;
    },
    onBeforeGrappleStart: (ctx, self, controller, spec) => {
      if (isInfinityActive(self, controller) && !self.flags.infinityUsedThisTurn) {
        self.flags.infinityUsedThisTurn = true;
        ctx.log('dodge', `【无下限术式·不可侵】在咫尺间截停了 ${controller.def.name} 的【${spec.name}】！`);
        return 'block';
      }
      return null;
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role !== 'defender') return;
      if (modCtx.cancelDamage) return;
      if (!isInfinityActive(self, opponent) || self.flags.infinityUsedThisTurn) return;
      if (modCtx.request.isTrueDamage || modCtx.request.ignoreArmor) return;

      const isSmallNormalStrike =
        modCtx.request.source === 'normal_strike' && modCtx.request.tier === 'small';
      const isDirectSkill =
        modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill';

      if (isSmallNormalStrike || isDirectSkill) {
        self.flags.infinityUsedThisTurn = true;
        modCtx.cancelDamage = true;
        ctx.log('dodge', `【无下限术式·不可侵】截停了 ${opponent.def.name} 的【${modCtx.request.label}】！`);
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      tickDomainOrBurnoutAtTurnEnd(ctx, self, opponent, () => {
        ctx.log('skill', `【无量空处】领域效果生效：${opponent.def.name} 下回合 ATK -35！`);
        ctx.addNextTurnAtkMod(opponent, -35, '无量空处');
      });
    },
  },
};
