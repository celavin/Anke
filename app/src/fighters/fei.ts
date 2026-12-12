import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function checkDivineDemon(ctx: CombatContext, self: FighterState): void {
  if (self.flags.feiDivineDemon) return;
  if ((self.hp > 0 && self.hp <= 14) || ctx.state.turn >= 5) {
    self.flags.feiDivineDemon = true;
    self.counters.feiDivineDemonStartTurn = ctx.state.turn;
    self.baseAtk += 25;
    self.basePerception += 10;
    ctx.log(
      'status',
      `【神魔】开启！${self.def.name} 凭神与堕落鬼双重解放：基础 ATK +25（当前 ${self.baseAtk}），基础察觉 +10（当前 ${self.basePerception}），【虎之器·新派生二虎流】失效且失去受击回避，解锁【血弹】与【最大出力·神魔冲拳】！`,
    );
  }
}

export const feiFighter: FighterDefinition = {
  id: 'fei',
  hasThrowResistance: true,
  name: '飞王芳',
  title: '虎之器',
  style: 'hybrid',
  baseAtk: 275,
  maxHp: 22,
  basePerception: 20,
  baseGrapple: 45,
  passives: [
    {
      name: '虎之器·新派生二虎流',
      flavor: '二虎流，早就进化到下一个阶段了。',
      description:
        '仅在未开启【神魔】的常态下生效：\n受到打击系与投系技能伤害 -2；自身受到的 1 个大伤害视为小伤害；\n自身造成中伤害时使对手下回合 ATK -10；造成特大伤害时追加 2 点投技伤害。',
    },
    {
      name: '神魔',
      flavor: '超越凭神与堕落鬼的禁忌领域',
      description:
        '当前 HP ≤ 14 或第 5 回合开始时自动开启（持续至战斗结束）：\n开启后立即失效【虎之器·新派生二虎流】的全部效果，且自身受击表失去回避（第 1 格改为小伤害）；\n获得基础 ATK +25、基础察觉 +10，自身造成的普通打击伤害均视为大伤害 +2（掷出特大伤害时再额外 +2），并解锁【血弹】与【最大出力·神魔冲拳】。\n致命过载代价：开启【神魔】后，每回合开始时自身承受 2 点可致命真实自伤；自开启后的第 4 回合起，每回合开始时的可致命真实自伤递增为 3 点。',
    },
  ],
  skills: [
    {
      id: 'fei_flashfire_flick',
      name: '闪火·弹指',
      flavor: '太慢了，就像动作人偶一样。',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，≥80 则释放失败。\n常态下：造成 2+1d3 点打击伤害，并使对手下回合 ATK -15。\n【神魔】状态下：转为造成 4+1d3 点真实伤害，并额外消耗自身 1 点可致命 HP。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'fei_flashfire_flick', name: '闪火·弹指', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        const dd = Boolean(self.flags.feiDivineDemon);
        const r = ctx.rng.d(3);
        if (dd) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 1,
            source: 'self',
            isTrueDamage: true,
            label: '闪火·弹指（神魔过载）',
          });
          if (ctx.state.finished) return;
          const raw = 4 + r;
          ctx.log('skill', `${self.def.name} 在【神魔】下施放【闪火·弹指】！【4+1d3(${r})=${raw}】真实伤害！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: raw,
            source: 'strike_skill',
            isTrueDamage: true,
            label: '闪火·弹指',
          });
        } else {
          const raw = 2 + r;
          ctx.log('skill', `${self.def.name} 施放【闪火·弹指】！【2+1d3(${r})=${raw}】打击伤害，使对手下回合 ATK -15！`);
          const dealt = ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: raw,
            source: 'strike_skill',
            label: '闪火·弹指',
          });
          if (dealt > 0 && !ctx.state.finished) {
            ctx.addNextTurnAtkMod(opponent, -15, '闪火·弹指');
          }
        }
      },
    },
    {
      id: 'fei_weeping_willow',
      name: '操流型·柳与消力',
      flavor: '徒劳的蛮力',
      category: 'throw',
      ct: 4,
      priority: 6,
      tagNote: undefined,
      description:
        '仅常态可用。\n对手进行一次 1d100 察觉判定，≥75 则释放失败。\n释放成功时本回合自身拼点自动胜利，并对对手造成 2+1d4 点投技伤害。',
      canUse: (_ctx, self) => !self.flags.feiDivineDemon,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'fei_weeping_willow', name: '操流型·柳与消力', category: 'throw' },
          75,
          '>=',
        );
        if (perceived) return;
        self.flags.autoWinClashThisTurn = true;
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log('skill', `${self.def.name}【操流型·柳与消力】借力打力！拼点自动胜利，造成【2+1d4(${r})=${raw}】投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '操流型·柳与消力',
        });
      },
    },
    {
      id: 'fei_blood_bullets',
      name: '血弹',
      flavor: '既然流血了，那就拿来当子弹吧。',
      category: 'strike',
      ct: 3,
      priority: 7,
      tagNote: undefined,
      description:
        '仅在【神魔】状态下可用，免除对手察觉判定。\n主动消耗自身 2 点可致命 HP，对对手造成 4+1d3 点真实伤害，并使对手下回合 ATK -15。',
      canUse: (_ctx, self) => Boolean(self.flags.feiDivineDemon),
      execute: (ctx, self, opponent) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 2,
          source: 'self',
          isTrueDamage: true,
          label: '血弹（鲜血消耗）',
        });
        if (ctx.state.finished) return;
        const r = ctx.rng.d(3);
        const raw = 4 + r;
        ctx.log('skill', `${self.def.name} 甩出必中【血弹】！【4+1d3(${r})=${raw}】真实伤害，使对手下回合 ATK -15！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '血弹',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -15, '血弹·视线干扰');
        }
      },
    },
    {
      id: 'fei_max_output_divine_demon',
      name: '最大出力·神魔冲拳',
      flavor: '看清楚了！！我才是真正的「虎之器」！！',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      unblockable: true,
      priority: 8,
      tagNote: undefined,
      description:
        '无法被封锁。\n一场比赛只能使用一次，仅在【神魔】状态下可用。\n对手进行一次 1d100 察觉判定，≥85 则释放失败。\n主动消耗自身 4 点可致命 HP，本回合自身获得 +45 额外 ATK，对对手造成 8+1d4 点真实伤害，使对手抗异常察觉 ≤70 时陷入眩晕并附加一次标准肢体破坏。\n施放本技能后的下一回合结束时，若对手未倒下，自身直接失败。',
      canUse: (_ctx, self) => Boolean(self.flags.feiDivineDemon),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'fei_max_output_divine_demon', name: '最大出力·神魔冲拳', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 4,
          source: 'self',
          isTrueDamage: true,
          label: '最大出力（血管过载）',
        });
        if (ctx.state.finished) return;
        self.counters.feiBurstDefeatTurn = ctx.state.turn + 1;
        ctx.addTurnBonusAtk(self, 45, '最大出力·神魔冲拳');
        const r = ctx.rng.d(4);
        const raw = 8 + r;
        ctx.log('skill', `${self.def.name} 百分百出力轰出【最大出力·神魔冲拳】！ATK +45，【8+1d4(${r})=${raw}】真实伤害！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '最大出力·神魔冲拳',
        });
        if (dealt > 0 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 70) {
            ctx.log('status', `【最大出力·神魔冲拳】剧烈冲击：${opponent.def.name} 察觉【${check.total} ≤ 70】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
          if (!ctx.state.finished) {
            ctx.applyLimbBreak(opponent, undefined, 'major');
          }
        }
      },
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      if (self.flags.feiDivineDemon) {
        const elapsed = ctx.state.turn - (self.counters.feiDivineDemonStartTurn ?? ctx.state.turn);
        const selfDmg = elapsed >= 4 ? 3 : 2;
        ctx.log(
          'status',
          `【神魔】致命过载（第 ${elapsed} 回合）：${self.def.name} 承受 ${selfDmg} 点可致命真实自伤！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: selfDmg,
          source: 'self',
          isTrueDamage: true,
          label: '神魔过载自伤',
        });
      } else {
        checkDivineDemon(ctx, self);
      }
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker') {
        if (!self.flags.feiDivineDemon) return slots;
        return slots.map((s) =>
          s.kind === 'small' || s.kind === 'medium'
            ? { ...s, kind: 'large', label: '大伤害（神魔）', modifiedBy: '神魔' }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      if (self.flags.feiDivineDemon) {
        if (updated[0] && updated[0].kind === 'dodge') {
          updated[0] = { ...updated[0], kind: 'small', label: '小伤害（神魔过载）', modifiedBy: '神魔' };
        }
      } else {
        const lgIdx = updated.findIndex((s) => s.kind === 'large');
        if (lgIdx >= 0) {
          updated[lgIdx] = {
            ...updated[lgIdx],
            kind: 'small',
            label: '小伤害（卸力化劲）',
            modifiedBy: '虎之器·新派生二虎流',
          };
        }
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'defender') {
        if (
          !self.flags.feiDivineDemon &&
          (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill')
        ) {
          modCtx.addReduction(2, '虎之器·新派生二虎流');
        }
        return;
      }
      if (self.flags.feiDivineDemon && modCtx.request.source === 'normal_strike') {
        modCtx.addBonus(2, '神魔');
        if (modCtx.request.tier === 'xlarge') {
          modCtx.addBonus(2, '神魔·特大强化');
        }
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || self.flags.feiDivineDemon || ctx.state.finished) return;
      if (tier === 'medium') {
        ctx.addNextTurnAtkMod(opponent, -10, '虎之器·新派生二虎流');
      } else if (tier === 'xlarge') {
        ctx.log('skill', `【虎之器·新派生二虎流】顺势摔投追击，对 ${opponent.def.name} 造成 2 点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'throw_skill',
          label: '操流摔投',
        });
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _finalDamage, _req, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        checkDivineDemon(ctx, self);
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (
        self.counters.feiBurstDefeatTurn !== undefined &&
        ctx.state.turn >= self.counters.feiBurstDefeatTurn &&
        !ctx.state.finished
      ) {
        ctx.forceWin(opponent.side, `${self.def.name} 因心血管极限过载当场爆裂`);
      }
    },
  },
};
