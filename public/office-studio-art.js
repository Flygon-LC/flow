// Small pixel sprites drawn at native resolution. No scaling or antialiasing
// until the finished frame is presented. Each piece has its own contact point.
import {TILE,LIFT} from './office-studio-plan.js';
import {RESULTS} from './office-review-core.js';
const ink='#203931',dark='#335244',mid='#51755b',light='#83ad73',cream='#fff6d5',sun='#ffda86';
const wood=['#edbc82','#c38654','#965f43'],oak=['#ffda9f','#dba36a','#ad734d'];
const green=['#7ba678','#547a5d','#385b47'],metal=['#6b8771','#405e53','#274139'];
const round=Math.round;
export function tint(c,n){
  const x=parseInt(c.slice(1),16);
  return '#'+[16,8,0].map(s=>Math.max(0,Math.min(255,((x>>s)&255)+n)).toString(16).padStart(2,'0')).join('');
}
export function surface(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d');g.imageSmoothingEnabled=false;return g;
}
export function pen(g){
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(round(x),round(y),round(w),round(h))};
  function line(x,y,x2,y2,c,w=1){
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(x2-x),Math.abs(y2-y))));
    for(let i=0;i<=n;i++)rect(x+(x2-x)*i/n,y+(y2-y)*i/n,w,w,c);
  }
  function oval(x,y,rx,ry,c){
    for(let j=-ry;j<=ry;j++){const d=round(rx*Math.sqrt(1-(j/ry)**2));rect(x-d,y+j,2*d+1,1,c)}
  }
  function poly(pts,c,edge){
    const ys=pts.map(p=>p[1]);
    for(let y=Math.min(...ys);y<=Math.max(...ys);y++){
      let lo=Infinity,hi=-Infinity;
      for(let i=0;i<pts.length;i++){
        const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];
        if(y<Math.min(y1,y2)||y>Math.max(y1,y2)||y1===y2)continue;
        const a=round(x1+(x2-x1)*(y-y1)/(y2-y1));lo=Math.min(a,lo);hi=Math.max(a,hi);
      }
      if(lo<=hi)rect(lo,y,hi-lo+1,1,c);
    }
    if(edge)pts.forEach((p,i)=>line(...p,...pts[(i+1)%pts.length],edge));
  }
  const p=(x,z,y=0)=>[round((x-z)*TILE),round((x+z)*TILE/2-y*LIFT)];
  function top(x,z,w,d,y,c,edge){
    const a=w/2,b=d/2;
    poly([p(x-a,z-b,y),p(x+a,z-b,y),p(x+a,z+b,y),p(x-a,z+b,y)],c,edge);
  }
  function block(x,z,w,d,y,h,colors=wood,stroke=ink){
    const a=x-w/2,b=x+w/2,f=z+d/2,k=z-d/2,t=y+h;
    poly([p(a,f,y),p(b,f,y),p(b,f,t),p(a,f,t)],colors[1],stroke);
    poly([p(b,k,y),p(b,f,y),p(b,f,t),p(b,k,t)],colors[2],stroke);
    top(x,z,w,d,t,colors[0],stroke);
  }
  // Raster a wall illustration column by column, retaining square pixels
  // and exactly the same shear for its interactive surface.
  function mount(face,x,z,y,axis=1){
    const [u,v]=p(x,z,y),w=face.width;
    for(let i=0;i<w;i++)g.drawImage(face,i,0,1,face.height,u+i-(w>>1),v+Math.floor((i-(w>>1))*axis/2)-face.height,1,face.height);
  }
  return {g,rect,line,oval,poly,p,top,block,mount};
}

export function rug(b,x,z,w,d,blue=false){
  const {top,p,line}=b;
  const [a,c,h]=blue?['#38625a','#72a391','#d2ddab']:['#8f4538','#c66a4d','#ffcc87'];
  for(let i=0;i<4;i++)top(x,z,w-i*.21,d-i*.21,.03,[a,h,a,c][i]);
  for(let i=-w*.5+.35;i<w*.5-.32;i+=.12)line(...p(x+i,z-d/2+.34),...p(x+i,z+d/2-.34),'#54212419');
  for(const s of [-1,1])for(let i=-d*.5+.4;i<d*.5-.3;i+=.29)top(x+s*(w*.5-.29),z+i,.12,.12,.04,h);
  const diamond=(cx,cz,r,col)=>b.poly([[0,-r],[r,0],[0,r],[-r,0]].map(([dx,dz])=>p(cx+dx,cz+dz,.05)),col);
  const r=Math.min(w,d)*.36;
  for(let i=0;i<5;i++)top(x,z,r*(1.58-i*.28),r*(1.58-i*.28),.05,[a,h,a,c,h][i]);
  for(const s of [-1,1]){
    for(let i=-w/2+.1;i<w/2;i+=.18)line(...p(x+i,z+s*d/2),...p(x+i,z+s*(d/2+.13)),h);
    for(const q of [-1,1])diamond(x+s*(w/2-.65),z+q*(d/2-.65),.24,h);
  }
}

function foliage(b,u,v,cactus=false,small=false){
  const {rect,oval,line,poly}=b;
  const r=small?5:11;
  oval(u,v-1,r+2,Math.ceil(r*.45),'#19352550');
  for(let i=0;i<r+2;i++){
    const w=round(r*.7+i*.27);
    rect(u-w,v-i,w*2+1,1,ink);rect(u-w+1,v-i,w*2-1,1,'#aa583e');
    rect(u-w+1,v-i,w,1,'#d6774f');rect(u-w+2,v-i,2,1,'#f4a26c');
  }
  v-=r+2;
  oval(u,v,r+2,round(r*.5),ink);oval(u,v,r+1,round(r*.5)-1,'#ee9966');
  oval(u,v,r-1,round(r*.32),'#6a4835');
  if(cactus){
    const branch=(x,y,w,h)=>{
      oval(x,y,w,w,ink);rect(x-w,y,w*2+1,h,ink);
      oval(x,y,w-1,w-1,light);rect(x-w+1,y,w*2-1,h-1,'#5d9755');
      rect(x-w+2,y,2,h-2,'#bdda73');rect(x+w-2,y,2,h-1,'#376543');
      for(let i=3;i<h;i+=6)rect(x,y+i,1,2,'#d0e989');
    };
    line(u-13,v-12,u+13,v-20,ink,6);line(u-13,v-11,u+13,v-19,mid,4);
    branch(u-11,v-24,4,16);branch(u+14,v-34,4,20);branch(u,v-44,6,46);
    oval(u-1,v-50,3,2,'#ff916b');rect(u,v-53,2,3,sun);
    return;
  }
  for(let i=0;i<9;i++){
    const dx=[-.7,.48,-.15,-1,1,-.68,.82,.3,-.38][i]*r*1.9;
    const dy=[-1.34,-1.69,-1.88,-.9,-1,-.42,-.45,-1,-.82][i]*r*1.6;
    const n=r*.41;
    poly([[u,v+1],[u+dx*.55-n,v+dy*.57],[u+dx,v+dy],[u+dx*.58+n,v+dy*.68]].map(a=>a.map(round)),['#397148','#75a449','#789e57','#538c4c','#93bd5e'][i%5],ink);
    line(u,v-1,u+dx*.85,v+dy*.83,i%2?'#c5d771':'#9ec85d');
  }
}
function mug(b,x,z,y){
  const [u,v]=b.p(x,z,y);
  b.oval(u,v,5,2,'#64483270');b.rect(u+3,v-6,4,4,ink);
  b.rect(u-4,v-7,9,8,ink);b.rect(u-3,v-6,7,6,'#bb5843');b.rect(u-3,v-6,4,6,'#ee8961');
  b.oval(u,v-7,4,2,cream);b.oval(u,v-7,3,1,'#593d31');
}

function table(b,w,d,h){
  const {block,top}=b;
  for(const x of [-1,1])for(const z of [-1,1])block(x*(w/2-.16),z*(d/2-.16),.14,.14,0,h-.12,metal);
  block(0,0,w,d,h-.16,.16,oak);
  for(let i=0;i<12;i++)top(w*((i*13%17)/20-.4),d*((i*7%13)/15-.4),.19+i%4*.08,.012,h+.01,i%3?'#e5b47d':'#ffe9b6');
}
function faceArt(w,h,type,variant,counts=[]){
  const g=surface(w,h),{rect,line,oval}=pen(g);
  rect(0,0,w,h,ink);rect(1,1,w-2,h-2,'#91b794');rect(3,3,w-6,h-6,'#193b32');
  rect(5,5,w-10,h-10,type==='window'?'#f8cc8b':'#214638');
  if(type==='window'){
    const bg=['#7594a9','#8fbac2','#afd3c8','#ffdf97','#ffbc78'];
    bg.forEach((c,i)=>rect(5,5+i*9,w-10,9,c));
    oval(w*.69,33,10,10,'#fff6bd');
    for(let i=0;i<w-10;i++){
      const y=round(39+Math.sin(i*.11)*6+Math.sin(i*.31)*2);
      rect(5+i,y,1,h-5-y,'#b67957');
      rect(5+i,y+7,1,h-12-y,'#865744');
      const j=round(h-20+Math.sin(i*.09)*4+Math.sin(i*.17)*3);rect(5+i,j,1,h-j-5,'#4c7555');
      if(i%7===0)rect(5+i,j-(i%13),2,i%13+1,dark);
    }
    for(const x of [w/3,w*2/3])rect(x,3,3,h-6,ink);
    rect(3,h*.35,w-6,3,ink);line(10,27,24,9,'#ffffff70',2);line(17,26,30,9,'#ffffff80');
  }else if(type==='map'){
    const nodes=[[.5,.48],[.18,.25],[.16,.72],[.82,.24],[.82,.7],[.51,.83]];
    for(const [x,y] of nodes)line(w*.5,h*.48,x*w,y*h,'#a2cb84',2);
    nodes.forEach(([x,y],i)=>{
      const l=x*w-11,t=y*h-6;rect(l,t,22,12,'#c4ed98');rect(l+1,t+1,20,10,i?'#588a56':'#91be69');rect(l+3,t+3,11,2,'#dfefa9');
    });
  }else if(type==='timeline'){
    for(let i=0;i<7;i++)rect(9+i*(w-14)/7,10,1,h-21,'#3c5b46');
    for(let i=0;i<5;i++){
      const x=12+(w-43)*i/5,y=13+i*12;
      rect(x,y,25,6,['#a3d777','#ecb96b','#98d88b','#d9815c','#e8e9af'][i]);rect(x,y,15,1,cream);
      if(i<4){rect(x+14,y+6,1,7,light);rect(x+14,y+12,6,1,light)}
    }
  }else if(type==='cards'){
    const cw=Math.floor((w-20)/5);
    for(let j=0;j<5;j++){
      const x=6+j*(cw+2);rect(x,9,cw,4,['#8bc897',sun,'#8ad4d1','#ed8d6b',cream][j]);
      rect(x,16,cw,53,'#325643');
      for(let i=0;i<Math.min(3,counts[j]||0);i++){
        const y=17+i*18;rect(x,y,cw,15,[cream,'#bfdf9d','#f7b78b'][(i+j)%3]);
        rect(x+3,y+3,cw-7,2,dark);rect(x+3,y+7,cw-12,1,mid);rect(x+3,y+11,5,2,'#b27747');
      }
    }
  }else{
    rect(2,2,w-4,h-4,variant===1?'#d7e8bf':'#203c34');
    for(let i=0;i<5;i++){
      const c=variant===1?mid:[sun,'#a1e799','#e8b180','#b2ddd1','#79bd84'][i];
      rect(4+(i%3)*2,4+i*3,5+(i*7+variant*3)%10,1,c);
    }
    rect(w-5,h-6,2,3,variant===1?dark:cream);
  }
  return g.canvas;
}
// The cabinet and live screen must have the same shear, including on east-facing desks.
function mountMonitor(b,{w,d,h},face){
  if(d>w)b.mount(face,-.08,0,h+.3,-1);
  else b.mount(face,w>2.6?-.33:0,-.145,h+.29);
}

// One scratch face for every desk. The light along the bottom is current status.
// Only explicit reviews get a result badge, independent of the activity animation.
export function createMonitor(){
  const {g,line,rect,oval}=pen(surface(27,20)),states=new WeakMap();
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const lights={running:'#a8ed87',waiting:'#ffbd58',idle:'#81968f'};
  function paint(status,result,preview,opacity){
    rect(0,0,27,20,ink);rect(1,1,25,18,'#507065');rect(2,2,23,15,'#172d32');
    if(status==='running'){
      rect(4,4,7,2,'#81dccc');rect(13,4,6,2,cream);
      rect(6,8,12,2,lights.running);rect(6,12,6,2,sun);rect(14,12,2,3,cream);
    }else if(status==='waiting'){
      const x=result?4:9;
      rect(2,2,23,15,'#5c3929');rect(x,5,3,9,sun);rect(x+6,5,3,9,sun);
    }else{
      const x=result?8:13;
      oval(x,9,5,5,'#9dbcb0');oval(x+2,7,4,4,'#172d32');
    }
    if(preview){
      const scale=Math.min(23/preview.width,15/preview.height);
      const w=Math.max(1,round(preview.width*scale)),h=Math.max(1,round(preview.height*scale));
      g.globalAlpha=opacity;
      rect(2,2,23,15,'#172d32');
      g.drawImage(preview,round((27-w)/2),round((19-h)/2),w,h);
      g.globalAlpha=1;
    }
    rect(3,17,8,2,lights[status]);
    if(result){
      const c=RESULTS[result].color;
      rect(14,6,12,13,ink);rect(15,7,10,11,c);
      if(result==='passed'){line(16,12,18,14,ink,2);line(18,14,22,10,ink,2)}
      if(result==='failed'){line(17,10,22,15,ink,2);line(17,15,22,10,ink,2)}
      if(result==='handoff'){rect(16,12,7,2,ink);line(20,9,23,12,ink,2);line(23,12,20,15,ink,2)}
      if(result==='captured'){rect(16,10,8,6,ink);rect(18,9,4,2,ink);rect(19,12,2,2,c)}
    }
  }
  return (b,o,time)=>{
    const {station,session:{status},result,preview,opacity}=o;
    let state=states.get(station);
    if(!state||state.status!==status||state.result!==result){
      // A removed or hidden review must not survive into a replay or another session.
      const prior=state&&(!state.result||result)?{status:state.status,result:state.result}:null;
      state={status,result,at:time,prior};
      states.set(station,state);
    }
    const fading=state.prior&&time>0&&time>=state.at&&time-state.at<.18&&!reduced?.matches;
    if(fading){
      paint(state.prior.status,state.prior.result);
      mountMonitor(b,o,g.canvas);
      b.g.save();b.g.globalAlpha*=(time-state.at)/.18;
    }
    paint(status,result,preview,opacity);mountMonitor(b,o,g.canvas);
    if(fading)b.g.restore();
  };
}

export function furnish(b,{t,w,d,h,variant=0,color}){
  const {block,top,p,line,mount,rect,oval}=b;
  if(t==='plant'||t==='saguaro'){foliage(b,0,0,t==='saguaro');return}
  if(t==='water'){
    block(0,0,.8,.85,0,1.1,['#e2e9cf','#fff8da','#9eb89e']);
    rect(-10,-20,9,10,dark);rect(-8,-19,2,4,'#9edeee');rect(-4,-18,2,4,'#ef9871');
    oval(0,-28,10,4,ink);rect(-10,-43,21,15,ink);rect(-9,-42,19,15,'#64a6b4');rect(-8,-42,12,14,'#8ecdd0');
    oval(0,-43,10,4,ink);oval(0,-43,9,3,'#b1e6dd');rect(-7,-42,2,12,'#e5fff0');return;
  }
  if(t==='books'){
    block(0,0,w,d,0,h,wood);
    for(let i=0;i<4;i++){
      const z=-d/2+.65+i*(d/4),g=surface(21,17),a=pen(g);
      a.rect(0,0,21,17,'#4b3b2e');
      for(let k=0;k<5;k++){const n=10+(i*7+k*3)%6;a.rect(1+k*4,17-n,3,n,['#bb5d42','#b6b765','#638469','#cc9754',cream][(i+k)%5]);a.rect(1+k*4,19-n,3,1,cream)}
      mount(g.canvas,.52,z,.17,-1);
    }
    foliage(b,...p(0,-1.8,h),false,true);block(0,.3,.35,.71,h,.2,green);return;
  }
  if(t==='sofa'){
    const c=color||'#659675',fabric=[tint(c,23),c,tint(c,-32)];
    block(0,0,w,d,0,.35,metal);
    const side=d>w,len=side?d:w,n=Math.max(2,round(len/1.45));
    for(let i=0;i<n;i++){
      const a=(i-(n-1)/2)*(len-.26)/n,l=(len-.26)/n;
      block(side?-.1:a,side?a:-.1,side?w-.22:l,side?l:d-.22,.34,.28,fabric);
      block(side?w/2-.2:a,side?a:d/2-.2,side?.4:l,side?l:.4,.36,.68,fabric);
    }
    for(const s of [-1,1])block(side?0:s*(len/2-.11),side?s*(len/2-.11):0,side?w:.22,side?.22:d,.2,.6,fabric);
    block(side?-.18:-.7,side?-.79:-.17,.45,.4,.62,.21,['#ffdda4','#df8965','#bc6652']);return;
  }
  if(t==='rail'){
    block(0,0,w,d,0,.31,metal);block(0,0,w,d,.31,.1,wood);
    for(const s of [-1,1])block(s*(w>.3?w/2-.07:0),s*(d>.3?d/2-.07:0),.14,.14,.4,.55,green);
    block(0,0,w,d,.94,.11,green);return;
  }
  if(t==='stool'){
    const leather=variant?green:['#eebd78','#bb6849','#793e38'];
    for(const s of [-1,1]){
      line(0,-4,s*10,-1,ink,2);line(0,-4,s*7,-7,mid,2);
      for(const [x,y] of [[s*10,-1],[s*7,-7]])rect(x-1,y,4,3,ink);
    }
    rect(-2,-15,5,13,ink);rect(-1,-13,2,9,mid);
    block(0,0,.68,.65,.46,.16,leather);
    block(0,.3,.13,.14,.62,.52,metal);
    block(0,.33,.72,.13,.81,.58,leather);
    line(...p(-.26,.41,1.23),...p(.24,.41,1.23),'#ffe9ae62',2);return;
  }
  if(t==='espresso'){
    block(0,0,w,d,0,h,wood);block(0,0,w+.08,d+.08,h,.09,oak);
    const x=w>d?-.28:0,z=w>d?0:-.28;
    block(x,z,.53,.48,h+.09,.58,metal);
    const [u,v]=p(x,z,h+.16);
    rect(u-5,v-6,10,8,ink);rect(u-3,v-4,5,5,cream);rect(u+2,v-9,2,2,sun);
    mug(b,-x,-z,h+.1);return;
  }
  if(t==='counter'){
    block(0,0,w,d,0,h,wood);block(0,0,w+.1,d+.12,h,.07,oak);
    for(let j=0;j<4;j++){
      const x=(j-1.5)*1.05;
      block(x,.52,1,.05,.08,h-.15,wood);
      line(...p(x-.14,.57,h-.24),...p(x+.14,.57,h-.24),dark,2);
    }
    block(-1.2,0,.82,.74,h+.06,.69,metal);
    block(-1.2,0,h*.85,.8,h+.75,.07,green);
    for(let j=0;j<3;j++)block(.53+j*.23,0,.19,.22,h+.08,.24+j*.04,j===1?green:oak);
    const [u,v]=p(-1.2,.38,h+.25);rect(u-4,v-9,9,9,ink);rect(u-2,v-6,3,4,cream);rect(u+1,v-12,3,2,sun);
    mug(b,0,.15,h+.07);foliage(b,...p(1.67,0,h+.07),false,true);return;
  }
  table(b,w,d,h);
  if(t==='coffee'||t==='meeting'){
    block(-.25,0,.6,.42,h,.08,green);top(-.25,0,.5,.35,h+.1,cream);
    mug(b,.53,0,h);
    if(t==='meeting'){
      block(-1,0,.85,.12,h,.54,metal);top(-1,.25,.75,.3,h+.01,dark);
      mount(faceArt(16,11,'code',1),-1,.09,h+.05);
      top(1.1,-.04,.48,.7,h+.02,cream);top(1.1,-.12,.36,.04,h+.05,mid);
      top(1.29,.12,.05,.4,h+.05,'#c76f43');
    }
    return;
  }
  if(d>w){
    block(-.16,0,.1,.4,h,.45,metal);
    block(-.16,0,.1,1.38,h+.24,.9,metal);
    mountMonitor(b,{w,d,h},faceArt(27,20,'code',variant));
    block(.2,0,.32,.76,h,.06,green);
    for(let i=0;i<6;i++)top(.21,-.28+i*.11,.15,.07,h+.07,cream);
    return;
  }
  const wide=w>2.6,offset=wide?-.33:0;
  if(wide){
    block(w/2-.42,0,.68,d-.18,0,h-.16,wood);
    for(let j=0;j<2;j++){block(w/2-.42,d/2-.06,.58,.07,.08+j*.33,.26,oak);top(w/2-.42,d/2,.24,.06,.22+j*.33,ink)}
  }
  block(offset,-.2,.52,.3,h,.06,metal);block(offset,-.22,.1,.1,h,.35,metal);
  block(offset,-.22,1.41,.12,h+.25,.92,metal);
  mountMonitor(b,{w,d,h},faceArt(27,20,'code',variant));
  block(offset,.31,.8,.32,h,.05,green);
  for(let i=0;i<6;i++)top(offset-.3+i*.116,.31,.07,.17,h+.07,cream);
  if(wide){
    mug(b,.67,.15,h);
    if(variant===1||variant===3){
      for(let i=0;i<3;i++)block(-1.26,0,.58,.67,h+.09*i,.08,i===1?oak:green);
      if(variant===3)foliage(b,...p(-1.26,0,h+.26),false,true);
    }else foliage(b,...p(-1.26,0,h),false,true);
    if(variant===2){
      block(1.22,0,.51,.58,h,.48,metal);const [u,v]=p(1.22,.31,h+.31);
      oval(u,v,4,4,ink);oval(u,v,2,2,mid);rect(u+3,v+4,1,1,sun);
    }else{
      top(1.18,0,.56,.75,h+.02,cream);
      for(let j=0;j<3;j++)top(1.18,-.18+.13*j,.37,.046,h+.04,mid);
      top(1.39,.19,.06,.38,h+.06,'#c0684a');
    }
  }
}

export function wall(b,west,length,art,counts){
  const {block,mount,line,p,rect}=b;
  const place=(a,y,h,w,d,pal)=>block(west?0:a,west?a:0,west?d:w,west?w:d,y,h,pal);
  const panel=(face,a,h)=>mount(face,west?.23:a,west?a:.23,h,west?-1:1);
  const wallColor=west?['#fff8d9','#b6bf89','#efeaca']:['#9cb67f','#90b982','#618564'];
  place(0,0,5.7,length,.33,wallColor);
  place(0,0,.34,length,.5,green);place(0,5.3,.34,length,.58,green);
  place(0,5.66,.12,length,.65,metal);
  const at=(a,y)=>p(west?.25:a,west?a:.25,y);
  for(const sign of [-1,1]){
    const x=(length/2-.09)*sign;
    place(x,.3,5.22,.2,.51,green);
    line(...at(x,4.5),...at(x-sign*.9,5.3),ink,4);line(...at(x,4.5),...at(x-sign*.9,5.3),mid,2);
  }
  if(art!=='window'){
    for(const s of [-1,1]){
      for(let i=0;i<17;i++){
        const a=s*(1.96+i*.065),sag=4.6+.82*((i-8)/8)**2;
        line(...at(a,sag),...at(a+s*.065,4.6+.82*((i-7)/8)**2),dark,2);
      }
    }
  }
  const w=round(Math.min(6.3,length-1)*TILE);
  panel(faceArt(w,78,art,0,counts),0,.97);
  for(const s of [-1,1])line(...at(s*1.34,5.32),...at(s*1.34,4.85),ink,2);
  place(0,4.72,.18,3.3,.83,metal);
  line(...at(-1.46,4.65),...at(1.46,4.65),'#fffac8',3);
  for(let i=0;i<3;i++)line(...at(-1.53-i*.12,4.52-i*.09),...at(1.53+i*.12,4.52-i*.09),'#fffec941',2);
  for(let i=0;i<5;i++)rect(...at(-length/2+.6+i*.3,.62),2,2,'#ffffff5e');
}

// Personal room items use the saved catalogue footprint. The sign is drawn
// directly on canvas so even a custom message is just a line of pixels.
export function decoration(b,{w,d,h,color,text,prop}){
  const {g,block,top,rect,line,oval}=b;
  const kind=prop.kind;
  if(kind==='lamp'){
    oval(0,-2,7,3,ink);rect(-1,-26,3,24,dark);
    for(let j=0;j<11;j++){
      const x=6+Math.floor(j/3);
      rect(-x,j-36,x*2+1,1,ink);
      rect(-x+1,j-36,x*2-1,1,j<9?'#f1b967':cream);
    }
    oval(0,-24,5,2,'#fff7b3');return;
  }
  if(kind==='trophy'||kind==='trinket'){
    block(0,0,w,d,0,.16,metal);
    if(kind==='trophy'){
      rect(-1,-12,3,9,sun);oval(0,-12,5,5,ink);oval(0,-13,4,4,'#eca532');
      rect(-5,-17,11,2,sun);rect(-2,-15,2,4,cream);
    }else oval(0,-6,3,3,'#d97857');
    return;
  }
  if(kind==='aquarium'){
    block(0,0,w,d,0,h,['#bce8cf','#52989f','#3a737a']);
    block(0,0,w+.05,d+.05,h,.11,metal);
    oval(-2,-7,4,2,sun);rect(-7,-8,2,4,'#ef8258');rect(0,-8,1,1,ink);
    line(5,-3,5,-9,'#92dc75',2);rect(-9,-15,2,6,'#eaffee');return;
  }
  if(kind==='arcade'){
    block(0,0,w,d,0,h,['#556371','#303744','#232634']);
    block(0,0,w+.08,d+.08,h-.22,.2,['#ed9068','#c56a46','#823d33']);
    rect(-12,-29,13,12,ink);rect(-11,-28,11,10,'#4078a0');
    rect(-9,-26,4,3,sun);rect(-6,-22,4,1,cream);
    block(0,.38,.66,.26,.68,.18,metal);rect(-12,-16,3,4,'#f53651');return;
  }
  if(kind==='whiteboard'||kind==='poster'||kind==='neon'){
    const neon=kind==='neon',width=neon?Math.min(78,Math.max(25,(text?.length||0)*5)):kind==='poster'?19:25;
    const face=surface(width,neon?14:20),a=pen(face);
    a.rect(0,0,width,20,ink);
    if(neon){
      face.font='bold 9px monospace';face.fillStyle=color||sun;face.textAlign='center';
      face.fillText(text||'Flow',width/2,10,width-4);
    }else{
      a.rect(1,1,width-2,18,kind==='poster'?color||mid:cream);
      if(kind==='poster')a.poly([[9,3],[16,10],[9,17],[2,10]],cream);
      else for(let i=0;i<3;i++)a.rect(3,4+4*i,12-i*2,2,[dark,'#da7854',mid][i]);
    }
    b.mount(face.canvas,0,0,1.05,d>w?-1:1);return;
  }
  if(kind==='bookshelf'){
    block(0,0,w,d,0,h,wood);
    const face=surface(17,37),a=pen(face);
    a.rect(0,0,17,37,'#4f352d');
    for(let i=0;i<3;i++){
      for(let j=0;j<5;j++)a.rect(1+j*3,2+i*12+j%3,2,9-j%3,[sun,light,'#cc604c',cream,'#8cadad'][(i+j)%5]);
      a.rect(0,11+i*12,17,1,oak[0]);
    }
    b.mount(face.canvas,d>w?w/2:0,d>w?0:d/2,.07,d>w?-1:1);return;
  }
  if(kind==='coffee-table'){
    table(b,w,d,h);top(0,0,.25,.25,h+.06,cream);return;
  }
  if(kind==='beanbag'){
    oval(0,-6,12,8,ink);oval(0,-7,11,7,'#645686');oval(1,-10,8,5,'#a28bcc');
    oval(-2,-8,7,3,'#8971aa');
  }
}
