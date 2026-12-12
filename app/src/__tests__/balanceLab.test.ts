import { expect, test } from 'vitest'
import { BattleEngine } from '../engine/combatEngine'
import { CANONICAL_KAT_32_IDS } from '../engine/tournament'
import { FIGHTER_MAP } from '../fighters'
import { tempo, footwork, timer } from './balanceLab'

const samples = [tempo,footwork,timer]
test('试验角色独立于正式名单，换边对局可复现',()=>{
  for(const a of samples){
    expect(FIGHTER_MAP[a.id]).toBeUndefined()
    for(const b of samples.filter(x=>x!==a)){
      const simulate=()=>new BattleEngine(a,b,100).runFullBattle(60)
      expect(simulate()).toEqual(simulate())
    }
  }
})

// 在 app 目录运行 $env:VITE_BALANCE_LAB='1'; npx.cmd vitest run src/__tests__/balanceLab.test.ts -t 胜率
test.runIf(import.meta.env.VITE_BALANCE_LAB==='1')('胜率',()=>{
  const pool=CANONICAL_KAT_32_IDS.map(id=>FIGHTER_MAP[id])
  expect(pool).toHaveLength(32)
  const n=2000
  for(const [i,a] of samples.entries()){
    let total=0, draws=0
    for(const b of [...pool,FIGHTER_MAP.ryu,FIGHTER_MAP.mai,...samples.slice(i+1)]){
      let wins=0,draw=0
      for(let j=0;j<n;j++){
        const swap=j%2===1
        const seed=24654+j
        const result=new BattleEngine(swap?b:a,swap?a:b,seed).runFullBattle(60)
        if(result.winner===(swap?'B':'A')) wins++
        else if(result.winner==='draw') draw++
        else expect(result.winner).toBe(swap?'A':'B')
      }
      if(pool.includes(b)){total+=wins;draws+=draw}
      console.log(a.name,b.name,wins,draw)
    }
    console.log(a.name,'合计',total,draws,total/(32*n)*100)
  }
},300000)
