import type { FighterDefinition } from '../engine/types';

export const mutebaFighter: FighterDefinition = {
  id: 'muteba',
  name: '穆特巴·吉赞加',
  title: '虐杀者',
  style: 'strike',
  baseAtk: 270,
  maxHp: 23,
  basePerception: 40,
  baseGrapple: 0,
  passives: [
    {
      name: '虐杀者',
      flavor: '只是工作需要',
      description: [
        '自身造成小伤害时使对手陷入 3 回合流血，造成特大伤害时使对手陷入轻度肢体破坏。',
        '自身受到面部肢体破坏时的负面效果翻倍。',
        '每次受到对手实际伤害后，自身基础察觉 -3（最低为 0）。',
      ].join('\n'),
    },
    {
      name: '暗黑界最强佣兵',
      flavor: '其实他可以领取残疾人补贴',
      description: [
        '自身受到打击系技能伤害 -1。',
        '遭遇对手组技时与对手进行抗组技察觉对拼，若自身点数更高则破解该组技并反击对手 2 点伤害。',
        '对手释放投技技能时与对手进行察觉对拼，若自身点数更高则直接反制并使其释放失败。',
      ].join('\n'),
    },
    {
      name: '知难而退',
      flavor: '先走为敬',
      description: '自身即将受到致命伤害时，判断危及性命并果断主动弃权退场。',
    },
  ],
  skills: [
    {
      id: 'muteba_upward_kick',
      name: '上冲踢击',
      flavor: '可不要发呆啊~',
      category: 'strike',
      ct: 1,
      oncePerMatch: true,
      priority: 6,
      description: [
        '一场比赛只能使用一次。',
        '本回合获得 +30 额外 ATK，且本回合自身造成的中伤害、大伤害与特大伤害均视为小伤害。',
        '普通打击命中并造成伤害后，追加造成 4 点打击技能伤害。',
      ].join('\n'),
      execute: (ctx, self) => {
        ctx.addTurnBonusAtk(self, 30, '上冲踢击');
        self.flags.mutebaUpwardKickThisTurn = true;
      },
    },
    {
      id: 'muteba_eye_poke',
      name: '处分',
      flavor: '温柔的暂时失明而已',
      category: 'strike',
      ct: 3,
      oncePerMatch: true,
      priority: 5,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，≥ 80 则释放失败。',
        '造成 4 点真实伤害，并使对手陷入面部轻度肢体破坏。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'muteba_eye_poke', name: '处分', category: 'strike' }, 80, '>=')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '处分',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, 'face', 'minor');
        }
      },
    },
    {
      id: 'muteba_heart_jab',
      name: '心脏打击',
      flavor: '针灸，你知道吗？就是类似的技巧。',
      category: 'strike',
      ct: 8,
      oncePerMatch: true,
      priority: 7,
      description: [
        '一场比赛只能使用一次。',
        '对手进行 1d100 察觉判定，≥ 75 则释放失败。',
        '造成 7 点真实伤害，并使对手陷入眩晕与 3 回合流血状态。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        if (ctx.checkSkillPerception(self, opponent, { id: 'muteba_heart_jab', name: '心脏打击', category: 'strike' }, 75, '>=')) {
          return;
        }
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 7,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '心脏打击',
        });
        if (!ctx.state.finished) {
          ctx.applyStun(opponent, 'skill');
          ctx.applyBleed(opponent, 3, self);
        }
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.doubleFaceLimbBreak = true;
    },
    onTurnStart: (_ctx, self) => {
      self.flags.mutebaUpwardKickThisTurn = false;
    },
    onBeforeSkillCast: (ctx, caster, defender, skill) => {
      if (skill.category !== 'throw') return true;
      const dCheck = ctx.rollPerceptionFor(defender, 'anti_skill');
      const cCheck = ctx.rollPerceptionFor(caster, 'normal');
      ctx.log(
        'skill',
        `【暗黑界最强佣兵】察觉对拼：${defender.def.name}(${dCheck.total}) VS ${caster.def.name}(${cCheck.total})`,
      );
      if (dCheck.total > cCheck.total) {
        ctx.log('skill', `${defender.def.name} 识破并反制了投技【${skill.name}】！`);
        return false;
      }
      return true;
    },
    onBeforeGrappleStart: (ctx, victim, controller) => {
      const vCheck = ctx.rollPerceptionFor(victim, 'anti_grapple');
      const cCheck = ctx.rollPerceptionFor(controller, 'anti_grapple');
      ctx.log(
        'grapple',
        `【暗黑界最强佣兵】反组技察觉对拼：${victim.def.name}(${vCheck.total}) VS ${controller.def.name}(${cCheck.total})`,
      );
      if (vCheck.total > cCheck.total) {
        ctx.log('grapple', `${victim.def.name} 反制组技并反击 2 点伤害！`);
        ctx.dealDamage({
          attackerId: victim.side,
          defenderId: controller.side,
          amount: 2,
          source: 'other',
          label: '暗黑界最强佣兵·反制组技',
        });
        return 'block';
      }
      return null;
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'attacker' && self.flags.mutebaUpwardKickThisTurn) {
        return slots.map((s) =>
          s.kind === 'medium' || s.kind === 'large' || s.kind === 'xlarge'
            ? { ...s, kind: 'small', label: '小伤害（上冲踢击）', modifiedBy: '上冲踢击' }
            : s,
        );
      }
      return slots;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender' && modCtx.request.source === 'strike_skill') {
        modCtx.addReduction(1, '暗黑界最强佣兵');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'small') {
        ctx.applyBleed(opponent, 3, self);
      } else if (tier === 'xlarge') {
        ctx.applyLimbBreak(opponent, undefined, 'minor');
      }
      if (self.flags.mutebaUpwardKickThisTurn && dealt > 0) {
        self.flags.mutebaUpwardKickThisTurn = false;
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 4,
          source: 'strike_skill',
          label: '上冲踢击·追加重击',
        });
      }
    },
    onAfterDamageApply: (ctx, self, _opp, finalDamage, request, role) => {
      if (role === 'defender' && finalDamage > 0 && request.source !== 'self' && request.source !== 'bleed') {
        if (self.basePerception > 0) {
          self.basePerception = Math.max(0, self.basePerception - 3);
          ctx.log('info', `${self.def.name} 受创失准，基础察觉 -3（当前 ${self.basePerception}）`);
        }
      }
    },
    onLethal: (ctx, self) => {
      ctx.log('ko', `【知难而退】先走为敬！${self.def.name} 判断危及性命，主动弃权退场！`);
      return false;
    },
  },
};
