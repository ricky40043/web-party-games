export const COUNT=12
export type Candy={angle:number;progress:number;exitAt:number|null}
export type Jar={open:boolean;last:number;shakeAt:number;candies:Candy[]}
export class JarLogic{
 readonly jars:Record<string,Jar>;winner:string|null=null
 constructor(ids:string[],random:()=>number, readonly candyCount = COUNT){this.jars=Object.fromEntries(ids.map(id=>[id,{open:false,last:-Infinity,shakeAt:-Infinity,candies:Array.from({length:this.candyCount},(_,i)=>({angle:random()*Math.PI*2,progress:i*.02,exitAt:null}))}]))}
 shake(id:string,p:number,now:number){const j=this.jars[id];if(!j||this.winner||!Number.isFinite(p)||!Number.isFinite(now)||now-j.last<.16)return false;j.last=now;j.shakeAt=now;if(!j.open){j.open=true;return true}
 const c=j.candies.find(c=>c.exitAt===null);if(!c)return false;c.progress+=.27+Math.max(0,Math.min(1,p))*.57;if(c.progress>=1){c.exitAt=now;if(j.candies.every(c=>c.exitAt!==null))this.winner=id}return true}
 count(id:string){return this.jars[id].candies.filter(c=>c.exitAt!==null).length}
 scores(){return Object.fromEntries(Object.keys(this.jars).map(id=>[id,this.count(id)]))}
}
