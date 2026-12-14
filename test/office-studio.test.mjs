import test from 'node:test';
import assert from 'node:assert/strict';
import {studioPlan,project,unproject,depthAt,studioOrder} from '../public/office-studio-plan.js';
import {buildNav} from '../public/office-nav.js';
import {createOfficeCharacter} from '../public/office-controls.js';
import {mascotKind} from '../public/office-mascots.js';
import {toWorld} from '../public/office-layout.js';

const ids=n=>Array.from({length:n},(_,i)=>'id'+i);
const plan=(people,agents)=>studioPlan(ids(people),ids(agents).map(id=>({id,kind:'agent'})));

test('studio click projection round trips beyond the original single-room image',()=>{
  for(const [x,z] of [[-11,-11],[19.5,-4.25],[5,22],[50,-3],[6.8,6.1]]){
    const {u,v}=project(x,z),q=unproject(u,v);
    assert.ok(Math.hypot(q.x-x,q.z-z)<1e-8);
  }
});
test('the occlusion edge follows the long desk at both ends',()=>{
  const table={x:0,z:0,w:4,d:1};
  for(const x of [-1.8,0,1.8]){
    for(const z of [-1,1]){
      const {u}=project(x,z);
      assert.equal(x+z<depthAt(table,u),z<0);
    }
  }
});
test('a walker passes behind and in front of both ends of a desk, even beside another actor',()=>{
  const piece=(x,z,actor)=>({x,z,actor,depth:x+z,...project(x,z),img:{x:actor?24:60,y:64}});
  for(const along of [-1.7,1.7]){
    const desk={...piece(0,0,false),t:'workstation',w:4,d:1};
    const back=piece(along,-1,true),front=piece(along,1,true);
    const neighbour=piece(-3.2,3.2,true);
    const items=studioOrder([front,neighbour,desk,back]);
    assert.ok(items.indexOf(back)<items.indexOf(desk));
    assert.ok(items.indexOf(front)>items.indexOf(desk));
  }
});
test('first workstation blocks keyboard movement and a path goes around it',()=>{
  const s=plan(4,3),d=s.props.find(o=>o.t==='workstation');
  const c=createOfficeCharacter(),from={x:d.x,y:0,z:d.z+2};
  c.reset(from,Math.PI);
  for(let i=0;i<60;i++)c.advance(1/60,{x:0,z:-1,sprint:true},s.walls);
  assert.ok(c.state.z>d.z+d.d/2);
  const nav=buildNav({boxes:s.walls,bounds:s.bounds,radius:.36});
  assert.equal(nav.open(d.x,d.z),false);
  const path=nav.path(from.x,from.z,d.x,d.z-2);
  assert.ok(path.reached&&path.points.length>4);
});
test('travel reaches rooms, meeting, lounge, board, portals and every station',()=>{
  for(const [n,count] of [[1,0],[4,4],[7,19],[18,77],[32,200]]){
    const s=plan(n,count),nav=buildNav({boxes:s.walls,bounds:s.bounds,radius:.36});
    const doors=s.doors(ids(12).map(env=>({env})));
    assert.equal(s.org.pos.size,count);
    assert.equal(s.rooms.length,n);
    for(const point of [...s.places(),...s.org.pos.values(),...doors]){
      const {x,z}=point;
      assert.ok(nav.open(x,z),n+' members: blocked '+JSON.stringify(point));
      assert.ok(nav.path(s.spawn.x,s.spawn.z,x,z).reached,n+' members: unreachable '+JSON.stringify(point));
    }
    for(const r of s.rooms){
      const p=toWorld(r,0,4.5);
      assert.ok(nav.open(p.x,p.z));
    }
  }
});
test('studio and yacht use the same session model identifiers',()=>{
  for(const [model,kind] of Object.entries({'Claude Sonnet':'claude','GPT Codex':'openai','Gemini':'gemini','DeepSeek':'deepseek','Grok':'grok','Cursor Auto':'cursor','Llama':'meta','unknown':'orb'}))
    assert.equal(mascotKind('',model),kind);
});
