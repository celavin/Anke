import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function checkDivineDemon(ctx: CombatContext, self: FighterState): void {
  if (self.flags.feiDivineDemon || self.hp <= 0) return;
  if (self.hp <= 14 || ctx.state.turn >= 5) {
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
      flavor: '二虎流也是会与时俱进的嘛。',
      description: [
        '仅常态生效。',
        '受到打击系与投系技能伤害 -2，自身受到的 1 个大伤害视为小伤害。',
        '普通打击造成中伤害时，使对手下回合 ATK -10。',
        '造成特大伤害时，追加 2 点投技伤害。',
      ].join('\n'),
    },
    {
      name: '神魔',
      flavor: '好慢啊……所有的一切。',
      description: [
        '存活且 Hp ≤ 14 时立即开启，最迟在第 5 回合开始时开启，持续至比赛结束。',
        '失去【虎之器·新派生二虎流】的全部效果，自身受击表第 1 格回避改为小伤害。',
        '基础 ATK +25，基础察觉 +10。',
        '自身普通打击的小、中伤害视为大伤害。',
        '普通打击伤害 +2，特大伤害额外再 +2。',
        '开启当回合不扣血。',
        '此后每回合开始时依次承受 1、2、3 点真实自伤，之后每回合固定 3 点，均可致命。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'fei_flashfire_flick',
      name: '闪火·弹指',
      flavor: '开个玩笑啦！',
      category: 'strike',
      ct: 3,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '常态下造成 2+1d3 点打击伤害，造成实际伤害后使对手下回合 ATK -15。',
        '【神魔】下改为造成 4+1d3 点真实伤害。',
      ].join('\n'),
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
          ctx.log('skill', `${self.def.name} 施放【闪火·弹指】！【2+1d3(${r})=${raw}】打击伤害！`);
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
      flavor: '这种程度的力量，还给你好了。',
      category: 'throw',
      ct: 4,
      priority: 6,
      description: [
        '仅常态可用。',
        '对手进行 1d100 察觉判定，≥75 则释放失败。',
        '本回合自身拼点自动胜利，并造成 2+1d4 点投技伤害。',
      ].join('\n'),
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
      flavor: '啊，浪费了不少呢。',
      category: 'strike',
      ct: 3,
      priority: 7,
      description: [
        '仅在【神魔】下且自身 Hp ≥ 3 时可用。',
        '免除对手察觉判定。',
        '消耗自身 2 点 Hp，造成 4+1d3 点真实伤害。',
        '造成实际伤害后使对手下回合 ATK -15。',
      ].join('\n'),
      canUse: (_ctx, self) => Boolean(self.flags.feiDivineDemon) && self.hp >= 3,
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
        ctx.log('skill', `${self.def.name} 甩出必中【血弹】！【4+1d3(${r})=${raw}】真实伤害！`);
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
      flavor: '师父，你在看吧？',
      category: 'strike',
      ct: 6,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description: [
        '一场比赛只能使用一次。',
        '仅在【神魔】下可用，无法被封锁。',
        '对手进行 1d100 察觉判定，≥85 则释放失败，不启动倒计时。',
        '判定通过后，本回合获得 +45 额外 ATK，造成 8+1d4 点真实伤害。',
        '造成实际伤害后，附加一次标准肢体破坏，并使对手进行一次 1d100 抗异常察觉判定，≤70 则陷入眩晕。',
        '自判定通过起停止【神魔】的回合自伤。',
        '下一回合结束时，若比赛仍未结束，自身直接败北。',
      ].join('\n'),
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
        self.flags.feiSelfDamageStopped = true;
        self.counters.feiBurstDefeatTurn = ctx.state.turn + 1;
        ctx.addTurnBonusAtk(self, 45, '最大出力·神魔冲拳');
        const r = ctx.rng.d(4);
        const raw = 8 + r;
        ctx.log('skill', `${self.def.name} 百分百出力轰出【最大出力·神魔冲拳】！ATK +45，【8+1d4(${r})=${raw}】真实伤害，停止【神魔】回合自伤！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '最大出力·神魔冲拳',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.applyLimbBreak(opponent, undefined, 'major');
          if (!ctx.state.finished) {
            const check = ctx.rollPerceptionFor(opponent, 'anti_status');
            if (check.total <= 70) {
              ctx.log('status', `【最大出力·神魔冲拳】剧烈冲击：${opponent.def.name} 察觉【${check.total} ≤ 70】，陷入眩晕！`);
              ctx.applyStun(opponent, 'skill');
            }
          }
        }
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.feiDivineDemon = false;
      self.flags.feiSelfDamageStopped = false;
    },
    onTurnStart: (ctx, self) => {
      if (self.flags.feiDivineDemon) {
        if (self.flags.feiSelfDamageStopped) return;
        const elapsed = ctx.state.turn - (self.counters.feiDivineDemonStartTurn ?? ctx.state.turn);
        if (elapsed <= 0) return;
        const selfDmg = Math.min(3, elapsed);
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
