import type { CombatContext, FighterDefinition, FighterState, GrappleSpec } from '../engine/types';

// 模仿判定按对手 ID 加成，不按抽到的招式寻找原主。加纳的两个进化版本不在名单中。
const STYLE_ORIGINALS = new Set(['gaolang', 'hatsumi', 'kuroki', 'wakatsuki', 'kanoh', 'ohma']);

function createHybridGrapple(): GrappleSpec {
  return {
    id: 'chiba_hybrid_grapple',
    name: '复合系组技',
    flavor: '至少不怕近身吧',
    duration: 3,
    escapeThreshold: 55,
    damagePerTurn: 1,
    atkPenaltyPerTurn: 1,
    onFinish: (ctx: CombatContext, controller: FighterState, victim: FighterState) => {
      ctx.dealDamage({
        attackerId: controller.side,
        defenderId: victim.side,
        amount: 3,
        source: 'grapple_finish',
        label: '复合系组技（终结）',
      });
    },
  };
}

export const chibaFighter: FighterDefinition = {
  id: 'chiba',
  name: '千叶 贵之',
  title: '无颜之男',
  style: 'hybrid',
  baseAtk: 245,
  maxHp: 18,
  basePerception: 0,
  baseGrapple: 20,
  passives: [
    {
      name: '无颜之男',
      flavor: '恐怖片主角，吓人的那一方',
      description: [
        '最大 HP +2（已计入面板）。',
        '模仿前，对手进行 1d100 察觉判定，> 65 则模仿失败。',
        '对手为加奥朗、初见泉、黑木、若槻、原版加纳或王马时，本次察觉 +15。',
      ].join('\n'),
    },
    {
      name: '完美演绎',
      flavor: '杂七杂八的技能，够用了。应该吧？',
      description: '每回合发动一次【完美演绎·随机模仿】，模仿的招式没有冷却时间。',
    },
  ],
  defaultGrapple: () => createHybridGrapple(),
  customGrapples: {
    chiba_hybrid_grapple: () => createHybridGrapple(),
  },
  skills: [
    {
      id: 'chiba_perfect_act',
      name: '完美演绎·随机模仿',
      flavor: '杂七杂八的技能，够用了。应该吧？',
      category: 'status',
      ct: 1,
      unblockable: true,
      priority: 6,
      description: '从【复合系组技】【闪击刺拳】【合气道·投】【空手道飞踢】中等概率选一招发动。',
      execute: (ctx, self, opponent) => {
        const pick = ctx.rng.d(4);
        const mimicDefs = [
          { id: 'chiba_hybrid_grapple', name: '复合系组技', category: 'grapple' as const },
          { id: 'chiba_flicker', name: '闪击刺拳', category: 'strike' as const },
          { id: 'chiba_aikido', name: '合气道·投', category: 'throw' as const },
          { id: 'chiba_karate_kick', name: '空手道飞踢', category: 'strike' as const },
        ];
        const chosen = mimicDefs[pick - 1];
        ctx.log('skill', `${self.def.name} 演绎切换【${chosen.name}】！`);

        const bonus = STYLE_ORIGINALS.has(opponent.def.id) ? 15 : 0;
        let perceived = false;
        if (bonus > 0) {
          opponent.counters.skillPerceptionBonus = (opponent.counters.skillPerceptionBonus ?? 0) + bonus;
        }
        try {
          perceived = ctx.checkSkillPerception(self, opponent, chosen, 65, '>');
        } finally {
          if (bonus > 0) {
            opponent.counters.skillPerceptionBonus = Math.max(0, (opponent.counters.skillPerceptionBonus ?? 0) - bonus);
          }
        }
        if (perceived) return;

        if (pick === 1) {
          if (!ctx.state.activeGrapple) {
            ctx.startGrapple(self, opponent, createHybridGrapple());
          } else {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opponent.side,
              amount: 2,
              source: 'strike_skill',
              label: '复合系组技（转打）',
            });
          }
        } else if (pick === 2) {
          const d1 = ctx.rng.d(2);
          const d2 = ctx.rng.d(2);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: d1 + d2,
            source: 'strike_skill',
            label: `闪击刺拳(2d2:${d1}+${d2})`,
          });
          self.flags.chibaDodgeSmallNextTurn = true;
        } else if (pick === 3) {
          const d3 = ctx.rng.d(3);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1 + d3,
            source: 'throw_skill',
            label: `合气道·投(1+1d3:${d3})`,
          });
        } else {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 3,
            source: 'strike_skill',
            label: '空手道飞踢',
          });
          ctx.addNextTurnAtkMod(self, -3, '空手道飞踢收势');
        }
      },
    },
    {
      id: 'chiba_hybrid_grapple',
      name: '复合系组技',
      flavor: '至少不怕近身吧',
      category: 'grapple',
      passiveOnly: true,
      triggerLabel: '完美演绎随机 / 默认组技',
      description: [
        '持续 3 回合。对手每回合察觉判定 > 55 时挣脱。',
        '每回合造成 1 点伤害，对手基础 ATK -1。',
        '完整终结时造成 3 点伤害。',
        '若场上已存在组技，则改为造成 2 点打击伤害。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'chiba_flicker',
      name: '闪击刺拳',
      flavor: '有些人很不喜欢你的发型',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '完美演绎随机（无CT）',
      description: '造成 2d2 点打击伤害，下回合自身受到的 1 个小伤害格视为回避。',
      execute: () => {},
    },
    {
      id: 'chiba_aikido',
      name: '合气道·投',
      flavor: '有用吗？也许吧',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '完美演绎随机（无CT）',
      description: '造成 1+1d3 点投技伤害。',
      execute: () => {},
    },
    {
      id: 'chiba_karate_kick',
      name: '空手道飞踢',
      flavor: '踢完要在原地缓一缓',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '完美演绎随机（无CT）',
      description: '造成 3 点打击伤害，自身下回合 ATK -3。',
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (_ctx, self) => {
      self.flags.chibaDodgeSmallThisTurn = Boolean(self.flags.chibaDodgeSmallNextTurn);
      self.flags.chibaDodgeSmallNextTurn = false;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender' && self.flags.chibaDodgeSmallThisTurn) {
        const updated = slots.map((s) => ({ ...s }));
        const idx = updated.findIndex((s) => s.kind === 'small');
        if (idx >= 0) {
          updated[idx] = { ...updated[idx], kind: 'dodge', label: '回避（闪击刺拳）', modifiedBy: '闪击刺拳' };
        }
        return updated;
      }
      return slots;
    },
  },
};
