import {roundOver,sleep,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const stick=await botJoystick(page),c=host.locator('canvas[data-render-engine="webgl"]').first();try{while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-hockey',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const y=d.puck.y-p.y;await stick.move(0,-Math.max(-1,Math.min(1,y)))}}await sleep(100+i*9)}}finally{await stick.release()}}
export default bot
