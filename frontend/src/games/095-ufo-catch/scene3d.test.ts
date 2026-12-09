import {describe,expect,it} from 'vitest'
import {CAPTURE_RADIUS,createBeamGeometry} from './scene3d'
describe('095 光束幾何',()=>{
  // 斜角鏡頭改版後，飛碟浮在捕捉點正上方，光束為垂直圓錐；底部必須保留與判定相同的完整捕捉圓。
  it('底部保留完整捕捉正圓，頂部收在正上方的飛碟',()=>{
    const geo=createBeamGeometry(),p=geo.getAttribute('position')
    let bottom=0,top=0
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getY(i))<1e-6){
        expect(Math.hypot(p.getX(i),p.getZ(i))).toBeCloseTo(CAPTURE_RADIUS,5);bottom++
      }else{
        expect(Math.hypot(p.getX(i),p.getZ(i))).toBeCloseTo(0.65,5);top++
      }
    }
    expect(bottom).toBeGreaterThan(0);expect(top).toBeGreaterThan(0);geo.dispose()
  })
})
