import { reduceBaseAtk } from '../engine/baseAtk';
import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function isHeavyOrThrowResistant(opponent: FighterState): boolean {
  return opponent.def.maxHp >= 28 || !!opponent.def.hasThrowResistance;
}

function checkHybridMode(ctx: CombatContext, self: FighterState, reason?: string): void {
  if (self.flags.jurotaHybridMode) return;
  const lowHp = self.hp > 0 && self.hp <= 12;
  const perceivedTwice = (self.counters.jurotaThrowPerceivedCount ?? 0) >= 2;
  if (lowHp || perceivedTwice) {
    self.flags.jurotaHybridMode = true;
    const triggerText = reason ?? (perceivedTwice ? '主动投系技能累计被识破 2 次' : 'HP ≤ 12');
    ctx.log(
      'status',
      `【柔打结合】解禁（${triggerText}）！${self.def.name} 打破柔和矜持，此后主动投系技能被识破时将顺势挥出粗糙直拳！`,
    );
  }
}

function onThrowSkillPerceived(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  fromHellSwing = false,
): void {
  if (ctx.state.finished) return;
  if (self.flags.jurotaHybridMode) {
    ctx.log(
      'skill',
      `【柔打结合】${self.def.name} 投技被识破瞬间顺势挥出粗糙直拳！对 ${opponent.def.name} 造成 3 点打击伤害并使对手下回合 ATK -10！`,
    );
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 3,
      source: 'other',
      directAttack: true,
      label: '柔打结合（粗糙直拳）',
    });
    if (!ctx.state.finished) {
      ctx.addNextTurnAtkMod(opponent, -10, '柔打结合');
    }
    return;
  }

  if (fromHellSwing) {
    self.flags.jurotaNextTurnFirstHitVuln = true;
    ctx.log('status', `【背负投】释放失败露出重心破绽！${self.def.name} 下回合受到的第一次伤害 +1！`);
  }
  self.counters.jurotaThrowPerceivedCount = (self.counters.jurotaThrowPerceivedCount ?? 0) + 1;
  checkHybridMode(ctx, self, '主动投系技能累计被识破 2 次');
}

function triggerLightSwing(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  label: string,
): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `【${label}】指尖一拂，对 ${opponent.def.name} 造成瞬发摔投伤害！`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 2,
    source: 'throw_skill',
    skillId: 'jurota_light_swing',
    unavoidable: true,
    label,
  });
}

function triggerHeavySwing(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `【扣摔】毫无预兆的猛摔！对 ${opponent.def.name} 造成猛烈扣摔伤害！`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 4,
    source: 'throw_skill',
    label: '扣摔',
  });
  if (!ctx.state.finished) {
    const check = ctx.rollPerceptionFor(opponent, 'anti_status');
    if (check.total <= 55) {
      ctx.log('status', `【扣摔】震晕判定：${opponent.def.name} 察觉【${check.total} ≤ 55】，陷入眩晕！`);
      ctx.applyStun(opponent, 'strike');
    } else {
      reduceBaseAtk(ctx, opponent, 3);
      ctx.log('status', `【扣摔】重摔挫伤：${opponent.def.name} 基础 ATK 永久 -3（当前 ${opponent.baseAtk}）！`);
    }
  }
}

export const jurotaFighter: FighterDefinition = {
  id: 'jurota',
  hasThrowResistance: true,
  name: '岚山 十郎太',
  title: '柔和之王',
  style: 'throw',
  baseAtk: 280,
  maxHp: 25,
  basePerception: 20,
  baseGrapple: 70,
  passives: [
    {
      name: '柔和之极·振',
      flavor: '无需抓襟的柔道终极形态',
      description: [
        '投技伤害 +1，受到的投技和组技技能伤害 -2。',
        '普通攻击改为投技。第 2~5 格发动【触肤投】，第 6~9 格发动【扣摔】。',
        '若掷出第 1 格，对手进行 1d100 察觉判定，≤ 65 时仍发动【触肤投】。',
        '对手通过常规拼点或主动打击、投技技能造成非流血伤害后，进行 1d100 抗组技察觉判定。',
        '若对手判定值 ≤ 55，立即对其发动无法回避的【触肤投】，每回合限 1 次。',
      ].join('\n'),
    },
    {
      name: '柔和的矜持',
      flavor: '十五年深山独修，只为这一招。',
      description: [
        '不使用常规打击技与主动组技。',
        '对手有投技减伤或基础 HP ≥ 28 时，【触肤投】伤害 -1，最低 1 点。',
        '自身 HP ≤ 12 或本场主动投技累计被识破 2 次时，开启【柔打结合】。',
        '此后主动投技被识破时，改为造成 3 点打击伤害，使对手下回合 ATK -10。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'jurota_no_tempo_start',
      name: '无拍子起手',
      flavor: '什么时候……被摔出去的？',
      category: 'throw',
      ct: 1,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description: [
        '无法被封锁，免除对手察觉判定。',
        '一场比赛只能使用一次。',
        '造成 3 点投技伤害，并使对手下回合 ATK -15。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.log('skill', `${self.def.name} 开场发动【无拍子起手】！瞬间扣摔对手，造成 3 点基础投技伤害并使对手下回合 ATK -15！`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'throw_skill',
          label: '无拍子起手',
        });
        if (dealt > 0 && !ctx.state.finished) {
          ctx.addNextTurnAtkMod(opponent, -15, '无拍子起手');
        }
      },
    },
    {
      id: 'jurota_swing',
      name: '振',
      flavor: '快到连「拳眼」都无法捕捉',
      category: 'throw',
      ct: 3,
      priority: 7,
      description: [
        '本场首次施放免除对手察觉判定。',
        '后续施放时对手进行 1d100 察觉判定，≥85 则释放失败。',
        '释放成功时本回合获得 +10 额外 ATK，并造成 2+1d4 点投技伤害。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const firstCast = !self.flags.jurotaSwingCastOnce;
        self.flags.jurotaSwingCastOnce = true;
        if (!firstCast) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'jurota_swing', name: '振', category: 'throw' },
            85,
            '>=',
          );
          if (perceived) {
            onThrowSkillPerceived(ctx, self, opponent, false);
            return;
          }
        }
        ctx.addTurnBonusAtk(self, 10, '振');
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log(
          'skill',
          `${self.def.name} 指尖轻触发动【振】${firstCast ? '（免察觉首振）' : ''}！ATK +10，【2+1d4(${r})=${raw}】`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '振',
        });
      },
    },
    {
      id: 'jurota_hell_swing',
      name: '背负投',
      flavor: '赌上柔道之名的全力一摔',
      category: 'throw',
      ct: 5,
      priority: 6,
      description: [
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '若在未开启【柔打结合】时释放失败，自身下回合受到的第一次伤害 +1。',
        '释放成功造成 4+1d4 点投技伤害。',
        '若实际伤害 ≥6，对手抗异常察觉 ≤60 时陷入眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'jurota_hell_swing', name: '背负投', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) {
          onThrowSkillPerceived(ctx, self, opponent, true);
          return;
        }
        const r = ctx.rng.d(4);
        const raw = 4 + r;
        ctx.log('skill', `${self.def.name} 全力扣摔【背负投】！【4+1d4(${r})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '背负投',
        });
        if (dealt >= 6 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 60) {
            ctx.log('status', `【背负投】重摔震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'jurota_light_swing',
      name: '触肤投',
      flavor: '仅凭摩擦',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·2~5 格 / 反回避 / 触肤反摔',
      description: '造成 2 点无法回避的投技伤害。',
      execute: () => {},
    },
    {
      id: 'jurota_heavy_swing',
      name: '扣摔',
      flavor: '颠倒天地的重摔',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·6~9 格',
      description: [
        '造成 4 点投技伤害。',
        '随后对手进行一次 1d100 抗异常察觉判定，≤55 则陷入眩晕。',
        '若未眩晕，永久降低对手 3 点基础 ATK。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onTurnStart: (ctx, self) => {
      self.flags.jurotaTouchCounterUsedThisTurn = false;
      self.flags.jurotaFirstHitVulnThisTurn = Boolean(self.flags.jurotaNextTurnFirstHitVuln);
      self.flags.jurotaNextTurnFirstHitVuln = false;
      checkHybridMode(ctx, self);
    },
    onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
      if (role !== 'attacker') return slots;
      return slots.map((s) => {
        if (s.index >= 2 && s.index <= 5) {
          return {
            ...s,
            kind: 'custom_skill',
            customId: 'jurota_light_swing',
            label: '触肤投',
            modifiedBy: '柔和之极·振',
          };
        }
        if (s.index >= 6 && s.index <= 9) {
          return {
            ...s,
            kind: 'custom_skill',
            customId: 'jurota_heavy_swing',
            label: '扣摔',
            modifiedBy: '柔和之极·振',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (ctx.state.finished) return;
      if (customId === 'jurota_light_swing') {
        triggerLightSwing(ctx, self, opponent, '触肤投');
      } else if (customId === 'jurota_heavy_swing') {
        triggerHeavySwing(ctx, self, opponent);
      }
    },
    onBeforeDodgeResolve: (ctx, attacker, defender) => {
      if (ctx.state.finished) return;
      const check = ctx.rollPerceptionFor(defender, 'normal');
      if (check.total <= 65) {
        ctx.log(
          'skill',
          `【柔和之极·振】${defender.def.name} 回避察觉【${check.total} ≤ 65】，仍被指尖带偏重心触发【触肤投】！`,
        );
        triggerLightSwing(ctx, attacker, defender, '触肤投（反回避）');
      }
    },
    onBeforeDamageApply: (_ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.source === 'throw_skill') {
          modCtx.addBonus(1, '柔和之极·振');
          if (modCtx.request.skillId === 'jurota_light_swing' && isHeavyOrThrowResistant(opponent)) {
            modCtx.addReduction(1, '柔和的矜持');
          }
        }
        return;
      }
      if (
        modCtx.request.source === 'throw_skill' ||
        modCtx.request.source === 'grapple_tick' ||
        modCtx.request.source === 'grapple_finish'
      ) {
        modCtx.addReduction(2, '柔和之极·振');
      }
      if (self.flags.jurotaFirstHitVulnThisTurn) {
        self.flags.jurotaFirstHitVulnThisTurn = false;
        modCtx.addBonus(1, '背负投·重心破绽');
      }
    },
    onAfterDamageApply: (ctx, self, opponent, finalDamage, request, role) => {
      if (role !== 'defender' || ctx.state.finished) return;
      checkHybridMode(ctx, self);
      if (
        !self.flags.jurotaTouchCounterUsedThisTurn &&
        finalDamage > 0 &&
        (request.source === 'normal_strike' ||
          request.source === 'strike_skill' ||
          request.source === 'throw_skill')
      ) {
        self.flags.jurotaTouchCounterUsedThisTurn = true;
        const check = ctx.rollPerceptionFor(opponent, 'anti_grapple');
        if (check.total <= 55) {
          ctx.log(
            'skill',
            `【柔和之极·触肤反摔】${opponent.def.name} 抗组技察觉【${check.total} ≤ 55】，被 ${self.def.name} 顺势借力触发【触肤投】反摔！`,
          );
          triggerLightSwing(ctx, self, opponent, '触肤投（触肤反摔）');
        }
      }
    },
  },
};
