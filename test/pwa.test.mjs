// Flow installs as an app (public/manifest.webmanifest). launch_handler focus-existing makes a Flow link opened from
// elsewhere bring the open Flow window forward, and app.js's launchQueue consumer moves it to the link's place.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const read=p=>readFileSync(join(ROOT,p),'utf8');

function decodeRgbaPng(buf){
  const w=buf.readUInt32BE(16),h=buf.readUInt32BE(20),colorType=buf[25];
  assert.equal(colorType,6,'RGBA PNG');
  const idats=[];
  for(let off=8;off<buf.length;){
    const len=buf.readUInt32BE(off),type=buf.toString('ascii',off+4,off+8);
    if(type==='IDAT')idats.push(buf.subarray(off+8,off+8+len));
    off+=12+len;
  }
  const raw=inflateSync(Buffer.concat(idats)),stride=w*4,out=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++){
    const f=raw[y*(stride+1)],row=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)),dst=y*stride;
    for(let x=0;x<stride;x++){
      const a=x>=4?out[dst+x-4]:0,b=y>0?out[dst-stride+x]:0,c=x>=4&&y>0?out[dst-stride+x-4]:0;
      let v=row[x];
      if(f===1)v=(v+a)&255;
      else if(f===2)v=(v+b)&255;
      else if(f===3)v=(v+((a+b)>>1))&255;
      else if(f===4){
        const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
        v=(v+(pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255;
      }
      out[dst+x]=v;
    }
  }
  return {w,h,alpha:(x,y)=>out[(y*w+x)*4+3]};
}

test('the manifest is installable and focuses an open Flow window',()=>{
  const m=JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.display,'standalone');
  assert.equal(m.start_url,'/');
  assert.deepEqual(m.launch_handler.client_mode,['focus-existing','auto']);
  for(const size of ['192x192','512x512'])assert.ok(m.icons.some(i=>i.sizes===size&&i.type==='image/png'),`a ${size} PNG icon`);
  for(const i of m.icons)assert.ok(existsSync(join(ROOT,'public',i.src)),`${i.src} exists`);
});

test('desktop and web-app PNG icons are the diamond on a transparent background (no white border)',()=>{
  for(const [rel,size] of [['public/icon-192.png',192],['public/icon-512.png',512],['apps/desktop/icon.png',512]]){
    const img=decodeRgbaPng(readFileSync(join(ROOT,rel)));
    assert.equal(img.w,size,`${rel} width`);
    assert.equal(img.h,size,`${rel} height`);
    const q=Math.round(size*0.15),r=size-1-q;
    for(const [x,y] of [[0,0],[size-1,0],[0,size-1],[size-1,size-1],[q,q],[r,q],[q,r],[r,r]]){
      assert.equal(img.alpha(x,y),0,`${rel} (${x},${y}) outside the diamond must be transparent`);
    }
    assert.equal(img.alpha(size>>1,size>>1),255,`${rel} center must be opaque`);
  }
});

test('index.html links the manifest and the server serves it with its type',()=>{
  assert.match(read('public/index.html'),/<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(read('server.mjs'),/'\.webmanifest':'application\/manifest\+json'/);
});

test('app.js handles a focused launch',()=>{
  assert.match(read('public/app.js'),/launchQueue\?\.setConsumer/);
});
