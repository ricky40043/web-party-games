import {audioSettings} from './audio'
import {BeatTimeline,type MusicTrack} from './rhythm-timeline'
import { isRhythmGame, rhythmGuide, type RhythmTone } from './rhythm-clock'
import { makeRhythmScore } from './rhythm-score'
import {
 CUSTOM_MP3_TRACKS,
 CUSTOM_TRACK_OFFSET,
 CUSTOM_TRACK_RANDOM,
 LEGACY_TRACK_DEFAULT,
 loadCustomMp3Track,
 drawVoyageTrack, pickCustomTrackIndex,
} from './custom-tracks'
export class RhythmMusic extends BeatTimeline{
 private source:AudioBufferSourceNode|null=null
 private anchor=0
 private silent=false
 private offset=0
 private running=false
 private lastPosition=0
 private cues: readonly RhythmTone[] = []
 private cueSources = new Set<OscillatorNode>()
 private stopped=false
 private closed=false
 private button:HTMLButtonElement|null=null
 private finishUnlock:((ok:boolean)=>void)|null=null
 private unsub:()=>void
 private gain:GainNode
 constructor(readonly track:MusicTrack,beats:number[],private ac:AudioContext,private buffer:AudioBuffer,private rate:number,private level:number,readonly firstPlayableBeat:number|null=null,private followOutput=false){
  super(beats,track.bpm);this.gain=ac.createGain();this.gain.connect(ac.destination);this.unsub=audioSettings.subscribe(()=>this.sync());this.sync()
 }
 private sync(){this.gain.gain.value=audioSettings.effectiveVolume*this.level}
 /** Mix the brief guide into the decoded track so it shares the source sample clock. */
 addGuide(notes: readonly { t: number; lane: number }[]) {
  if (this.running || this.closed) return
  const rate = this.buffer.sampleRate
  for (const cue of rhythmGuide(notes)) {
   const at = Math.round(cue.t * rate / 1000)
   if (at < 0 || at >= this.buffer.length) continue
   const length = Math.min(Math.round(rate * cue.dur), this.buffer.length - at)
   const tone = Float32Array.from({ length }, (_, i) => {
    const envelope = Math.min(1, i / (rate * .003)) * (1 - i / length) ** 2
    return Math.sin(2 * Math.PI * cue.freq * i / rate) * cue.vol * envelope
   })
   for (let ch = 0; ch < this.buffer.numberOfChannels; ch++) {
    const samples = this.buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) samples[at + i] = Math.max(-1, Math.min(1, samples[at + i] + tone[i]))
   }
  }
 }
 useSilentClock() { this.silent = true }
 private clock() { return this.silent ? performance.now() / 1000 : this.ac.currentTime }
 static async load(game:string,round:string,duration:number,timeScale:number,selected?:number){
  if (!isRhythmGame(game)) return
  const Ctor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
  if (!Ctor) return
  let ac:AudioContext|undefined
  try {
   ac = new Ctor()
   // 全站所有音樂節奏遊戲（除 020 拍手記憶外）：
   // - 預設（undefined 或 -1）：每局依 roundId 自動隨機輪播 10 首新歌 MP3（若載入失敗則自動降級回舊合成曲）
   // - 20..29：直接播放指定的第 1..10 首新歌 MP3
   // - 其他值（如 -2、0..19）：保留原本所有舊曲與古典／原創合成曲，一首都不砍！
   if (!game.startsWith('020-')) {
    let customIdx: number | null = null
    if (selected === undefined || selected === CUSTOM_TRACK_RANDOM) {
     customIdx = game.startsWith('297-') ? drawVoyageTrack(round) : pickCustomTrackIndex(round)
    } else if (Number.isInteger(selected) && selected >= CUSTOM_TRACK_OFFSET && selected < CUSTOM_TRACK_OFFSET + CUSTOM_MP3_TRACKS.length) {
     customIdx = selected - CUSTOM_TRACK_OFFSET
    }
    if (customIdx !== null) {
     const custom = await loadCustomMp3Track(ac, customIdx, duration)
     if (custom) return new RhythmMusic(custom.track, custom.track.beats, ac, custom.buffer, 1/timeScale, .76, null, true)
    }
   }
   const legacySelected = selected === CUSTOM_TRACK_RANDOM || selected === LEGACY_TRACK_DEFAULT ? undefined : selected
   if (game.startsWith('034-')) {
    const { renderConductorMusic } = await import('../games/034-conductor/music')
    const { buffer, beats, piece } = await renderConductorMusic(duration, round, legacySelected)
    return new RhythmMusic({ id:piece.title, file:'', bpm:piece.tempos[0].startBpm, offset:0, duration, beats },
     beats, ac, buffer, 1/timeScale, .78, null, true)
   }
   if (game.startsWith('035-')) {
    const { renderHotdogMusic } = await import('../games/035-hotdog-catch/music')
    const { track, buffer } = renderHotdogMusic(ac, round, duration, legacySelected)
    return new RhythmMusic(track, track.beats, ac, buffer, 1/timeScale, .85, null, true)
   }
   if (game.startsWith('020-')) {
    const buffer = ac.createBuffer(1, Math.ceil(duration*24000), 24000)
    return new RhythmMusic({ id:'左右拍手組曲', file:'', bpm:0, offset:0, duration, beats:[] },
     [], ac, buffer, 1/timeScale, 1, null, true)
   }
   const { track, buffer } = makeRhythmScore(ac, game, round, duration, legacySelected)
   return new RhythmMusic(track, track.beats, ac, buffer, 1/timeScale, .85, null, true)
  } catch (error) {
   if (ac) void ac.close().catch(()=>{})
   console.warn('Rhythm score unavailable; using the game’s fallback cues',error)
   return
  }
 }

 /** Copy Clap's live pattern can change after each response. Its cue source
  * shares the same audio clock and resume point as the judge. */
 setCues(tones: readonly RhythmTone[]) {
  this.stopCues()
  this.cues = tones
  this.scheduleCues()
 }

 private scheduleCues() {
  if (!this.running || this.silent || this.stopped) return
  for (const cue of this.cues) {
   const at = this.anchor+(cue.t/1000-this.offset)/this.rate
   if (at<this.ac.currentTime) continue
   const osc=this.ac.createOscillator(), gain=this.ac.createGain()
   const length=cue.dur/this.rate
   osc.type=cue.type
   osc.frequency.value=cue.freq
   gain.gain.setValueAtTime(.0001,at)
   gain.gain.linearRampToValueAtTime(cue.vol,at+.003)
   gain.gain.exponentialRampToValueAtTime(.0001,at+length)
   osc.connect(gain).connect(this.gain)
   osc.start(at)
   osc.stop(at+length+.01)
   this.cueSources.add(osc)
   osc.onended=()=>{this.cueSources.delete(osc);osc.disconnect();gain.disconnect()}
  }
 }

 private clicks = new Set<OscillatorNode>()
 /** Seconds the browser reports between scheduling and hearing a sound. */
 private outputLag() {
  if (this.silent) return 0
  const stamp = this.ac.getOutputTimestamp?.()
  if (stamp?.performanceTime && stamp.contextTime != null) {
   const audible = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000
   return Math.max(0, this.ac.currentTime - audible)
  }
  return this.ac.outputLatency || 0
 }
 /** Calibration metronome: clicks become audible at the given performance.now() times (ms).
  *  Used before the song starts; stopMetronome() cancels the rest. */
 metronome(times: readonly number[]) {
  this.stopMetronome()
  if (this.closed || this.silent || this.ac.state !== 'running') return false
  const lag = this.outputLag()
  for (const [i, ms] of times.entries()) {
   const at = this.ac.currentTime + (ms - performance.now()) / 1000 - lag
   if (at < this.ac.currentTime) continue
   const osc = this.ac.createOscillator(), gain = this.ac.createGain()
   osc.type = 'square'
   osc.frequency.value = i % 4 === 0 ? 1568 : 1046
   gain.gain.setValueAtTime(.0001, at)
   gain.gain.linearRampToValueAtTime(.32, at + .002)
   gain.gain.exponentialRampToValueAtTime(.0001, at + .06)
   osc.connect(gain).connect(this.gain)
   osc.start(at)
   osc.stop(at + .07)
   this.clicks.add(osc)
   osc.onended = () => { this.clicks.delete(osc); osc.disconnect(); gain.disconnect() }
  }
  return true
 }
 stopMetronome() {
  for (const osc of this.clicks) { try { osc.stop() } catch { /* already ended */ } }
  this.clicks.clear()
 }

 private stopCues() {
  for (const source of this.cueSources) source.stop()
  this.cueSources.clear()
 }

 async unlock(stage:HTMLElement,allowSkip=false):Promise<boolean>{
  if(this.closed)return false;if(this.ac.state==='running')return true
  await Promise.race([this.ac.resume().catch(()=>{}),new Promise<void>(r=>setTimeout(r,200))])
  if(this.closed)return false;if((this.ac.state as string)==='running')return true
  return new Promise(resolve=>{
   const panel=document.createElement('div');panel.style.cssText='position:absolute;z-index:100;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;gap:12px;padding:20px;background:#334155;color:white;border-radius:12px'
   const b=document.createElement('button');this.button=b;b.textContent='點擊啟用音樂並開始遊戲';b.dataset.testid='rhythm-unlock'
   const skip=document.createElement('button');skip.textContent='靜音開始遊戲';skip.dataset.testid='rhythm-skip'
   const finish=(ok:boolean)=>{panel.remove();this.button=null;this.finishUnlock=null;resolve(ok)}
   this.finishUnlock=finish
   b.onclick=()=>{void this.ac.resume().then(()=>{if(!this.closed&&this.ac.state==='running')this.finishUnlock?.(true)}).catch(()=>{})}
   skip.onclick=()=>this.finishUnlock?.(false)
   panel.append(b);if(allowSkip)panel.append(skip);stage.appendChild(panel)
  })
 }
 private stopSource(){if(this.source){try{this.source.stop()}catch{/* already stopped */}this.source.disconnect();this.source=null}}
 start(){if(this.closed)return;this.stopSource();this.running=false;this.offset=0;this.lastPosition=0;this.stopped=false;this.resume()}
 private audibleClock() {
  const now = this.clock()
  let audible = now
  if (this.followOutput && !this.silent) {
   if (this.ac.state !== 'running') return null
   const stamp = this.ac.getOutputTimestamp?.()
   if (stamp?.performanceTime && stamp.contextTime != null) {
    audible = Math.min(now, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000)
   } else {
    audible -= this.ac.outputLatency || 0
   }
  }
  return audible
 }
 /** Signed transport position preserving initial audio output latency so phone clock sync never jumps ahead at start. */
 transportSeconds() {
  if (!this.running) return this.offset
  const audible = this.audibleClock()
  if (audible === null) return this.lastPosition
  return this.offset + (audible - this.anchor) * this.rate
 }
 position() {
  if (!this.running) return this.offset
  const audible = this.audibleClock()
  if (audible === null) return this.lastPosition
  this.lastPosition = Math.max(this.lastPosition, this.offset + Math.max(0, audible - this.anchor) * this.rate)
  return this.lastPosition
 }
 pause(){if(!this.running)return;this.offset=this.position();this.running=false;this.stopSource();this.stopCues()}
 resume(){if(this.running||this.closed)return;this.anchor=this.clock();this.running=true;if(!this.silent&&!this.stopped&&this.offset<this.buffer.duration){const s=this.ac.createBufferSource();s.buffer=this.buffer;s.playbackRate.value=this.rate;s.connect(this.gain);s.start(this.anchor,this.offset);this.source=s}this.scheduleCues()}
 stop(){this.stopped=true;this.stopSource();this.stopCues()}
 close(){if(this.closed)return;this.stopMetronome();this.closed=true;this.finishUnlock?.(false);this.button?.remove();this.pause();this.stop();this.gain.disconnect();this.unsub();void this.ac.close().catch(()=>{})}
}
