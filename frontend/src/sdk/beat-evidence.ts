import measured from './beat-evidence.json' with { type: 'json' }

type Evidence = {ms:number[]; weak:number[]; halves:Record<string,number>}
const sources = new WeakMap<readonly number[], Evidence>()

export function measuredBeats(file:string, duration:number) {
  const data:Evidence|undefined = (measured as Record<string,Evidence>)[file]
  if (!data) return
  const beats = data.ms.filter(ms => ms < duration*1000).map(ms => ms/1000)
  sources.set(beats,data)
  return beats
}

/** Keep the original bar phase even after a count-in. Synth scores have
 * an authored attack on every beat. MP3 weak beats require three onsets. */
export function playableBeat(beats:readonly number[], index:number) {
  const evidence=sources.get(beats)
  return beats[index] !== undefined && (!evidence || index%2===0 || evidence.weak.includes(index))
}

export function subdivisionMs(beats:readonly number[], index:number):number|undefined {
  if (beats[index+1]===undefined) return
  return sources.get(beats)?.halves[index]
}

export function playableTimes(beats:readonly number[], from:number, until:number, halves=true) {
  const out:{t:number;index:number}[]=[]
  beats.forEach((sec,index)=>{
    const t=Math.round(sec*1000)
    if (t<from || t>until || !playableBeat(beats,index)) return
    out.push({t,index})
    const mid=halves ? subdivisionMs(beats,index) : undefined
    const end=Math.round(beats[index+1]*1000)
    if(mid!==undefined && end<=until && mid-t>=200 && end-mid>=200 && playableBeat(beats,index+1))
      out.push({t:mid,index:index+.5})
  })
  return out
}
