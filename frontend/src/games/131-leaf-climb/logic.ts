export type Side=-1|1
export const JUMP=.38
export const FALL=.56
export const HEIGHT=2
export type Climber={level:number;side:Side;move:{from:number;to:number;fromSide:Side;toSide:Side;at:number;duration:number;miss:boolean}|null}
export function makeLeaves(random:()=>number,n=100):Side[]{
 const leaves:Side[]=[-1]
 for(let i=1;i<n;i++){const last=leaves[i-1];leaves.push(i>=3&&last===leaves[i-2]&&last===leaves[i-3]?(last===1?-1:1):random()<.5?-1:1)}
 return leaves
}
export class LeafLogic{
 readonly climbers:Record<string,Climber>
 constructor(readonly ids:string[],readonly leaves:Side[],readonly duration=30, readonly jumpMs = JUMP){this.climbers=Object.fromEntries(ids.map(id=>[id,{level:0,side:leaves[0],move:null}]))}
 jump(id:string,side:Side,now:number){
  const p=this.climbers[id];if(!p||p.move||now>=this.duration||!Number.isFinite(now)||(side!==-1&&side!==1)||p.level+1>=this.leaves.length)return false
  const miss=this.leaves[p.level+1]!==side
  let to=p.level+1
  if(miss){to=p.level-1;while(to>0&&this.leaves[to]!==side)to--;to=Math.max(0,to)}
  p.move={from:p.level,to,fromSide:p.side,toSide:this.leaves[to],at:now,duration:miss?FALL:this.jumpMs,miss}
  return true
 }
 step(now:number){
  const landed:{id:string;miss:boolean}[]=[]
  for(const id of this.ids){const p=this.climbers[id],m=p.move;if(m&&now>=m.at+m.duration&&m.at+m.duration<=this.duration){p.level=m.to;p.side=m.toSide;p.move=null;landed.push({id,miss:m.miss})}}
  return landed
 }
 pose(id:string,now:number){
  const p=this.climbers[id],m=p.move
  if(!m)return {level:p.level,x:p.side,air:0,out:0}
  const u=Math.max(0,Math.min(1,(now-m.at)/m.duration))
  return {level:m.from+(m.to-m.from)*u,x:m.fromSide+(m.toSide-m.fromSide)*u,air:Math.sin(Math.PI*u)*(m.miss?1.1:.7),/** 0～1：跳躍時離開藤蔓的程度，從莖和葉子前面繞過去 */out:Math.sqrt(Math.max(0,Math.sin(Math.PI*u)))}
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.climbers[id].level*HEIGHT]))}
}
