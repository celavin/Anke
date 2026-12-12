import { reduceBaseAtk } from '../engine/baseAtk';
import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function castLightBrush(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `${self.def.name} 顺势发动【轻拂】！（4 点真实伤害，对手基础 ATK 永久 -3）`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 4,
    source: 'strike_skill',
    isTrueDamage: true,
    ignoreArmor: true,
    label: '轻拂',
    skillId: 'shen_light_brush',
  });
  if (!ctx.state.finished) {
    reduceBaseAtk(ctx, opponent, 3);
    ctx.log(
      'status',
      `【轻拂】${opponent.def.name} 基础 ATK 永久 -3（当前 ${opponent.baseAtk}）`,
    );
  }
}

export const shenFighter: FighterDefinition = {
  id: 'shen',
  name: '申武龙',
  title: '连接者',
  style: 'hybrid',
  baseAtk: 265,
  maxHp: 24,
  basePerception: 30,
  baseGrapple: 70,
  passives: [
    {
      name: '连接者的“原理”',
      flavor: '数千年记忆沉淀出的「正确答案」',
      description: [
        '对手获得的本回合额外 ATK 增益仅生效一半（向下取整），且对手造成的伤害倍率全部无效（按 1 倍结算）。',
        '自身受到单次伤害 ≥ 3 点时，该次伤害 -1（对真实伤害同样生效）。',
        '拼点打平或落后且差值 ≤ 15 时，本回合获得恰好足以反超 1 点的额外 ATK。',
        '自身造成的 1 个小伤害与 1 个中伤害视为对对手发动【轻拂】。',
        '自身受到的 1 个大伤害视为回避。',
      ].join('\n'),
    },
    {
      name: '手下留情',
      flavor: '这样应该就差不多了吧？',
      description: [
        '每次常规拼点最终落败后，自身基础 ATK 永久 +10，本场最多 3 次。',
        '以【原理】反超后不计为落败。',
        '组技对抗和直接指定拼点胜负均不计入。',
        '第一次解除限制后解锁【再来一次】。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'shen_try_again',
      name: '再来一次',
      flavor: '哦？刚才那个挺有意思的。',
      category: 'throw',
      ct: 3,
      priority: 6,
      description: [
        '仅在上一次常规拼点最终落败后可用。',
        '每次落败只提供一次机会，不累积。',
        '再次常规拼点获胜时机会消失。',
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '被察觉同样消耗机会。',
        '造成 3+1d3 点投技伤害，使对手下回合 ATK -10。',
      ].join('\n'),
      canUse: (_ctx, self) =>
        (self.counters.shenLimitBreaks ?? 0) >= 1 && Boolean(self.flags.shenRetryReady),
      execute: (ctx, self, opponent) => {
        self.flags.shenRetryReady = false;
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_try_again', name: '再来一次', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log('skill', `${self.def.name} 发动【再来一次】！造成【3+1d3(${r})=${raw}】点投技伤害，${opponent.def.name} 下回合 ATK -10`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '再来一次',
        });
        if (!ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -10, '再来一次');
        }
      },
    },
    {
      id: 'shen_straight_punch',
      name: '正拳',
      flavor: '谁都会的招式',
      category: 'strike',
      ct: 5,
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '仅在解除至少 2 次限制后可用。',
        '对手进行 1d100 察觉判定，≥85 则释放失败。',
        '造成 5+1d3 点打击伤害。',
        '已解除 3 次限制时改为无视护甲。',
      ].join('\n'),
      canUse: (_ctx, self) => (self.counters.shenLimitBreaks ?? 0) >= 2,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_straight_punch', name: '正拳', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 5 + r;
        const ignoreArmor = (self.counters.shenLimitBreaks ?? 0) >= 3;
        ctx.log(
          'skill',
          `${self.def.name} 挥出【正拳】！造成【5+1d3(${r})=${raw}】点${ignoreArmor ? '无视护甲' : ''}打击伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          ignoreArmor,
          label: '正拳',
        });
      },
    },
    {
      id: 'shen_light_brush',
      name: '轻拂',
      flavor: '只是稍微碰了一下而已。',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·受击表替换',
      description: [
        '免除对手察觉判定。',
        '造成 4 点真实伤害，并永久降低对手 3 点基础 ATK。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.halveOpponentTurnBonusAtk = true;
      self.flags.mitigateTrueDamage = true;
      self.counters.shenLimitBreaks = 0;
      self.flags.shenRetryReady = false;
    },
    onAfterClashRoll: (ctx, self, _opponent, selfTotal, oppTotal) => {
      const diff = oppTotal - selfTotal;
      if (diff >= 0 && diff <= 15) {
        const needed = diff + 1;
        ctx.log(
          'clash',
          `【连接者的“原理”】${self.def.name} 拼点差值 ${diff}（≤15），微调发力获得 +${needed} 额外 ATK 反超！`,
        );
        return { selfBonus: needed, oppBonus: 0 };
      }
      return undefined;
    },
    onClashResolved: (ctx, self, _opponent, info) => {
      if (!info.won) {
        const prev = self.counters.shenLimitBreaks ?? 0;
        if (prev < 3) {
          const next = prev + 1;
          self.counters.shenLimitBreaks = next;
          self.baseAtk += 10;
          const unlockNote =
            next === 1
              ? '，解锁【再来一次】'
              : next === 2
                ? '，解锁【正拳】'
                : '，【正拳】强化为无视护甲';
          ctx.log(
            'status',
            `【手下留情】${self.def.name} 解除第 ${next}/3 次限制：基础 ATK 永久 +10（当前 ${self.baseAtk}）${unlockNote}！`,
          );
        }
        self.flags.shenRetryReady = true;
      } else {
        self.flags.shenRetryReady = false;
      }
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      const updated = slots.map((s) => ({ ...s }));
      if (role === 'defender') {
        const largeIdx = updated.findIndex((s) => s.kind === 'large');
        if (largeIdx >= 0) {
          updated[largeIdx] = {
            ...updated[largeIdx],
            kind: 'dodge',
            label: '回避（原理）',
            modifiedBy: '连接者的“原理”',
          };
        }
        return updated;
      }

      const smallIdx = updated.findIndex((s) => s.kind === 'small');
      if (smallIdx >= 0) {
        updated[smallIdx] = {
          ...updated[smallIdx],
          kind: 'custom_skill',
          label: '技能【轻拂】',
          customId: 'shen_light_brush',
          modifiedBy: '连接者的“原理”',
        };
      }
      const medIdx = updated.findIndex((s) => s.kind === 'medium');
      if (medIdx >= 0) {
        updated[medIdx] = {
          ...updated[medIdx],
          kind: 'custom_skill',
          label: '技能【轻拂】',
          customId: 'shen_light_brush',
          modifiedBy: '连接者的“原理”',
        };
      }
      return updated;
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'shen_light_brush') {
        castLightBrush(ctx, self, opponent);
      }
    },
    onBeforeDamageApply: (ctx, self, _opponent, modCtx, role) => {
      if (role !== 'defender') return;
      if (modCtx.multiplier > 1) {
        ctx.log(
          'status',
          `【连接者的“原理”】${self.def.name} 化去 ×${modCtx.multiplier} 伤害倍率，按 1 倍结算！`,
        );
        modCtx.multiplier = 1;
        modCtx.multiplierItems = [];
      }
      const raw = modCtx.overrideFixedAmount ?? modCtx.request.amount;
      const estimatedOutgoing = modCtx.request.isTrueDamage
        ? raw
        : Math.max(0, raw + modCtx.flatBonus - modCtx.flatReduction);
      if (estimatedOutgoing >= 3) {
        modCtx.addReduction(1, '连接者的“原理”·卸力');
      }
    },
  },
};
