import type {
  CombatContext,
  FighterDefinition,
  FighterState,
  GrappleSpec,
  RollTableDisplay,
  RollTableSlot,
} from '../engine/types';

const COSMO_GRAPPLE_SLOTS: RollTableSlot[] = [
  { index: 1, label: '巨蛇绞杀', kind: 'xlarge' },
  { index: 2, label: '压制骑乘', kind: 'medium' },
  { index: 3, label: '压制骑乘', kind: 'medium' },
  { index: 4, label: '压制骑乘', kind: 'medium' },
  { index: 5, label: '压制骑乘', kind: 'medium' },
  { index: 6, label: '三角绞', kind: 'large' },
  { index: 7, label: '三角绞', kind: 'large' },
  { index: 8, label: '三角绞', kind: 'large' },
  { index: 9, label: '三角绞', kind: 'large' },
  { index: 10, label: '巨蛇绞杀', kind: 'xlarge' },
];

function createCosmoGrappleByRoll(roll: number): GrappleSpec {
  const onTick = (ctx: CombatContext, controller: FighterState, victim: FighterState, turnsElapsed: number) => {
    if (turnsElapsed > 3) {
      if (!controller.flags.kureishiLimbBroken) {
        controller.flags.kureishiLimbBroken = true;
        ctx.log('grapple', `【暮石流综合技】组技持续超过 3T，触发肢体破坏！`);
        ctx.applyLimbBreak(victim);
      }
      if (!ctx.state.finished) {
        ctx.dealDamage({
          attackerId: controller.side,
          defenderId: victim.side,
          amount: 3,
          source: 'grapple_tick',
          label: '暮石流综合技（折骨追加）',
        });
      }
    }
  };

  if (roll === 1 || roll === 10) {
    return {
      id: 'cosmo_python',
      name: '巨蛇绞杀',
      flavor: '蟒蛇缠绕',
      duration: 6,
      escapeThreshold: 75,
      atkPenaltyPerTurn: 2,
      perceptionPenaltyPerTurn: 2,
      allowNegativePerception: true,
      instantWinOnFinish: true,
      onTick,
    };
  }
  if (roll >= 2 && roll <= 5) {
    return {
      id: 'cosmo_mount',
      name: '压制骑乘',
      flavor: '驯服野兽',
      duration: 5,
      escapeThreshold: 65,
      atkPenaltyPerTurn: 4,
      onTick,
    };
  }
  return {
    id: 'cosmo_triangle',
    name: '三角绞',
    flavor: '绝对压制',
    duration: 4,
    escapeThreshold: 70,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 2,
    onTick,
  };
}

function rollCosmoGrapple(ctx: CombatContext): GrappleSpec {
  const roll = ctx.rng.d(10);
  const spec = createCosmoGrappleByRoll(roll);
  const tableDisplay: RollTableDisplay = {
    tableType: 'grapple_pool',
    title: '小宇宙流绞杀 抽取表',
    diceLabel: '1d10',
    rawRoll: roll,
    finalRoll: roll,
    resultLabel: spec.name,
    slots: COSMO_GRAPPLE_SLOTS,
  };
  ctx.log('grapple', `【小宇宙流绞杀】抽取【1d10：${roll}】→ 【${spec.name}】`, {
    tableDisplay,
  });
  return spec;
}

export const cosmoFighter: FighterDefinition = {
  id: 'cosmo',
  name: '金井 小宇宙',
  title: '绞杀王',
  style: 'grapple',
  baseAtk: 255,
  maxHp: 16,
  basePerception: 15,
  baseGrapple: 70,
  passives: [
    {
      name: '绞杀王',
      flavor: '绞技，就是要以弱胜强呀！',
      description: [
        '自身造成小伤害时使对手基础察觉 -2。',
        '自身造成中伤害后发动随机组技。',
        '自身造成大伤害时使自身基础察觉与基础 ATK 各 +2。',
        '自身造成特大伤害时发动首回合不可察觉的随机组技（若场上已有组技则转为 3 点大伤害）。',
      ].join('\n'),
    },
    {
      name: '我是绞杀王啊啊啊啊啊啊啊！！！！',
      flavor: '神秘的力量',
      description: [
        '一场比赛只能使用一次。',
        'HP 归零时恢复至 3 点，并觉醒【绝处逢生】，组技效果永久 +1。',
        '立即发动一次随机组技，首回合不可察觉。',
      ].join('\n'),
    },
    {
      name: '暮石流综合技',
      flavor: '咔嚓~最美妙的声音',
      description: '自身组技持续时间超过 3 回合时，对对手施加 1 次肢体破坏，并自第 4 回合起每回合追加 3 点组技伤害。',
    },
  ],
  defaultGrapple: (ctx, self) => {
    self.flags.kureishiLimbBroken = false;
    return rollCosmoGrapple(ctx);
  },
  skills: [
    {
      id: 'cosmo_heavy_punch',
      name: '好重的拳！',
      flavor: '越量级打击',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 1,
      description: [
        '一场比赛只能使用一次。',
        '造成 3 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          label: '好重的拳！',
        });
      },
    },
    {
      id: 'cosmo_kani_basami',
      name: '蟹挟',
      flavor: '抓住你了？',
      category: 'grapple',
      ct: 5,
      priority: 3,
      description: [
        '场上无组技时可用。',
        '对手进行 1d100 察觉判定，≥ 60 则释放失败。',
        '成功则发动一次首回合不可察觉的随机组技。',
      ].join('\n'),
      canUse: (ctx) => !ctx.state.activeGrapple,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'cosmo_kani_basami', name: '蟹挟', category: 'grapple' },
          60,
          '>=',
        );
        if (perceived) return;
        self.flags.kureishiLimbBroken = false;
        const spec = rollCosmoGrapple(ctx);
        ctx.startGrapple(self, opponent, spec, { unblockableThisTurn: true });
      },
    },
    {
      id: 'cosmo_zone',
      name: 'zone',
      flavor: '愣神……等等，我怎么输了？',
      category: 'status',
      ct: 7,
      priority: 5,
      description: [
        '场上无组技时可用。',
        '对手进行 1d100 察觉判定，≥ 75 则释放失败。',
        '成功则立刻发动一次首回合不可察觉的随机组技，且该组技持续回合数 -1。',
      ].join('\n'),
      canUse: (ctx) => !ctx.state.activeGrapple,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'cosmo_zone', name: 'zone', category: 'status' },
          75,
          '>=',
        );
        if (perceived) return;
        self.flags.kureishiLimbBroken = false;
        const spec = rollCosmoGrapple(ctx);
        ctx.startGrapple(self, opponent, spec, {
          unblockableThisTurn: true,
          durationDelta: -1,
        });
      },
    },
    {
      id: 'cosmo_grapple_pool',
      name: '小宇宙流绞杀',
      flavor: '从哪里开始下手……',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技池·1d10抽取',
      description:
        '组技开始时进行 1d10 抽取：1 或 10 发动【巨蛇绞杀】，2~5 发动【压制骑乘】，6~9 发动【三角绞】。',
      execute: () => {},
    },
    {
      id: 'cosmo_python_hold',
      name: '巨蛇绞杀',
      flavor: '蟒蛇缠绕',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技池·1 / 10',
      description: [
        '察觉要求 75。',
        '持续 6 回合：每回合使对手降低 2 点基础察觉与 2 点基础 ATK（察觉可降至负数）。',
        '完整终结时直接获胜。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'cosmo_mount_control',
      name: '压制骑乘',
      flavor: '驯服野兽',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技池·2~5',
      description: '察觉要求 65。\n持续 5 回合：每回合使对手降低 4 点基础 ATK。',
      execute: () => {},
    },
    {
      id: 'cosmo_triangle_choke',
      name: '三角绞',
      flavor: '绝对压制',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '组技池·6~9',
      description: [
        '察觉要求 70。',
        '持续 4 回合：每回合造成 1 点伤害并降低 2 点基础 ATK。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) =>
        s.kind === 'random_grapple' || s.kind === 'xlarge'
          ? {
              ...s,
              kind: 'custom_skill',
              label: '组技（首回合免察觉）',
              customId: 'cosmo_unblockable_grapple',
              modifiedBy: '绞杀王',
            }
          : s,
      );
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'cosmo_unblockable_grapple') {
        if (!ctx.state.activeGrapple) {
          self.flags.kureishiLimbBroken = false;
          const spec = rollCosmoGrapple(ctx);
          ctx.startGrapple(self, opponent, spec, { unblockableThisTurn: true });
        } else {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 3,
            tier: 'large',
            source: 'normal_strike',
            label: '组技转打击',
          });
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'small') {
        opponent.basePerception = Math.max(0, opponent.basePerception - 2);
        ctx.log('info', `【绞杀王】生效，${opponent.def.name} 基础察觉 -2（当前 ${opponent.basePerception}）`);
      } else if (tier === 'medium' && !ctx.state.activeGrapple) {
        self.flags.kureishiLimbBroken = false;
        const spec = rollCosmoGrapple(ctx);
        ctx.startGrapple(self, opponent, spec);
      } else if (tier === 'large') {
        self.basePerception += 2;
        self.baseAtk += 2;
        ctx.log(
          'info',
          `【绞杀王】生效，${self.def.name} 基础察觉与 ATK +2（ATK ${self.baseAtk}，察觉 ${self.basePerception}）`,
        );
      } else if (tier === 'xlarge' && !ctx.state.activeGrapple) {
        self.flags.kureishiLimbBroken = false;
        const spec = rollCosmoGrapple(ctx);
        ctx.startGrapple(self, opponent, spec, { unblockableThisTurn: true });
      }
    },
    onLethal: (ctx, self, opponent) => {
      if (self.flags.cosmoRevived) return false;
      self.flags.cosmoRevived = true;
      self.hp = 3;
      self.counters.grappleEffectBonus = (self.counters.grappleEffectBonus ?? 0) + 1;
      ctx.log(
        'status',
        `【我是绞杀王啊啊啊啊啊啊啊！！！！】觉醒【绝处逢生】！${self.def.name} 恢复至 3 HP，组技效果永久 +1 并立即发动必中绞杀！`,
      );
      if (!ctx.state.activeGrapple) {
        self.flags.kureishiLimbBroken = false;
        const spec = rollCosmoGrapple(ctx);
        ctx.startGrapple(self, opponent, spec, { unblockableThisTurn: true });
      }
      return true;
    },
  },
};
