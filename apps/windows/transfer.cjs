"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {Readable} = require("node:stream");
const {pipeline} = require("node:stream/promises");
const {setTimeout: wait} = require("node:timers/promises");

const modes = ["eco", "auto", "max"];
const transient = e => e.retryable || /ERR_(CONNECTION|INTERNET|NETWORK|TIMED_OUT|NAME_NOT_RESOLVED|CONTENT_LENGTH|HTTP2|QUIC)|timeout|terminated|fetch failed|ECONN|EAI_AGAIN|premature close|socket hang up/i.test(
  [e.name,e.code,e.message,e.cause?.code].join(" ")
);

class Transfer {
  constructor(library,job,signal) {
    this.library=library;
    this.job=job;
    this.signal=signal;
    this.auto=4;
    this.active=0;
    this.reset();
  }
  reset() {
    this.next=0;
    this.rate=0;
    this.sample=0;
    this.last=this.adjusted=performance.now();
    this.previous=0;
    this.direction=1;
  }
  get limit(){
    return this.library.mode==="eco"?2:this.library.mode==="max"?8:this.auto;
  }
  tick(){
    const now=performance.now();
    if(now-this.last<850)return;
    const instant=this.sample*1000/(now-this.last);
    this.rate=this.rate?0.65*this.rate+0.35*instant:instant;
    this.last=now; this.sample=0;
    if(this.library.mode==="auto" && now-this.adjusted>=4000 && !this.mp4 && this.active){
      if(this.previous && this.rate<this.previous*0.9)this.direction*=-1;
      if(this.rate<1000)this.direction=-1;
      if(this.auto===8)this.direction=-1;
      if(this.auto===1&&this.rate>1000)this.direction=1;
      this.auto=Math.max(1,Math.min(8,this.auto+this.direction));
      this.previous=this.rate;this.adjusted=now;
    }
    this.library.changed();
  }
  stats(){
    const bytes=this.job.bytes;
    const total=this.length || (this.done>=3?Math.max(bytes,Math.round(this.completeBytes*this.count/this.done)):0);
    return {rate:this.rate,active:this.active,total,estimated:!this.length,
      eta:this.rate&&total>bytes?Math.ceil((total-bytes)/this.rate):null,
      retry:this.retryAt?Math.max(0,Math.ceil((this.retryAt-Date.now())/1000)):0};
  }
  async retry(fn){
    for(let n=0;;n++){
      this.signal.throwIfAborted();
      try{return await fn()}
      catch(e){
        if(this.signal.aborted||n>=4||!transient(e))throw e;
        this.auto=Math.max(1,Math.floor(this.auto/2));
        this.adjusted=performance.now();this.previous=0;this.direction=1;
        const ms=Math.max(2000*2**n,e.delay||0);
        const until=Date.now()+ms;
        this.retryAt=Math.max(this.retryAt||0,until);
        this.library.changed();
        await wait(ms,undefined,{signal:this.signal});
        if(this.retryAt===until)this.retryAt=0;
      }
    }
  }
  async pace(n){
    // One shared budget for all simultaneous streams, in decimal MB.
    if(this.library.mode!=="eco")return;
    const now=performance.now();
    this.next=Math.max(this.next,now)+n/1000;
    await wait(this.next-now,undefined,{signal:this.signal});
  }
  async file(f,dir,source){
    const dest=path.join(dir,f.name),tmp=dest+".part",signal=this.signal;
    if(!fs.existsSync(dest)){
      if(fs.existsSync(tmp)){
        const stat=fs.lstatSync(tmp);
        if(!stat.isFile()||stat.nlink!==1)throw Error("File temporaneo non valido");
      }
      const job=this.job;
      let pos=this.mp4&&job.validator&&fs.existsSync(tmp)?fs.statSync(tmp).size:0;
      const headers=f.range?{Range:"bytes="+f.range.join("-")}:pos?{Range:"bytes="+pos+"-","If-Range":job.validator}:{};
      const response=await source.get(f.url,signal,headers);
      const status=response.status;
      if(!response.ok){
        await response.body?.cancel().catch(()=>{});
        const error=Error("Download non disponibile ("+status+")");
        error.retryable=[408,425,429,500,502,503,504].includes(status);
        const pause=Number(response.headers.get("retry-after"));
        if(pause>0&&pause<=120)error.delay=pause*1000;
        else if(pause>120)error.retryable=false;
        if(status===416&&pos){job.validator=null;error.retryable=true}
        throw error;
      }
      if(/text\/html|application\/json/.test(response.headers.get("content-type")||""))throw Error("Risposta non video");
      const range=response.headers.get("content-range")?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/);
      if(f.range||status===206){
        if(status!==206||!range||+range[1]!== (f.range?.[0]??pos)||
           (f.range? +range[2]!==f.range[1] : range[3]!=="*"&&+range[2]+1!==+range[3]))throw Error("Intervallo non supportato");
      }else pos=0;
      const size=range?+range[2]-Number(range[1])+1:Number(response.headers.get("content-length"));
      if(this.mp4){
        job.validator=response.headers.get("etag")||response.headers.get("last-modified");
        this.length=size?pos+size:0;job.bytes=pos;this.library.save();
      }
      let added=0;
      const self=this;
      async function* meter(input){
        for await(const chunk of input){
          await self.pace(chunk.length);
          self.sample+=chunk.length;
          added+=chunk.length;job.bytes+=chunk.length;
          if(self.mp4&&self.length)job.percent=Math.min(99,Math.floor(job.bytes*100/self.length));
          yield chunk;
        }
      }
      try{
        await pipeline(Readable.fromWeb(response.body),meter,fs.createWriteStream(tmp,{flags:pos?"a":"w"}),{signal});
        const received=fs.statSync(tmp).size;
        if(!received||(size&&received!==size+pos))throw Object.assign(Error("Download incompleto"),{retryable:true});
        fs.renameSync(tmp,dest);
      }catch(e){
        if(!this.mp4)job.bytes-=added;
        throw e;
      }
    }else this.job.bytes+=fs.statSync(dest).size;
    this.completeBytes+=fs.statSync(dest).size;
    this.job.percent=Math.min(99,Math.floor(100*++this.done/this.count));
    this.library.changed();
  }
  async run(files,dir,source,mp4){
    this.count=files.length;this.mp4=mp4;this.done=0;this.completeBytes=0;
    this.length=files.every(f=>f.range)?files.reduce((sum,f)=>sum+f.range[1]-f.range[0]+1,0):0;
    this.reset();
    let index=0,failed;
    const pool=new Set();
    while(index<files.length||pool.size){
      this.signal.throwIfAborted();
      while(!failed&&index<files.length&&pool.size<this.limit){
        const f=files[index++];
        const task=this.retry(async()=>{
          this.active++;
          try{await this.file(f,dir,source)}finally{this.active--}
        }).catch(e=>{failed??=e}).finally(()=>pool.delete(task));
        pool.add(task);
      }
      if(!pool.size)break;
      await Promise.race(pool);
      if(failed||this.signal.aborted){await Promise.all(pool);this.signal.throwIfAborted();throw failed}
    }
  }
}
module.exports={Transfer,modes};

