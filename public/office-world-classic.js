// The studio is a Canvas2D game. Shared office simulation supplies live poses,
// assignments, collisions and routes. Only the optional stereo output needs GL.
import * as THREE from './vendor/three/three.module.min.js';
import {toWorld} from './office-layout.js';
import {studioPlan,studioBoard,project,unproject,TILE,studioOrder} from './office-studio-plan.js';
import {surface,pen,wall,furnish,rug,decoration,createMonitor} from './office-studio-art.js';
import {kindOf} from './office-activity.js';
import {reviewsOf} from './office-review-core.js';
import {mascot,person,activity} from './office-studio-sprites.js';
import {mascotKind,VENDOR_COLOR} from './office-mascots.js';
import {defaultLook} from './office-look-core.js';
import {CATALOGUE} from './office-decor-core.js';

const ink='#1c362c',cream='#fff5d0',gold='#ffbf5b',glow='#d5ff94';
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const round=Math.round;

function tiles(){
  const g=surface(80,40),b=pen(g);
  b.rect(0,0,80,40,'#cadca8');
  for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++){
    const [u,v]=b.p(x,z);if(u<-20||u>100||v<-10||v>50)continue;
    const c=(x+z)%2?'#d2e2b5':'#eef1d4';
    b.top(x,z,1,1,0,c);
    b.line(u-19,v,u-1,v-9,'#ffffff47');b.line(u,v+10,u+19,v,'#63846129');
    b.rect(u-4,v-3,2,1,'#7896631c');b.rect(u+3,v,4,1,'#fff9d838');
  }
  return g.canvas;
}
function sky(){
  const g=surface(384,288),b=pen(g);
  b.rect(0,0,384,288,'#122f2a');
  let n=1471;const rand=()=>((n=Math.imul(n,16807)>>>0)/4294967296);
  for(let i=0;i<400;i++){
    const x=round(rand()*384),y=round(rand()*288),s=i%13===0?2:1;
    b.rect(x,y,s,s,['#25493a','#193d33','#345544','#1c4237'][i%4]);
    if(i%71===0){b.rect(x-2,y,5,1,'#78a76a');b.rect(x,y-2,1,5,'#78a76a');b.rect(x,y,1,1,glow)}
  }
  return g.canvas;
}

function setPieces(plan){
  const pieces=[...plan.props];
  const add=(t,x,z,w,d,extra={})=>pieces.push({t,x,z,w,d,...extra});
  for(const west of [false,true]){
    for(let a=-8;a<(west?plan.bounds.maxZ:plan.bounds.maxX);a+=8){
      const art=west?(a===-8?'map':'window'):a===-8?'timeline':a===0?'cards':'window';
      add('wall',west?-12:a,west?a:-12,west?.3:8,west?8:.3,{west,art});
    }
  }
  add('crest',-10.4,-10.4,1,1);
  const m=plan.meeting;
  add('meeting',m.x,m.z-.4,3.2,1.3,{h:.76});
  function rails(x,z,w,d){
    // Short pieces let an avatar pass behind one end without a centre-sort pop.
    const n=Math.ceil(Math.max(w,d)/2);
    for(let i=0;i<n;i++)add('rail',x+(w>.3?w*((i+.5)/n-.5):0),z+(d>.3?d*((i+.5)/n-.5):0),w>.3?w/n:w,d>.3?d/n:d);
  }
  for(const s of [-1,1]){
    rails(m.x+4.5*s,m.z,.12,7);
    rails(m.x+2.85*s,m.z-3.5,3.3,.12);
  }
  rails(m.x,m.z+3.5,9,.12);
  for(const r of plan.rooms){
    const side=r.facing===Math.PI;
    const rail=(x,z,w,d)=>{
      const q=toWorld(r,x,z);rails(q.x,q.z,side?w:d,side?d:w);
    };
    for(const s of [-1,1])rail(s*3.75,4.5,4.5,.16);
    rail(-6,0,.16,9);rail(6,0,.16,9);
    const coffee=toWorld(r,-5.35,2.15);
    add('plant',coffee.x,coffee.z,.68,.68);
  }
  return pieces;
}

function shape(b,o){
  const {rect,block,line,poly}=b;
  if(o.t==='rug')return;
  if(o.t==='wall'){wall(b,o.west,8,o.art,o.counts);return}
  if(o.t==='crest'){
    for(const s of [-1,1]){
      line(25*s,-75,48*s,-64,'#77a763',5);line(25*s,-74,48*s,-63,glow,2);
      line(48*s,-63,48*s,-44,glow,2);line(48*s,-44,69*s,-34,glow,2);
    }
    rect(-29,-108,59,63,ink);rect(-27,-106,55,59,'#79a16c');rect(-25,-104,51,55,'#294b36');
    for(const [r,c] of [[23,glow],[18,'#2e563e'],[13,'#a7db78'],[8,'#faffb8']])
      poly([[0,-77-r],[r,-77],[0,-77+r],[-r,-77]],c);
    return;
  }
  if(o.t==='meter'){
    block(0,0,.8,.28,0,1.7,['#689370','#41614f',ink]);
    rect(-10,-40,21,19,ink);rect(-9,-39,19,17,'#557f63');
    for(let j=0;j<4;j++)rect(-7+j*4,-26-j*3,3,3+j*3,j===3?gold:glow);
    return;
  }
  if(o.t==='closed'){
    block(0,0,o.w,o.d,0,o.h,['#f4c07d','#af6b4c','#8a5340']);
    rect(-6,-29,13,13,ink);rect(-4,-27,9,9,'#ec815e');rect(-2,-24,6,2,cream);return;
  }
  if(o.t==='door'){
    rect(-21,-68,43,69,ink);rect(-18,-65,37,65,glow);rect(-16,-63,33,63,'#477759');
    rect(-13,-59,27,23,'#b9e1aa');rect(8,-26,4,4,gold);return;
  }
  if(o.t==='share'){
    rect(-52,-85,104,64,ink);rect(-50,-83,100,60,'#527863');
    rect(-48,-81,96,56,ink);rect(-2,-22,4,22,ink);
    return;
  }
  if(o.t==='mirror'){
    rect(-10,-49,21,49,ink);rect(-8,-47,17,44,'#98c2b8');line(-7,-19,7,-37,cream,2);line(-4,-16,6,-28,cream);return;
  }
  if(o.t==='roomBoard'){
    const g=surface(184,48),a=pen(g);
    a.rect(0,0,184,48,ink);a.rect(1,1,182,46,'#bc9767');a.rect(3,3,178,42,'#224535');
    g.fillStyle=cream;g.textAlign='left';g.font='bold 9px monospace';g.fillText(o.board?.title||o.label,8,11,160);
    const lanes=o.board?.lanes||[],w=174/lanes.length;
    lanes.forEach((lane,i)=>{
      const x=5+i*w;a.rect(x,12,w-2,2,['#df9059','#b4d782','#80b9aa'][i%3]);
      for(let j=0;j<3;j++){
        const tile=lane.tiles[j],y=15+j*10;
        a.rect(x,y,w-2,9,tile?'#f7f0ce':'#345842');
        if(!tile)continue;
        a.rect(x,y,3,9,tile.color);g.fillStyle=ink;g.font='bold 8px monospace';g.fillText('#'+tile.number+' '+tile.title.slice(0,7),x+4,y+8,w-8);
      }
    });
    for(const s of [-1,1])rect(s*70-2,-24+o.axis*35*s,5,26,ink);
    b.mount(g.canvas,0,0,.95,o.axis);return;
  }
  if(o.t==='decoration')return decoration(b,o);
  furnish(b,o);
}

// Several live sessions can share an AgentFlow console. Prefer the one waiting
// for help, then the one at work. Break ties with the newest visible review.
const priority={waiting:3,running:2,idle:1};
export function studioSession(current,next){
  if(!current)return next;
  if(current.status!==next.status)return priority[next.status]>priority[current.status]?next:current;
  return (reviewsOf(next)[0]?.at||'')>(reviewsOf(current)[0]?.at||'')?next:current;
}
// Fetch only the latest visible review, never on behalf of replay or a visitor.
export function studioReview(state,session){
  const review=!state.replay?.active&&reviewsOf(session)[0];
  if(!review)return null;
  const preview=review.image?state.reviewImage?.(session):null;
  return {result:review.status,preview,opacity:preview?state.reviewOpacity?.(session)??1:0};
}
const sessionLabel=a=>a.private?'Private project':a.title||a.vendor||'Agent';

export function createClassicWorld({scene}){
  const tile=tiles(),stars=sky(),cache=new Map(),tmp=new THREE.Vector3(),monitor=createMonitor();
  const view={du:0,dv:0,zoom:1,scale:1,w:1,h:1,left:0,top:0};
  let plan=studioPlan([]),fixed=[],drawn=[],hover=null,time=0,panX=0,panY=0,playerAt=null;
  let bloom=0,pulse=-5,bubbles=-5,previous=null;
  const stereo=new THREE.Group();scene.add(stereo);scene.fog=null;scene.background=new THREE.Color('#122f2a');
  const layers=[];
  function stamp(key,w,h,paint){
    if(cache.has(key))return cache.get(key);
    const g=surface(w,h),x=w>>1,y=h-(w>>2)-5;g.translate(x,y);
    paint(pen(g));
    const img={canvas:g.canvas,x,y,mask:null};
    if(cache.size>480)cache.delete(cache.keys().next().value);
    cache.set(key,img);return img;
  }
  function scenery(o){
    const key=[o.t,o.w,o.d,o.h,o.west,o.art,o.variant,o.color,o.text,o.axis,o.prop?.kind,o.counts,o.board?JSON.stringify(o.board):null].join('/');
    const w=o.t==='crest'?164:o.t==='roomBoard'?198:Math.max(o.t==='decoration'?92:60,Math.ceil((o.w+o.d)*TILE)+16);
    return stamp(key,w,Math.ceil(w/2)+(o.t==='wall'?158:98),b=>shape(b,o));
  }
  function mapPoint(e){
    const r=e.currentTarget?.classList?.contains('of-canvas')?e.currentTarget.getBoundingClientRect():view.canvas.getBoundingClientRect();
    const u=(e.clientX-r.left)*view.w/r.width+view.left,v=(e.clientY-r.top)*view.h/r.height+view.top;
    return {u,v,...unproject(u,v)};
  }
  function screenPoint(p){
    const {u,v}=project(p.x,p.z,p.y||0);
    return {x:(u-view.left)*2/view.w-1,y:1-(v-view.top)*2/view.h,z:0};
  }
  function hit(e){
    if(!view.canvas)return null;
    const {x,z,u,v}=mapPoint(e);
    for(let i=drawn.length-1;i>=0;i--){
      const o=drawn[i],{img}=o,{canvas}=img;
      const col=Math.floor(u-o.u+img.x),row=Math.floor(v-o.v+img.y);
      if(o.wait&&Math.abs(u-o.u)<=7&&Math.abs(v-o.v+53)<=12)
        return {...o.action,label:o.label,point:new THREE.Vector3(o.x,0,o.z)};
      if(col<0||row<0||col>=canvas.width||row>=canvas.height)continue;
      img.mask??=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      if(img.mask[(row*canvas.width+col)*4+3]<80)continue;
      const point=new THREE.Vector3(o.x,0,o.z);
      if(o.cutaway&&((u-o.cutaway.u)/18)**2+((v-o.cutaway.v+34)/25)**2<1)continue;
      if(o.prop)return {kind:'',point,prop:o.prop};
      if(o.t==='roomBoard'){
        const board=o.board;
        const column=board?.lanes?.[Math.floor((col-img.x+87)/(174/board.lanes.length))];
        const y=row-img.y-Math.floor((col-img.x)*o.axis/2)+56;
        const tile=y>=0&&y<30?column?.tiles?.[Math.floor(y/10)]:null;
        return {kind:'',point,board:{near:true,tile,column,board:o.key},label:tile?.title||o.label};
      }
      if(o.action)return {...o.action,label:o.label,point};
      return {kind:'',point};
    }
    return plan.ground(x,z)==null?null:{kind:'',point:new THREE.Vector3(x,0,z)};
  }
  function frameView(o,dt){
    const {canvas,pos,overview,motion,state}=o;
    const w=state.stage.clientWidth||1,h=state.stage.clientHeight||1;
    const span=plan.bounds.maxX+plan.bounds.maxZ+24;
    const scale=overview?Math.min(w/(span*TILE+100),h/(span*TILE/2+200)):
      clamp(Math.min(h/546,w/397),.92,2.8)/view.zoom;
    if(!view.canvas||view.overview!==overview||view.zoom!==previous){
      view.scale=scale;previous=view.zoom;
    }else view.scale+=(scale-view.scale)*Math.min(1,dt*18);
    view.canvas=state.canvas;view.overview=overview;
    view.w=round(w/view.scale);view.h=round(h/view.scale);
    const p=project(pos.x,pos.z);
    if(playerAt&&(Math.abs(playerAt.u-p.u)+Math.abs(playerAt.v-p.v)>.1)){
      panX*=Math.exp(-dt*5);panY*=Math.exp(-dt*5);
    }
    playerAt=p;
    const center=overview?project(plan.center.x,plan.center.z):p;
    const u=center.u+(overview?0:panX);
    // Look into the room on arrival, pull the player back towards mid-screen
    // when walking towards the front edge. Keep the controls clear on phones.
    const lead=w<560?.065:clamp(.217-Math.abs(p.v-4)/1000,.07,.217);
    const v=center.v+(overview?-62:panY-view.h*lead);
    const fade=motion&&view.ready&&!overview?1-Math.exp(-dt*10):1;
    view.du+=(u-view.du)*fade;view.dv+=(v-view.dv)*fade;view.ready=true;
    view.left=round(view.du-view.w/2);view.top=round(view.dv-view.h/2);
    if(canvas.width!==view.w||canvas.height!==view.h){canvas.width=view.w;canvas.height=view.h}
  }
  function floor(b,state){
    const {g,p,top,oval}=b,{left,top:y,w,h}=view;
    g.fillStyle=g.createPattern(stars,'repeat');g.fillRect(left,y,w,h);
    const cx=plan.center.x,cz=plan.center.z,W=plan.bounds.maxX+12,D=plan.bounds.maxZ+12;
    const path=new Path2D();
    path.moveTo(...p(-12,-12));path.lineTo(...p(plan.bounds.maxX,-12));path.lineTo(...p(plan.bounds.maxX,plan.bounds.maxZ));path.lineTo(...p(-12,plan.bounds.maxZ));path.closePath();
    g.save();g.translate(0,13);g.fillStyle='#0e251e';g.fill(path);g.translate(0,-5);g.fillStyle='#496f52';g.fill(path);g.restore();
    g.fillStyle=g.createPattern(tile,'repeat');g.fill(path);
    g.save();g.clip(path);
    for(let i=1;i<=5;i++){
      top(-12+i*.2,cz,.45,D,0,'#23453424');
      top(cx,-12+i*.2,W,.45,0,'#27463527');
    }
    top(-6,6.3,9,7,.01,'#a4cbbb');
    rug(b,0,.5,4.4,3.2);rug(b,6.6,7.1,6,4.3,true);rug(b,-6,6,5.7,3.9,true);
    for(const [key,r] of state.rooms){
      const {x,z}=r.center,side=r.facing===Math.PI;
      const theme=state.decor?.themeOf(key);
      top(x,z,side?12:9,side?9:12,0,theme?.floor||'#e4bf8b',theme?.wall||'#799577');
      const [u,v]=p(x,z);
      g.save();
      g.beginPath();
      for(const [i,[a,d]] of [[-1,-1],[1,-1],[1,1],[-1,1]].entries()){
        const xy=p(x+a*(side?5.9:4.4),z+d*(side?4.4:5.9));if(i)g.lineTo(...xy);else g.moveTo(...xy);
      }
      g.closePath();g.clip();
      if(!theme?.material||['wood','tile'].includes(theme.material))for(let i=-10;i<11;i++){
        b.line(u-220,v+i*13-110,u+220,v+i*13+110,'#7a5b372e');
        b.line(u-220,v+i*13-109,u+220,v+i*13+111,'#ffffff4a');
        if(theme?.material==='tile')b.line(u-220,v+i*13+110,u+220,v+i*13-110,'#ffffff4a');
      }
      g.restore();
      rug(b,x,z,3.5,2.6,true);
    }
    // Warm window light, broken by the mullions. It lives on the floor,
    // below furniture, feet and their contact shadows.
    for(const along of [0,8]){
      for(let i=0;i<3;i++){
        const z=along-2.7+2*i;
        b.poly([p(-11.9,z),p(-11.9,z+1.7),p(-5.3,z+3.6),p(-5.3,z+1.9)],'#ffeda438');
        const x=along+8-2.7+2*i;
        b.poly([p(x,-11.9),p(x+1.7,-11.9),p(x+2.9,-6.6),p(x+1.2,-6.6)],'#ffed9833');
      }
    }
    if(hover?.point&&!hover.kind&&!hover.board)top(hover.point.x,hover.point.z,1,1,.04,'#fff7b933','#fffbd0');
    const dest=state.target;
    if(dest){
      const pts=state.route?.pts||[],start=state.route?.i||2;
      let last=state.pos;
      for(let i=start;i<=pts.length;i+=2){
        const next=i<pts.length?{x:pts[i],z:pts[i+1]}:dest;
        const n=Math.ceil(Math.hypot(next.x-last.x,next.z-last.z)*2.2);
        for(let j=0;j<n;j++){
          const [u,v]=p(last.x+(next.x-last.x)*j/n,last.z+(next.z-last.z)*j/n);oval(u,v,2,1,'#497558');
        }
        last=next;
      }
      top(dest.x,dest.z,.92,.92,.04,'#fbc66090',ink);top(dest.x,dest.z,.6,.6,.05,'#fff4a5',cream);
    }
    g.restore();
  }

  function collect(s){
    const items=[],liveSeats=new Map();
    function add(o){
      const {u,v}=project(o.x,o.z,o.y||0);
      const y=v-(o.hop||0);
      if(u<view.left-140||u>view.left+view.w+140||y<view.top-120||y>view.top+view.h+215)return;
      const img=o.img||scenery(o);
      const item={...o,img,u:round(u),v:round(y),alpha:o.alpha??1,depth:o.x+o.z};
      items.push(item);return item;
    }
    function bot(p,kind,status,phase,action,label,children=0,color,task){
      const wait=status==='waiting',idle=status==='idle',clock=time+phase;
      const frame=idle?0:clock%4<.13?2:Math.floor(clock*3)%2;
      const hop=idle?0:round((wait?7:2)*Math.abs(Math.sin(clock*(wait?6:2))));
      const img=stamp('mascot'+kind+frame+color,60,76,b=>mascot(b,kind,frame,color));
      add({t:kind,x:p.x,z:p.z,y:p.y,actor:true,img,hop,action,label,wait,children,task:!wait&&!idle&&task,alpha:idle?.79:1});
    }
    function human(obj,key,action,label,data){
      const {x,z,y}=obj.position,a=obj.rotation.y,dx=Math.sin(a)-Math.cos(a),back=Math.sin(a)+Math.cos(a)<-.42;
      const look=s.looks.get(key)||defaultLook(key);
      const walk=data?.motion?.speed>.12,step=walk?Math.floor(data.phase*1.4)%4:0;
      const wave=data?.emote&&performance.now()-data.emote.at<1700;
      const id=JSON.stringify([look,dx<-.1,back,step,!!wave]);
      const img=stamp(id,48,82,b=>{if(dx<-.1)b.g.scale(-1,1);person(b,look,step,back,wave)});
      add({t:'human',x,z,y,actor:true,img,self:data?.self,speaking:s.voice?.speaking(key),action,label});
    }
    for(const obj of s.clickables){
      const u=obj.userData;
      if(u.kind!=='agent')continue;
      const a=s.live.get(u.member)?.find(x=>x.id===u.id&&x.source===u.source);
      if(!a)continue;
      const seat=a.seat?.agent;
      if(seat)liveSeats.set(seat,studioSession(liveSeats.get(seat),a));
      const p=obj.getWorldPosition(tmp);
      bot(p,u.mascot.kind,a.status,u.phase,{kind:'agent',id:u.id,obj},sessionLabel(a),u.children,VENDOR_COLOR[a.vendor],!a.private&&kindOf(a));
    }
    for(const [key,p] of s.people)human(p.obj,key,{kind:'person',obj:p.obj},p.self?'You':p.name,p);
    const roster=new Map((s.afList||[]).map(a=>[a.id,a]));
    for(const obj of s.afPeople||[]){
      const {id,member}=obj.userData;
      human(obj,member||id,{kind:'af',obj,id},roster.get(id)?.name);
    }
    for(const [id,obj] of s.studioAnchors||[]){
      const a=roster.get(id);if(!a||liveSeats.has(id))continue;
      const kind=id===s.studioChief?'chief':a.kind==='agent'?mascotKind(a.vendor,a.model||a.name):a.kind;
      bot(obj.position,kind,a.status==='retired'||a.status==='paused'?'idle':'running',obj.id%7,{kind:'af',id,obj},a.name);
    }
    const video=s.voice?.studioScreen();
    if(video)add({t:'share',x:plan.meeting.x,z:plan.meeting.z+3.4,w:4,d:.2,video,action:{kind:'share'},label:'View shared screen'});
    for(const o of fixed){
      const a=roster.get(o.id);
      if(o.t==='workstation'&&a)add({...o,station:o,session:liveSeats.get(a.id),action:{kind:'af',id:o.id},label:a.name+' · AgentFlow'});
      else if(o.art==='cards'||o.art==='timeline')add({...o,counts:o.art==='cards'?s.boards?.wallLanes():null,action:{kind:'devops'},label:'Open DevOps board'});
      else if(o.t==='crest'||o.art==='map'||o.t==='water'||o.t==='saguaro')
        add({...o,action:{kind:'prop',id:o.art||o.t},label:({map:'Trace connections',crest:'Flow',water:'Water cooler',saguaro:'Saguaro'})[o.art||o.t]});
      else add(o);
    }
    for(const sp of s.doorSpots||[])add({t:'door',x:sp.x,z:sp.z,w:1,d:.2,label:sp.portal.label,action:{kind:'portal',obj:sp.hit}});
    for(const [key,r] of s.rooms){
      const room={...r.center,facing:r.facing};
      if(s.presence&&!s.presence.doorOpen(r)){
        const side=r.facing===Math.PI;
        add({t:'closed',...r.entrance,w:side?3:.12,d:side?.12:3,h:1.6,label:r.member.name+' · Knock to enter'});
      }
      for(const d of r.desks?.userData.entries.values()||[]){
        const p=d.getWorldPosition(tmp),{agent,mascot}=d.userData;
        add({t:'workstation',x:p.x,z:p.z,w:r.facing===Math.PI?1.7:.8,d:r.facing===Math.PI?.8:1.7,h:.76,
          station:d,session:agent,action:{kind:'agent',id:agent.id,obj:mascot},label:sessionLabel(agent)});
      }
      for(const cup of r.desks?.userData.lounge||[]){
        const side=r.facing===Math.PI;
        add({t:'espresso',...toWorld(room,cup.x,cup.z),w:side?cup.w:cup.d,d:side?cup.d:cup.w,h:cup.h});
      }
      if(r.member.me)add({t:'mirror',...toWorld(room,5.58,2.6),w:.36,d:.86,action:{kind:'mirror'},label:'Edit your look'});
      if(r.studioDesk)add(r.studioDesk);
      const board=s.boards?.viewFor(key),at=studioBoard(room);
      add({t:'roomBoard',key,board,axis:at.nz?1:-1,x:at.x,z:at.z,w:at.nz?9:.2,d:at.nz?.2:9,label:r.member.name+' · DevOps'});
      for(const prop of s.decor?.studioProps(key)||[]){
        const spec=CATALOGUE[prop.kind];if(!spec)continue;
        const t=({'plant-fern':'plant','plant-tree':'plant','plant-cactus':'saguaro',sofa:'sofa',armchair:'sofa','standing-desk':'workstation',rug:'rug'})[prop.kind]||'decoration';
        const turn=(prop.rot%2===1)!==(room.facing!==Math.PI);
        // Use the rail under the board for wall pieces saved in either world.
        const rail=spec.wall&&prop.rot===(at.nx?3:1);
        add({t,...toWorld(room,rail?prop.x*.96:prop.x,prop.z),y:rail?-.91:0,w:turn?spec.d:spec.w,d:turn?spec.w:spec.d,h:spec.h,color:prop.color,text:prop.text,prop,alpha:prop.ghost?.65:1});
      }
    }
    const meters=plan.meterAnchors();
    for(const p of [meters.main,...meters.rooms])add({t:'meter',x:p.x,z:p.z,w:.8,d:.32,action:{kind:'gauge',id:p.key||'office'},label:p.key?'Room meter':'Office meter'});
    return studioOrder(items);
  }
  function drawSprite(b,o){
    const {img}=o;
    b.g.drawImage(img.canvas,-img.x,-img.y);
    if(o.session)monitor(b,o,time);
  }
  function drawPiece(b,o){
    const {g,rect,oval,line}=b,{u,v,img,t}=o;
    g.save();g.translate(u,v);
    g.globalAlpha=o.alpha;
    if(o.children){
      for(let i=0;i<Math.min(o.children,3);i++){
        const a=time+i*2.1;g.drawImage(img.canvas,round(Math.cos(a)*24)-9,round(Math.sin(a)*8)-21,18,23);
      }
    }
    // Keep a small window around the head only where a tall prop actually
    // obscures it. Feet still disappear behind the foreground.
    if(o.cutaway){
      const x=o.cutaway.u-u,y=o.cutaway.v-v-34;
      const aperture=()=>{g.moveTo(x+18,y);g.ellipse(x,y,18,25,0,0,Math.PI*2)};
      g.save();g.beginPath();g.rect(-img.x,-img.y,img.canvas.width,img.canvas.height);aperture();g.clip('evenodd');
      drawSprite(b,o);g.restore();
      g.save();g.beginPath();aperture();g.clip();g.globalAlpha=.2;
      drawSprite(b,o);g.restore();
    }else drawSprite(b,o);
    if(t==='share')g.drawImage(o.video,-48,-80,96,54);
    if(t==='crest'){
      const size=time-pulse<1?14:7+round(Math.sin(time*3)*1.5);
      b.poly([[0,-77-size],[size,-77],[0,-77+size],[-size,-77]],'#f9ffc1');
      for(const s of [-1,1]){
        const j=round(time*23)%40;
        rect(s*(27+Math.min(j,21)),-75+j*.5+Math.max(0,j-21)*.6,3,3,cream);
      }
    }
    if(t==='workstation'){
      if(!o.session&&Math.sin(time*5+o.x)>.15)rect(o.w>2?3:9,-15-o.h*24,2,2,glow);
      if(o.w>2)for(let i=0;i<2;i++){
        const j=(time*8+i*7)%14;rect(10+Math.sin(j*.5),-21-j,2,2,'#fffce1af');
      }
    }
    if(t==='wall'&&o.art==='cards'){
      const i=Math.floor(time*.8)%5,x=-51+i*23;rect(x,-92+x/2,7,2,glow);
    }
    if(t==='wall'&&o.art==='timeline'){
      const x=round(time*17)%108-54;line(x,-97+x/2,x,-32+x/2,cream);rect(x-1,-98+x/2,4,4,gold);
    }
    if(t==='wall'&&o.art==='map'){
      for(const [x,y] of [[-39,-18],[-41,17],[40,-18],[40,17],[0,26]]){
        const j=time*(time-pulse<1?2:.48)%1;rect(x*j-2,-65+y*j-x*j/2,4,4,glow);
      }
    }
    if(t==='water')for(let i=0;i<(time-bubbles<2?6:2);i++)rect(-5+(i*3)%10,-28-(time*9+i*7)%15,2,2,cream);
    if(t==='saguaro')for(const [x,y] of [[-11,-41],[13,-51],[3,-64]].slice(0,bloom)){oval(x,y,4,3,'#e36157');rect(x-1,y-1,3,3,gold)}
    if(o.task)activity(b,o.task,time);
    if(o.self||o.wait){
      const y=(o.self?-66:-56)+round(Math.sin(time*4)*2);
      if(o.wait){rect(-6,y-5,13,16,ink);rect(-5,y-4,11,14,gold);rect(-1,y-2,3,6,ink);rect(-1,y+5,3,3,ink)}
      else{b.poly([[-6,y],[6,y],[0,y+7]],gold,ink);line(-4,y+1,4,y+1,cream)}
    }
    g.restore();
  }
  function draw(state,canvases){
    const pens=canvases.map(canvas=>{
      const g=canvas.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,view.w,view.h);
      g.imageSmoothingEnabled=false;g.translate(-view.left,-view.top);return pen(g);
    });
    const b=pens[0];floor(b,state);
    drawn=collect(state);
    const me=drawn.find(o=>o.self);
    for(const o of drawn){
      if(o.actor){
        const v=round((o.x+o.z)*TILE/2);
        if(o.speaking)b.oval(o.u,v,21,10,'#69efaf');
        if(o.self){b.oval(o.u,v,18,8,ink);b.oval(o.u,v,16,7,gold);b.oval(o.u,v,14,6,'#668259')}
        else b.oval(o.u,v,15,6,'#284a3f53');
      }else if(o.t==='rug')rug(b,o.x,o.z,o.w,o.d);
      else if(o.t!=='wall'&&o.t!=='crest'){
        b.top(o.x+.14,o.z+.17,o.w+.29,o.d+.25,0,'#2a49332d');
        if(o.t==='workstation'||o.t==='sofa'||o.t==='counter')
          b.top(o.x+.34,o.z+.34,o.w+.26,o.d+.22,0,'#2a493322');
      }
    }
    let layer=0,inFront=false;
    for(const o of drawn){
      if(o===me)inFront=true;
      if(o.prop?.ghost||o.prop?.selected){
        const c=o.prop.bad?'#f25641':'#87e47c';
        b.top(o.x,o.z,o.w+.22,o.d+.22,.03,c+'75',c);
      }
      if(o.t==='rug')continue;
      if(inFront&&!o.actor&&o.t!=='wall'){
        const col=me.u-o.u+o.img.x,row=me.v-o.v+o.img.y-38;
        const {canvas}=o.img;
        if(col>=0&&col<canvas.width&&row>=0&&row<canvas.height){
          o.img.mask??=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          if(o.img.mask[(row*canvas.width+col)*4+3]>80)o.cutaway=me;
        }
      }
      if(pens.length>1)layer=Math.max(layer,clamp(Math.floor((o.v-view.top)*4/view.h),0,3));
      // Compose private pixels only for visible desks, never into the shared scenery cache.
      if(o.session)Object.assign(o,studioReview(state,o.session));
      drawPiece(pens[layer],o);
    }
  }
  // On a lenticular display, composite consecutive runs of the same painter's
  // list into depth planes. Preserve the flat projection at the centre eye.
  function stereoLayers(camera){
    camera.position.set(0,0,26);camera.rotation.set(0,0,0);camera.fov=28;camera.updateProjectionMatrix();
    while(layers.length<4){
      const map=new THREE.CanvasTexture(surface(1,1).canvas);map.colorSpace=THREE.SRGBColorSpace;
      map.minFilter=map.magFilter=THREE.NearestFilter;map.generateMipmaps=false;
      const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
      mesh.renderOrder=layers.length+10;stereo.add(mesh);layers.push(mesh);
    }
    return layers.map((m,i)=>{
      m.position.z=(i-1.5)*.55;
      const h=2*(26-m.position.z)*Math.tan(Math.PI*14/180);
      m.scale.set(h*camera.aspect,h,1);
      const map=m.material.map,c=map.image;if(c.width!==view.w||c.height!==view.h){c.width=view.w;c.height=view.h}
      map.needsUpdate=true;return c;
    });
  }
  return {
    id:'classic',is2d:true,name:'Isometric Office',background:'#122f2a',sea:-Infinity,get terrain(){return {limit:plan.radius*2+24,ground:plan.ground,floor:0}},floors:[],signs:[],common(){},splash(){},
    layout(keys,{org}={}){plan=studioPlan(keys,org);fixed=setPieces(plan);return plan},
    org(list,keys){const p=studioPlan(keys,list);return {pos:p.org.pos,radius:p.radius,sig:p.sig}},
    get walls(){return plan.walls},get bounds(){return plan.bounds},get center(){return plan.center},get spawn(){return plan.spawn},
    ground:(x,z)=>plan.ground(x,z),respawn:()=>plan.spawn,
    screenPoint,mapPoint,hit,
    hover(h){hover=h},
    prop(id){if(id==='saguaro')bloom=(bloom+1)%4;else if(id==='water')bubbles=time;else pulse=time},
    zoom2d(f){view.zoom=clamp(view.zoom*f,.48,2.5)},
    pan(dx,dy){panX=clamp(panX-dx/view.scale,-view.w,view.w);panY=clamp(panY-dy/view.scale,-view.h,view.h)},
    recenter(){panX=panY=0;view.zoom=1},
    update(t,dt,options){
      time=options.motion?t:0;frameView(options,dt);
      stereo.visible=!!options.state.stereoOn;
      draw(options.state,stereo.visible?stereoLayers(options.camera):[options.canvas]);
    },
    dispose(){scene.remove(stereo);for(const m of layers){m.material.map.dispose();m.material.dispose();m.geometry.dispose()}cache.clear();drawn=[]},
  };
}
