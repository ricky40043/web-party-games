import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i)=>{while(!(await roundOver(page))){await sleep(2600+i*180);await tap(page,'btn-main').catch(()=>{});await sleep(600)}}
export default bot
