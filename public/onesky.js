// The launcher lives in the header; this modal survives normal header redraws.
// It never reads keys or sends a command to a service. Dictation uses the browser.
import {esc,ib} from './ui.js';
import {icon} from './icons.js';
import {detailModal} from './modal.js';
import {store,subscribeWorkspace} from './store.js';
import {currentEnv} from './sync.js';
import {sessionUser} from './account.js';
import {parseRequest,destinations,kinds,searchWorkspace,creationTarget,looksSensitive,companionUrl} from './onesky-core.js';

const examples=[
  ['blocked','Show blocked cards','Show blocked cards'],
  ['branch','Create a card to review the launch plan','Create a card Review the launch plan'],
  ['calendar','Schedule a milestone tomorrow','Add a milestone First preview tomorrow'],
  ['note','Add a note to the mind map','Add a note '],
  ['bot','Draft an agent','Create an agent '],
  ['terminal','Start a thread on your computer','Start a thread to '],
];
const guide='https://github.com/aribradshaw/OneSky';
const setupLink=`<a href="${guide}" target="_blank" rel="noopener noreferrer">OneSky setup guide ${icon('external',12)}</a>`;
const back=`<button type="button" data-sky="back" class="sky-back">${icon('arrowL',15)} Back</button>`;
const button=(id,text,ic='arrowR')=>`<button type="button" class="txt sky-primary" data-sky="${id}">${text}${icon(ic,14)}</button>`;
const row=(i,ic,title,detail='')=>`<button type="button" class="sky-row" data-pick="${i}">${icon(ic,17)}
  <span>${esc(title)}${detail?`<small>${esc(detail)}</small>`:''}</span>${icon('chevR',14)}</button>`;
const stale='The workspace or your access changed. Open OneSky again to review the new destination.';
const protect='Remove passwords, keys and tokens before continuing.';

export function openOneSky({from,run,toast,office,chat}){
  const env=currentEnv(),user=sessionUser(),origin=location.origin;
  const current=()=>!!user&&user.id===sessionUser()?.id&&user.email===sessionUser()?.email&&!document.body.classList.contains('acct-locked')
    &&!!env&&env===currentEnv()&&env===store.db.environment?.id;
  if(!current()){toast('Wait for Flow to finish loading this environment, then try again.',true);return}
  const Recognition=window.isSecureContext&&(window.SpeechRecognition||window.webkitSpeechRecognition);
  let speech=null,actions=[],review=null,reviewedUrl=null;
  const m=detailModal({cls:'sky-modal',label:'OneSky',from,events:{click,keydown},onClose(){
    stopVoice();unsubscribe();gate.disconnect();document.removeEventListener('visibilitychange',visibility);
    if(document.activeElement===document.body)(from?.isConnected?from:document.querySelector('#top .sky-launch'))?.focus({preventScroll:true});
  }});
  // A session expiry brings up Flow's sign-in gate. It must take precedence over the native dialog.
  const check=()=>{if(!current()&&!m.closing){stopVoice();m.close();toast(stale,true)}};
  const gate=new MutationObserver(check);gate.observe(document.body,{attributes:true,attributeFilter:['class']});
  const unsubscribe=subscribeWorkspace(()=>queueMicrotask(check));
  const visibility=()=>{if(document.hidden)stopVoice()};
  document.addEventListener('visibilitychange',visibility);

  m.body.innerHTML=`<div class="sky-head"><span class="sky-mark">${icon('waveform',21)}</span>
      <strong>OneSky</strong><span class="sky-env">${esc(store.db.environment.name)}</span>
      ${ib('x','Close OneSky',{attrs:'data-sky="close"'})}</div>
    <div class="sky-compose">
      <div class="sky-field"><input type="text" aria-label="OneSky request" maxlength="1000" autocomplete="off"
        placeholder="Ask OneSky…" aria-describedby="sky-voice">
        <button type="button" class="sky-mic" aria-label="Dictate a request" aria-pressed="false" data-sky="voice" ${Recognition?'':'disabled'}>${icon('mic',18)}</button>
        <button type="button" class="sky-go" aria-label="Continue" data-sky="go">${icon('arrowR',18)}</button>
      </div>
      <div id="sky-voice" role="status">${Recognition?'Dictation uses your browser’s speech service. Review the text before continuing.':'Voice input is unavailable here. Type your request instead.'}</div>
    </div>
    ${office?'<p class="sky-office">Opening another view leaves the office and ends any call.</p>':''}
    <div class="sky-work"></div>
    <div class="sky-foot"><button type="button" data-sky="pair">${icon('link',14)} Pair OneSky</button>
      <button type="button" data-sky="handoff">Review in companion ${icon('external',13)}</button></div>`;
  const input=m.query('.sky-field input'),mic=m.query('.sky-mic'),status=m.query('#sky-voice'),work=m.query('.sky-work'),
    compose=m.query('.sky-compose'),foot=m.query('.sky-foot'),go=m.query('.sky-go'),handoff=m.query('[data-sky="handoff"]');
  const context=`<dl class="sky-context"><dt>Flow URL</dt><dd>${esc(origin)}</dd><dt>Environment ID</dt><dd>${esc(env)}</dd></dl>`;
  const views=destinations.filter(v=>v.id!=='chat'||chat);
  input.addEventListener('input',()=>{stopVoice();paint()});
  paint();input.focus();

  function paint(limit=12){
    const raw=input.value.trim(),intent=parseRequest(raw);
    actions=[];review=null;reviewedUrl=null;
    compose.hidden=false;foot.hidden=false;
    go.disabled=!raw||!!speech;handoff.disabled=!raw||!!speech;
    let html='';
    if(looksSensitive(raw)){
      html=`<p role="alert">${protect}</p>`;handoff.disabled=go.disabled=true;
    }else if(intent.type==='home'){
      const quick=views.slice(0,5);
      html=`<div class="sky-quick">${quick.map(v=>`<button type="button" data-pick="${actions.push({type:'view',view:v})-1}">${icon(v.icon,16)}${v.label}</button>`).join('')}</div>
        <h3>Try a command</h3>${examples.map(([ic,label,text])=>row(actions.push({text})-1,ic,label)).join('')}
        <button type="button" class="sky-more" data-sky="all">All views and commands ${icon('chevR',13)}</button>`;
    }else if(intent.type==='error'){
      html=`<p role="alert">${esc(intent.message)}</p>`;go.disabled=true;
    }else if(intent.type==='view'){
      if(views.includes(intent.view))html=row(actions.push(intent)-1,intent.view.icon,'Open '+intent.view.label);
      else{html='<p role="status">Chat is unavailable here.</p>';go.disabled=true}
    }else if(intent.type==='thread'){
      html=row(actions.push(intent)-1,'terminal','New thread','Runs in T3 Code on your computer. Pick the project next.');
    }else if(intent.type==='create'){
      const target=creationTarget(store.db,user,intent),[label,ic]=kinds[intent.kind];
      if(target.error){html=`<p role="status">${esc(target.error)}</p>`;go.disabled=true}
      else html=row(actions.push(intent)-1,ic,'Review new '+label,target.where);
    }else{
      const q=intent.query.toLowerCase();
      for(const v of views.filter(v=>q&&!intent.record&&v.aliases.some(a=>a.startsWith(q))).slice(0,3))
        html+=row(actions.push({type:'view',view:v})-1,v.icon,'Open '+v.label);
      const hits=searchWorkspace(store.db,intent.query,intent);
      if(hits.length)html+=`<h3 role="status">${hits.length>limit?'First '+limit+' of ':''}${hits.length} workspace ${hits.length===1?'result':'results'}</h3>`;
      for(const h of hits.slice(0,limit))html+=row(actions.push(h)-1,h.icon,h.title,h.detail);
      if(hits.length>limit)html+=`<button type="button" class="sky-more" data-sky="more" data-limit="${limit}">Show more results ${icon('chevD',14)}</button>`;
      if(!actions.length)html=intent.cardFilter?`<p role="status">No cards matching “${intent.cardFilter}” here.</p>`
        :'<p role="status">No matching view or record. Try a name or card number, or review this request with the OneSky companion.</p>';
      go.disabled=!actions.length||!!speech;
    }
    work.innerHTML=html;work.scrollTop=0;
  }
  function page(html){
    stopVoice();review=null;actions=[];compose.hidden=foot.hidden=true;
    work.innerHTML=back+html;work.scrollTop=0;work.querySelector('input, [data-sky="back"]')?.focus();
  }
  function all(){
    page('<h3>Open a view</h3><div class="sky-quick"></div><h3>Search and create</h3><div class="sky-commands"></div>');
    work.querySelector('.sky-quick').innerHTML=views.map(v=>`<button type="button" data-pick="${actions.push({type:'view',view:v})-1}">${icon(v.icon,14)}${v.label}</button>`).join('');
    work.querySelector('.sky-commands').innerHTML=['Find ','Open card #','Show blocked cards','Show overdue cards','What’s due today?','Start a thread to ',...Object.values(kinds).map(([label])=>'Create '+label+' ')].map(text=>
      `<button type="button" class="txt" data-pick="${actions.push({text})-1}">${esc(text)}</button>`).join('');
  }
  function create(plan){
    const target=creationTarget(store.db,user,plan);
    if(target.error){paint();return}
    const [label,,limit]=kinds[plan.kind],dateLabel=plan.record==='item'?'Start date':'Due date';
    page(`<h2>Review new ${label}</h2><p>${esc(target.where)}${target.approval?' · Requires owner approval':target.shared?' · Shared with the owner':''}</p>
      <label>${['item','card'].includes(plan.record)?'Title':'Name'}<input id="sky-name" required maxlength="${limit}" value="${esc(plan.title)}"></label>
      ${['item','card'].includes(plan.record)?`<label>${dateLabel}<input type="date" id="sky-date" value="${esc(plan.date)}"></label>`:''}
      <p role="alert"></p><div class="sky-buttons">${button('confirm',target.approval?'Propose addition':'Create '+label,'check')}</div>`);
    review={plan,target};
    m.query('#sky-name').focus();
    if(plan.title.length>limit)work.querySelector('[role="alert"]').textContent='Shorten the name to '+limit+' characters.';
  }
  function confirm(){
    if(!review)return;
    const {plan,target}=review,name=m.query('#sky-name'),date=m.query('#sky-date'),title=name.value.trim();
    if(!name.reportValidity()||date&&!date.reportValidity())return;
    if(!title||title.length>kinds[plan.kind][2]||looksSensitive(title)){
      work.querySelector('[role="alert"]').textContent=looksSensitive(title)?protect:'Enter a name up to '+kinds[plan.kind][2]+' characters.';
      name.focus();return;
    }
    finish({...plan,title,date:date?.value||''},target);
  }
  async function finish(action,target){
    if(m.closing)return;
    stopVoice();await m.close();
    if(!current()||target&&JSON.stringify(target)!==JSON.stringify(creationTarget(store.db,user,action))){toast(stale,true);return}
    run(action);
  }
  function choose(action){
    if(!action)return;
    stopVoice();
    // Examples only fill the box. A thread request also has text, but it is ready to run.
    if(action.text&&!action.type){input.value=action.text;paint();input.focus();input.setSelectionRange(input.value.length,input.value.length)}
    else if(action.type==='create')create(action);
    else finish(action);
  }
  function pair(){
    page(`<h2>Pair the OneSky companion</h2>
      <p>For multi-step work across Flow or routing a request to T3, use the desktop companion.</p>
      <ol><li>Install OneSky using the ${setupLink}.</li><li>In OneSky, configure this exact Flow URL and environment. Keep any required key in the companion.</li></ol>
      ${context}<p>Use <button type="button" data-sky="connect" class="sky-inline">Settings › Connect</button> for credentials you control. Choose only the access you need. Never paste a key into a request.</p>
      <p>Return here, type a request and choose <b>Review in companion</b>. You’ll review it again in OneSky.</p>
      <button type="button" class="sky-more" data-sky="example">Try “Summarize blocked cards and suggest next steps” ${icon('arrowR',14)}</button>`);
  }
  function handOff(){
    reviewedUrl=companionUrl(origin,env,input.value);
    if(!reviewedUrl){paint();return}
    page(`<h2>Review companion request</h2>
      <blockquote>${esc(input.value.trim())}</blockquote>${context}
      <p>This text, URL and environment ID will be passed to the desktop app through your system’s OneSky link handler. Leave out secrets and sensitive data.</p>
      <p>OneSky will check the pairing and ask you to review. If nothing opens, see the ${setupLink}.</p>
      <div class="sky-buttons">${button('open','Open OneSky','external')}</div>`);
  }
  function click(e){
    const b=e.target.closest('button');if(!b||m.closing||b.disabled)return;
    if(!current()){check();return}
    if(b.dataset.pick!==undefined){choose(actions[+b.dataset.pick]);return}
    switch(b.dataset.sky){
      case 'close':stopVoice();m.close();break;
      case 'back':paint();input.focus();break;
      case 'all':all();break;
      case 'more':{
        const next=actions.length;paint(+b.dataset.limit+12);
        work.querySelector(`[data-pick="${next}"]`)?.focus();break;
      }
      case 'voice':voice();break;
      case 'go':{
        const action=actions[0],intent=parseRequest(input.value);
        if(intent.type==='view'||intent.type==='create'||intent.type==='thread'||actions.length===1&&intent.open)choose(action);
        else work.querySelector('[data-pick]')?.focus();
        break;
      }
      case 'confirm':confirm();break;
      case 'pair':pair();break;
      case 'connect':finish(parseRequest('Open Connect'));break;
      case 'example':choose({text:'Summarize blocked cards and suggest next steps'});break;
      case 'handoff':handOff();break;
      case 'open':{
        if(reviewedUrl)location.assign(reviewedUrl);
        break;
      }
    }
  }
  function keydown(e){
    if(e.isComposing||m.closing)return;
    if(e.target===input&&e.key==='Enter'){e.preventDefault();if(!e.repeat)go.click();return}
    if(e.key==='Escape'){stopVoice();return}
    if(!['ArrowDown','ArrowUp'].includes(e.key)||compose.hidden)return;
    const rows=[input,...work.querySelectorAll('[data-pick]')],i=rows.indexOf(e.target);
    if(i>=0){e.preventDefault();rows[(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length].focus()}
  }

  // Dictation only fills the field. It never activates a result, write or handoff.
  function stopVoice(message=''){
    if(!speech){if(message)status.textContent=message;return}
    const r=speech;speech=null;try{r.abort()}catch{}
    mic.setAttribute('aria-pressed','false');mic.setAttribute('aria-label','Dictate a request');
    input.readOnly=false;status.textContent=message||'Dictation stopped.';paint();
  }
  function voice(){
    if(speech){stopVoice();input.focus();return}
    if(!Recognition)return;
    try{
      const r=speech=new Recognition();
      r.lang=navigator.language||'en-US';r.interimResults=true;r.continuous=false;
      r.onresult=e=>{
        if(speech!==r||m.closing)return;
        const text=Array.from(e.results,x=>x[0].transcript).join(' ').trim();
        if(text.length>input.maxLength){stopVoice('Request too long. Try a shorter phrase.');return}
        input.value=text;paint();
        if(e.results[e.results.length-1].isFinal){stopVoice('Check the transcript, then continue.');input.focus()}
      };
      r.onerror=e=>{if(speech===r)stopVoice(['not-allowed','service-not-allowed'].includes(e.error)?'Microphone access was denied. Type your request instead.':'Dictation failed. Try again or type your request.')};
      r.onend=()=>{if(speech===r)stopVoice('Dictation ended. Check the text or try again.')};
      input.readOnly=true;mic.setAttribute('aria-pressed','true');mic.setAttribute('aria-label','Stop dictation');
      status.textContent='Listening… Tap the microphone to stop.';go.disabled=handoff.disabled=true;r.start();
    }catch{stopVoice('Dictation could not start. Type your request instead.')}
  }
}
