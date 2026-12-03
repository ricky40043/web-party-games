import {describe,expect,it} from 'vitest'
import {CAPTURE_RADIUS,createBeamGeometry} from './scene3d'
describe('095 光束幾何',()=>{
  it('底部保留完整捕捉正圓，頂部偏移至飛碟',()=>{
    const geo=createBeamGeometry(),p=geo.getAttribute('position')
    let bottom=0,top=0
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getY(i))<1e-6){
        expect(Math.hypot(p.getX(i),p.getZ(i))).toBeCloseTo(CAPTURE_RADIUS,5);bottom++
      }else{
        expect(Math.hypot(p.getX(i),p.getZ(i)+1.8)).toBeCloseTo(0.45,5);top++
      }
    }
    expect(bottom).toBeGreaterThan(0);expect(top).toBeGreaterThan(0);geo.dispose()
  })
})
