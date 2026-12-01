import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function releaseLimiter(ctx: CombatContext, self: FighterState, reason: string): void {
  if (!self.flags.shenLimiterActive) return;
  self.flags.shenLimiterActive = false;
  self.flags.shenSeriousMode = true;
  self.baseAtk += 20; // restore -15 + serious +5 (265 -> 285)
  ctx.log(
    'status',
    `【自我限幅解除】${reason}！${self.def.name} 解除神经与肌肉压制，基础 ATK +20（当前 ${self.baseAtk}），解锁【连接者之威·一击定音】！`,
  );
}

export const shenFighter: FighterDefinition = {
  id: 'shen',
  name: '申武龙',
  title: '连接者',
  style: 'hybrid',
  baseAtk: 280,
  maxHp: 25,
  basePerception: 25,
  baseGrapple: 70,
  passives: [
    {
      name: '自我限幅·降维对等',
      flavor: '我稍微放点水，不然太无聊了',
      description:
        '开局处于【放水限幅】状态：基础 ATK 临时 -15；当自身 HP ≤ 15 或第 5 回合开始时自动解除限幅，恢复 15 点基础 ATK 并额外 +5（认真模式），解锁【连接者之威·一击定音】。',
    },
    {
      name: '连接者的“原理”',
      flavor: '不是力气大，只是发力的原理不同',
      description:
        '受到常规打击与技能伤害 -1；受击表 1 个大伤害视为回避；已见技能察觉 +15；拼点前掷 1d100 预测（限幅内相差 ≤ 6，解除后 ≤ 10 自动胜利）；小伤害转中伤害，中伤害 +1 且永久降对手 2 点基础 ATK，大伤害 +1，特大伤害 +2 且对手抗异常察觉 ≤ 60 时眩晕；免疫首次眩晕；首次濒死调息锁定 2 HP 并解除限幅。',
    },
  ],
  skills: [
    {
      id: 'shen_principle_flick',
      name: '原理·寸劲拂击',
      flavor: '轻描淡写，却已崩解架势',
      category: 'strike',
      ct: 3,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 85 才释放失败；造成 3+1d3 点打击伤害，并使对手下回合 ATK -10。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_principle_flick', name: '原理·寸劲拂击', category: 'strike' },
          85,
          '>=',
        );
        if (perceived) return;
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log('skill', `${self.def.name} 轻描淡写挥出【原理·寸劲拂击】！【3+1d3(${r})=${raw}】打击伤害！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          label: '原理·寸劲拂击',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -10, '原理·力学崩解');
        }
      },
    },
    {
      id: 'shen_breathing',
      name: '呼吸调息·绝对从容',
      flavor: '千年呼吸，静如止水',
      category: 'status',
      phase: 'status',
      ct: 5,
      unblockable: true,
      priority: 8,
      description:
        '无法被封锁/破解；本回合获得 2 点护甲并清除自身流血状态；若已解除限幅，额外恢复 4 点 HP（不超过最大 HP）。',
      execute: (ctx, self) => {
        self.armor += 2;
        self.bleedTurns = 0;
        let healNote = '';
        if (self.flags.shenSeriousMode && self.hp < self.maxHp) {
          const heal = Math.min(4, self.maxHp - self.hp);
          self.hp += heal;
          healNote = `，并恢复 ${heal} 点 HP（当前 ${self.hp}）`;
        }
        ctx.log(
          'skill',
          `${self.def.name} 运转【呼吸调息·绝对从容】！获得 2 点护甲（当前 ${self.armor}）并止血${healNote}！`,
        );
      },
    },
    {
      id: 'shen_principle_counter',
      name: '原理·破势反制',
      flavor: '发力之前，胜负已分',
      category: 'throw',
      ct: 5,
      priority: 7,
      description:
        '对手进行 1d100 察觉判定，若 ≥ 80 才释放失败；清空对手本回合全部额外 ATK，造成 3+1d3 点投技伤害，并使自身本回合拼点自动胜利。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_principle_counter', name: '原理·破势反制', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) return;
        ctx.clearTurnBonusAtk(opponent);
        self.flags.autoWinClashThisTurn = true;
        const r = ctx.rng.d(3);
        const raw = 3 + r;
        ctx.log(
          'skill',
          `${self.def.name}【原理·破势反制】瓦解发力！清空对手本回合额外 ATK，拼点自动胜利，造成【3+1d3(${r})=${raw}】投技伤害！`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '原理·破势反制',
        });
      },
    },
    {
      id: 'shen_decisive_blow',
      name: '连接者之威·一击定音',
      flavor: '好了，热身到此为止',
      category: 'strike',
      ct: 8,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description:
        '仅在解除限幅后可用，一场限一次，无法被封锁/破解；对手察觉 ≥ 90 才释放失败；本回合 ATK +25，造成 5+1d3 点真实伤害并附加一次小型肢体破坏。',
      canUse: (_ctx, self) => Boolean(self.flags.shenSeriousMode),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'shen_decisive_blow', name: '连接者之威·一击定音', category: 'strike' },
          90,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 25, '连接者之威·一击定音');
        const r = ctx.rng.d(3);
        const raw = 5 + r;
        ctx.log('skill', `${self.def.name} 施放降维打击【连接者之威·一击定音】！ATK +25，【5+1d3(${r})=${raw}】真实伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '连接者之威·一击定音',
        });
        if (!ctx.state.finished) {
          ctx.applyLimbBreak(opponent, undefined, 'minor');
        }
      },
    },
  ],
  hooks: {
    onBattleStart: (ctx, self) => {
      self.flags.senseFirstSeenBonus = true;
      self.counters.senseFirstSeenBonusAmount = 15;
      self.flags.shenLimiterActive = true;
      self.flags.shenFirstStunImmune = true;
      self.baseAtk -= 15;
      ctx.log('status', `【自我限幅】${self.def.name} 主动压制实力迎合对手，基础 ATK 临时 -15（当前 ${self.baseAtk}）`);
    },
    onTurnStart: (ctx, self) => {
      if (self.flags.shenLimiterActive && (ctx.state.turn >= 5 || self.hp <= 15)) {
        releaseLimiter(ctx, self, ctx.state.turn >= 5 ? '第 5 回合热身完毕' : 'HP ≤ 15');
      }
    },
    onPredictClash: (ctx, self, _opp, rollA, rollB) => {
      const range = self.flags.shenLimiterActive ? 6 : 10;
      const pred = ctx.rng.d(100);
      const diff = Math.min(Math.abs(pred - rollA), Math.abs(pred - rollB));
      if (diff <= range) {
        ctx.log('info', `【连接者的“原理”】先读骰【1d100：${pred}】命中出目（${rollA} / ${rollB}，相差≤${range}）！`);
        return { hit: true, diff };
      }
      return { hit: false, diff };
    },
    onStunApplied: (ctx, self) => {
      if (self.flags.shenFirstStunImmune) {
        self.flags.shenFirstStunImmune = false;
        ctx.log('status', `【千年呼吸法】${self.def.name} 凭借完美调息免疫了本场首次眩晕！`);
        return false;
      }
      return true;
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role === 'attacker') {
        return slots.map((s) =>
          s.kind === 'small'
            ? { ...s, kind: 'medium', label: '中伤害（原理）', modifiedBy: '连接者的“原理”' }
            : s,
        );
      }
      const updated = slots.map((s) => ({ ...s }));
      const lgIdx = updated.findIndex((s) => s.kind === 'large');
      if (lgIdx >= 0) {
        updated[lgIdx] = { ...updated[lgIdx], kind: 'dodge', label: '回避（原理）', modifiedBy: '连接者的“原理”' };
      }
      return updated;
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (role === 'defender') {
        if (
          modCtx.request.source === 'normal_strike' ||
          modCtx.request.source === 'strike_skill' ||
          modCtx.request.source === 'throw_skill'
        ) {
          modCtx.addReduction(1, '连接者的“原理”·消力');
        }
        return;
      }
      if (modCtx.request.tier === 'medium' || modCtx.request.tier === 'large') {
        modCtx.addBonus(1, '连接者的“原理”');
      } else if (modCtx.request.tier === 'xlarge') {
        modCtx.addBonus(2, '连接者的“原理”');
      }
    },
    onDamageTierResolved: (ctx, _self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker' || ctx.state.finished) return;
      if (tier === 'medium') {
        opponent.baseAtk = Math.max(1, opponent.baseAtk - 2);
        ctx.log('status', `【原理·破坏重心】${opponent.def.name} 基础 ATK 永久 -2（当前 ${opponent.baseAtk}）！`);
      } else if (tier === 'xlarge') {
        const check = ctx.rollPerceptionFor(opponent, 'anti_status');
        if (check.total <= 60) {
          ctx.log('status', `【连接者的“原理”】重创震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
          ctx.applyStun(opponent, 'strike');
        }
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _finalDamage, _req, role) => {
      if (role === 'defender' && !ctx.state.finished && self.flags.shenLimiterActive && self.hp > 0 && self.hp <= 15) {
        releaseLimiter(ctx, self, 'HP 降至 15 以下');
      }
    },
    onLethal: (ctx, self) => {
      if (self.flags.shenLethalSaved) return false;
      self.flags.shenLethalSaved = true;
      self.hp = 2;
      ctx.log('status', `【千年呼吸法】发动！${self.def.name} 强行调息锁定 2 HP！`);
      releaseLimiter(ctx, self, '濒死调息');
      return true;
    },
  },
};
