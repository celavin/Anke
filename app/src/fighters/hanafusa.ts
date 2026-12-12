import type { FighterDefinition } from '../engine/types';

export const hanafusaFighter: FighterDefinition = {
  id: 'hanafusa',
  name: '英 初',
  title: '解剖魔',
  style: 'hybrid',
  baseAtk: 245,
  maxHp: 18,
  basePerception: 5,
  baseGrapple: 0,
  passives: [
    {
      name: '解剖魔',
      flavor: '只是吓唬人的外号，他其实善良又可靠',
      description: '自身造成的小伤害与特大伤害均视为真实伤害。',
    },
    {
      name: '死亡医师',
      flavor: '我~喜~欢~手~术~',
      description: '每次自身造成伤害或受到伤害（不含自伤与流血）后，若仍存活则恢复 1 点 HP（不超过最大 HP）。',
    },
  ],
  skills: [
    {
      id: 'hanafusa_bone_blades',
      name: '骨剑',
      flavor: '这是我的一部分哦！',
      category: 'status',
      phase: 'status',
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '无法被封锁/破解。',
        '自身 HP ≤ 12 时可用。',
        '基础 ATK 永久 +10，普通打击转为真实伤害且伤害 ×2。',
        '【绝刺】升级为【绝刺·剑】。',
      ].join('\n'),
      canUse: (_ctx, self) => self.hp <= 12,
      execute: (ctx, self) => {
        self.flags.boneBladesActive = true;
        self.baseAtk += 10;
        ctx.log('skill', `【骨剑】出鞘！${self.def.name} 基础 ATK +10（当前 ${self.baseAtk}），普通打击转为真伤 ×2，解锁【绝刺·剑】！`);
      },
    },
    {
      id: 'hanafusa_acupoint',
      name: '灵枢擒拿术',
      flavor: '西医要学，中医也要学。',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '造成 1+1d3 点打击伤害，并点穴使对手本回合无法行动。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'hanafusa_acupoint', name: '灵枢擒拿术', category: 'strike' }, 70, '>=')) {
          return;
        }
        const d3 = ctx.rng.d(3);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 1 + d3,
          source: 'strike_skill',
          label: `灵枢擒拿术(1+1d3:${d3})`,
        });
        if (!ctx.state.finished) {
          opponent.cannotActThisTurn = true;
          ctx.log('status', `${opponent.def.name} 中了【灵枢擒拿术】，本回合无法行动！`);
        }
      },
    },
    {
      id: 'hanafusa_lethal_stab',
      name: '绝刺 / 绝刺·剑',
      flavor: '问题在如何绕到背后',
      category: 'strike',
      ct: 5,
      priority: 7,
      description: [
        '常态下，对手进行 1d100 察觉判定，≥ 75 则释放失败。',
        '成功时造成 4 点真实伤害，使对手本回合无法行动。',
        '开启【骨剑】后改为【绝刺·剑】，对手依次进行 3 次 1d100 察觉判定。',
        '三次判定分别需 ≥ 75、≥ 65、≥ 45 才算通过。',
        '通过 3 次，技能失败。',
        '通过 2 次，造成 4 点真实伤害。',
        '通过 1 次，造成 4+1d4 点真实伤害。',
        '全部未通过，造成 8+1d4 点真实伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (!self.flags.boneBladesActive) {
          if (ctx.checkSkillPerception(self, opponent, { id: 'hanafusa_lethal_stab', name: '绝刺', category: 'strike' }, 75, '>=')) {
            return;
          }
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 4,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '绝刺',
          });
          if (!ctx.state.finished) {
            opponent.cannotActThisTurn = true;
            ctx.log('status', `${opponent.def.name} 遭【绝刺】封穴，本回合无法行动！`);
          }
          return;
        }

        if (!opponent.seenSkillIds.includes('hanafusa_lethal_stab')) {
          opponent.seenSkillIds.push('hanafusa_lethal_stab');
        }
        const reqs = [75, 65, 45];
        let passes = 0;
        const rolls: number[] = [];
        for (const req of reqs) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_skill');
          rolls.push(check.total);
          if (check.total >= req) passes += 1;
        }
        ctx.log('skill', `${opponent.def.name}【绝刺·剑】三重察觉判定（75/65/45）：[${rolls.join(' / ')}] → 通过 ${passes} 次`);

        if (passes >= 3) {
          ctx.log('skill', `${opponent.def.name} 险象环生全部避开【绝刺·剑】！`);
        } else if (passes === 2) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 4,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '绝刺·剑（擦伤）',
          });
        } else if (passes === 1) {
          const d4 = ctx.rng.d(4);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 4 + d4,
            source: 'strike_skill',
            isTrueDamage: true,
            label: `绝刺·剑(4+1d4:${d4})`,
          });
        } else {
          const d4 = ctx.rng.d(4);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 8 + d4,
            source: 'strike_skill',
            isTrueDamage: true,
            label: `绝刺·剑·贯穿(8+1d4:${d4})`,
          });
        }
      },
    },
    {
      id: 'hanafusa_heel_kick',
      name: '高压气爆踢',
      flavor: '瞬间！加速哦',
      category: 'strike',
      ct: 8,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，> 80 则释放失败。',
        '造成 4+1d5 点打击伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'hanafusa_heel_kick', name: '高压气爆踢', category: 'strike' }, 80, '>')) {
          return;
        }
        const d5 = ctx.rng.d(5);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4 + d5,
          source: 'strike_skill',
          label: `高压气爆踢(4+1d5:${d5})`,
        });
      },
    },
  ],
  hooks: {
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role !== 'attacker') return;
      if (modCtx.request.tier === 'small' || modCtx.request.tier === 'xlarge') {
        modCtx.request.isTrueDamage = true;
      }
      if (self.flags.boneBladesActive && modCtx.request.source === 'normal_strike') {
        modCtx.request.isTrueDamage = true;
        modCtx.addMultiplier(2, '骨剑');
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request) => {
      if (
        !ctx.state.finished &&
        finalDamage > 0 &&
        request.source !== 'self' &&
        request.source !== 'bleed' &&
        self.hp > 0 &&
        self.hp < self.maxHp
      ) {
        ctx.heal(self, 1, '死亡医师', { silent: true });
        ctx.log('info', `【死亡医师】手术自愈 +1 HP（当前 ${self.hp}/${self.maxHp}）`);
      }
    },
  },
};
