// Test-only render-thread tap. No reconstructed samples, no main-thread timestamps.
class FrameTap extends AudioWorkletProcessor {
  constructor(){super();this.seq=0;this.batch=[];this.n=0;this.port.onmessage=e=>{if(e.data==='flush')this.flush()}}
  flush(){if(this.batch.length){const b=this.batch;this.batch=[];this.n=0;this.port.postMessage({blocks:b},b.flatMap(x=>[x.left.buffer,x.right.buffer]))}}
  process(inputs,outputs){
    const input=inputs[0],out=outputs[0],n=out[0].length;
    // Record only frames actually presented to the output, including real silence.
    const left=new Float32Array(n),right=new Float32Array(n);
    if(input[0])left.set(input[0]);if(input[1])right.set(input[1]);else if(input[0])right.set(input[0]);
    out[0].set(left);out[1].set(right);
    this.batch.push({seq:this.seq++,frame:currentFrame,left,right});this.n+=n;
    if(this.n>=4096)this.flush();
    return true;
  }
}
registerProcessor('frame-tap',FrameTap);
