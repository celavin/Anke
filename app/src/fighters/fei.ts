import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function checkDivineDemon(ctx: CombatContext, self: FighterState): void {
  if (self.flags.feiDivineDemon) return;
  if ((self.hp > 0 && self.hp <= 15) || ctx.state.turn >= 4) {
    self.flags.feiDivineDemon = true;
    self.baseAtk += 20;
    self.basePerception += 10;
    ctx.log(
      'status',
      `【神魔】开启！${self.def.name} 凭神与堕落鬼双重叠加：基础 ATK +20（当前 ${self.baseAtk}），基础察觉 +10（当前 ${self.basePerception}），普攻与主动攻击技伤害 +2！`,
    );
  }
}

export const feiFighter: FighterDefinition = {
  id: 'fei',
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
      flavor: '这才是真正的二虎流',
      description:
        '受到打击系或投系技能伤害时减免 2 点；受击表 1 个大伤害视为回避；小伤害视为中伤害；中伤害获得 1 点护甲（上限 2 点，【神魔】下不触发）；大伤害 +2；特大伤害 +1 并顺势摔投追加 2 点投技伤害。',
    },
    {
      name: '神魔',
      flavor: '凭神与堕落鬼，凌驾于常理之上',
      description:
        'HP ≤ 15 或第 4 回合开始时自动开启（持续至结束）：基础 ATK +20、基础察觉 +10，普攻与主动攻击技伤害 +2，解锁【血弹】与【最大出力·神魔冲拳】。代价：每回合初受到 2 点非致命真实自伤（若已为 1 HP 则改为基础 ATK 永久 -5）。',
    },
  ],
  skills: [
    {
      id: 'fei_flashfire_ironbreaker',
      name: '闪火·铁碎',
      flavor: '这边？不对，在另一边',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 则释放失败；成功时本回合 ATK +15 并造成 3+1d3 点打击伤害；【神魔】状态下转为真实伤害。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'fei_flashfire_ironbreaker', name: '闪火·铁碎', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 15, '闪火·铁碎');
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        const dd = Boolean(self.flags.feiDivineDemon);
        ctx.log(
          'skill',
          `${self.def.name} 施放【闪火·铁碎】！ATK +15，【3+1d3(${r})=${raw}】${dd ? '（神魔真伤）' : ''}`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: dd,
          label: '闪火·铁碎',
        });
      },
    },
    {
      id: 'fei_weeping_willow',
      name: '操流型·柳与消力',
      flavor: '打在棉花上是什么感觉？',
      category: 'throw',
      ct: 4,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 75 则释放失败；成功时本回合拼点自动胜利，并对对手造成 2+1d4 点投技伤害。',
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
      flavor: '连鲜血也是武器',
      category: 'strike',
      ct: 4,
      priority: 7,
      description:
        '仅【神魔】状态下可用，免除对手察觉判定（必定命中）；消耗自身 1 点非致命 HP，造成 3+1d3 点真实伤害并使对手下回合 ATK -15。',
      canUse: (_ctx, self) => Boolean(self.flags.feiDivineDemon),
      execute: (ctx, self, opponent) => {
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: self.side,
          amount: 1,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '血弹（鲜血消耗）',
        });
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log('skill', `${self.def.name} 甩出必中【血弹】！【3+1d3(${r})=${raw}】真实伤害，干扰视线使对手下回合 ATK -15！`);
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
      flavor: '燃烧生命，倾尽全力的一击！',
      category: 'strike',
      ct: 7,
      oncePerMatch: true,
      priority: 8,
      description:
        '仅【神魔】状态下可用，一场限一次；对手察觉 ≥ 85 才释放失败；消耗自身 3 点非致命 HP，本回合 ATK +35，造成 7+1d4 点真实伤害并使对手抗异常察觉 ≤ 65 时眩晕。',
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
          amount: 3,
          source: 'self',
          isTrueDamage: true,
          nonLethal: true,
          label: '最大出力（血管过载）',
        });
        ctx.addTurnBonusAtk(self, 35, '最大出力·神魔冲拳');
        const r = ctx.rng.d(4);
        const raw = 7 + r;
        ctx.log('skill', `${self.def.name} 燃烧生命轰出【最大出力·神魔冲拳】！ATK +35，【7+1d4(${r})=${raw}】真实伤害！`);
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
          if (check.total <= 65) {
            ctx.log('status', `【最大出力·神魔冲拳】剧烈冲击：${opponent.def.name} 察觉【${check.total} ≤ 65】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      if (self.flags.feiDivineDemon) {
        if (self.hp > 1) {
          ctx.log('status', `【神魔】过载反噬：${self.def.name} 承受 2 点非致命真实自伤！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: self.side,
            amount: 2,
            source: 'self',
            isTrueDamage: true,
            nonLethal: true,
            label: '神魔过载自伤',
          });
        } else {
          self.baseAtk = Math.max(1, self.baseAtk - 5);
          ctx.log('status', `【神魔】血管濒临极限：${self.def.name} 基础 ATK 永久 -5（当前 ${self.baseAtk}）！`);
        }
      } else {
        checkDivineDemon(ctx, self);
      }
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) =>
          s.kind === 'small'
            ? { ...s, kind: 'medium', label: '中伤害（新派二虎流）', modifiedBy: '虎之器·新派生二虎流' }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（火天身法）', modifiedBy: '虎之器·新派生二虎流' };
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, self, _opp, modCtx, role) => {
      if (role === 'defender') {
        if (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill') {
          modCtx.addReduction(2, '操流卸力');
        }
        return;
      }
      if (modCtx.request.tier === 'large') {
        modCtx.addBonus(2, '虎之器·新派生二虎流');
      } else if (modCtx.request.tier === 'xlarge') {
        modCtx.addBonus(1, '虎之器·新派生二虎流');
      }
      if (
        self.flags.feiDivineDemon &&
        (modCtx.request.source === 'normal_strike' ||
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill')
      ) {
        modCtx.addBonus(2, '神魔·极致爆发');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'medium' && !self.flags.feiDivineDemon) {
        if (self.armor < 2) {
          self.armor += 1;
          ctx.log('status', `【金刚型·不坏】${self.def.name} 获得 1 点护甲（当前 ${self.armor}）！`);
        }
      } else if (tier === 'xlarge') {
        ctx.log('skill', `【操流摔投】顺势追击，对 ${opponent.def.name} 造成 2 点投技伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 2,
          source: 'other',
          label: '操流摔投',
        });
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _finalDamage, _req, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        checkDivineDemon(ctx, self);
      }
    },
  },
};
