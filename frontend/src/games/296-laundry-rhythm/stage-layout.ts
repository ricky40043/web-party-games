/** Visual-only layout. The rhythm chart and network protocol do not depend on these values. */
export const HERO_HEIGHT=4.76
export const HERO_Z=1.15
export function laundrySlot(i:number,count:number){
 const left=Math.ceil(count/2)
 const side=i<left?-1:1
 const rank=side<0?left-1-i:i-left
 return {x:side*(2.85+rank*1.57),z:3.25+rank*.04,yaw:-side*.12}
}
export function laundryCamera(count:number){
 return {z:count<=2?13.8:count<=4?14.6:16.2,y:3.85,targetY:2.35,fov:43}
}
