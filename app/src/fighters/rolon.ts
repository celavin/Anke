import type { FighterDefinition } from '../engine/types';

export const rolonFighter: FighterDefinition = {
  id: 'rolon',
  name: '罗伦·多纳尔',
  title: '炼狱之王',
  style: 'hybrid',
  baseAtk: 280,
  maxHp: 24,
  basePerception: 25,
  baseGrapple: 50,
  combatDieCount: 2,
  combatDieSides: 50,
  passives: [
    {
      name: '炼狱之王',
      flavor: '四百二十二胜，零败',
      description: [
        '自身拼点骰改为 2d50（出目高度收敛，极难失误亦极难出现极端高点）。',
        '自身造成小伤害时伤害 +1。',
        '自身造成大伤害或特大伤害时，使对手下回合 ATK -10 并击碎对手至多 1 点护甲。',
      ].join('\n'),
    },
    {
      name: '关节消力',
      flavor: '旋转肩胛，卸去一切重击',
      description: [
        '受到普通打击时，大伤害与特大伤害减半，向上取整。',
        '受到的打击和投技技能伤害每次最多 4 点。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'rolon_invisible_elbow',
      name: '不可视之肘',
      flavor: '在视野死角切入的利刃',
      category: 'strike',
      ct: 3,
      priority: 7,
      description: [
        '本场首次施放免除对手察觉判定。',
        '后续施放时对手进行 1d100 察觉判定，≥85 则释放失败。',
        '释放成功造成 2+1d4 点打击伤害并附加 2 回合流血，同时使对手当前所有冷却中的主动技能冷却时间 +1 回合。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const firstCast = !self.flags.rolonElbowCastOnce;
        self.flags.rolonElbowCastOnce = true;
        if (!firstCast) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'rolon_invisible_elbow', name: '不可视之肘', category: 'strike' },
            85,
            '>=',
          );
          if (perceived) return;
        }
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log(
          'skill',
          `${self.def.name} 死角切出【不可视之肘】${firstCast ? '（免察觉首肘）' : ''}！【2+1d4(${r})=${raw}】`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '不可视之肘',
        });
        if (!ctx.state.finished) {
          if (dealt > 0) {
            ctx.applyBleed(opponent, 2, self);
          }
          const delayed: string[] = [];
          for (const s of opponent.def.skills) {
            if (!s.passiveOnly && (opponent.skillCooldowns[s.id] ?? 0) > 0) {
              opponent.skillCooldowns[s.id] += 1;
              delayed.push(s.name);
            }
          }
          if (delayed.length > 0) {
            ctx.log(
              'status',
              `【不可视之肘】死角压迫！${opponent.def.name} 冷却中的技能（${delayed.join('、')}）冷却时间 +1 回合！`,
            );
          }
        }
      },
    },
    {
      id: 'rolon_shoulder_flurry',
      name: '转肩连打·封步',
      flavor: '不要妄想拉开距离。',
      category: 'strike',
      ct: 4,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '本回合额外 ATK +15，连续造成 2 次 2 点打击伤害。',
        '从对手已就绪且可封锁的主动技能中，选 CT 最长的一招，使其冷却 1 回合。',
        '若无可选技能，改为使对手下回合 ATK -15。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rolon_shoulder_flurry', name: '转肩连打·封步', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 15, '转肩连打·封步');
        ctx.log('skill', `${self.def.name} 贴身发动【转肩连打·封步】！本回合 ATK +15，连续打出 2 次 2 点打击伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'strike_skill',
          label: '转肩连打·封步（第一段）',
        });
        if (!ctx.state.finished) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'strike_skill',
            label: '转肩连打·封步（第二段）',
          });
        }
        if (!ctx.state.finished) {
          // 就绪技能须通过使用条件，排除被动、免封、已封、冷却中及次数耗尽的技能。按标称 CT 降序，平手取列表靠前者。
          const readySkills = opponent.def.skills
            .filter(
              (s) =>
                !s.passiveOnly &&
                !s.unblockable &&
                !opponent.sealedSkillIds.includes(s.id) &&
                (opponent.skillCooldowns[s.id] ?? 0) === 0 &&
                !(s.oncePerMatch && (opponent.skillUseCounts[s.id] ?? 0) > 0) &&
                (!s.canUse || s.canUse(ctx, opponent, self)),
            )
            .sort((a, b) => (b.ct ?? 1) - (a.ct ?? 1));

          if (readySkills.length > 0) {
            const target = readySkills[0];
            opponent.skillCooldowns[target.id] = 1;
            ctx.log(
              'status',
              `【转肩连打·封步】压制起手！${opponent.def.name} 已就绪的【${target.name}】被强行压回 1 回合冷却！`,
            );
          } else {
            ctx.addNextTurnAtkMod(opponent, -15, '转肩连打·封步');
            ctx.log('status', `【转肩连打·封步】对手无已就绪主动技能，改为使 ${opponent.def.name} 下回合 ATK -15！`);
          }
        }
      },
    },
    {
      id: 'rolon_change_of_scenery',
      name: '天地的变幻',
      flavor: '欢迎来到极近身的地狱。',
      category: 'strike',
      ct: 6,
      priority: 5,
      description: [
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '释放成功造成 3+1d4 点真实伤害。',
        '对手当前每有 1 个处于冷却中的主动技能，本次伤害额外 +1（最多 +4）。',
        '若对手当前至少有 2 个主动技能处于冷却中，对手抗异常察觉 ≤60 时陷入眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rolon_change_of_scenery', name: '天地的变幻', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const coolingCount = opponent.def.skills.filter(
          (s) => !s.passiveOnly && (opponent.skillCooldowns[s.id] ?? 0) > 0,
        ).length;
        const bonus = Math.min(4, coolingCount);
        const r = ctx.rng.d(4);
        const raw = 3 + r + bonus;
        ctx.log(
          'skill',
          `${self.def.name} 轰出【天地的变幻】！【3+1d4(${r})${bonus > 0 ? `+${bonus}(${coolingCount}技冷却中)` : ''}=${raw}】真实伤害！`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '天地的变幻',
        });
        if (coolingCount >= 2 && dealt > 0 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 60) {
            ctx.log('status', `【天地的变幻】极近身封锁震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
  ],
  hooks: {
    // 大伤害与特大伤害减半，直伤上限按单次技能伤害计算，不合并多段，也不额外减免流血。
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small') {
          modCtx.addBonus(1, '炼狱之王');
        }
        return;
      }
      if (
        modCtx.request.source === 'normal_strike' &&
        (modCtx.request.tier === 'large' || modCtx.request.tier === 'xlarge')
      ) {
        modCtx.setHalf('关节消力');
      } else if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
        modCtx.setCap(4, '关节消力');
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'large' || tier === 'xlarge') {
        ctx.addNextTurnAtkMod(opponent, -10, '炼狱之王');
        if (opponent.armor > 0) {
          opponent.armor -= 1;
          ctx.log('status', `【炼狱之王】重击震碎 ${opponent.def.name} 1 点护甲（剩余 ${opponent.armor}）！`);
        }
      }
    },
  },
};
