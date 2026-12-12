import type { FighterDefinition } from '../engine/types';

export const gaolangFighter: FighterDefinition = {
  id: 'gaolang',
  name: '加奥朗·温萨瓦多',
  title: '泰国的斗神',
  style: 'strike',
  baseAtk: 275,
  maxHp: 21,
  basePerception: 20,
  baseGrapple: 0,
  passives: [
    {
      name: '泰国的斗神',
      flavor: '帝王之剑，威震四海',
      description:
        '对抗负面状态时基础察觉值 +15；面对基础 ATK ≥ 自身的对手时，自身每次造成的伤害 +1；自身受到的所有小伤害格均视为回避；对手面对自身攻击时的所有回避格均视为小伤害；受到肢体破坏时伤害减半且不会因此直接败北；自身 HP 首次归零时保留 1 点 HP 并立刻反击一次，于下回合开始时判负。',
    },
    {
      name: '打击之极·加奥朗',
      flavor: '极致的打击技术',
      description:
        '自身造成小伤害后追加一次普通打击；自身造成中伤害后，使对手下回合 ATK 降低本回合双方拼点差值；自身造成大伤害时进行 1d2 判定：掷出 1 时使对手眩晕，掷出 2 时本次伤害 +2；自身造成特大伤害时本次伤害 +1，且对手下回合无法使用技能。',
    },
    {
      name: '自傲',
      flavor: '平庸者，不配战斗',
      description: '在 HP ≤ 8 前，不会解放【加奥朗流新式泰拳】。',
    },
    {
      name: '加奥朗流新式泰拳',
      flavor: '不是越古越强，而是新式的改良',
      description:
        '解锁【肘击切割】与【关节侧踢】，自身普通打击与打击技能伤害均 +1，且【无呼吸连打】即使对手闪避骰高于自身攻击骰也会造成两者差值的伤害。',
    },
  ],
  skills: [
    {
      id: 'gaolang_tech_seal',
      name: '技术封锁',
      flavor: '不正确，不正确，不正确！',
      category: 'status',
      phase: 'status',
      ct: 1,
      oncePerMatch: true,
      priority: 6,
      description: '一场限一次；对手进行 1d100 察觉判定，若 > 70 则本次技能释放失败；成功则封锁对手全部技能，此后对手每回合可进行 1d100 察觉判定，若 > 70 则解除封锁。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gaolang_tech_seal', name: '技术封锁', category: 'status' },
          70,
          '>',
        );
        if (perceived) {
          ctx.log('skill', `【技术封锁】发动失败！`);
          return;
        }
        opponent.allSkillsSealedUntilPerception = 70;
        ctx.log('skill', `【技术封锁】封锁了 ${opponent.def.name} 的全部技能（每回合察觉 > 70 可解除）！`);
      },
    },
    {
      id: 'gaolang_flicker_jab',
      name: '闪击刺拳',
      flavor: '只是试探，很痛的试探',
      category: 'strike',
      ct: 3,
      priority: 3,
      description: '对手进行 1d100 察觉判定，若 > 80 则本次技能释放失败；成功则造成必中的 3d3 点打击伤害，并使自身下回合伤害表中的回避格数量翻倍。',
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gaolang_flicker_jab', name: '闪击刺拳', category: 'strike' },
          80,
          '>',
        );
        if (perceived) return;
        const roll = ctx.rng.rollDice(3, 3);
        self.flags.doubleDodgeNextTurn = true;
        ctx.log('skill', `【闪击刺拳】命中！【3d3(${roll.rolls.join('+')})=${roll.total}】点伤害，下回合回避率翻倍！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: roll.total,
          source: 'strike_skill',
          label: '闪击刺拳',
        });
      },
    },
    {
      id: 'gaolang_no_breath',
      name: '无呼吸连打',
      flavor: '一次呼吸轻松击出13次打击',
      category: 'strike',
      ct: 4,
      priority: 4,
      description: '自身进行 1d13 攻击判定，对手进行 1d13 闪避判定，若攻击大于闪避则造成两者差值的打击伤害；解放【加奥朗流新式泰拳】后改为按两者绝对差值造成伤害。',
      execute: (ctx, self, opponent) => {
        const atk = ctx.rng.d(13);
        const def = ctx.rng.d(13);
        const upgraded = self.hp <= 8;
        const diff = upgraded ? Math.abs(atk - def) : Math.max(0, atk - def);
        ctx.log(
          'skill',
          `【无呼吸连打${upgraded ? '·极' : ''}】攻击 1d13(${atk}) VS 闪避 1d13(${def}) → 差值伤害 ${diff}`,
        );
        if (diff > 0) {
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: diff,
            source: 'strike_skill',
            label: '无呼吸连打',
          });
        }
      },
    },
    {
      id: 'gaolang_kings_sword',
      name: '王之剑',
      flavor: '背负着王的意志',
      category: 'strike',
      ct: 5,
      priority: 5,
      description: '本回合自身获得 35 点额外 ATK，并造成 3d2 点打击伤害；回合结束时，若本回合累计对对手造成 ≥ 8 点伤害，则使对手眩晕。',
      execute: (ctx, self, opponent) => {
        ctx.addTurnBonusAtk(self, 35, '王之剑');
        self.flags.kingsSwordActive = true;
        const roll = ctx.rng.rollDice(3, 2);
        ctx.log('skill', `【王之剑】额外 ATK +35，造成【3d2(${roll.rolls.join('+')})=${roll.total}】点伤害！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: roll.total,
          source: 'strike_skill',
          label: '王之剑',
        });
      },
    },
    {
      id: 'gaolang_elbow_cut',
      name: '肘击切割',
      flavor: '现在，踏入生死的领域',
      category: 'strike',
      oncePerMatch: true,
      priority: 8,
      description: '自身 HP ≤ 8 且第 8 回合起可用，一场限一次；对手进行 1d100 察觉判定，若 ≥ 70 则本次技能释放失败；成功则造成 1+1d3 点真实伤害，并使对手永久流血。',
      canUse: (ctx, self) => self.hp <= 8 && ctx.state.turn >= 8,
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'gaolang_elbow_cut', name: '肘击切割', category: 'strike' },
          70,
          '>=',
        );
        if (perceived) return;
        const d3 = ctx.rng.d(3);
        ctx.log('skill', `【肘击切割】命中！造成【1+1d3(${d3})=${1 + d3}】点真伤并附加永久流血！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: 1 + d3,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '肘击切割',
        });
        if (!ctx.state.finished) {
          ctx.applyBleed(opponent, Infinity, self);
        }
      },
    },
    {
      id: 'gaolang_joint_side_kick',
      name: '关节侧踢',
      flavor: '局势逆转！！',
      category: 'strike',
      passiveOnly: true,
      triggerLabel: '被动触发·HP≤8落后≤10',
      description:
        '自身 HP ≤ 8 解放【加奥朗流新式泰拳】后，若回合拼点落后对手且差值 ≤ 10，立即获得 +10 本回合额外 ATK（差值恰好为 10 时获得 +11 以反超）；且本回合自身造成的所有伤害视为大伤害 +2（完整享受大伤害特性与后效）。',
      execute: () => {},
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.halfLimbBreakDamage = true;
      self.flags.immuneToLimbBreakKo = true;
    },
    onTurnStart: (ctx, self) => {
      self.flags.doubleDodgeThisTurn = Boolean(self.flags.doubleDodgeNextTurn);
      self.flags.doubleDodgeNextTurn = false;
      self.flags.gaolangLargeStunPending = false;
      self.flags.jointSideKickBonus = false;
      if (self.hp <= 8 && !self.flags.muayThaiAnnounced) {
        self.flags.muayThaiAnnounced = true;
        ctx.log('skill', `${self.def.name} HP ≤ 8，解放【加奥朗流新式泰拳】！`);
      }
    },
    onAfterDamageApply: (ctx, self, _opp, _dmg, _req, role) => {
      if (role === 'defender' && self.hp <= 8 && !self.flags.muayThaiAnnounced) {
        self.flags.muayThaiAnnounced = true;
        ctx.log('skill', `${self.def.name} HP ≤ 8，解放【加奥朗流新式泰拳】！`);
      }
    },
    getEffectiveStat: (_ctx, _self, _opp, stat, currentValue, reason, onTerm) => {
      if (stat === 'perception' && reason === 'anti_status') {
        onTerm?.(15, '泰国的斗神');
        return currentValue + 15;
      }
      return currentValue;
    },
    onAfterClashRoll: (ctx, self, _opp, selfTotal, oppTotal) => {
      if (self.hp <= 8 && selfTotal < oppTotal && oppTotal - selfTotal <= 10) {
        const diff = oppTotal - selfTotal;
        const boost = diff === 10 ? 11 : 10;
        self.turnForcedDamageTier = 'large';
        ctx.observeSkill(self, 'gaolang_joint_side_kick');
        self.flags.jointSideKickBonus = true;
        ctx.log('skill', `【关节侧踢】触发！加奥朗落后 ${diff} 点（≤10），额外 ATK +10，本回合造成的所有伤害视为大伤害+2！`);
        return { selfBonus: boost, oppBonus: 0 };
      }
    },
    onModifyDamageTable: (_ctx, self, _opp, slots, role) => {
      if (role === 'defender') {
        const updated = slots.map((s) =>
          s.kind === 'small'
            ? { ...s, kind: 'dodge' as const, label: '回避（斗神）', modifiedBy: '泰国的斗神' }
            : s,
        );
        if (self.flags.doubleDodgeThisTurn) {
          const existingDodges = updated.filter((s) => s.kind === 'dodge').length;
          let added = 0;
          for (let i = 0; i < updated.length && added < existingDodges; i++) {
            if (updated[i].kind !== 'dodge' && updated[i].kind !== 'crit_or_fumble') {
              updated[i] = {
                ...updated[i],
                kind: 'dodge',
                label: '回避（闪击刺拳）',
                modifiedBy: '闪击刺拳',
              };
              added++;
            }
          }
        }
        return updated;
      }
      return slots.map((s) =>
        s.kind === 'dodge'
          ? { ...s, kind: 'small', label: '小伤害（斗神）', modifiedBy: '泰国的斗神' }
          : s,
      );
    },
    onBeforeDamageApply: (ctx, self, opponent, modCtx, role) => {
      if (role !== 'attacker') return;
      if (opponent.def.baseAtk >= self.def.baseAtk) {
        modCtx.addBonus(1, '泰国的斗神·强敌追伤');
      }
      if (
        self.hp <= 8 &&
        (modCtx.request.source === 'normal_strike' || modCtx.request.source === 'strike_skill')
      ) {
        modCtx.addBonus(1, '新式泰拳·升级');
      }
      if (self.flags.jointSideKickBonus) {
        modCtx.addBonus(2, '关节侧踢');
      }
      if (modCtx.request.tier === 'large') {
        const d2 = ctx.rng.d(2);
        ctx.log('info', `【打击之极·加奥朗】大伤害判定【1d2：${d2}】`);
        if (d2 === 1) {
          self.flags.gaolangLargeStunPending = true;
        } else {
          modCtx.addBonus(2, '打击之极·加奥朗');
        }
      } else if (modCtx.request.tier === 'xlarge') {
        modCtx.addBonus(1, '打击之极·加奥朗');
      }
    },
    onDamageTierResolved: (ctx, self, opponent, tier, _dealt, role) => {
      if (role !== 'attacker') return;
      if (tier === 'small') {
        ctx.log('skill', `【打击之极·加奥朗】小伤害触发追加攻击！`);
        ctx.resolveStrikeAttack(self, opponent, { isExtraAttack: true });
      } else if (tier === 'medium') {
        const diff = ctx.state.lastClashDiff;
        if (diff > 0) {
          ctx.addNextTurnAtkMod(opponent, -diff, '打击之极·加奥朗');
          ctx.log('skill', `【打击之极·加奥朗】使 ${opponent.def.name} 下回合 ATK -${diff}`);
        }
      } else if (tier === 'large') {
        if (self.flags.gaolangLargeStunPending) {
          self.flags.gaolangLargeStunPending = false;
          ctx.applyStun(opponent, 'strike');
        }
      } else if (tier === 'xlarge') {
        opponent.flags.skillsSealedNextTurn = true;
        ctx.log('status', `${opponent.def.name} 下回合将无法使用技能！`);
      }
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.kingsSwordActive && self.turnDamageDealt >= 8 && !ctx.state.finished) {
        ctx.log('skill', `【王之剑】本回合造成 ${self.turnDamageDealt} 点伤害（≥8），触发眩晕！`);
        ctx.applyStun(opponent, 'strike');
      }
      self.flags.kingsSwordActive = false;
      self.flags.jointSideKickBonus = false;
      self.flags.gaolangLargeStunPending = false;
    },
    onLethal: (ctx, self, opponent) => {
      if (self.flags.gaolangFinalBlow) return false;
      self.flags.gaolangFinalBlow = true;
      self.hp = 1;
      self.flags.loseAtNextTurnStart = true;
      ctx.log('skill', `【泰国的斗神】触发！${self.def.name} HP 归零前打出最后一击！`);
      ctx.resolveStrikeAttack(self, opponent, { isExtraAttack: true });
      return true;
    },
  },
};
