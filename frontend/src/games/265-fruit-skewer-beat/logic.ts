import { playableTimes } from '@/sdk/beat-evidence'
import {PartyRound} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 beats:number[]=[];used:Record<string,number[]>={};result:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,grid?:readonly number[],readonly timingMs=.26){
   super(ids,random,duration)
   if (grid?.length) {
     for (const {t,index} of playableTimes(grid,1200,(duration-.45)*1000,false)) {
       // 連推需留出收手時間，過快時只取強拍。
       if (index%2 && (index%4 !== 3 || grid[index]-grid[index-1]<.46 || (grid[index+1]!==undefined && grid[index+1]-grid[index]<.46))) continue
       this.beats.push(t/1000)
     }
   } else {
     let t=1.2;while(t<duration-.3){this.beats.push(t);t+=[.65,.95,1.2,.8][this.beats.length%4]}
   }
   for(const id of ids){this.used[id]=[];this.result[id]=-1}}
 nearest(now=this.now){let best=0;for(let i=1;i<this.beats.length;i++)if(Math.abs(now-this.beats[i])<Math.abs(now-this.beats[best]))best=i;return best}
 press(id:string,now:number){if(!this.can(id,now,.19))return false;const i=this.nearest(now),e=Math.abs(now-this.beats[i]);if(e>this.timingMs||this.used[id].includes(i))return false;const v=e<=.11?3:1;this.used[id].push(i);this.result[id]=v;this.players[id].score+=v;this.players[id].last=now;return true}
}
