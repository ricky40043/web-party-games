import {describe,expect,it} from 'vitest'
import {DROP_TIME,RETRACT_TIME} from './logic'
import {cageHeight} from './scene3d'
describe('100 吊籠高度',()=>{
  it('下降、停留及收回的時間符合原判定',()=>{
    expect(cageHeight(0,0,DROP_TIME,false)).toBe(5)
    expect(cageHeight(DROP_TIME,0,DROP_TIME,false)).toBe(0)
    expect(cageHeight(DROP_TIME+RETRACT_TIME*0.5,0,DROP_TIME,true)).toBe(0)
    expect(cageHeight(DROP_TIME+RETRACT_TIME,0,DROP_TIME,true)).toBeCloseTo(5)
  })
})
