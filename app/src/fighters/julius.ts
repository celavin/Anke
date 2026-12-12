import type { FighterDefinition } from '../engine/types';

export const juliusFighter: FighterDefinition = {
  id: 'julius',
  name: '尤里乌斯·莱因哈特',
  title: '怪物',
  style: 'strike',
  baseAtk: 270, // 275 (-5)
  maxHp: 40, // 30 (+10)
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '怪物',
      flavor: '极致的强大',
      description: [
        '自身造成的所有普通打击伤害固定为 5 点。',
        '对抗组技时，基础察觉值保底视为 40 点。',
        '每次受到打击伤害（普通打击或打击技能）前，自身获得 1 点护甲。',
      ].join('\n'),
    },
    {
      name: '德意志肌肉科学',
      flavor: '科学奇迹塑造的肉体',
      description: [
        '最大 HP +10、基础 ATK -5（均已计入面板）。',
        '自身受到的技能伤害与组技每回合伤害均 +1。',
        '自身受到的所有小伤害格视为中伤害，所有大伤害格视为特大伤害。',
      ].join('\n'),
    },
    {
      name: '傲慢',
      flavor: '强者，不需要防御！！',
      description: [
        '自身受到的所有伤害均 +1。',
        '自身受击表中的回避格视为小伤害。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'julius_heavy_punch',
      name: '猛拳',
      flavor: '肌肉！最强大！！！',
      category: 'strike',
      ct: 3,
      priority: 2,
      description: [
        '对手进行 1d100 察觉判定，> 75 则释放失败。',
        '造成 5 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'julius_heavy_punch', name: '猛拳', category: 'strike' },
          75,
          '>',
        );
        if (perceived) return;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 5,
          source: 'strike_skill',
          label: '猛拳',
        });
      },
    },
    {
      id: 'julius_windmill',
      name: '大风车',
      flavor: '强者不需要技巧！！！',
      category: 'strike',
      ct: 5,
      priority: 4,
      description: [
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '成功则本回合自身获得 40 点额外 ATK，且本回合普通打击命中造成伤害后使对手眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'julius_windmill', name: '大风车', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        self.flags.windmillActiveThisTurn = true;
        ctx.log('skill', `${self.def.name}【大风车】蓄势，本回合 ATK +40！`);
        ctx.addTurnBonusAtk(self, 40, '大风车');
      },
    },
    {
      id: 'julius_brutal_slam',
      name: '极致暴力',
      flavor: '尤里乌斯毁容服务',
      category: 'throw',
      oncePerMatch: true,
      passiveOnly: true,
      triggerLabel: '被动触发·对手眩晕时（限一次）',
      description: [
        '一场比赛只能使用一次。',
        '在对手陷入眩晕时立即自动发动。',
        '造成 8 点真实伤害，并附加重伤与面部肢体破坏，随后自身下回合无法行动。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    getEffectiveStat: (_ctx, _self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_grapple') {
        const delta = Math.max(0, 40 - currentValue);
        if (delta > 0) onTerm?.(delta, '怪物·抗组技');
        return Math.max(currentValue, 40);
      }
      return currentValue;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'defender') return slots;
      return slots.map((slot) => {
        if (slot.kind === 'small') {
          return { ...slot, kind: 'medium', label: '中伤害（肌肉科学）', modifiedBy: '德意志肌肉科学' };
        }
        if (slot.kind === 'large') {
          return { ...slot, kind: 'xlarge', label: '特大伤害（肌肉科学）', modifiedBy: '德意志肌肉科学' };
        }
        if (slot.kind === 'dodge') {
          return { ...slot, kind: 'small', label: '小伤害（傲慢）', modifiedBy: '傲慢' };
        }
        return slot;
      });
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.source === 'normal_strike') {
        modCtx.setFixed(5, '怪物·固定打击伤');
      }
      if (role === 'defender') {
        if (modCtx.request.source === 'normal_strike' || modCtx.request.source === 'strike_skill') {
          self.armor += 1;
        }
        if (
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill' ||
          modCtx.request.source === 'grapple_tick'
        ) {
          modCtx.addBonus(1, '德意志肌肉科学·技能易伤');
        }
        modCtx.addBonus(1, '傲慢');
      }
    },
    onOpponentStunned: (ctx, self, stunnedOpponent) => {
      if (self.flags.juliusBrutalSlamUsed || ctx.state.finished) return;
      self.flags.juliusBrutalSlamUsed = true;
      ctx.log('skill', `${self.def.name} 抓住破绽立即发动【极致暴力】！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: stunnedOpponent.side,
        amount: 8,
        source: 'throw_skill',
        isTrueDamage: true,
        label: '极致暴力',
      });
      if (!ctx.state.finished) ctx.applySevereInjury(stunnedOpponent);
      if (!ctx.state.finished) ctx.applyLimbBreak(stunnedOpponent, 'face');
      self.cannotActNextTurn = true;
    },
    onDamageTierResolved: (ctx, self, opponent, _tier, dealt, role) => {
      if (role === 'attacker' && self.flags.windmillActiveThisTurn && dealt > 0) {
        ctx.log('skill', `【大风车】命中打击，使 ${opponent.def.name} 眩晕！`);
        ctx.applyStun(opponent, 'strike');
      }
    },
    onTurnEnd: (_ctx, self) => {
      self.flags.windmillActiveThisTurn = false;
    },
  },
};
