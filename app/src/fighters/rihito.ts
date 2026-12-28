import { stagePerception } from './multiStagePerception';
import type { CombatContext, FighterDefinition, FighterState } from '../engine/types';

function triggerRihitoBleed(ctx: CombatContext, self: FighterState, opponent: FighterState, baseTurns: number): void {
  const count = (self.counters.rihitoBleedInflicted ?? 0) + 1;
  self.counters.rihitoBleedInflicted = count;
  if (count >= 3) {
    ctx.log('status', `【剃刀之锋】累计触发流血达 3 次，${opponent.def.name} 将持续流血直到比赛结束！`);
    ctx.applyBleed(opponent, Infinity, self);
  } else {
    ctx.applyBleed(opponent, baseTurns, self);
  }
}

export const rihitoFighter: FighterDefinition = {
  id: 'rihito',
  name: '中田一郎',
  title: '超人理人',
  style: 'strike',
  baseAtk: 245,
  maxHp: 21,
  startingArmor: 2,
  basePerception: 0,
  baseGrapple: 0,
  passives: [
    {
      name: '理人',
      flavor: '理人，即为超越常理之人',
      description: [
        '自身造成的打击系与投系技能伤害均视为真实伤害。',
        '自身施加的流血每回合伤害 ×2（2 点）。',
        '自身造成及受到的伤害表类型不受对手被动影响。',
        '自身 HP 归零时立即发动一次无法回避的【剃刀之锋】（造成 1d3 点真实伤害），若借此击倒对手则直接获胜。',
      ].join('\n'),
    },
    {
      name: '我流击打',
      flavor: '要充分使用自己的身体优势',
      description: [
        '面对需要察觉判定的对手技能时，额外拥有一次 1d100 ≥ 85 的识破机会。',
        '开场拥有 2 点护甲且护甲被击破时不承受溢出伤害。',
        '被对手组技压制满 1 回合后自动挣脱并造成 2 点真实伤害。',
        '识破对手投系技能时反击造成 2 点伤害。',
        '本回合受到对手打击系技能伤害且回合末自身有效 ATK 高于对手时，反打造成 2 点伤害。',
      ].join('\n'),
    },
  ],
  skills: [
    {
      id: 'rihito_razors_edge',
      name: '剃刀之锋',
      flavor: '他只是不会用其他的招数而已',
      category: 'strike',
      ct: 1,
      priority: 3,
      description: [
        '对手进行 1d100 察觉判定，≥ 60 则释放失败。',
        '释放成功时本回合获得 +5 额外 ATK，并造成 1d3 点真实伤害。',
        '若伤害骰掷出 3 点则使对手流血 1 回合（本场累计施加流血达 3 次后，对手持续流血直至比赛结束）。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rihito_razors_edge', name: '剃刀之锋', category: 'strike' },
          60,
          '>=',
        );
        if (perceived) return;
        ctx.addTurnBonusAtk(self, 5, '剃刀之锋');
        const roll = ctx.rng.d(3);
        ctx.log('skill', `【剃刀之锋】获得 +5 ATK，伤害【1d3：${roll}】`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: roll,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '剃刀之锋',
        });
        if (!ctx.state.finished && roll === 3) {
          triggerRihitoBleed(ctx, self, opponent, 1);
        }
      },
    },
    {
      id: 'rihito_face_rip',
      name: '面部撕扯',
      flavor: '哈哈哈，我明白啦！！！',
      category: 'strike',
      ct: 3,
      priority: 4,
      description: [
        '对手进行 1d100 察觉判定，≥ 70 则释放失败且自身受到 2 点反伤。',
        '造成 1d5 点真实伤害，对手再进行 1d100 察觉判定。',
        '判定值 < 40 时使对手流血 2 回合，计入累计 3 次永久流血。',
      ].join('\n'),
      execute: (ctx, self, opponent) => {
        const stage = stagePerception(opponent, 'rihito_face_rip');
        const perceived = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rihito_face_rip', name: '面部撕扯', category: 'strike' },
          70,
          '>=',
        );
        if (perceived) {
          ctx.dealDamage({
            attackerId: opponent.side,
            defenderId: self.side,
            amount: 2,
            source: 'other',
            label: '面部撕扯失误反伤',
          });
          return;
        }
        const dmg = ctx.rng.d(5);
        ctx.log('skill', `【面部撕扯】命中，造成【1d5：${dmg}】点真伤！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: opponent.side,
          amount: dmg,
          source: 'strike_skill',
          isTrueDamage: true,
          label: '面部撕扯',
        });
        if (ctx.state.finished) return;
        // 抵抗附加流血并不是识破另一项打击技能。
        if (stage.learning) {
          if (stage.skip || ctx.rollPerceptionFor(opponent, 'anti_skill', stage.bonus, '武之极致').total < 40) {
            triggerRihitoBleed(ctx, self, opponent, 2);
          }
          return;
        }
        const extraAvoided = ctx.checkSkillPerception(
          self,
          opponent,
          { id: 'rihito_face_rip_bleed', name: '面部撕扯·撕裂流血', category: 'strike' },
          40,
          '>=',
        );
        if (!extraAvoided) {
          triggerRihitoBleed(ctx, self, opponent, 2);
        }
      },
    },
  ],
  hooks: {
    onBattleStart: (_ctx, self) => {
      self.flags.immuneToOpponentTableMod = true;
      self.flags.noArmorOverflow = true;
      self.counters.bleedDamagePerTick = 2;
    },
    onExtraPerceptionCheck: (ctx, self, _opp, skillName) => {
      const roll = ctx.rng.d(100);
      if (roll >= 85) {
        ctx.log('skill', `${self.def.name}【我流击打】额外察觉【1d100：${roll} ≥ 85】，成功识破【${skillName}】！`);
        return true;
      }
      return false;
    },
    onSkillPerceived: (ctx, self, caster, category) => {
      if (category === 'throw') {
        ctx.log('skill', `【我流击打】识破投技，反击 ${caster.def.name}！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: caster.side,
          amount: 2,
          source: 'other',
          directAttack: true,
          label: '我流击打（识破投技反击）',
        });
      }
    },
    onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
      if (
        role === 'attacker' &&
        (modCtx.request.source === 'strike_skill' || modCtx.request.source === 'throw_skill')
      ) {
        modCtx.request.isTrueDamage = true;
      }
    },
    onAfterDamageApply: (_ctx, self, _opp, _dmg, request, role) => {
      if (role === 'defender' && request.source === 'strike_skill') {
        self.flags.hitByStrikeSkillThisTurn = true;
      }
    },
    onGrappleTicked: (ctx, self, controller, turnsElapsed) => {
      if (turnsElapsed >= 1) {
        ctx.log('grapple', `${self.def.name}【我流击打】硬吃一回合组技后强行扯开！`);
        ctx.dealDamage({
          attackerId: self.side,
          defenderId: controller.side,
          amount: 2,
          source: 'other',
          directAttack: true,
          isTrueDamage: true,
          label: '我流击打（挣脱反撕）',
        });
        return true;
      }
      return false;
    },
    onTurnEnd: (ctx, self, opponent) => {
      if (self.flags.hitByStrikeSkillThisTurn && !ctx.state.finished) {
        self.flags.hitByStrikeSkillThisTurn = false;
        const myAtk = ctx.getStat(self, 'atk', 'normal');
        const oppAtk = ctx.getStat(opponent, 'atk', 'normal');
        if (myAtk > oppAtk) {
          ctx.log('skill', `【我流击打】回合末 ATK(${myAtk}) > 对手(${oppAtk})，反打 2 点伤害！`);
          ctx.dealDamage({
            attackerId: self.side,
            defenderId: opponent.side,
            amount: 2,
            source: 'other',
            directAttack: true,
            label: '我流击打（近身反打）',
          });
        }
      }
      self.flags.hitByStrikeSkillThisTurn = false;
    },
    onLethal: (ctx, self, opponent) => {
      if (self.flags.rihitoFinalRazor) return false;
      self.flags.rihitoFinalRazor = true;
      const roll = ctx.rng.d(3);
      ctx.log('skill', `${self.def.name} HP归零触发【理人】濒死必中【剃刀之锋】【1d3：${roll}】！`);
      ctx.dealDamage({
        attackerId: self.side,
        defenderId: opponent.side,
        amount: roll,
        source: 'strike_skill',
        isTrueDamage: true,
        label: '濒死·剃刀之锋',
      });
      if (ctx.state.finished && ctx.state.winner === self.side) {
        return true;
      }
      return false;
    },
  },
};
