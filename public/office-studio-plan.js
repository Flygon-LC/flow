// All coordinates, including the two open wings of member rooms, are in office metres.
// 2:1 pixel diamonds, with a separate vertical axis for jumps and furniture.
import {officeBox} from './office-controls.js';
import {ROOM_D,ROOM_W,ROOM_BOARD,toWorld,roomMeterMount,officeMeterMount} from './office-layout.js';

export const TILE=20, LIFT=24;
export const project=(x,z,y=0)=>({u:(x-z)*TILE,v:(x+z)*TILE/2-y*LIFT});
export const unproject=(u,v)=>({x:(v+u/2)/TILE,z:(v-u/2)/TILE});

// At a given screen column, compare feet to the front edge of the object there.
// Sorting a whole long desk by its centre would hide a walker at its near end.
export function depthAt(item,u){
  const dx=u/TILE-(item.x-item.z);
  return item.x+item.z+Math.min(item.w-dx,item.d+dx);
}

// Draw the base scenery, then merge the actors by comparing their feet with
// the actual footprint at their column. Hit testing walks this same list backwards.
export function studioOrder(items){
  const scenery=[],actors=[];
  for(const a of items)(a.actor?actors:scenery).push(a);
  scenery.sort((a,b)=>Number(b.t==='wall')-Number(a.t==='wall')||a.depth-b.depth);
  actors.sort((a,b)=>a.depth-b.depth);
  for(const a of actors){
    let at=scenery.length;
    for(let i=scenery.length-1;i>=0;i--){
      const o=scenery[i];
      if(o.depth<a.depth-10&&!o.actor)break;
      if(Math.abs(o.u-a.u)>o.img.x+15||o.v<a.v-a.img.y||o.v-o.img.y>a.v)continue;
      if(o.actor)break;
      if(o.t==='wall'||o.t==='crest')continue;
      if(a.depth<depthAt(o,a.u)-.01)at=i;
    }
    scenery.splice(at,0,a);
  }
  return scenery;
}

// On the far side wall, just above the rail and low enough to leave the next
// room's screens clear. E, NPCs and the artwork use the same anchor.
export function studioBoard(room){
  const south=room.facing===Math.PI;
  return {width:ROOM_BOARD.width,height:2,y:1.95,key:room.key,
    ...toWorld(room,(south?1:-1)*(ROOM_W/2-.17),0),nx:south?1:0,nz:south?0:1};
}

export function studioPlan(keys,org=[]){
  // Grow the east side for large teams. Start a second desk bank before
  // expanding the floor. Keep the board, entrance and meeting room stable.
  const cols=Math.max(4,Math.ceil(Math.sqrt(org.length*1.4)));
  const rows=Math.ceil(org.length/cols);
  const across=Math.max(2,Math.ceil((cols*4.5+6)/ROOM_W),Math.ceil(Math.sqrt(keys.length)));
  const east=across*ROOM_W-12;
  const end=Math.max(15,rows*4.5+3);
  // Place the first two offices along the east wall. Extra members add
  // south-facing rows separated by a 3 m aisle, not a vast empty square.
  const lines=Math.max(1,Math.ceil((keys.length-2)/across));
  const rooms=keys.map((key,i)=>{
    if(i<4&&i%2===0)return {key,y:0,x:east+ROOM_D/2,z:(i/2+.5)*ROOM_W-12,facing:-Math.PI/2};
    const n=i<4?(i-1)/2:i-2;
    return {key,y:0,x:(n%across+.5)*ROOM_W-12,z:end+ROOM_D/2+Math.floor(n/across)*(ROOM_D+3),facing:Math.PI};
  });
  const bounds={minX:-12,minZ:-12,maxX:east+ROOM_D,maxZ:end+ROOM_D+(lines-1)*(ROOM_D+3)};
  const center={x:(bounds.maxX-12)/2,z:(bounds.maxZ-12)/2};
  const walls=[],props=[],pos=new Map();
  const solid=(x,z,w,d,h=1)=>walls.push(officeBox(x,z,0,w,d,h));
  const prop=(t,x,z,w,d,h,extra={})=>{
    props.push({t,x,z,w,d,h,...extra});
    if(h)solid(x,z,w,d,h);
  };
  for(const x of [-12.2,bounds.maxX+.2])solid(x,center.z,.4,bounds.maxZ+13,8);
  for(const z of [-12.2,bounds.maxZ+.2])solid(center.x,z,bounds.maxX+13,.4,8);
  // Low cutaway rails are still walls. Members' own door controls add the doors.
  for(const r of rooms){
    const rail=(x,z,w,d)=>{const p=toWorld(r,x,z);walls.push(officeBox(p.x,p.z,r.facing,w,d,3))};
    for(const s of [-1,1]){
      rail(5.95*s,0,.15,9);
      rail(3.75*s,4.5,4.5,.2);
    }
    rail(0,-4.5,12,.2);
  }
  const mainWall={x:0,z:-11.8,width:16,height:5.2,depth:.25,facing:0,planters:false};
  const main={x:0,z:-11.5,y:2.5,nx:0,nz:1,width:13.6,height:3.9};
  const meeting={id:'meeting',name:'Meeting room',x:-6,z:6.3,w:9,d:7,glass:true,facing:Math.PI};
  const spawn={x:0,z:.4,y:0,heading:Math.PI/4};
  const reception={id:'reception',kind:'reception',name:'Studio entrance',...spawn};
  const places=[reception,{id:'board',kind:'board',name:'Main board',x:0,z:-9},
    {id:'meeting',kind:'meeting',name:'Meeting room',x:-6,z:4.25},
    {id:'lounge',kind:'lounge',name:'Lounge',x:6,z:5.3}];
  const zones=[];

  const station=(i)=>{
    const row=Math.floor(i/cols),col=i%cols;
    return {x:-6.75+col*4.5,z:-5.7+row*4.5+(row>=2?8.6:0)};
  };
  // The first bank is always furnished. A linked session works at the same
  // station as its AgentFlow role. Its console still opens the role and queue.
  const ordered=[...org].sort((a,b)=>(a.kind==='human')-(b.kind==='human'));
  for(let i=0;i<Math.max(4,ordered.length);i++){
    const a=ordered[i],{x,z}=station(i);
    if(a)pos.set(a.id,{x,z:z+1.25,yaw:Math.PI,out:{x:0,z:1}});
    prop('workstation',x,z,3.4,1.32,.9,{id:a?.id,variant:i%4});
    // A spare chair at the end of each bank keeps the central walkways free.
    if(i%cols===cols-1)prop('stool',x+1.02,z+1.32,.62,.62,.62,{variant:1});
  }
  if(org.length)places.push({id:'team',kind:'pod',name:'Team desks',x:-1,z:-3.1});
  for(const [x,z] of [[-10.6,-10.5],[10,-10.5],[-10.7,-1],[9.8,-5.8],[-10.6,10.65],[9.8,9.6]])
    if(!props.some(o=>Math.abs(o.x-x)<2.35&&Math.abs(o.z-z)<1.3))prop('plant',x,z,.95,.95,.9);
  prop('saguaro',-10.6,-8,1.1,1.1,1.9);
  prop('books',-11.3,-4.65,1,4.8,1.1);
  prop('water',-11.1,1.1,.9,1,1.45);
  prop('counter',7.6,2.65,4.4,1,1.05);
  prop('sofa',4.8,8.9,4.5,1.3,1.1);
  prop('sofa',9,6.9,1.4,3.6,1.1);
  prop('coffee',6.65,6.8,2.1,1.2,.54);
  prop('plant',2.4,8.8,.9,.9,.9);
  const lounge=[{x:6.8,z:4,fx:7,fz:2.65},{x:8.6,z:4,fx:8.6,fz:2.65},{x:4.5,z:6.7,fx:6.6,fz:6.8}];
  // Workspaces open onto a continuous aisle.

  for(const r of rooms){
    const door=toWorld(r,0,2.9);
    places.push({id:'office:'+r.key,kind:'office',name:'Office',key:r.key,...door});
    zones.push({kind:'office',key:r.key,x:r.x,z:r.z,w:ROOM_W,d:ROOM_D});
  }
  for(const [x,z] of [[-6.96,4.7],[-5.04,4.7],[-6.96,7.1],[-5.04,7.1]])prop('stool',x,z,.62,.62,.52);
  prop('plant',east+8.1,end+8,.95,.95,.92);
  prop('plant',east+7.2,end-.8,.95,.95,.92);
  prop('plant',east+1.4,end-1.6,.95,.95,.92);
  prop('plant',-10.8,13.35,.95,.95,.92);
  const ground=(x,z)=>x>=-12&&x<=bounds.maxX&&z>=-12&&z<=bounds.maxZ?0:null;
  return {rooms,props,walls,org:{pos},spawn,entrance:spawn,bounds,center,ground,mainWall,meeting,lounge,east,south:end,
    radius:Math.hypot(bounds.maxX+12,bounds.maxZ+12)/2,arriveAtSpawn:true,roomWalls:{back:false},
    sig:JSON.stringify([keys,ordered.map(a=>a.id)]),
    places:()=>places,plan:()=>({bounds,zones}),meetingAnchors:()=>[meeting],
    boardAnchors:()=>({main,rooms:rooms.map(studioBoard)}),
    meterAnchors:()=>({main:officeMeterMount(mainWall,main.width),rooms:rooms.map(r=>({key:r.key,...roomMeterMount(r)}))}),
    doors:portals=>(portals||[]).slice(0,12).map((portal,i)=>({portal,x:east+1+i%4*1.95,z:end+1+Math.floor(i/4)*3,y:0,facing:Math.PI})),
  };
}
