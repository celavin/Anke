import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function endRemoval(ctx: CombatContext, self: FighterState, reason: string): void {
  if (!self.flags.removalActive) return;
  self.flags.removalActive = false;
  self.baseAtk = Math.max(1, self.baseAtk - 20);
  self.basePerception = Math.max(0, self.basePerception - 10);
  ctx.heal(self, 6, '百分百解放', { silent: true });
  ctx.log(
    'status',
    `【百分百解放】因${reason}结束！${self.def.name} 恢复 6 点 HP（当前 ${self.hp}），移除解放增益。`,
  );
}

function getKureSkillThreshold(
  self: FighterState,
  skillId: string,
  baseThreshold: number,
): { threshold: number; firstCast: boolean } {
  const key = `kureFirstCast_${skillId}`;
  const count = self.counters[key] ?? 0;
  self.counters[key] = count + 1;
  if (count === 0) {
    return { threshold: baseThreshold + 15, firstCast: true };
  }
  return { threshold: baseThreshold, firstCast: false };
}

export const raianKureFighter: FighterDefinition = {
  id: 'raian_kure',
  name: '吴 雷庵【吴一族传承】',
  title: '魔人',
  style: 'hybrid',
  baseAtk: 265,
  maxHp: 28, // 26 (+2)
  basePerception: 20,
  baseGrapple: 35,
  passives: [
    {
      name: '禁忌的末裔',
      flavor: '这次就让你见识一下，真正的吴一族吧',
      description: [
        '自身单次受到的伤害上限为 5 点。',
        '自身造成的小伤害 +1。',
        '自身造成大伤害时，自身进行一次 1d100 察觉判定，≥80 则对手下回合无法发动技能。',
        '自身造成特大伤害时，对手进行一次 1d100 抗异常察觉判定，≤70 则陷入眩晕。',
        '对手回避自身攻击时，视为对对手发动【无明】。',
      ].join('\n'),
    },
    {
      name: '吴一族传承',
      flavor: '基因与暗杀术的顶点',
      description: [
        '最大 Hp +2（已计入面板），受到的所有伤害 -1。',
        '自身造成的中伤害视为大伤害。',
        '不会因肢体破坏而直接失败，眩晕时不会因 Hp 减少而增加察觉需求。',
        '自身首次施放每个主动打击系或投系技能时，对手察觉识破阈值 +15。',
        '对手陷入眩晕时，视为对对手发动【狮子咬】。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'raian_kure_removal',
      name: '百分百解放',
      flavor: '如果可以解放脑力，他可能是下一个爱因斯坦',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      unblockable: true,
      priority: 10,
      description: [
        '无法被封锁/破解。',
        '一场比赛只能使用一次。',
        '自身受到 3 点非致命真实伤害。',
        '基础 ATK +20，基础察觉 +10，抗组技察觉额外 +20。',
        '普通打击伤害 ×2。',
        '第 9 回合开始时或自身 HP 即将归零时解除，恢复 6 点 HP 并移除解放加成。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 3,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '百分百解放代价',
        });
        self.flags.removalActive = true;
        self.baseAtk += 20;
        self.basePerception += 10;
        ctx.log(
          'skill',
          `【百分百解放】发动！ATK +20(${self.baseAtk})，察觉 +10(${self.basePerception})，普通打击伤害×2！`,
        );
      },
    },
    {
      id: 'raian_kure_buddha_killer',
      name: '佛陀斩',
      flavor: '死角可不是拿来看的',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '造成 3 点打击伤害，本回合获得 +15 额外 ATK。',
        '若对手本回合获得了额外 ATK，则本次伤害改为真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getKureSkillThreshold(self, 'raian_kure_buddha_killer', 75);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'raian_kure_buddha_killer', name: '佛陀斩', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) return;
        const isTrue = opponent.turnBonusAtk > 0;
        ctx.addTurnBonusAtk(self, 15, '佛陀斩');
        ctx.log(
          'skill',
          `${self.def.name} 发动【佛陀斩】${firstCast ? '（初见暗杀）' : ''}！本回合 ATK +15，造成 3 点${isTrue ? '真实' : '打击'}伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          isTrueDamage: isTrue,
          label: '佛陀斩',
        });
      },
    },
    {
      id: 'raian_kure_hard_slam',
      name: '炼狱',
      flavor: '连招可不会等你喘气',
      category: 'strike',
      ct: 5,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥70 则释放失败。',
        '造成 2+1d3 点打击伤害，并使对手下回合 ATK -15。',
        '若自身处于【百分百解放】状态，额外移除对手至多 2 点护甲。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getKureSkillThreshold(self, 'raian_kure_hard_slam', 70);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'raian_kure_hard_slam', name: '炼狱', category: 'strike' },
          threshold,
          '>=',
        );
        if (perceived) return;
        if (self.flags.removalActive && opponent.armor > 0) {
          const removed = Math.min(2, opponent.armor);
          opponent.armor -= removed;
          ctx.log('status', `【炼狱】移除 ${opponent.def.name} ${removed} 点护甲（剩余 ${opponent.armor}）！`);
        }
        const r = ctx.rng.d(3);
        const raw = 2 + r;
        ctx.addNextTurnAtkMod(opponent, -15, '炼狱');
        ctx.log(
          'skill',
          `${self.def.name} 发动【炼狱】${firstCast ? '（初见暗杀）' : ''}！【2+1d3(${r})=${raw}】打击伤害，${opponent.def.name} 下回合 ATK -15！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '炼狱',
        });
      },
    },
    {
      id: 'raian_kure_mount_tai',
      name: '魔山',
      flavor: '别指望能站着回去',
      category: 'throw',
      ct: 7,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '造成 5 点真实伤害，并使对手进行一次 1d100 抗异常察觉判定，≤65 则陷入眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const { threshold, firstCast } = getKureSkillThreshold(self, 'raian_kure_mount_tai', 75);
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'raian_kure_mount_tai', name: '魔山', category: 'throw' },
          threshold,
          '>=',
        );
        if (perceived) return;
        ctx.log(
          'skill',
          `${self.def.name} 发动【魔山】${firstCast ? '（初见暗杀）' : ''}！对 ${opponent.def.name} 造成 5 点真实伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 5,
          source: 'throw_skill',
          isTrueDamage: true,
          label: '魔山',
        });
        if (!ctx.state.finished) {
          const oppCheck = ctx.rollPerceptionFor(opponent, 'anti_status');
          ctx.log('info', `【魔山】眩晕判定：${opponent.def.name} 抗异常察觉【${oppCheck.total}】`);
          if (oppCheck.total <= 65) {
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'raian_kure_avidya',
      name: '无明',
      flavor: '躲？你能躲到哪去',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '判定触发·对手回避',
      description: [
        '无法被回避。',
        '造成 2 点真实伤害，并使自身下回合 ATK +10。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'raian_kure_lionbite',
      name: '狮子咬',
      flavor: '咔嚓一声，结束了',
      category: 'throw',
      passiveOnly: true,
      unblockable: true,
      triggerLabel: '判定触发·对手眩晕',
      description: [
        '无法被回避/封锁/破解。',
        '造成 4 点真实伤害并解除对手的眩晕。',
        '若对手当前 Hp ≤ 8，本次伤害额外 +2。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToLimbBreakKo = true;
      self.flags.flatStunThreshold = true;
    },
    onTurnStart: (ctx, self) => {
      if (self.flags.removalActive && ctx.state.turn >= 9) {
        endRemoval(ctx, self, '到达 T9 时限');
      }
    },
    getEffectiveStat: (_ctx, self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple' && self.flags.removalActive) {
        onTerm?.(20, '百分百解放·抗组技');
        return currentValue + 20;
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) =>
        s.kind === 'medium'
          ? { ...s, kind: 'large', label: '大伤害（吴一族传承）', modifiedBy: '吴一族传承' }
          : s,
      );
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'defender') {
        modCtx.addReduction(1, '吴一族传承·体魄');
        modCtx.setCap(5, '禁忌的末裔·单次上限');
      }
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small') {
          modCtx.addBonus(1, '禁忌的末裔·小伤加成');
        }
        if (self.flags.removalActive && modCtx.request.source === 'normal_strike') {
          modCtx.addMultiplier(2, '百分百解放');
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'large') {
        const check = ctx.rollPerceptionFor(self, 'normal');
        ctx.log('info', `【禁忌的末裔】压制判定【${check.total}】`);
        if (check.total >= 80) {
          opponent.flags.skillsSealedNextTurn = true;
          ctx.log('status', `${opponent.def.name} 下回合无法发动技能！`);
        }
      } else if (tier === 'xlarge') {
        const oppCheck = ctx.rollPerceptionFor(opponent, 'anti_status');
        ctx.log('info', `【禁忌的末裔】眩晕判定：${opponent.def.name} 察觉【${oppCheck.total}】`);
        if (oppCheck.total <= 70) {
          ctx.applyStun(opponent, 'strike');
        }
      }
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (ctx.areSkillsSealed(self)) {
        ctx.log('skill', `${self.def.name} 技能封锁中，无法发动【无明】`);
        return;
      }
      ctx.addNextTurnAtkMod(self, 10, '无明');
      ctx.log('skill', `【无明】触发！${self.def.name} 对 ${opponent.def.name} 造成 2 点真实伤害，自身下回合 ATK +10！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: 2,
        source: 'strike_skill',
        isTrueDamage: true,
        unavoidable: true,
        label: '无明',
      });
    },
    onOpponentStunned: (ctx, self, opponent) => {
      if (ctx.state.finished) return;
      const executeBonus = opponent.hp <= 8 ? 2 : 0;
      const amount = 4 + executeBonus;
      ctx.log(
        'skill',
        `【狮子咬】触发！对眩晕中的 ${opponent.def.name} 造成 ${amount} 点真实伤害${executeBonus > 0 ? '（残血处决 +2）' : ''}并解除眩晕！`,
      );
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount,
        source: 'throw_skill',
        isTrueDamage: true,
        unavoidable: true,
        label: '狮子咬',
      });
      opponent.stunned = false;
    },
    onLethal: (ctx, self) => {
      if (self.flags.removalActive) {
        self.hp = 0;
        endRemoval(ctx, self, 'HP 归零');
        return true;
      }
      return false;
    },
  },
};
