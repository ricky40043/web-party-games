import {PartyRound} from '@/sdk/round-186-base'
export class Logic extends PartyRound {
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=5){super(ids,random,duration)}
 round=0;choices:Record<string,number>={};settled=false
 rewards=[[1,2,3,1,2],[2,1,3,2,1],[2,3,5,2,3],[5,2,3,5,2],[3,5,10,3,5]]
 choose(id:string,choice:number,now:number){if(this.over()||!this.can(id,now)||!Number.isInteger(choice)||choice<0||choice>=5||Math.floor(now/8)!==this.round||now-this.round*8>=5||Object.prototype.hasOwnProperty.call(this.choices,id))return false;this.choices[id]=choice;this.players[id].cursor=choice;this.players[id].answered=this.round;return true}
 press(id:string,now:number){return Object.prototype.hasOwnProperty.call(this.players,id)&&this.choose(id,this.players[id].cursor,now)}
 settle(){if(this.settled)return;this.settled=true;for(const id of this.ids){const choice=this.choices[id];if(choice===undefined)continue;if(Object.values(this.choices).filter(v=>v===choice).length===1)this.players[id].score+=this.rewards[this.round][choice]}}
 step(dt:number,now:number){super.step(dt,now);while(this.round<this.rounds-1&&this.now>=(this.round+1)*8){this.settle();this.round++;this.choices={};this.settled=false}if(this.now>=this.round*8+5)this.settle()}
 over(){return super.over()||this.now>=this.rounds*8}

}
