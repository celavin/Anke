import type { FighterDefinition } from '../engine/types';
import {
  grantSukunaAdaptation,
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
  baseAtk: 276,
  maxHp: 23,
  basePerception: 25,
  baseGrapple: 0,
  passives: [
    {
      name: '无下限术式·不可侵',
      flavor: '放心吧，你碰不到我的。',
      description:
        '未处于术式熔断且未被领域展延或敌方领域中和时生效：自身受击表第 2–5 格（小/中伤害）均视为回避；截停对手所有非真实伤害且非无视护甲的直接伤害技能（打击技/投技）；弹开对手发动的物理组技。',
    },
    {
      name: '六眼·反转术式',
      flavor: '近乎零消耗的永动机',
      description:
        '初始拥有 3 层反转术式出力；回合开始时若自身受损，消耗 1 层回复 2 点 HP 并净化流血与重伤；自身普通打击打出特大伤害或 1d5 掷出 5 时触发【黑闪】（追加 2 点伤害、永久基础 ATK +3、回复 1 点 HP）。',
    },
    {
      name: '现代最强体术',
      flavor: '别忘了，他打架可不只是靠术式。',
      description:
        '自身进攻时，受击表的回避格（第 1 格）替换为【苍·引力追击】（造成 2 点打击伤害并使对手下回合 ATK -15）；自身造成的大伤害与特大伤害均 +1。',
    },
  ],
  skills: [
    {
      id: 'gojo_blue',
      name: '术式顺转·苍',
      flavor: '被吸进去了哦？',
      category: 'strike',
      ct: 3,
      priority: 5,
      description:
        '非术式熔断状态可用；对手进行 1d100 察觉判定，若 ≥ 80 则本次技能释放失败；成功则本回合自身获得 15 点额外 ATK，对对手造成 2+1d3 点打击伤害并使对手下回合 ATK -15。',
      canUse: (_ctx, self) => (self.counters.burnoutTurns ?? 0) <= 0,
      execute: (ctx, self, opponent) => {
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
        ctx.addNextTurnAtkMod(opponent, -15, '术式顺转·苍');
        ctx.log('skill', `【术式顺转·苍】引力轰击！造成【2+1d3(${d3})=${dmg}】点打击伤害，${opponent.def.name} 下回合 ATK -15`);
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
      flavor: '排斥一切的猩红爆裂',
      category: 'strike',
      ct: 4,
      priority: 7,
      description:
        '非术式熔断状态可用；对手进行 1d100 察觉判定，若 ≥ 82 则本次技能释放失败；成功则造成 3+1d3 点无视护甲打击伤害，随后对手进行 1d100 抗负面状态察觉判定，若 ≤ 50 则陷入眩晕。',
      canUse: (_ctx, self) => (self.counters.burnoutTurns ?? 0) <= 0,
      execute: (ctx, self, opponent) => {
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
        ctx.log('skill', `【术式反转·赫】爆裂轰飞！造成【3+1d3(${d3})=${dmg}】点无视护甲伤害`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          ignoreArmor: true,
          label: '术式反转·赫',
        });
        if (!ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 50) {
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'gojo_unlimited_void',
      name: '领域展开·无量空处',
      flavor: '被塞进「无限」的感觉如何？',
      category: 'status',
      phase: 'status',
      ct: 7,
      priority: 10,
      unblockable: true,
      description:
        '非术式熔断、未处于领域中且本场限 1 次可用；展开持续 2 回合的【无量空处】（结束后进入 2 回合术式熔断，若对手同时展开领域则触发【领域对拼】）；领域未被对抗时，每回合结束对对手造成 2 点必中真实伤害，并使对手进行 1d100 抗负面状态察觉判定，若 ≤ 75 则陷入眩晕。',
      canUse: (_ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        (self.counters.domainTurns ?? 0) <= 0 &&
        (self.counters.domainUses ?? 0) < 1,
      execute: (ctx, self, opponent) => {
        resolveDomainExpansion(ctx, self, opponent, { domainName: '无量空处' });
      },
    },
    {
      id: 'gojo_hollow_purple',
      name: '虚式·茈',
      flavor: '天上天下，唯我独尊。',
      category: 'strike',
      ct: 8,
      oncePerMatch: true,
      priority: 9,
      description:
        '非术式熔断且满足（第 4 回合起 / 自身 HP ≤ 16 / 已触发至少 1 次黑闪）之一时可用，一场限一次；对手进行 1d100 察觉判定，若 ≥ 88 则本次技能释放失败；成功则造成 7+1d4 点真实伤害并施加【肢体破坏】。',
      canUse: (ctx, self) =>
        (self.counters.burnoutTurns ?? 0) <= 0 &&
        (ctx.state.turn >= 4 || self.hp <= 16 || (self.counters.blackFlashCount ?? 0) >= 1),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gojo_hollow_purple', name: '虚式·茈', category: 'strike' },
          88,
          '>=',
        );
        if (perceived) return;
        const d4 = ctx.rng.d(4);
        const dmg = 7 + d4;
        ctx.log('skill', `【虚式·茈】湮灭虚数质量！造成【7+1d4(${d4})=${dmg}】点真实伤害并附加【肢体破坏】！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: true,
          ignoreArmor: true,
          label: '虚式·茈',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent);
        }
      },
    },
    {
      id: 'gojo_black_flash',
      name: '黑闪·空间扭曲',
      flavor: '0.000001秒的奇迹',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·打击/特大',
      description: '追加 2 点伤害，自身基础 ATK 永久 +3，回复 1 点 HP。',
      execute: () => {},
    },
    {
      id: 'gojo_blue_pull',
      name: '苍·引力追击',
      flavor: '往哪躲呢？',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·对手回避',
      description: '对对手造成 2 点打击伤害，并使对手下回合 ATK -15。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.counters.rctCharges = 3;
      self.counters.domainUses = 0;
      self.counters.blackFlashCount = 0;
    },
    onTurnStart: (ctx, self) => {
      runJujutsuTurnStart(ctx, self);
    },
    onModifyDamageTable: (_ctx, self, opponent, slots, role) => {
      if (role === 'defender') {
        if (!isInfinityActive(self, opponent)) return slots;
        return slots.map((s) =>
          s.index >= 2 && s.index <= 5 && s.kind !== 'crit_or_fumble'
            ? { ...s, kind: 'dodge', label: '回避（不可侵）', modifiedBy: '无下限·不可侵' }
            : s,
        );
      }
      return slots.map((s) =>
        s.kind === 'dodge'
          ? {
              ...s,
              kind: 'custom_skill',
              label: '苍·引力追击',
              customId: 'gojo_blue_pull',
              modifiedBy: '术式顺转·苍',
            }
          : s,
      );
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'gojo_blue_pull') {
        ctx.addNextTurnAtkMod(opponent, -15, '苍·引力追击');
        ctx.log('skill', `【苍·引力追击】强行扯回目标！造成 2 点打击伤害并使 ${opponent.def.name} 下回合 ATK -15`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          label: '苍·引力追击',
        });
      }
    },
    onBeforeGrappleStart: (ctx, self, controller, spec) => {
      if (isInfinityActive(self, controller)) {
        ctx.log('dodge', `【无下限·不可侵】在咫尺间弹开了 ${controller.def.name} 的【${spec.name}】！`);
        return 'block';
      }
      return null;
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'large' || modCtx.request.tier === 'xlarge') {
          modCtx.addBonus(1, '现代最强体术');
        }
        return;
      }
      if (
        isInfinityActive(self, opponent) &&
        (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') &&
        !modCtx.request.isTrueDamage &&
        !modCtx.request.ignoreArmor
      ) {
        modCtx.cancelDamage = true;
        ctx.log('dodge', `【无下限·不可侵】截停了 ${opponent.def.name} 的【${modCtx.request.label}】！`);
        if (opponent.def.id === 'sukuna') {
          grantSukunaAdaptation(ctx, opponent, '技能被不可侵截停');
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (ctx.state.finished || role !== 'attacker') return;
      if (tier === 'xlarge' || ctx.rng.d(5) === 5) {
        self.counters.blackFlashCount = (self.counters.blackFlashCount ?? 0) + 1;
        self.baseAtk += 3;
        self.hp = Math.min(self.maxHp, self.hp + 1);
        ctx.log(
          'crit',
          `【黑闪】空间扭曲！${self.def.name} 基础 ATK +3（当前 ${self.baseAtk}），回复 1 HP（当前 ${self.hp}/${self.maxHp}）！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '黑闪·空间扭曲',
        });
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      tickDomainOrBurnoutAtTurnEnd(ctx, self, opponent, () => {
        ctx.log('skill', `【无量空处】必中效果生效：无限情报灌入 ${opponent.def.name} 脑海！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          isTrueDamage: true,
          label: '无量空处·信息过载',
        });
        if (!ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 75) {
            ctx.applyStun(opponent, 'skill');
          }
        }
      });
    },
  },
};
