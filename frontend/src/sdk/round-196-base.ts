import {PartyRound,RivalRound,dist,clamp} from '@/sdk/round-186-base'
export {PartyRound,RivalRound,dist,clamp}
export class DuelRound extends RivalRound {
 winner:number|null=null
 win(side:number){if(this.winner!==null)return;this.winner=side;for(const id of this.ids)this.players[id].score=this.side(id)===side?1:0}
 over(){return this.winner!==null||super.over()}
}
export function groups(cells:number[][],wrap=false){const result:{x:number;y:number}[][]=[],seen=new Set();for(let x=0;x<cells.length;x++)for(let y=0;y<cells[x].length;y++){const color=cells[x][y],key=x+':'+y;if(color<0||seen.has(key))continue;const q=[{x,y}];seen.add(key);for(let j=0;j<q.length;j++){const p=q[j];for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let nx=p.x+dx;const ny=p.y+dy;if(wrap)nx=(nx+cells.length)%cells.length;const k=nx+':'+ny;if(cells[nx]?.[ny]===color&&!seen.has(k)){seen.add(k);q.push({x:nx,y:ny})}}}result.push(q)}return result}
