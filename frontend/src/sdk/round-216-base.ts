import {PartyRound,TeamsRound,SoloRound,clamp,dist} from '@/sdk/round-206-base'
export {PartyRound,TeamsRound,SoloRound,clamp,dist}
export function shuffle(n:number,random:()=>number){const a=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
export function gridMove(cursor:number,dx:number,dz:number,cols:number,rows:number){if(Math.abs(dx)>Math.abs(dz))return Math.floor(cursor/cols)*cols+clamp(cursor%cols+Math.sign(dx),0,cols-1);return clamp(Math.floor(cursor/cols)+Math.sign(dz),0,rows-1)*cols+cursor%cols}
export const mod=(n:number,m:number)=>(n%m+m)%m
