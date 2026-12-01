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
  passives: [
    {
      name: '马尼拉的怪物',
      flavor: '四百二十二胜，零败',
      description:
        '自身受到的 1 个大伤害视为中伤害，受到直接伤害技能攻击时伤害 -1；造成小伤害时 +1 并发动【近身肘切】；造成中伤害时 +1 并使对手下回合 ATK -10；造成大伤害时发动【转肩重击】；造成特大伤害时 +2 并击碎对手至多 2 点护甲；本场首次 HP 归零时锁 1 血续战。',
    },
    {
      name: '极近身·先之先',
      flavor: '近身之内，没有死角',
      description:
        '对本场已经见过一次的对手技能，自身察觉额外 +15；拼点前掷 1d100，若出目与双方任一拼点出目相差 ≤ 10，本回合拼点自动胜利；成功识破对手技能或回避攻击后，下回合获得 +15 额外 ATK。',
    },
  ],
  skills: [
    {
      id: 'rolon_invisible_elbow',
      name: '不可视之肘',
      flavor: '等你看见肘尖时，已经晚了',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '本场首次施放不可被识破；后续施放时对手察觉 ≥ 85 才释放失败；造成 3+1d4 点打击伤害并附加 2 回河流血。',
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
        const raw = 3 + r;
        ctx.log(
          'skill',
          `${self.def.name} 死角切出【不可视之肘】${firstCast ? '（无死角首肘）' : ''}！【3+1d4(${r})=${raw}】`,
        );
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '不可视之肘',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyBleed(opponent, 2, self);
        }
      },
    },
    {
      id: 'rolon_shoulder_flurry',
      name: '转肩连打',
      flavor: '肩胛释放，连绵不绝',
      category: 'strike',
      ct: 4,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 则释放失败；成功时本回合自身获得 +25 额外 ATK，造成 2+1d4 点打击伤害，且本回合自身造成的小伤害视为大伤害。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rolon_shoulder_flurry', name: '转肩连打', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 25, '转肩连打');
        self.flags.rolonShoulderFlurryThisTurn = true;
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log('skill', `${self.def.name} 发动【转肩连打】！ATK +25，【2+1d4(${r})=${raw}】，本回合小伤害视为大伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '转肩连打',
        });
      },
    },
    {
      id: 'rolon_joint_limp',
      name: '关节消力·反制',
      flavor: '卸去劲道，顺势反击',
      category: 'status',
      phase: 'status',
      ct: 5,
      priority: 7,
      description:
        '本回合自身获得 2 点护甲且受到敌方非流血伤害 -2；若本回合拼点失利，回合末对对手反击造成 3 点打击伤害并使自身下回合获得 +15 额外 ATK。',
      execute: (ctx, self) => {
        self.flags.rolonJointLimpThisTurn = true;
        self.armor += 2;
        ctx.log(
          'skill',
          `${self.def.name} 施展【关节消力·反制】！获得 2 点护甲（当前 ${self.armor}），本回合敌方非流血伤害 -2！`,
        );
      },
    },
    {
      id: 'rolon_change_of_scenery',
      name: '天地的变幻',
      flavor: '贴身之后，再无退路',
      category: 'strike',
      ct: 6,
      priority: 5,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 则释放失败；成功时本回合 ATK +20，造成 4+1d4 点真实伤害；若实际伤害 ≥ 6，对手抗异常察觉 ≤ 60 时眩晕。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rolon_change_of_scenery', name: '天地的变幻', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 20, '天地的变幻');
        const r = ctx.rng.d(4);
        const raw = 4 + r;
        ctx.log('skill', `${self.def.name} 轰出【天地的变幻】！ATK +20，【4+1d4(${r})=${raw}】真实伤害！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '天地的变幻',
        });
        if (dealt >= 6 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 60) {
            ctx.log('status', `【天地的变幻】重创震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'rolon_close_elbow',
      name: '近身肘切',
      flavor: '顺势切入，分毫不差',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·小伤害',
      description: '顺势切入肘击，追加造成 2 点打击伤害。',
      execute: () => {},
    },
    {
      id: 'rolon_shoulder_heavy',
      name: '转肩重击',
      flavor: '比看起来沉重得多的一击',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·大伤害',
      description: '转肩加速重击，追加造成 2 点打击伤害；随后对手进行抗异常察觉判定，≤ 55 则陷入眩晕。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.senseFirstSeenBonus = true;
      self.counters.senseFirstSeenBonusAmount = 15;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.rolonShoulderFlurryThisTurn = false;
      self.flags.rolonJointLimpThisTurn = false;
      self.flags.rolonLostClashThisTurn = false;
    },
    onPredictClash: (ctx, _self, _opp, rollA, rollB) => {
      const pred = ctx.rng.d(100);
      const diff = Math.min(Math.abs(pred - rollA), Math.abs(pred - rollB));
      if (diff <= 10) {
        ctx.log('info', `【极近身·先之先】预测骰【1d100：${pred}】命中出目（${rollA} / ${rollB}，相差≤10）！`);
        return { hit: true, diff };
      }
      return { hit: false, diff };
    },
    onSkillPerceived: (ctx, self) => {
      ctx.addNextTurnAtkMod(self, 15, '极近身·先之先');
      ctx.log('status', `【极近身·先之先】识破招式！${self.def.name} 下回合获得 +15 额外 ATK！`);
    },
    onDodge: (ctx, self, _opp, role) => {
      if (role !== 'defender') return;
      ctx.addNextTurnAtkMod(self, 15, '极近身·先之先');
      ctx.log('status', `【极近身·先之先】闪避反制！${self.def.name} 下回合获得 +15 额外 ATK！`);
    },
    onClashResolved: (_ctx, self, _opp, info) => {
      if (!info.won) {
        self.flags.rolonLostClashThisTurn = true;
      }
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker') {
        if (self.flags.rolonShoulderFlurryThisTurn) {
          return slots.map((s) =>
            s.kind === 'small'
              ? { ...s, kind: 'large', label: '大伤害（转肩连打）', modifiedBy: '转肩连打' }
              : s,
          );
        }
        return slots;
      }
      const updated = slots.map((s) => ({ ...s }));
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'medium', label: '中伤害（马尼拉怪物）', modifiedBy: '马尼拉的怪物' };
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.tier === 'small' || modCtx.request.tier === 'medium') {
          modCtx.addBonus(1, '马尼拉的怪物');
        } else if (modCtx.request.tier === 'xlarge') {
          modCtx.addBonus(2, '马尼拉的怪物');
        }
        return;
      }
      if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
        modCtx.addReduction(1, '马尼拉的怪物·关节消力');
      }
      if (
        self.flags.rolonJointLimpThisTurn &&
        modCtx.request.source !== 'bleed' &&
        modCtx.request.source !== 'self'
      ) {
        modCtx.addReduction(2, '关节消力·反制');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'small') {
        ctx.log('skill', `【马尼拉的怪物】近身肘切追击，对 ${opponent.def.name} 造成 2 点打击伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '近身肘切',
        });
      } else if (tier === 'medium') {
        ctx.addNextTurnAtkMod(opponent, -10, '马尼拉的怪物·压制');
      } else if (tier === 'large') {
        ctx.log('skill', `【马尼拉的怪物】转肩重击追加 2 点打击伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '转肩重击',
        });
        if (!ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 55) {
            ctx.log('status', `【转肩重击】震晕判定：${opponent.def.name} 察觉【${check.total} ≤ 55】，陷入眩晕！`);
            ctx.applyStun(opponent, 'strike');
          }
        }
      } else if (tier === 'xlarge' && opponent.armor > 0) {
        const broken = Math.min(2, opponent.armor);
        opponent.armor -= broken;
        ctx.log('status', `【马尼拉的怪物】特大重击震碎 ${opponent.def.name} ${broken} 点护甲（剩余 ${opponent.armor}）！`);
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.rolonJointLimpThisTurn && self.flags.rolonLostClashThisTurn && !ctx.state.finished) {
        ctx.log('skill', `【关节消力·反制】卸力反击！对 ${opponent.def.name} 造成 3 点打击伤害，下回合自身 ATK +15！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'other',
          label: '关节消力（反击）',
        });
        if (!ctx.state.finished) {
          ctx.addNextTurnAtkMod(self, 15, '关节消力·反制');
        }
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.rolonLethalSaved) return false;
      self.flags.rolonLethalSaved = true;
      self.hp = 1;
      ctx.log('status', `【马尼拉的怪物】极限韧性发动！${self.def.name} 强行锁 1 血继续战斗！`);
      return true;
    },
  },
};
