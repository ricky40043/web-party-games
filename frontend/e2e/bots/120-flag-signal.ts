import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i)=>{while(!(await roundOver(page))){await tap(page,i%2?'btn-white':'btn-red').catch(()=>{});await sleep(1050+i*140)}}
export default bot
