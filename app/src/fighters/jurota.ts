import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function isHeavyOrThrowResistant(opponent: FighterState): boolean {
  if (opponent.def.maxHp >= 28) return true;
  return opponent.def.passives.some((p) =>
    /(投系|投技).*?(-\d|减免|减半|减少)/.test(p.description),
  );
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
      label: '柔打结合（粗糙直拳）',
    });
    if (!ctx.state.finished) {
      ctx.addNextTurnAtkMod(opponent, -10, '柔打结合');
    }
    return;
  }

  if (fromHellSwing) {
    self.flags.jurotaNextTurnFirstHitVuln = true;
    ctx.log('status', `【地狱之振】释放失败露出重心破绽！${self.def.name} 下回合受到的第一次伤害 +1！`);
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
    unavoidable: true,
    label,
  });
}

function triggerHeavySwing(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  ctx.log('skill', `【重振】毫无预兆的猛摔！对 ${opponent.def.name} 造成猛烈扣摔伤害！`);
  ctx.dealDamage({
    attackerId: self.side,
    defenderId: opponent.side,
    amount: 4,
    source: 'throw_skill',
    label: '重振',
  });
  if (!ctx.state.finished) {
    const check = ctx.rollPerceptionFor(opponent, 'anti_status');
    if (check.total <= 55) {
      ctx.log('status', `【重振】震晕判定：${opponent.def.name} 察觉【${check.total} ≤ 55】，陷入眩晕！`);
      ctx.applyStun(opponent, 'strike');
    } else {
      opponent.baseAtk = Math.max(1, opponent.baseAtk - 3);
      ctx.log('status', `【重振】重摔挫伤：${opponent.def.name} 基础 ATK 永久 -3（当前 ${opponent.baseAtk}）！`);
    }
  }
}

export const jurotaFighter: FighterDefinition = {
  id: 'jurota',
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
      flavor: '连抓襟都不需要，指尖碰到的瞬间就结束了',
      description:
        '自身投系技能伤害 +1，受到投系与组系技能伤害 -2。\n自身普通攻击不结算常规打击伤害，改为将对手受击表重塑为纯投技表：第 2~5 格（小/中伤害）替换为发动【轻振】，第 6~9 格（大/特大伤害）替换为发动【重振】；对手掷出第 1 格（回避）时须进行一次 1d100 察觉判定，≤65 仍被指尖带偏重心视为发动【轻振】。\n每当对手通过常规拼点或打击系/投系主动技能命中自身并造成非流血伤害后（每回合限 1 次），对手须进行一次 1d100 抗组技察觉判定，≤55 则被岚山顺势借力触发一次无法回避的【轻振】反摔。',
    },
    {
      name: '柔和的矜持',
      flavor: '我追求的，只是纯粹的“振”',
      description:
        '自身主动拒绝使用常规打击技与主动组系技能；面对具有投技减伤或基础 HP ≥ 28 的重体格对手时，自身【轻振】伤害额外 -1（最低为 1）。\n当自身当前 HP ≤ 12，或本场主动投系技能累计被对手识破 2 次时，打破矜持解禁【柔打结合】：此后每当自身主动投系技能被对手识破失败时，改为顺势挥出一记粗糙直拳造成 3 点打击伤害，并使对手下回合 ATK -10。',
    },
  ],
  skills: [
    {
      id: 'jurota_no_tempo_start',
      name: '无拍子起手',
      flavor: '还没反应过来，就已经看见天花板了',
      category: 'throw',
      ct: 1,
      oncePerMatch: true,
      unblockable: true,
      priority: 9,
      description:
        '无法被封锁，免除对手察觉判定。\n开场瞬间扣摔对手，造成 3 点投技伤害（计入被动后为 4 点），并使对手下回合 ATK -15。',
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
      name: '神速之振',
      flavor: '连拳眼都捕捉不到的速度',
      category: 'throw',
      ct: 3,
      priority: 7,
      description:
        '本场首次施放免除对手察觉判定；后续施放时对手进行 1d100 察觉判定，≥85 才释放失败。\n释放成功时本回合自身获得 +10 额外 ATK，并造成 2+1d4 点投技伤害（计入被动后为 3+1d4）。',
      execute: (ctx, self, opponent) => {
        const firstCast = !self.flags.jurotaSwingCastOnce;
        self.flags.jurotaSwingCastOnce = true;
        if (!firstCast) {
          const perceived = ctx.checkSkillPerception(
            self,
            opponent,
            { id: 'jurota_swing', name: '神速之振', category: 'throw' },
            85,
            '>=',
          );
          if (perceived) {
            onThrowSkillPerceived(ctx, self, opponent, false);
            return;
          }
        }
        ctx.addTurnBonusAtk(self, 10, '神速之振');
        const r = ctx.rng.d(4);
        const raw = 2 + r;
        ctx.log(
          'skill',
          `${self.def.name} 指尖轻触发动【神速之振】${firstCast ? '（免察觉首振）' : ''}！ATK +10，【2+1d4(${r})=${raw}】`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '神速之振',
        });
      },
    },
    {
      id: 'jurota_hell_swing',
      name: '地狱之振',
      flavor: '把全身的重量，全部砸进地板里',
      category: 'throw',
      ct: 5,
      priority: 6,
      description:
        '对手进行 1d100 察觉判定，≥80 则释放失败；若在未解禁【柔打结合】时释放失败，自身露出重心破绽，下回合受到的第一次伤害 +1。\n释放成功造成 4+1d4 点投技伤害（计入被动后为 5+1d4）；若实际伤害 ≥6，对手抗异常察觉 ≤60 时陷入眩晕。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'jurota_hell_swing', name: '地狱之振', category: 'throw' },
          80,
          '>=',
        );
        if (perceived) {
          onThrowSkillPerceived(ctx, self, opponent, true);
          return;
        }
        const r = ctx.rng.d(4);
        const raw = 4 + r;
        ctx.log('skill', `${self.def.name} 全力扣摔【地狱之振】！【4+1d4(${r})=${raw}】`);
        const dealt = ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: raw,
          source: 'throw_skill',
          label: '地狱之振',
        });
        if (dealt >= 6 && !ctx.state.finished) {
          const check = ctx.rollPerceptionFor(opponent, 'anti_status');
          if (check.total <= 60) {
            ctx.log('status', `【地狱之振】重摔震晕：${opponent.def.name} 察觉【${check.total} ≤ 60】，陷入眩晕！`);
            ctx.applyStun(opponent, 'skill');
          }
        }
      },
    },
    {
      id: 'jurota_light_swing',
      name: '轻振',
      flavor: '指尖一拂，重心已失',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·2~5 格 / 反回避 / 触肤反振',
      description:
        '瞬发摔投，对对手造成 2 点无法回避的投技伤害（计入被动后为 3 点；受【柔和的矜持】对重体格/抗投目标 -1 约束）。',
      execute: () => {},
    },
    {
      id: 'jurota_heavy_swing',
      name: '重振',
      flavor: '毫无预兆的猛摔',
      category: 'throw',
      passiveOnly: true,
      triggerLabel: '被动触发·6~9 格',
      description:
        '猛烈扣摔，对对手造成 4 点投技伤害（计入被动后为 5 点）；随后对手进行抗异常察觉判定，≤55 则陷入眩晕；若未眩晕，则永久降低对手 3 点基础 ATK。',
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
            label: '轻振',
            modifiedBy: '柔和之极·振',
          };
        }
        if (s.index >= 6 && s.index <= 9) {
          return {
            ...s,
            kind: 'custom_skill',
            customId: 'jurota_heavy_swing',
            label: '重振',
            modifiedBy: '柔和之极·振',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (ctx.state.finished) return;
      if (customId === 'jurota_light_swing') {
        triggerLightSwing(ctx, self, opponent, '轻振');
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
          `【柔和之极·振】${defender.def.name} 回避察觉【${check.total} ≤ 65】，仍被指尖带偏重心触发【轻振】！`,
        );
        triggerLightSwing(ctx, attacker, defender, '轻振（反回避）');
      }
    },
    onBeforeDamageApply: (_ctx, self, opponent, modCtx, role) => {
      if (role === 'attacker') {
        if (modCtx.request.source === 'throw_skill') {
          modCtx.addBonus(1, '柔和之极·振');
          if (modCtx.request.label.includes('轻振') && isHeavyOrThrowResistant(opponent)) {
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
        modCtx.addBonus(1, '地狱之振·重心破绽');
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
            `【柔和之极·触肤反振】${opponent.def.name} 抗组技察觉【${check.total} ≤ 55】，被 ${self.def.name} 顺势借力触发【轻振】反摔！`,
          );
          triggerLightSwing(ctx, self, opponent, '轻振（触肤反振）');
        }
      }
    },
  },
};
