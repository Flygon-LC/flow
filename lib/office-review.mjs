// Explicit desk reviews. Keep the image bytes and metadata out of durable reports,
// API-key reads and day replay. Only the agent owner's office session reads either.
import {randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {transcriptText} from './office-mask.mjs';

export const REVIEW_STATUSES=['captured','passed','failed','handoff'];
const MAX_BYTES=512*1024,MAX_EDGE=4096;
export const REVIEW_URL_MAX='data:image/jpeg;base64,'.length+Math.ceil(MAX_BYTES/3)*4;
const PER_DESK=5,PER_OWNER=20,TOTAL=128; // at most 64 MiB of image bytes per process
const invalid=message=>{throw Object.assign(Error(message),{status:400,code:'invalid_input'})};
const fits=(w,h)=>w>0&&h>0&&w<=MAX_EDGE&&h<=MAX_EDGE;

// Bound the decoded dimensions before handing a still image to a browser. Never
// load a URL or inflate pixel data on the server.
function png(b){
  if(b.length<45||b.toString('hex',0,16)!=='89504e470d0a1a0a0000000d49484452'||!fits(b.readUInt32BE(16),b.readUInt32BE(20)))return false;
  let data=false;
  for(let i=8;i+12<=b.length;){
    const n=b.readUInt32BE(i),end=i+8+n,type=b.toString('latin1',i+4,i+8);
    if(end+4>b.length||crc32(b.subarray(i+4,end))!==b.readUInt32BE(end))return false;
    if(type==='acTL'||type==='fcTL'||type==='fdAT'||(type==='IHDR'&&i!==8))return false;
    if(type==='IDAT'&&n)data=true;
    if(type==='IEND')return data&&!n&&end+4===b.length;
    i=end+4;
  }
  return false;
}
function jpeg(b){
  if(b.length<20||b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9)return false;
  let frame=false;
  for(let i=2;i+4<=b.length;){
    if(b[i++]!==0xff)return false;
    while(b[i]===0xff)i++;
    if(i+3>b.length)return false;
    const marker=b[i++],n=b.readUInt16BE(i);
    if(n<2||i+n>b.length-2)return false;
    if(marker===0xda)return frame&&n>=8&&i+n<b.length-2; // start of scan
    if(marker===0xc0||marker===0xc1||marker===0xc2){
      if(frame||n<11||!fits(b.readUInt16BE(i+5),b.readUInt16BE(i+3)))return false;
      frame=true;
    }
    i+=n;
  }
  return false;
}
function imageFile(url){
  const prefix=typeof url==='string'&&url.length<=REVIEW_URL_MAX&&/^data:image\/(png|jpeg);base64,/.exec(url);
  if(!prefix)invalid('Use a base64 PNG or JPEG data URL, up to 512 KiB');
  const encoded=url.slice(prefix[0].length),bytes=Buffer.from(encoded,'base64');
  if(bytes.length>MAX_BYTES||bytes.toString('base64')!==encoded||!(prefix[1]==='png'?png:jpeg)(bytes))
    invalid('Use a still PNG or JPEG up to 512 KiB and 4096 pixels per side');
  return {type:'image/'+prefix[1],bytes};
}

export function createDeskReviews({now,changed}){
  let posts=[]; // insertion order, newest first even within one millisecond
  return {
    publish(email,{source,agentId,title,status,image}){
      const text=transcriptText(title,200).replace(/\s+/g,' ');
      if(!text||!REVIEW_STATUSES.includes(status))invalid('Give the review a title and status');
      const file=image===undefined?null:imageFile(image);
      const meta={id:randomUUID(),title:text,status,at:new Date(now()).toISOString(),image:!!file};
      posts.unshift({email,source,agentId,meta,file});
      const affected=new Set([email]);
      let owned=0,desk=0;
      posts=posts.filter(p=>{
        if(p.email!==email)return true;
        if(p.source===source&&p.agentId===agentId&&++desk>PER_DESK)return false;
        return ++owned<=PER_OWNER;
      });
      if(posts.length>TOTAL)affected.add(posts.pop().email);
      for(const owner of affected)changed(owner);
      return meta;
    },
    retain(email,source,agents){
      if(!posts.length)return;
      const ids=new Set(agents.map(a=>a.id));
      posts=posts.filter(p=>p.email!==email||p.source!==source||ids.has(p.agentId));
    },
    list(email,source,agentId){
      return posts.filter(p=>p.email===email&&p.source===source&&p.agentId===agentId).map(p=>p.meta);
    },
    image(email,id,find){
      const post=posts.find(p=>p.email===email&&p.meta.id===id);
      return post?.file&&find(email,post.source,post.agentId)?post.file:null;
    },
  };
}
