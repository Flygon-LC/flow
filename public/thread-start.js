// New thread: start a T3 thread on your own computer from anywhere in Flow (docs/concepts/12-office.md "Start a
// thread"). Your reporter (flow office bridge) offers its projects and models and starts it; the server takes starts
// from your own signed-in page only.
//
//   openThreadStart({from, host, card, project, env, text, toast, connect, started})
//     host       where the dialog lives (the office while it is open; else the page)
//     card       a DevOps card to work on: fills the message and title; project: its Flow project ({id, name, repos})
//     cardId     its id, when its number alone could mean another card; sharedBy: whose words it may hold ('' if yours)
//     connect()  opens the guided bridge setup (office-connect.js); started({source, threadId}) runs once the thread exists
import {esc,ib} from './ui.js';
import {icon} from './icons.js';
import {detailModal} from './modal.js';
import {START_MAX,cardStart,pickProject} from './thread-start-core.js';

const LAST='flow.threads.start',WAIT_S=20,WAITS=4;
const recall=()=>{try{return JSON.parse(localStorage.getItem(LAST))||{}}catch{return {}}};
const remember=v=>{try{localStorage.setItem(LAST,JSON.stringify(v))}catch{}};
const machine=source=>source.replace(/^bridge:/,'').replace(/\.local$/,'');
let draft='',current=null;
// Names a start, so a retry after a lost answer finds the first one instead of starting a second thread.
const newId=()=>{const b=crypto.getRandomValues(new Uint8Array(16)),h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-')};

async function call(path='',body){
  const r=await fetch('/api/office/threads'+path,{credentials:'same-origin',cache:'no-store',
    ...body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(data.error||(r.status===401?'Sign in to continue.':'Flow could not reach your computer. Try again.'));
  return data;
}

export function openThreadStart({from=null,host,card,cardId='',sharedBy='',project,env,text='',toast,connect,started}={}){
  if(current&&!current.closing)return current;
  if(!document.querySelector('link[data-thread-start]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/thread-start.css';l.dataset.threadStart='';document.head.append(l)}
  const given=card?cardStart(card,{env,id:cardId}):null,keep=!given&&!text;
  let projects=[],models={},busy=false,ready=false,sent=null;
  const m=current=detailModal({cls:'ts-modal',label:'New thread',from,host:host||document.body,events:{click,keydown,input:paint,change},onClose(){
    if(current===m)current=null;
    if(busy)toast?.('Still starting your thread. Flow will say when it is running.');
    if(document.activeElement===document.body)(from?.isConnected?from:host)?.focus?.({preventScroll:true});
  }});
  m.body.innerHTML=`<form class="ts-form"><div class="ts-head"><strong>New thread</strong>${card?`<span class="ts-card">${icon('branch',12)}#${card.number}</span>`:''}<span class="sp"></span>${ib('x','Close',{key:'Esc',attrs:'data-ts="close"'})}</div>
    <textarea class="ts-text" rows="${given?9:5}" maxlength="${START_MAX}" aria-label="First message" placeholder="What should it work on?" autocomplete="off"></textarea>
    ${sharedBy?`<p class="ts-shared">${icon('link',12)}<span>From a card shared by ${esc(sharedBy)}. Read it first: your agent will act on it.</span></p>`:''}
    <div class="ts-pick"><p class="ts-note" role="status">Looking for your computers…</p></div>
    <p class="ts-err" role="alert"></p>
    <div class="ts-foot"><span class="ts-note">Enter starts it. Shift+Enter adds a line.</span><button type="submit" class="txt ts-go" disabled>${icon('play',13)}<span>Start thread</span></button></div></form>`;
  const form=m.body.firstChild,input=form.querySelector('textarea'),pick=form.querySelector('.ts-pick'),err=form.querySelector('.ts-err'),go=form.querySelector('[type=submit]'),foot=form.querySelector('.ts-foot');
  input.value=given?.text||text||draft;
  form.addEventListener('submit',start);
  input.focus();input.setSelectionRange(input.value.length,input.value.length);if(given)input.scrollTop=0;
  load();

  function paint(){
    if(keep&&!busy)draft=input.value;
    pick.inert=busy;
    go.disabled=busy||!ready||!input.value.trim();
    go.lastElementChild.textContent=busy?'Starting…':'Start thread';
  }
  const chosen=()=>{const v=pick.querySelector('#ts-project')?.value;return v?projects[+v]||null:null};
  async function load(){
    err.textContent='';
    let data;
    try{data=await call()}
    catch(e){if(m.closing)return;pick.innerHTML='<button type="button" class="txt" data-ts="retry">Try again</button>';err.textContent=e.message;return}
    if(m.closing)return;
    const sources=data.sources||[],many=sources.length>1;
    projects=sources.flatMap(s=>s.projects.map(p=>({...p,source:s.source})));
    if(!projects.length){none(data);return}
    const last=recall(),flow=project?.id&&last.projects?.[project.id];
    // A card goes to its project's folder, or asks: starting it in an unrelated one would be worse than one more pick.
    const best=given?pickProject(projects,project,flow):pickProject(projects,null,last.last)||projects[0];
    const option=(p,i)=>`<option value="${i}"${p===best?' selected':''}>${esc(p.title)}</option>`;
    const groups=many?sources.map(s=>`<optgroup label="${esc(machine(s.source))}">${projects.map((p,i)=>p.source===s.source?option(p,i):'').join('')}</optgroup>`).join(''):projects.map(option).join('');
    pick.innerHTML=`<div class="ts-field"><label for="ts-project">Project</label><select id="ts-project">${best?'':'<option value="" selected>Choose a project</option>'}${groups}</select></div>
      <div class="ts-field ts-model"></div>`;
    foot.hidden=false;
    models=Object.fromEntries(sources.map(s=>[s.source,s.models||[]]));
    paintModels();
  }
  function paintModels(){
    const p=chosen(),list=p?models[p.source]||[]:[],box=pick.querySelector('.ts-model');
    ready=!!p;
    const name=p?.model&&(list.find(x=>x.id===p.model)?.label||p.model.split(':').slice(1).join(':'));
    const by=new Map();for(const x of list)by.set(x.provider,[...by.get(x.provider)||[],x]);
    box.innerHTML=p?`<label for="ts-model">Model</label><select id="ts-model"><option value="">${esc(name?`Default (${name})`:'Default')}</option>${[...by].map(([label,xs])=>
      `<optgroup label="${esc(label)}">${xs.map(x=>`<option value="${esc(x.id)}">${esc(x.label)}</option>`).join('')}</optgroup>`).join('')}</select>`:'';
    paint();
  }
  function none(data){
    ready=false;foot.hidden=true;paint();
    const old=data.others||[],empty=(data.sources||[]).map(s=>machine(s.source));
    if(empty.length){pick.innerHTML=`<div class="ts-none" role="status"><b>T3 Code on ${esc(empty.join(', '))} has no projects yet</b><p>Add a project there, then check again.</p><button type="button" class="txt" data-ts="retry">Check again</button></div>`;return}
    pick.innerHTML=old.length
      ?`<div class="ts-none" role="status"><b>${esc(old.map(machine).join(', '))} can't start threads yet</b><p>Open T3 Code there. If it is already open, update the Flow CLI and restart the bridge:</p><code>npm install -g github:aribradshaw/flow</code><button type="button" class="txt" data-ts="retry">Check again</button></div>`
      :`<div class="ts-none" role="status"><b>No computer is connected</b><p>Threads run in T3 Code on your own computer, through the Flow bridge.</p><div class="ts-btns">${connect?'<button type="button" class="txt ts-go" data-ts="connect">Connect a computer</button>':''}<button type="button" class="txt" data-ts="retry">Check again</button></div></div>`;
  }
  function change(e){if(e.target.id==='ts-project')paintModels()}
  function click(e){
    const act=e.target.closest('[data-ts]')?.dataset.ts;
    if(act==='close')m.close();else if(act==='retry'){pick.innerHTML='<p class="ts-note" role="status">Looking for your computers…</p>';load()}
    else if(act==='connect')m.close().then(connect);
  }
  function keydown(e){if(e.target===input&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!e.repeat)start()}}
  async function start(e){
    e?.preventDefault();
    const p=chosen(),body=input.value.trim();
    if(busy||!ready||!p||!body)return;
    busy=true;err.textContent='';input.readOnly=true;
    // The dialog can be closed and opened again meanwhile: the message is on its way, so it is no longer the draft.
    if(keep)draft='';
    paint();
    const model=pick.querySelector('#ts-model')?.value||'';
    // The card's title names the thread while the message still opens with that card.
    const request={source:p.source,project:p.id,text:body,...given&&body.startsWith(given.text.split('\n',1)[0])?{title:given.title}:{},...model?{model}:{}};
    const sig=JSON.stringify(request);if(sent?.sig!==sig)sent={sig,id:newId()};
    try{
      const post=()=>call('',{...request,id:sent.id});
      let a;try{a=await post()}catch(e){if(!(e instanceof TypeError))throw e;await new Promise(r=>setTimeout(r,1500));a=await post()}
      // From here it is handed over: losing the connection is not a failed start.
      for(let i=0;!a.result&&i<WAITS;i++)try{a=await call(`/${a.id}?wait=${WAIT_S}`)}catch{await new Promise(r=>setTimeout(r,2000))}
      if(a.result&&!a.result.ok){sent=null;throw Error(a.result.message||'T3 Code could not start it.')}
      const last=recall(),at={source:p.source,id:p.id};
      remember({...last,last:at,...project?.id?{projects:{...last.projects,[project.id]:at}}:{}});
      // No answer in time: it was handed over, so starting again could make a second one.
      if(!a.result)toast?.(`Sent to ${machine(p.source)}, which has not answered yet. Check T3 Code before starting it again.`,true);
      else toast?.(`Thread started in ${p.title}`);
      busy=false;await m.close();
      if(a.result?.threadId)started?.({source:p.source,threadId:a.result.threadId});
    }catch(x){
      const message=x instanceof TypeError?'Flow could not be reached. Try again.':x.message;
      busy=false;if(keep&&!draft)draft=body;
      // Closed meanwhile: say it where it is still seen. The message is back in the next New thread.
      if(m.closing){toast?.(`Your thread did not start. ${message}`,true);return}
      input.readOnly=false;err.textContent=message;paint();input.focus();
    }
  }
  return m;
}
