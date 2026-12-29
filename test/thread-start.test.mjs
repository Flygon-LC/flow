// Starting a T3 thread from Flow: the bridge's options and starter (tools/office-bridge-start.mjs), the server's
// start action (lib/office.mjs, /api/office/threads), and what the page fills in (public/thread-start-core.js).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {officeState,START_MAX} from '../lib/office.mjs';
import {cleanThreads} from '../lib/office-threads.mjs';
import {createStarter,flatModels,readStartOptions,titleOf} from '../tools/office-bridge-start.mjs';
import {startResponder} from '../tools/office-bridge.mjs';
import {START_MAX as PAGE_MAX,cardStart,parseThread,pickProject} from '../public/thread-start-core.js';
import {parseRequest} from '../public/onesky-core.js';

const ROOT=fileURLToPath(new URL('..',import.meta.url)),ann='ann@example.test',src='bridge:laptop';
const INDEX={items:[],can:['message','history','start'],projects:[{id:'p1',title:'Flow',folder:'flow',model:'claude:opus'},{id:'p2',title:'Site',folder:'site'}],models:[{id:'claude:opus',label:'Opus',provider:'Claude'}]};
const scratch=t=>{const dir=mkdtempSync(join(tmpdir(),'ff-start-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir};

// T3's state database with three projects (one deleted) and a few threads.
function t3Db(path,root){
  const db=new DatabaseSync(path),p='orchestration_v2_projection_';
  db.exec(`CREATE TABLE projection_projects(project_id,title,workspace_root,default_model_selection_json,deleted_at,archived_at);
    CREATE TABLE ${p}threads(thread_id,project_id,title,updated_at,archived_at,deleted_at,payload_json);
    CREATE TABLE ${p}runs(run_id,thread_id,status,provider,ordinal,requested_at,completed_at,payload_json);`);
  const project=(...v)=>db.prepare('INSERT INTO projection_projects VALUES (?,?,?,?,?,?)').run(...v);
  const thread=(id,pid,at,payload)=>db.prepare(`INSERT INTO ${p}threads VALUES (?,?,?,?,NULL,NULL,?)`).run(id,pid,id,at,JSON.stringify(payload));
  project('old','Old site',join(root,'old-site'),null,null,null);
  project('flow','Flow',join(root,'code','flow'),null,null,null);
  project('fixed','Fixed',join(root,'fixed'),JSON.stringify({instanceId:'codex',model:'gpt'}),null,null);
  project('gone','Gone',join(root,'gone'),null,'2026-01-01',null);
  thread('a','old','2026-01-01T00:00:00Z',{});
  thread('b','flow','2026-01-03T00:00:00Z',{modelSelection:{instanceId:'claude',model:'opus'}});
  thread('c','fixed','2026-01-02T00:00:00Z',{modelSelection:{instanceId:'claude',model:'opus'}});
  thread('d','old','2026-01-09T00:00:00Z',{lineage:{parentThreadId:'b'},modelSelection:{instanceId:'x',model:'y'}});
  return db;
}

test('bridge options: recent projects first, folder names only, the project default or the last model used',t=>{
  const dir=scratch(t),db=t3Db(join(dir,'s.sqlite'),dir);t.after(()=>db.close());
  const models=flatModels([{label:'Claude',models:[{id:'claude:opus',label:'Opus'}]},{label:'Codex',models:[{id:'codex:gpt',label:'GPT'}]}]);
  const o=readStartOptions(db,models);
  assert.deepEqual(o.projects,[{id:'flow',title:'Flow',folder:'flow',model:'claude:opus'},{id:'fixed',title:'Fixed',folder:'fixed',model:'codex:gpt'},{id:'old',title:'Old site',folder:'old-site',model:'claude:opus'}]);
  assert.ok(!JSON.stringify(o).includes(dir),'no paths');
  assert.equal(readStartOptions(db,models.slice(0,1)).projects[1].model,'claude:opus','a default that is no longer enabled is not used');
  assert.deepEqual(flatModels(undefined),[]);
  // More models than are offered: a project's own model still counts, and is offered.
  const lots=[...Array.from({length:230},(_,i)=>({id:'claude:m'+i,label:'M'+i,provider:'Claude'})),{id:'codex:gpt',label:'GPT',provider:'Codex'}],big=readStartOptions(db,lots);
  assert.equal(big.projects[1].model,'codex:gpt');assert.equal(big.models.length,200);assert.ok(big.models.some(m=>m.id==='codex:gpt'));
});

test('bridge starter: runs in the project folder with the message on stdin, checks project and model, hides errors',async t=>{
  const dir=scratch(t),path=join(dir,'s.sqlite'),db=t3Db(path,dir);t.after(()=>db.close());
  const ran=[],models=[{id:'claude:opus'},{id:'codex:gpt'}];
  const start=createStarter({DatabaseSync,path,models:()=>models,run:async o=>{ran.push(o);return {threadId:'new-1'}}});
  assert.deepEqual(await start({agentId:'flow',text:'Fix the login\nplease'}),{ok:true,message:'Started in Flow.',data:{threadId:'new-1'}});
  assert.deepEqual([ran[0].project,ran[0].title,ran[0].message,ran[0].provider,ran[0].model],[join(dir,'code','flow'),'Fix the login','Fix the login\nplease','claude','opus']);
  await start({agentId:'flow',text:'x',title:'#12 Sign-up',model:'codex:gpt'});
  assert.deepEqual([ran[1].title,ran[1].provider,ran[1].model],['#12 Sign-up','codex','gpt']);
  for(const bad of [{agentId:'gone',text:'x'},{agentId:'nope',text:'x'},{agentId:'flow',text:' '},{agentId:'flow',text:'x'.repeat(8001)},{agentId:'flow',text:'x',model:'claude:retired'},{agentId:'flow',text:'x',model:'junk'}])
    assert.equal((await start(bad)).ok,false,JSON.stringify(bad).slice(0,60));
  assert.equal(ran.length,2);
  db.prepare('UPDATE projection_projects SET workspace_root=? WHERE project_id=?').run('C:\\Work\\R&D','old');
  const windows=createStarter({DatabaseSync,path,models:()=>models,platform:'win32',run:async o=>{ran.push(o);return {threadId:'w'}}});
  assert.equal((await windows({agentId:'old',text:'x'})).ok,false,'a folder cmd.exe would misread');assert.equal(ran.length,2);
  const failing=createStarter({DatabaseSync,path,run:async()=>{throw Error('/secret/path token=abc')}});
  const r=await failing({agentId:'flow',text:'x'});
  assert.equal(r.ok,false);assert.ok(!/secret|token/.test(r.message));
  const seen=[],respond=startResponder(async a=>{seen.push('start');return a},async a=>{seen.push('other');return a});
  await respond({kind:'start'});await respond({kind:'message'});assert.deepEqual(seen,['start','other']);
});

test('titles are safe as a command argument, on Windows for cmd.exe too',()=>{
  assert.equal(titleOf({text:'\n\n--help me\nmore'},'darwin'),'help me');
  assert.equal(titleOf({title:'Fix "a" & b | 50%',text:'x'},'darwin'),'Fix "a" & b | 50%');
  assert.equal(titleOf({title:'#1 a" & calc.exe | %PATH% ^ !x! \\',text:'x'},'win32'),'#1 a calc.exe PATH x');
  assert.equal(titleOf({title:'"&"',text:'x'},'win32'),'New thread');
  for(const end of ['foo\\&','foo\\"','foo\\ \\ &'])assert.equal(titleOf({title:end,text:'x'},'win32'),'foo','no trailing backslash to escape a quote');
});

test('the index: projects and models are cleaned, and only kept when the source can start',()=>{
  const t=cleanThreads({...INDEX,projects:[{id:'p',title:'',folder:'/Users/ann/code/flow',model:'bad model'},{id:'p'},{id:'has space'},null],models:[{id:'claude:opus'},{id:'nope'},{id:'claude:opus'}]});
  assert.deepEqual(t.projects,[{id:'p',title:'flow',folder:'flow'}]);
  assert.deepEqual(t.models,[{id:'claude:opus',label:'opus',provider:'claude'}]);
  assert.equal(cleanThreads({...INDEX,can:['message']}).projects,undefined);
});

test('server: a start is queued for its owner\'s source, waits for the thread id, and is checked and limited',async()=>{
  let now=1e12;const st=officeState({now:()=>now});
  st.report(ann,{source:src,agents:[],threads:INDEX});st.report(ann,{source:'bridge:old',agents:[]});
  assert.deepEqual(st.startable(ann),{sources:[{source:src,projects:cleanThreads(INDEX).projects,models:INDEX.models}],others:['bridge:old']});
  assert.deepEqual(st.startable('bo@example.test'),{sources:[],others:[]});
  const base={owner:ann,source:src,project:'p1',text:' Fix it\r\nnow '};
  const poll=st.wait(ann,src,5000),a=st.start({...base,title:'#12 Fix',model:'claude:opus'});
  const {at,...sent}=(await poll)[0];
  assert.deepEqual(sent,{id:a.id,agentId:'p1',source:src,kind:'start',text:'Fix it\nnow',title:'#12 Fix',model:'claude:opus'});
  assert.equal((await st.settled(ann,a.id,0)).result,undefined,'not answered yet');
  await assert.rejects(st.settled('bo@example.test',a.id,0),{status:404});
  const waiting=st.settled(ann,a.id,5000);st.result(ann,a.id,{ok:true,message:'Started in Flow.',data:{threadId:'t-9'}});
  assert.deepEqual([(await waiting).result.ok,(await waiting).result.threadId],[true,'t-9']);
  const id='0f8fad5b-d9cb-469f-a165-70867728950e',one=st.start({...base,id});
  assert.equal(one.id,'act_'+id);assert.equal(st.start({...base,id}).id,one.id);
  assert.equal(st.recent(ann).filter(x=>x.kind==='start').length,2,'the same start sent twice is one thread');
  assert.throws(()=>st.start({...base,id:'nope'}),{status:400});
  assert.throws(()=>st.start({...base,text:'  '}),{status:400});
  assert.throws(()=>st.start({...base,text:'x'.repeat(START_MAX+1)}),{status:400});
  assert.throws(()=>st.start({...base,model:'junk'}),{status:400});
  assert.throws(()=>st.start({...base,project:'p9'}),{status:404});
  assert.throws(()=>st.start({...base,source:'bridge:old'}),{status:409});
  assert.throws(()=>st.start({...base,owner:'bo@example.test'}),{status:409},'someone else has no such computer');
  assert.equal((await st.settled(ann,one.id,60000,()=>true)).result,undefined,'nobody is waiting any more');
  for(let i=0;i<3;i++)st.start(base);
  assert.throws(()=>st.start(base),{status:429});
  now+=91e3;assert.throws(()=>st.start(base),{status:409},'a computer that stopped reporting');
  st.close();
});

test('server: the same start arriving twice at once gives one thread, and both get it',async()=>{
  // Like Postgres: every read and write takes a turn, and a second insert with the same id does nothing.
  const rows=new Map(),turn=v=>new Promise(r=>setImmediate(()=>r(v)));
  const reports=[];
  const storage={saveReport:async(email,data)=>{reports.push({email,received:data.received,data});return true},reports:()=>turn(reports),
    actions:()=>turn([...rows.values()]),queue:async a=>{await turn();if(rows.has(a.id))return false;rows.set(a.id,a);return true},claim:()=>turn([])};
  const st=officeState({now:()=>1e12,storage});await st.report(ann,{source:src,agents:[],threads:INDEX});
  const start={owner:ann,source:src,project:'p1',text:'Once',id:'0f8fad5b-d9cb-469f-a165-70867728950e'};
  const [a,b]=await Promise.all([st.start(start),st.start(start)]);
  assert.equal(a.id,b.id);assert.equal(rows.size,1);st.close();
});

test('page: a card becomes the title and message, long descriptions give way, the project is matched',()=>{
  assert.equal(PAGE_MAX,START_MAX);
  const card={number:12,title:'Sign-up form',description:'Why it exists.',checklist:[{text:'Email',done:true},{text:'Name',done:false}],links:[{url:'https://example.test/pr/1'}]};
  assert.deepEqual(cardStart(card,{env:'e1'}),{title:'#12 Sign-up form',text:'Work on Flow card #12: Sign-up form\nFlow environment: e1\n\nWhy it exists.\n\nChecklist:\n- [x] Email\n- [ ] Name\n\nLinks:\n- https://example.test/pr/1'});
  assert.match(cardStart(card,{env:'e1',id:'sh.s.c'}).text,/\nFlow environment: e1\nFlow card id: sh\.s\.c\n/);
  const long=cardStart({...card,description:'d'.repeat(8000)}).text;
  assert.ok(long.length<=START_MAX);assert.ok(long.endsWith('https://example.test/pr/1'));
  const list=[{source:'a',id:'1',title:'Notes',folder:'notes'},{source:'a',id:'2',title:'My Flow',folder:'FLOW'},{source:'b',id:'3',title:'Big Site',folder:'x'}];
  assert.equal(pickProject(list,{name:'Whatever',repos:['https://github.com/acme/flow.git']}).id,'2');
  assert.equal(pickProject(list,{name:'big-site',repos:[]}).id,'3');
  assert.equal(pickProject(list,{name:'Flow',repos:['acme/flow']},{source:'a',id:'1'}).id,'1','what was picked last time wins');
  assert.equal(pickProject(list,{name:'Unknown'}),null);assert.equal(pickProject(list,null),null);
});

test('OneSky: thread requests open New thread; creating records still works',()=>{
  assert.deepEqual(parseThread('Start a thread to fix the login bug'),{text:'fix the login bug'});
  for(const s of ['new thread','Start a new thread','open a T3 thread','Start a thread to '])assert.deepEqual(parseThread(s),{text:''},s);
  assert.equal(parseThread('new threadbare sofa'),null);assert.equal(parseThread('show threads'),null);
  assert.deepEqual(parseRequest('start a thread: tidy the docs'),{type:'thread',text:'tidy the docs'});
  assert.equal(parseRequest('Create a card Review the thread').type,'create');
});

test('end to end: the page starts a thread through a real server and bridge; keys and other sites cannot',{skip:process.platform==='win32'},async t=>{
  const dir=scratch(t),home=join(dir,'home'),bin=join(home,'.local','bin'),userdata=join(home,'.t3','userdata'),log=join(dir,'t3.json');
  mkdirSync(bin,{recursive:true});mkdirSync(userdata,{recursive:true});
  const db=t3Db(join(userdata,'statev2.sqlite'),dir);t.after(()=>db.close());
  writeFileSync(join(userdata,'server-runtime.json'),'{"port":1}');writeFileSync(join(userdata,'settings.json'),'{}');
  writeFileSync(join(bin,'t3'),`#!${process.execPath}
const args=process.argv.slice(2);if(args[1]!=='start')process.exit(2);
let input='';process.stdin.on('data',d=>input+=d).on('end',()=>{require('fs').writeFileSync(${JSON.stringify(log)},JSON.stringify({args,input}));console.log(JSON.stringify({threadId:'thread-new'}))});
`);chmodSync(join(bin,'t3'),0o755);
  const app=spawn(process.execPath,['server.mjs'],{cwd:ROOT,env:{...process.env,FLOW_SYNC_URL:'',FLOW_SYNC_TOKEN:'',DATABASE_URL:'',PORT:'0',ORG_CHART_VERIFY:'1',OPID_BASE_URL:'',OPID_APP_ID:'',OPID_APP_SECRET:'',OPID_APP_ORIGIN:'',
    BACKUP_DIR:join(dir,'backups'),SAVES_DIR:join(dir,'saves'),INBOX_DIR:join(dir,'inbox')}});
  t.after(()=>app.kill());app.stderr.resume();
  const base=await new Promise((ok,no)=>{let out='';app.stdout.on('data',c=>{out+=c;const u=/Flygon Flow: (http:\/\/127\.0\.0\.1:\d+)/.exec(out)?.[1];if(u)ok(u)});app.once('exit',()=>no(Error('server did not start')))});
  const call=async(method,path,body,headers={})=>{const r=await fetch(base+path,{method,headers:{...body?{'content-type':'application/json'}:{},...headers},body:body&&JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>null)}};
  const {key}=(await call('POST','/api/office/default-workspace/bridge-key',{})).data;
  assert.deepEqual((await call('GET','/api/office/threads')).data,{sources:[],others:[]});
  const bridge=spawn(process.execPath,['tools/flow.mjs','office','bridge','--no-conductor','--interval','1','--source','bridge:e2e'],{cwd:ROOT,
    env:{...process.env,HOME:home,XDG_CONFIG_HOME:join(home,'.config'),T3CODE_HOME:'',CLAUDE_CONFIG_DIR:join(home,'.claude'),CODEX_HOME:join(home,'.codex'),FLOW_URL:base,FLOW_API_KEY:key}});
  let said='';bridge.stderr.on('data',c=>said+=c);bridge.stdout.resume();t.after(()=>bridge.kill());
  let options;for(let i=0;i<100;i++){options=(await call('GET','/api/office/threads')).data;if(options.sources.length)break;await new Promise(r=>setTimeout(r,100))}
  assert.deepEqual(options.sources[0]?.projects.map(p=>p.title),['Flow','Fixed','Old site'],said);
  const body={source:'bridge:e2e',project:'flow',text:'Fix the private thing',title:'#7 Fix'};
  assert.equal((await call('POST','/api/office/threads',body,{authorization:'Bearer '+key})).status,403,'an API key cannot start a thread');
  assert.equal((await call('POST','/api/office/threads',body,{origin:'https://evil.example'})).status,403);
  const a=await call('POST','/api/office/threads',body);assert.equal(a.status,200,JSON.stringify(a.data));
  const done=await call('GET',`/api/office/threads/${a.data.id}?wait=10`);
  assert.deepEqual([done.data.result?.ok,done.data.result?.threadId],[true,'thread-new'],JSON.stringify(done.data)+said);
  const ran=JSON.parse(readFileSync(log,'utf8'));
  assert.equal(ran.input,'Fix the private thing');assert.ok(ran.args.includes('#7 Fix'));assert.ok(!ran.args.includes(ran.input));
  assert.ok(ran.args.includes(join(dir,'code','flow')));assert.ok(existsSync(log));
  assert.ok(!said.includes('private thing'),'the message is never logged');
});
