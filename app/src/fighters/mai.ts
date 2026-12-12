import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

const MAX_FLAME = 5;

function getFlame(self: FighterState): number {
  return self.counters.flame ?? 0;
}

function gainFlame(ctx: CombatContext, self: FighterState, amount: number, source: string): number {
  const before = getFlame(self);
  const after = Math.min(MAX_FLAME, before + amount);
  const gained = after - before;
  self.counters.flame = after;
  if (gained > 0) {
    ctx.log(
      'status',
      `${self.def.name}【${source}】获得 ${gained} 层【焰】（当前 ${after}/${MAX_FLAME} 层）`,
    );
  } else {
    ctx.log(
      'status',
      `${self.def.name}【${source}】【焰】已达上限（${after}/${MAX_FLAME} 层）`,
    );
  }
  return gained;
}

function consumeFlame(self: FighterState, amount: number): boolean {
  const current = getFlame(self);
  if (current < amount) return false;
  self.counters.flame = current - amount;
  return true;
}

function executeKachousen(ctx: CombatContext, self: FighterState, opponent: FighterState): void {
  if (ctx.state.finished) return;
  const upgraded = consumeFlame(self, 1);

  if (upgraded) {
    const remaining = getFlame(self);
    ctx.log(
      'skill',
      `${self.def.name} 消耗 1 层【焰】（剩余 ${remaining} 层）发动强化【花蝶扇】！连续造成两次 2 点打击伤害（第二次无法被回避），并使 ${opponent.def.name} 下回合察觉 -10`,
    );
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 2,
      source: 'strike_skill',
      label: '花蝶扇（第 1 段）',
    });
    if (!ctx.state.finished) {
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: 2,
        source: 'strike_skill',
        unavoidable: true,
        label: '花蝶扇（第 2 段）',
      });
    }
  } else {
    ctx.log(
      'skill',
      `${self.def.name} 发动【花蝶扇】！对 ${opponent.def.name} 造成 2 点打击伤害，并使对手下回合察觉 -10`,
    );
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 2,
      source: 'strike_skill',
      label: '花蝶扇',
    });
  }

  if (!ctx.state.finished) {
    self.counters.kachousenNextTurnPending = (self.counters.kachousenNextTurnPending ?? 0) + 10;
  }
}

function executeHishouRyuenjin(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
): void {
  if (ctx.state.finished) return;
  const upgraded = consumeFlame(self, 1);

  if (upgraded) {
    const remaining = getFlame(self);
    ctx.log(
      'skill',
      `${self.def.name} 消耗 1 层【焰】（剩余 ${remaining} 层）发动强化【飞翔龙炎阵】！造成 5 点无法回避的打击伤害并附加 1 回合流血`,
    );
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 5,
      source: 'strike_skill',
      unavoidable: true,
      label: '飞翔龙炎阵（焰强化）',
    });
    if (!ctx.state.finished) {
      ctx.applyBleed(opponent, 1, self);
    }
  } else {
    ctx.log(
      'skill',
      `${self.def.name} 发动【飞翔龙炎阵】！对 ${opponent.def.name} 造成 3 点无法回避的打击伤害`,
    );
    ctx.dealDamage({
      attackerId: self.side,
      defenderId: opponent.side,
      amount: 3,
      source: 'strike_skill',
      unavoidable: true,
      label: '飞翔龙炎阵',
    });
  }
}

export const maiFighter: FighterDefinition = {
  id: 'mai',
  name: '不知火 舞',
  title: '魅惑的女忍者',
  style: 'strike',
  baseAtk: 255,
  maxHp: 19,
  basePerception: 25,
  baseGrapple: 0,
  passives: [
    {
      name: '不知火流忍术',
      flavor: '日本第一！',
      description: [
        '自身受到的 1 个小伤害与 1 个中伤害视为回避。',
        '自身造成的小伤害视为对对手发动【花蝶扇】。',
        '自身造成中伤害后，获得 1 层【焰】。',
        '自身回避后，下回合 ATK +10，并获得 1 层【焰】。',
        '【焰】最多叠加 5 层。',
        '部分技能可消耗【焰】触发强化效果。',
      ].join('\n'),
    },
    {
      name: '魅惑之舞',
      flavor: '喂喂，眼睛在看哪里呀？',
      description:
        '开场时，使对手基础察觉永久 -10（最低降至 0）。\n对手技能释放失败时，对其发动【飞翔龙炎阵】。\n自身受到投技伤害、组技伤害或重伤时，额外受到 1 点伤害。',
    },
  ],
  skills: [
    {
      id: 'mai_ryuenbu',
      name: '龙炎舞',
      flavor: '燃起来吧！',
      category: 'strike',
      ct: 3,
      description: [
        '对手进行 1d100 察觉判定，≥ 70 则释放失败。',
        '造成 3 点打击伤害，使对手下回合 ATK -10。',
        '若有【焰】，消耗 1 层，伤害改为 5 点，另使对手所有冷却中的技能延长 1 回合。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'mai_ryuenbu', name: '龙炎舞', category: 'strike' },
          70,
          '>=',
        );
        if (perceived) return;

        const upgraded = consumeFlame(self, 1);
        if (upgraded) {
          const remaining = getFlame(self);
          ctx.log(
            'skill',
            `【龙炎舞】（消耗 1 层【焰】，剩余 ${remaining} 层）命中！造成 5 点打击伤害，使 ${opponent.def.name} 下回合 ATK -10，并使对手所有冷却中技能冷却时间 +1 回合`,
          );
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 5,
            source: 'strike_skill',
            label: '龙炎舞（焰强化）',
          });
          if (!ctx.state.finished) {
            ctx.addNextTurnAtkMod(opponent, -10, '龙炎舞（焰强化）');
            const delayed: string[] = [];
            for (const skill of opponent.def.skills) {
              const cd = opponent.skillCooldowns[skill.id] ?? 0;
              if (cd > 0) {
                opponent.skillCooldowns[skill.id] = cd + 1;
                delayed.push(`【${skill.name}】(${cd}→${cd + 1})`);
              }
            }
            if (delayed.length > 0) {
              ctx.log(
                'status',
                `【龙炎舞】焰强化延迟了 ${opponent.def.name} 的技能冷却：${delayed.join('、')}`,
              );
            }
          }
        } else {
          ctx.log(
            'skill',
            `【龙炎舞】命中！造成 3 点打击伤害，使 ${opponent.def.name} 下回合 ATK -10`,
          );
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 3,
            source: 'strike_skill',
            label: '龙炎舞',
          });
          if (!ctx.state.finished) {
            ctx.addNextTurnAtkMod(opponent, -10, '龙炎舞');
          }
        }
      },
    },
    {
      id: 'mai_kagerou',
      name: '阳炎之舞',
      flavor: '可别眨眼了哦',
      category: 'status',
      phase: 'status',
      ct: 5,
      oncePerMatch: true,
      unblockable: true,
      description: [
        '无法被回避/封锁/破解。',
        '一场比赛只能使用一次。',
        '自身立即获得 5 层【焰】，造成 3 点真实伤害，并使自身接下来 3 回合的本回合额外 ATK +15。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        gainFlame(ctx, self, MAX_FLAME, '阳炎之舞');
        ctx.addTurnBonusAtk(self, 15, '阳炎之舞');
        self.counters.kagerouBuffTurns = 2;
        ctx.log(
          'skill',
          `${self.def.name} 发动【阳炎之舞】！对 ${opponent.def.name} 造成 3 点真实伤害，并使自身接下来 3 回合本回合额外 ATK +15`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 3,
          source: 'strike_skill',
          isTrueDamage: true,
          unavoidable: true,
          label: '阳炎之舞',
        });
      },
    },
    {
      id: 'mai_shinobibachi',
      name: '超必杀忍蜂',
      flavor: '这就是不知火流的奥义！',
      category: 'strike',
      ct: 7,
      description: [
        '发动时自身本回合额外 ATK +30。',
        '对手进行 1d100 察觉判定，≥80 则释放失败。',
        '造成 6 点打击伤害。',
        '若拥有【焰】，消耗全部【焰】，每消耗 1 层使本次伤害 +2。',
        '若本次消耗的【焰】≥3 层，本次伤害变为真实伤害，并使对手陷入眩晕。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 30, '超必杀忍蜂');
        ctx.log('skill', `【超必杀忍蜂】发动！${self.def.name} 本回合额外 ATK +30`);

        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'mai_shinobibachi', name: '超必杀忍蜂', category: 'strike' },
          80,
          '>=',
        );
        if (perceived) return;

        const spent = getFlame(self);
        self.counters.flame = 0;
        const dmg = 6 + spent * 2;
        const isTrue = spent >= 3;
        const flameNote =
          spent > 0 ? `（消耗全部 ${spent} 层【焰】，伤害 +${spent * 2}）` : '';

        ctx.log(
          'skill',
          `【超必杀忍蜂】命中${flameNote}！对 ${opponent.def.name} 造成 ${dmg} 点${isTrue ? '真实' : '打击'}伤害${isTrue ? '并附加眩晕' : ''}`,
        );
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: isTrue,
          label: isTrue ? '超必杀忍蜂（真焰）' : '超必杀忍蜂',
        });

        if (isTrue && !ctx.state.finished) {
          ctx.applyStun(opponent, 'skill');
        }
      },
    },
    {
      id: 'mai_kachousen',
      name: '花蝶扇',
      flavor: '去吧，花蝶扇！',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '受击表·小伤害',
      description: [
        '造成 2 点打击伤害，并使对手下回合察觉 -10。',
        '若拥有【焰】，消耗 1 层【焰】，改为连续造成两次 2 点打击伤害，且第二次伤害无法被回避。',
      ].join('\n'),
      execute: () => {},
    },
    {
      id: 'mai_hishou_ryuenjin',
      name: '飞翔龙炎阵',
      flavor: '破绽太大啦！',
      category: 'strike',
      passiveOnly: true,
      unblockable: true,
      triggerLabel: '被动触发·对手技能失败',
      description: [
        '无法被回避。',
        '造成 3 点打击伤害。',
        '若拥有【焰】，消耗 1 层【焰】，改为造成 5 点打击伤害，并附加 1 回合流血。',
      ].join('\n'),
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (ctx, self, opponent) => {
      const before = opponent.basePerception;
      const loss = Math.min(10, Math.max(0, before));
      if (loss > 0) {
        opponent.basePerception = before - loss;
        ctx.log(
          'status',
          `${self.def.name}【魅惑之舞】生效！${opponent.def.name} 基础察觉永久 -${loss}（${before} → ${opponent.basePerception}）`,
        );
      } else {
        ctx.log(
          'status',
          `${self.def.name}【魅惑之舞】生效，但 ${opponent.def.name} 基础察觉已为 0`,
        );
      }
    },
    onTurnStart: (ctx, self, opponent) => {
      const kagerouTurns = self.counters.kagerouBuffTurns ?? 0;
      if (kagerouTurns > 0) {
        self.counters.kagerouBuffTurns = kagerouTurns - 1;
        ctx.addTurnBonusAtk(self, 15, '阳炎之舞');
        ctx.log(
          'status',
          `${self.def.name}【阳炎之舞】余焰持续：本回合额外 ATK +15（剩余 ${self.counters.kagerouBuffTurns} 回合）`,
        );
      }

      const pendingDrop = self.counters.kachousenNextTurnPending ?? 0;
      if (pendingDrop > 0) {
        self.counters.kachousenNextTurnPending = 0;
        const drop = Math.min(pendingDrop, Math.max(0, opponent.basePerception));
        if (drop > 0) {
          opponent.basePerception -= drop;
          self.counters.kachousenActiveDrop = (self.counters.kachousenActiveDrop ?? 0) + drop;
          ctx.log(
            'status',
            `【花蝶扇】压制生效：${opponent.def.name} 本回合基础察觉临时 -${drop}（当前 ${opponent.basePerception}）`,
          );
        }
      }
    },
    onTurnEnd: (_ctx, self, opponent) => {
      const activeDrop = self.counters.kachousenActiveDrop ?? 0;
      if (activeDrop > 0) {
        opponent.basePerception += activeDrop;
        self.counters.kachousenActiveDrop = 0;
      }
    },
    onModifyDamageTable: (_ctx, _self, _opponent, slots, role) => {
      if (role === 'defender') {
        let replacedSmall = false;
        let replacedMedium = false;
        return slots.map((s) => {
          if (s.kind === 'small' && !replacedSmall) {
            replacedSmall = true;
            return {
              ...s,
              kind: 'dodge' as const,
              label: '回避（不知火流忍术）',
              modifiedBy: '不知火流忍术',
            };
          }
          if (s.kind === 'medium' && !replacedMedium) {
            replacedMedium = true;
            return {
              ...s,
              kind: 'dodge' as const,
              label: '回避（不知火流忍术）',
              modifiedBy: '不知火流忍术',
            };
          }
          return s;
        });
      }

      return slots.map((s) => {
        if (s.kind === 'small') {
          return {
            ...s,
            kind: 'custom_skill' as const,
            customId: 'mai_kachousen',
            label: '花蝶扇',
            modifiedBy: '不知火流忍术',
          };
        }
        return s;
      });
    },
    onCustomSlotTriggered: (ctx, self, opponent, customId) => {
      if (customId === 'mai_kachousen') {
        executeKachousen(ctx, self, opponent);
      }
    },
    onDamageTierResolved: (ctx, self, _opponent, tier, _dealtDamage, role) => {
      if (role === 'attacker' && tier === 'medium' && !ctx.state.finished) {
        gainFlame(ctx, self, 1, '不知火流忍术·中伤害');
      }
    },
    onDodge: (ctx, self, _opponent, role) => {
      if (role === 'defender' && !ctx.state.finished) {
        ctx.addNextTurnAtkMod(self, 10, '不知火流忍术·回避');
        ctx.log('status', `${self.def.name}【不知火流忍术】回避反身：下回合 ATK +10`);
        gainFlame(ctx, self, 1, '不知火流忍术·回避');
      }
    },
    onSkillPerceived: (ctx, self, caster) => {
      if (!ctx.state.finished) {
        executeHishouRyuenjin(ctx, self, caster);
      }
    },
    onBeforeDamageApply: (_ctx, self, _opponent, modCtx, role) => {
      if (role !== 'defender') return;
      const src = modCtx.request.source;
      if (src === 'self') return;
      const isThrowOrGrapple =
        src === 'throw_skill' || src === 'grapple_tick' || src === 'grapple_finish';
      if (isThrowOrGrapple || self.severeInjuryCount > 0) {
        const reason = isThrowOrGrapple ? '魅惑之舞·投/组技弱点' : '魅惑之舞·重伤脆弱';
        modCtx.addBonus(1, reason);
      }
    },
  },
};
