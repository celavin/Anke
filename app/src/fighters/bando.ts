import type { FighterDefinition } from '../engine/types';

export const bandoFighter: FighterDefinition = {
  id: 'bando',
  name: '坂东 洋平',
  title: '血染的象牙',
  style: 'strike',
  baseAtk: 260,
  maxHp: 24,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '血染的象牙',
      flavor: '高材生的泪水',
      description: [
        '最大 HP +4（已计入面板）。',
        '自身受到真实伤害时依然享受自身减伤效果。',
        '免疫肢体破坏。',
      ].join('\n'),
    },
    {
      name: '无法被绞死的男人',
      flavor: '庆幸吧小宇宙',
      description: [
        '自身受到的小伤害与中伤害均 -1。',
        '免疫组技终结直接败北，且对手组技的每回合伤害、削弱与终结伤害均 -3。',
        '对抗组技时基础察觉值 +50。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'bando_whip_arm',
      name: '手鞭',
      flavor: '“初见”杀',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 7,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 3 次 1d100 察觉判定，每次 ≥ 80 算通过。',
        '通过 3 次，技能失败。',
        '通过 2 次，对手基础察觉 -3，下回合可再次使用本技能。',
        '通过 1 次，本回合拼点自动胜利，普通打击伤害固定为 4+2d2 点。',
        '全部未通过，造成 16 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (!opponent.seenSkillIds.includes('bando_whip_arm')) {
          opponent.seenSkillIds.push('bando_whip_arm');
        }
        let passes = 0;
        if (opponent.stunned || opponent.cannotActThisTurn) {
          ctx.log('skill', `${opponent.def.name} 处于无法行动状态，无法对【手鞭】进行察觉判定！`);
        } else {
          const rolls: number[] = [];
          for (let i = 0; i < 3; i++) {
            const check = ctx.rollPerceptionFor(opponent, 'anti_skill');
            rolls.push(check.total);
            if (check.total >= 80) passes += 1;
          }
          ctx.log('skill', `${opponent.def.name}【手鞭】三重察觉判定（要求≥80）：[${rolls.join(' / ')}] → 通过 ${passes} 次`);
        }

        if (passes >= 3) {
          ctx.log('skill', `${opponent.def.name} 完全看穿【手鞭】，释放失败！`);
        } else if (passes === 2) {
          opponent.basePerception = Math.max(0, opponent.basePerception - 3);
          self.skillUseCounts.bando_whip_arm = 0;
          self.skillCooldowns.bando_whip_arm = 0;
          ctx.log('skill', `【手鞭】擦伤压迫！${opponent.def.name} 基础察觉 -3（当前 ${opponent.basePerception}），下回合可继续使用【手鞭】！`);
        } else if (passes === 1) {
          self.flags.autoWinClashThisTurn = true;
          self.flags.bandoWhipFixedThisTurn = true;
          ctx.log('skill', `【手鞭】突破防线！本回合拼点自动胜利且普通攻击固定造成 4+2d2 点伤害！`);
        } else {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 16,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '手鞭·极刑一击',
          });
        }
      },
    },
    {
      id: 'bando_whip_punch',
      name: '鞭拳',
      flavor: '没有那么出其不意，但也威力巨大',
      category: 'strike',
      ct: 4,
      priority: 5,
      description: '本回合自身获得 30 点额外 ATK，且本回合普通打击命中时伤害固定为 3+1d3 点。',
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 30, '鞭拳');
        self.flags.bandoPunchFixedThisTurn = true;
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.mitigateTrueDamage = true;
      self.flags.immuneToLimbBreak = true;
      self.flags.immuneToGrappleInstantWin = true;
      self.counters.grappleEffectReduction = 3;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.bandoWhipFixedThisTurn = false;
      self.flags.bandoPunchFixedThisTurn = false;
    },
    getEffectiveStat: (_ctx, _self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple') {
        onTerm?.(50, '无法被绞死的男人');
        return currentValue + 50;
      }
      return currentValue;
    },
    onBeforeDamageApply: (ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.source === 'normal_strike') {
        if (self.flags.bandoWhipFixedThisTurn) {
          const d1 = ctx.rng.d(2);
          const d2 = ctx.rng.d(2);
          modCtx.setFixed(4 + d1 + d2, `手鞭(4+2d2:${d1}+${d2})`);
        } else if (self.flags.bandoPunchFixedThisTurn) {
          const d3 = ctx.rng.d(3);
          modCtx.setFixed(3 + d3, `鞭拳(3+1d3:${d3})`);
        }
      } else if (role === 'defender') {
        if (modCtx.request.tier === 'small' || modCtx.request.tier === 'medium') {
          modCtx.addReduction(1, '无法被绞死的男人');
        }
        if (modCtx.request.source === 'grapple_finish') {
          modCtx.addReduction(3, '无法被绞死的男人·组技抗性');
        }
      }
    },
  },
};
