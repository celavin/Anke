import { reduceBaseAtk } from '../engine/baseAtk';
import type { FighterDefinition } from '../engine/types';

export const nikaidoFighter: FighterDefinition = {
  id: 'nikaido',
  name: '二阶堂 莲',
  title: '番人',
  style: 'strike',
  baseAtk: 255,
  maxHp: 19,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '番人',
      flavor: '他的国籍始终是一个谜',
      description: [
        '自身受到的大伤害 -1。',
        '对手回避自身普通打击时，造成 1 点小伤害。',
      ].join('\n'),
    },
    {
      name: '天狼拳',
      flavor: '真正的村炮拳法',
      description: [
        '自身造成的 1 个小伤害视为特大伤害。',
        '自身造成中伤害时，本次伤害 +1。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'nikaido_qilong',
      name: '天狼拳奥义·奇龙',
      flavor: '精髓在于咒语的内容',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      priority: 8,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，> 80 则释放失败。',
        '本回合拼点自动胜利，对手再掷 1d100 抵抗。',
        '掷出 81~100，对手基础 ATK 永久 -10。',
        '掷出 1~80，对手基础 ATK 永久 -15，并受到 3 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'nikaido_qilong', name: '天狼拳奥义·奇龙', category: 'status' }, 80, '>')) {
          return;
        }
        self.flags.autoWinClashThisTurn = true;
        const resist = ctx.rng.d(100);
        if (resist > 80) {
          reduceBaseAtk(ctx, opponent, 10);
          ctx.log('skill', `【奇龙】咒音干扰！${opponent.def.name} 抵抗判定【1d100：${resist} > 80】，基础 ATK -10（当前 ${opponent.baseAtk}）！`);
        } else {
          reduceBaseAtk(ctx, opponent, 15);
          ctx.log('skill', `【奇龙】咒音直击！${opponent.def.name} 抵抗判定【1d100：${resist} ≤ 80】，基础 ATK -15（当前 ${opponent.baseAtk}）！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 3,
            source: 'strike_skill',
            label: '天狼拳奥义·奇龙',
          });
        }
      },
    },
    {
      id: 'nikaido_storm',
      name: '天狼拳·岚',
      flavor: '说到底，不过是个普通的打击技吧？',
      category: 'strike',
      ct: 3,
      priority: 5,
      description: '造成 2+1d4 点打击伤害。',
      execute: (ctx, self, opponent) => {
        const d4 = ctx.rng.d(4);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2 + d4,
          source: 'strike_skill',
          label: `天狼拳·岚(2+1d4:${d4})`,
        });
      },
    },
    {
      id: 'nikaido_back_kick',
      name: '天狼拳·背地背水脚',
      flavor: '背水一战',
      category: 'strike',
      ct: 4,
      priority: 6,
      description: '进入反击姿态。下次因对手攻击损失 HP 时，立即反击，造成 6-1d2 点打击伤害。流血不触发。',
      execute: (ctx, self) => {
        self.flags.nikaidoCounterReady = true;
        ctx.log('skill', `${self.def.name} 摆出【背地背水脚】反击姿态！`);
      },
    },
  ],
  hooks: {
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      const updated = slots.map((s) => ({ ...s }));
      const idx = updated.findIndex((s) => s.kind === 'small');
      if (idx >= 0) {
        updated[idx] = { ...updated[idx], kind: 'xlarge', label: '特大伤害（天狼拳）', modifiedBy: '天狼拳' };
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'attacker' && modCtx.request.tier === 'medium') {
        modCtx.addBonus(1, '天狼拳·中伤加伤');
      } else if (role === 'defender' && modCtx.request.tier === 'large') {
        modCtx.addReduction(1, '番人');
      }
    },
    // 反击姿态要求实际扣血，护甲完全吸收、流血及自伤不触发。
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (
        role === 'defender' &&
        self.flags.nikaidoCounterReady &&
        finalDamage > 0 &&
        request.source !== 'self' &&
        request.source !== 'bleed'
      ) {
        self.flags.nikaidoCounterReady = false;
        const d2 = ctx.rng.d(2);
        const dmg = 6 - d2;
        ctx.log('skill', `【天狼拳·背地背水脚】受创反击触发！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          label: `背地背水脚(6-1d2:${d2})`,
        });
      }
    },
    onDodge: (ctx, self, opponent, role) => {
      if (role === 'attacker' && !self.flags._inNikaidoDodgeHit) {
        self.flags._inNikaidoDodgeHit = true;
        try {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 1,
            tier: 'small',
            source: 'normal_strike',
            label: '番人·封走位小伤',
          });
        } finally {
          self.flags._inNikaidoDodgeHit = false;
        }
      }
    },
  },
};
