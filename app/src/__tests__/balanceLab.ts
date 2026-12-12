import type { CombatContext, FighterDefinition, FighterState, SkillDefinition } from '../engine/types'

type Action = (ctx: CombatContext, self: FighterState, foe: FighterState) => void

function skill(name: string, ct: number, threshold: number, bonus: number, action: Action,
  oncePerMatch = false, failure?: Action): SkillDefinition {
  const category = threshold ? 'strike' : 'status'
  return {
    id: name, name, category, ct, oncePerMatch, description: name,
    execute(c,s,o) {
      if (bonus) c.addTurnBonusAtk(s,bonus,name)
      if (threshold && c.checkSkillPerception(s,o,{id:name,name,category},threshold,'>=')) {
        failure?.(c,s,o)
      } else if (!c.state.finished) action(c,s,o)
    },
  }
}

function hit(c: CombatContext,s: FighterState,o: FighterState,label: string,amount: number,
  isTrueDamage=false,unavoidable=false,source: 'strike_skill'|'other'='strike_skill') {
  if (c.state.finished) return 0
  return c.dealDamage({attackerId:s.side,defenderId:o.side,label,amount,isTrueDamage,unavoidable,source})
}

function strike(source: string) {
  return source === 'strike_skill' || source === 'normal_strike'
}

const rush = skill('抢步',3,70,15,(c,s,o)=>{
  hit(c,s,o,'抢步',4)
  c.addNextTurnAtkMod(o,-15,'抢步')
})
const gamble = skill('逆势',5,80,30,(c,s,o)=>{
  hit(c,s,o,'逆势',5+c.rng.d(5))
},false,(c,s)=>c.addNextTurnAtkMod(s,-30,'逆势'))

export const tempo: FighterDefinition = {
  id:'lab_tempo',name:'连胜型',style:'strike',baseAtk:265,maxHp:24,basePerception:20,baseGrapple:0,
  passives:[],
  skills:[rush,gamble,skill('三叠',7,85,50,(c,s,o)=>{
    const low = s.hp<=8
    for(let i=0;i<3;i++) hit(c,s,o,'三叠',low?5:4,low||i===2)
  },true)],
  hooks:{
    onClashResolved(_c,s,_o,info){
      const old = s.counters.run ?? 0
      s.counters.run = info.won ? Math.min(30,old+10) : 0
      s.baseAtk += s.counters.run-old
    },
    onBeforeDamageApply(c,s,o,m,role){
      if(role==='attacker'){
        if(s.counters.run===30 && strike(m.request.source)) m.addBonus(2,'连胜')
      } else if(!s.flags.saved && (m.request.tier==='large'||m.request.tier==='xlarge') && c.rng.d(2)===1){
        s.flags.saved=true
        m.cancelDamage=true
        gamble.execute(c,s,o)
      }
    },
    onModifyDamageTable(_c,_s,_o,slots,role){
      if(role==='defender') return slots
      return slots.map(x=>x.kind==='small'||x.kind==='medium'
        ? {...x,kind:'custom_skill' as const,customId:'tempo_'+x.kind}:x)
    },
    onCustomSlotTriggered(c,s,o,id){
      if(id==='tempo_small'){
        hit(c,s,o,'先手',2)
        c.addNextTurnAtkMod(s,10,'先手')
      } else if(id==='tempo_medium'){
        hit(c,s,o,'变招',3)
        if(c.state.finished) return
        const roll=c.rng.d(3)
        if(roll===1) hit(c,s,o,'变招',3)
        if(roll===2) c.addNextTurnAtkMod(o,-20,'变招')
        if(roll===3 && c.rollPerceptionFor(o,'anti_skill').total<65) c.applyStun(o,'skill')
      }
    },
    onDamageTierResolved(c,s,o,t,_n,role){
      if(role!=='attacker') return
      if(t==='large') rush.execute(c,s,o)
      if(t==='xlarge') c.applyStun(o,'skill')
    },
  },
}

function mobile(s: FighterState){
  return !s.brokenLimbs.some(l=>l.endsWith('_leg'))
}

const flurry: Action = (c,s,o)=>{
  for(let i=c.rng.d(4)+2;i>0&&!c.state.finished;i--){
    if(hit(c,s,o,'连点',1)>0) c.addNextTurnAtkMod(o,-3,'连点')
  }
}

function applyDrop(s: FighterState){
  s.counters.activeDrop = Math.min(s.basePerception,s.counters.nextDrop??0)
  s.basePerception-=s.counters.activeDrop
  s.counters.nextDrop=0
}
function restore(s: FighterState){
  s.basePerception+=s.counters.activeDrop??0
  s.counters.activeDrop=0
}

export const footwork: FighterDefinition = {
  id:'lab_footwork',name:'差值型',style:'hybrid',baseAtk:255,maxHp:21,basePerception:35,baseGrapple:0,
  passives:[],
  skills:[
    skill('虚晃',3,75,0,(c,s,o)=>{
      hit(c,s,o,'虚晃',4)
      o.counters.nextDrop=(o.counters.nextDrop??0)+15
    }),
    skill('截击',5,75,25,(c,s,o)=>{
      hit(c,s,o,'截击',6)
      if(!c.state.finished) c.applyStun(o,'skill')
    }),
    skill('六拍',7,85,40,(c,s,o)=>{
      let landed=0
      for(let i=0;i<6;i++) if(hit(c,s,o,'六拍',2)>0) landed++
      if(landed===6) hit(c,s,o,'收拍',5,true)
    },true),
  ],
  hooks:{
    onTurnStart(_c,_s,o){applyDrop(o)},
    onTurnEnd(_c,_s,o){restore(o)},
    onBattleStart(_c,s){
      s.flags.rerollFailedPerception=true
      s.counters.senseFirstSeenBonusAmount=15
    },
    onAfterClashRoll(_c,s,_o,a,b){
      if(mobile(s)&&b>a&&b-a<=15) return {selfBonus:b-a+1,oppBonus:0}
    },
    onModifyDamageTable(_c,s,_o,slots,role){
      const replaced=new Set<string>()
      return slots.map(x=>{
        if(x.kind!=='small'&&x.kind!=='medium') return x
        if(role==='attacker') return {...x,kind:'custom_skill' as const,customId:'step_'+x.kind}
        if(!mobile(s)||replaced.has(x.kind)) return x
        replaced.add(x.kind)
        return {...x,kind:'dodge' as const,label:'回避'}
      })
    },
    onCustomSlotTriggered(c,s,o,id){
      if(id==='step_small'){
        hit(c,s,o,'牵制',2)
        c.addNextTurnAtkMod(o,-10,'牵制')
      }
      if(id==='step_medium') flurry(c,s,o)
    },
    onDamageTierResolved(c,s,o,t,_n,role){
      if(role!=='attacker') return
      if(t==='xlarge') flurry(c,s,o)
      if(t==='large'){
        hit(c,s,o,'追击',3,false,true)
        for(const key of Object.keys(s.skillCooldowns)) if(s.skillCooldowns[key]>0) s.skillCooldowns[key]--
      }
    },
    onDodge(c,s,o,role){
      if(role==='defender'&&mobile(s)){
        hit(c,s,o,'折返',3)
        c.addNextTurnAtkMod(s,10,'折返')
      }
    },
    onBeforeDamageApply(_c,_s,_o,m,role){
      if(role==='defender' && ['throw_skill','grapple_tick','grapple_finish'].includes(m.request.source))
        m.addBonus(2,'近身弱点')
    },
  },
}

const detonate: Action = (c,s,o)=>{
  if(!s.counters.timer || c.state.finished) return
  s.counters.timer=0
  hit(c,s,o,'到期',7,true,true,'other')
  if(!c.state.finished) c.applyStun(o,'other')
}
const mark: Action = (c,s,o)=>{
  detonate(c,s,o)
  s.counters.timer=3
  s.counters.start=c.state.turn
}
const double = skill('双击',3,70,15,(c,s,o)=>{
  hit(c,s,o,'双击',2)
  hit(c,s,o,'双击',2)
  c.addNextTurnAtkMod(o,-10,'双击')
})

export const timer: FighterDefinition = {
  id:'lab_timer',name:'倒计时型',style:'strike',baseAtk:280,maxHp:28,basePerception:20,baseGrapple:0,
  passives:[],
  skills:[double,skill('记时',5,0,0,(c,s,o)=>{
    mark(c,s,o)
    o.counters.nextDrop=(o.counters.nextDrop??0)+20
  },true),skill('结算',7,80,50,(c,s,o)=>{
    const active=!!s.counters.timer
    detonate(c,s,o)
    hit(c,s,o,'结算',8+c.rng.d(6),active)
  })],
  hooks:{
    onBattleStart(_c,_s,o){o.baseAtk-=10},
    onTurnStart(_c,_s,o){applyDrop(o)},
    onTurnEnd(c,s,o){
      restore(o)
      if(s.counters.timer && s.counters.start<c.state.turn){
        if(s.counters.timer===1) detonate(c,s,o)
        else s.counters.timer--
      }
      if(s.flags.saved&&!c.state.finished)
        c.dealDamage({attackerId:s.side,defenderId:s.side,amount:1,isTrueDamage:true,source:'self',label:'耗尽'})
    },
    onModifyDamageTable(_c,_s,_o,slots,role){
      return slots.map(x=>{
        if(role==='defender'&&x.kind==='dodge') return {...x,kind:'small' as const,label:'小伤害'}
        if(role==='attacker'&&x.kind==='small') return {...x,kind:'custom_skill' as const,customId:'advance'}
        return x
      })
    },
    onCustomSlotTriggered(c,s,o,id){
      if(id!=='advance') return
      hit(c,s,o,'催促',2)
      if(s.counters.timer===1) detonate(c,s,o)
      else if(s.counters.timer) s.counters.timer--
    },
    onBeforeDamageApply(_c,s,_o,m,role){
      const t=m.request.tier
      if(role==='attacker'){
        if(strike(m.request.source)) m.addBonus(1,'强攻')
      } else if(t==='small'||t==='medium') m.addReduction(t==='small'?2:1,'硬抗')
      else if(t==='large'||t==='xlarge'){
        s.counters.timer=0
        m.addBonus(2,'破绽')
      }
    },
    onDamageTierResolved(c,s,o,t,_n,role){
      if(role!=='attacker') return
      if(t==='medium') mark(c,s,o)
      if(t==='large') double.execute(c,s,o)
      if(t==='xlarge') (s.counters.timer?detonate:mark)(c,s,o)
    },
    onLethal(c,s,o){
      if(s.flags.saved) return false
      s.flags.saved=true
      s.hp=1
      detonate(c,s,o)
      s.armor+=5
      s.baseAtk+=20
      return true
    },
  },
}
