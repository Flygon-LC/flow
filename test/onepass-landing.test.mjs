// OnePass membership tiers, checkout/portal API, and signed-out marketing page end to end.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {ONEPASS_TIERS,TIER_IDS,ONEPASS_OFFERS,paymentUrl,createOnePassService,limitsForTier} from '../lib/onepass.mjs';
import {caps,limitsFor} from '../lib/limits.mjs';
import {brandHtml} from '../public/one-brand.js';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const MOCK=4376,APP=4377,BASE=`http://127.0.0.1:${APP}`,APP_ID='flow',SECRET='synthetic-onepass-secret-0123456789abcdef';
const OWNER='owner@example.test',FREE_USER='free@example.test',PERSONAL_USER='personal@example.test';
const USERS={
  [OWNER]:{id:'u-owner',name:'Pat Owner',pw:'pw-owner',member:'owner',tier:null,hasBilling:false},
  [FREE_USER]:{id:'u-free',name:'Fran Free',pw:'pw-free',member:'m-free',tier:null,hasBilling:false},
  [PERSONAL_USER]:{id:'u-personal',name:'Peri Personal',pw:'pw-personal',member:'m-personal',tier:'personal',hasBilling:true},
};
const opidCalls=[];
let salesOpen=true,lookupDown=false;

function mockOpid(){
  const sessions=new Map();
  const cookie=req=>(String(req.headers.cookie||'').match(/(?:^|; )oneprofileid\.session_token=([^;]+)/)||[])[1];
  const emailOf=u=>Object.keys(USERS).find(k=>USERS[k]===u);
  const identity=u=>({user:{id:u.id,email:emailOf(u),name:u.name},session:{id:randomUUID()},memberships:[{localId:u.member}]});
  return http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
    const send=(code,obj,set=[])=>{res.writeHead(code,{'content-type':'application/json',...(set.length?{'set-cookie':set}:{})});res.end(JSON.stringify(obj))};
    const path=req.url.replace('/internal/v1/auth',''),b=body?JSON.parse(body):{},me=sessions.get(cookie(req));
    if(path==='/sign-in/email'){const u=USERS[b.email];if(!u||u.pw!==b.password)return send(401,{error:'Invalid'});const t=randomUUID();sessions.set(t,u);return send(200,identity(u),[`oneprofileid.session_token=${t}; Path=/; HttpOnly`])}
    if(path==='/get-session')return me?send(200,identity(me)):send(401,{error:'No session'});
    if(path==='/sign-out')return send(200,{success:true});
    if(path==='/onepass/status'){
      opidCalls.push({path});
      return send(200,{salesOpen,selections:salesOpen?['personal:monthly','personal:annual','plus:monthly','plus:annual','pro:monthly','max:monthly']:[]});
    }
    if(path==='/onepass/lookup'){
      opidCalls.push({path,localId:b.localId});
      if(lookupDown)return send(503,{error:'Unavailable'});
      const u=Object.values(USERS).find(x=>x.member===b.localId);
      if(!u)return send(200,{membership:null,hasBilling:false});
      const endsAt=new Date(Date.now()+30*864e5).toISOString();
      return send(200,{membership:u.tier?{tier:u.tier,endsAt}:null,hasBilling:u.hasBilling});
    }
    if(path==='/onepass/billing'){
      opidCalls.push({path,body:b});
      if(!me)return send(401,{error:'Sign in first'});
      if(me.member!==b.localId)return send(403,{error:'Mismatch'});
      if(b.manage)return send(200,{url:'https://billing.stripe.com/session/flow-portal'});
      if(b.expectedAmountCents!==1000&&b.expectedAmountCents!==10000&&b.expectedAmountCents!==5000)return send(503,{error:'Price mismatch'});
      return send(200,{url:`https://checkout.stripe.com/c/pay/${b.selection.replace(':','_')}`});
    }
    send(404,{error:'Not found'});
  })});
}

function agent(ip='10.11.0.1'){
  const jar=new Map();
  return async(method,path,body,headers={})=>{
    const r=await fetch(BASE+path,{
      method,
      redirect:'manual',
      headers:{'x-forwarded-for':ip,cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; '),...(body!==undefined?{'content-type':'application/json'}:{}),...headers},
      body:body===undefined?undefined:JSON.stringify(body),
    });
    for(const c of r.headers.getSetCookie()){const [pair]=c.split(';'),i=pair.indexOf('=');jar.set(pair.slice(0,i).trim(),pair.slice(i+1))}
    const text=await r.text();
    let data=null;try{data=JSON.parse(text)}catch{}
    return {status:r.status,headers:r.headers,text,data};
  };
}

let dir,mock,app,owner,freeUser,personalUser;

before(async()=>{
  dir=mkdtempSync(join(tmpdir(),'ff-onepass-'));
  mock=mockOpid();await new Promise(r=>mock.listen(MOCK,'127.0.0.1',r));
  app=spawn(process.execPath,['server.mjs'],{cwd:ROOT,env:{
    ...process.env,
    FLOW_SYNC_URL:'',DATABASE_URL:'',PORT:String(APP),ORG_CHART_VERIFY:'1',OWNER_EMAIL:OWNER,
    ONEPASS_ENABLED:'true',ONEPASS_SALES_OPEN:'true',
    OFFICE_TURN_URLS:'turn:turn.example.test:3478',OFFICE_TURN_USERNAME:'u',OFFICE_TURN_CREDENTIAL:'p',
    BACKUP_DIR:join(dir,'b'),SAVES_DIR:join(dir,'s'),INBOX_DIR:join(dir,'i'),
    OPID_BASE_URL:`http://127.0.0.1:${MOCK}`,OPID_APP_ID:APP_ID,OPID_APP_SECRET:SECRET,OPID_APP_ORIGIN:BASE,
  }});
  let err='';app.stderr.on('data',d=>err+=d);
  await new Promise((res,rej)=>{app.stdout.once('data',()=>res());app.once('exit',()=>rej(Error('server exited: '+err)))});
  owner=agent('10.11.0.1');freeUser=agent('10.11.0.2');personalUser=agent('10.11.0.3');
  for(const [a,e] of [[owner,OWNER],[freeUser,FREE_USER],[personalUser,PERSONAL_USER]]){
    assert.equal((await a('POST','/api/auth/sign-in',{email:e,password:USERS[e].pw})).status,200);
  }
});

after(()=>{app?.kill();mock?.close();setTimeout(()=>{try{rmSync(dir,{recursive:true,force:true})}catch{}},300)});

test('OnePass tiers scale strictly upward and keep TURN voice on paid tiers only',()=>{
  for(let i=1;i<TIER_IDS.length;i++){
    const prev=ONEPASS_TIERS[TIER_IDS[i-1]].limits,cur=ONEPASS_TIERS[TIER_IDS[i]].limits;
    assert.ok(cur.maxEnvironments>prev.maxEnvironments);
    assert.ok(cur.maxWorkspaceBytes>prev.maxWorkspaceBytes);
    assert.ok(cur.maxUserBytes>prev.maxUserBytes);
    assert.ok(cur.historyKeep>prev.historyKeep);
    assert.ok(cur.maxSaves>prev.maxSaves);
    assert.ok(cur.maxApiKeys>prev.maxApiKeys);
    assert.ok(cur.maxItems>prev.maxItems);
    assert.ok(cur.apiPerMinute>prev.apiPerMinute);
  }
  assert.equal(ONEPASS_TIERS.free.limits.turnVoice,false);
  for(const id of ['personal','plus','pro','max'])assert.equal(ONEPASS_TIERS[id].limits.turnVoice,true);
  assert.equal(ONEPASS_OFFERS.length,8);
  assert.equal(limitsFor(caps({}),{owner:false,tier:'personal'}).maxEnvironments,10);
  assert.equal(limitsForTier('free',{publicAfterDays:14}).publicAfterDays,14);
  assert.equal(limitsForTier('personal',{publicAfterDays:14}).publicAfterDays,0);
});

test('paymentUrl allows only Stripe HTTPS checkout and billing portal hosts',()=>{
  assert.equal(paymentUrl('https://checkout.stripe.com/c/pay/123'),'https://checkout.stripe.com/c/pay/123');
  assert.equal(paymentUrl('https://billing.stripe.com/p/session/123'),'https://billing.stripe.com/p/session/123');
  assert.equal(paymentUrl('http://checkout.stripe.com/c/pay/123'),null);
  assert.equal(paymentUrl('https://evil.example/c/pay/123'),null);
  assert.equal(paymentUrl('https://user:pass@checkout.stripe.com/c/pay/123'),null);
});

test('createOnePassService validates quotes, account match, age, and lookup readability before checkout',async()=>{
  let lookupOk=true;
  const svc=createOnePassService({
    enabled:true,salesAllowed:true,
    request:async(path,opts)=>{
      if(path==='/onepass/status')return {ok:true,status:200,payload:{salesOpen:true,selections:['personal:monthly']}};
      if(path==='/onepass/lookup')return lookupOk?{ok:true,status:200,payload:{membership:null,hasBilling:false}}:{ok:false,status:503,payload:{error:'down'}};
      if(path==='/onepass/billing')return {ok:true,status:200,payload:{url:'https://checkout.stripe.com/c/pay/ok'},cookies:[]};
      return {ok:false,status:404,payload:{}};
    },
  });
  const user={id:'u1'};
  assert.equal((await svc.billing({user,localId:'l1',input:{action:'checkout',selection:'personal:monthly',adult:true,account:'other'}})).status,409);
  assert.equal((await svc.billing({user,localId:'l1',input:{action:'checkout',selection:'personal:monthly',adult:true,account:'u1',shown:{amountCents:999,interval:'month'}}})).status,409);
  assert.equal((await svc.billing({user,localId:'l1',input:{action:'checkout',selection:'personal:monthly',adult:false,account:'u1'}})).status,400);
  lookupOk=false;
  assert.equal((await svc.billing({user,localId:'l1',input:{action:'checkout',selection:'personal:monthly',adult:true,account:'u1'}})).status,503);
  lookupOk=true;
  const ok=await svc.billing({user,localId:'l1',input:{action:'checkout',selection:'personal:monthly',adult:true,account:'u1',shown:{amountCents:1000,interval:'month'}}});
  assert.equal(ok.status,200);assert.equal(ok.body.url,'https://checkout.stripe.com/c/pay/ok');
});

test('signed-out visitors on / see the simple marketing page; signed-in users and /login get the app',async()=>{
  const anon=agent('10.11.0.9');
  const landing=await anon('GET','/');
  assert.equal(landing.status,200);
  assert.match(landing.text,/data-login-btn/);
  assert.match(landing.text,/Log in/);
  assert.match(landing.text,/Simple plans with /);
  assert.match(landing.text,/brand-with-one-mark[^>]*><svg[^>]*viewBox="0 0 40 40"[^>]*>.*<\/svg>OnePass<\/span>/);
  assert.match(landing.text,/brand-with-one-mark[^>]*><svg[^>]*viewBox="0 0 40 40"[^>]*>.*<\/svg>OneProfileID<span class="opid-tm" aria-hidden="true">™<\/span><\/span>/);

  const branded=brandHtml('Sign in with OneProfileID and OnePass via OneProfileID.',{tm:true});
  assert.match(branded,/<\/svg>OneProfileID<span class="opid-tm" aria-hidden="true">™<\/span><\/span> and <span class="brand-with-one-mark"><svg[^>]*>.*<\/svg>OnePass<\/span> via <span class="brand-with-one-mark"><svg[^>]*>.*<\/svg>OneProfileID<\/span>\./);

  const loginPage=await anon('GET','/login');
  assert.equal(loginPage.status,200);
  assert.match(loginPage.text,/id="chartView"/);

  const saguaro=await anon('GET','/',undefined,{'user-agent':'Saguaro/1.0'});
  assert.equal(saguaro.status,200);
  assert.match(saguaro.text,/id="chartView"/);

  const signedIn=await freeUser('GET','/');
  assert.equal(signedIn.status,200);
  assert.match(signedIn.text,/id="chartView"/);

  const terms=await anon('GET','/terms');
  assert.equal(terms.status,302);assert.equal(terms.headers.get('location'),'https://flygonlc.com/terms');
  const privacy=await anon('GET','/privacy');
  assert.equal(privacy.status,302);assert.equal(privacy.headers.get('location'),'https://flygonlc.com/privacy');

  const cat=await anon('GET','/api/onepass/catalog');
  assert.equal(cat.status,200);
  assert.equal(cat.data.enabled,true);
  assert.equal(cat.data.salesOpen,true);
  assert.equal(cat.data.tiers.length,5);
});

test('Free and OnePass Personal enforce different environment, API key, public sharing, and TURN voice limits',async()=>{
  const freeWs=await freeUser('GET','/api/workspace');
  assert.equal(freeWs.status,200);
  const freeEnv=freeWs.data.env;
  // Free: 2 environments max (already has 1, so 1 more succeeds and 3rd fails).
  assert.equal((await freeUser('POST','/api/environments',{name:'Free 2'})).status,200);
  const over=await freeUser('POST','/api/environments',{name:'Free 3'});
  assert.equal(over.status,403);assert.equal(over.data.code,'too_many_environments');assert.match(over.data.error,/OnePass/);

  // Personal: 10 environments max (can create 3+ easily).
  const pWs=await personalUser('GET','/api/workspace');
  assert.equal(pWs.status,200);
  const pEnv=pWs.data.env;
  for(let i=2;i<=4;i++)assert.equal((await personalUser('POST','/api/environments',{name:'Personal '+i})).status,200);

  // Free: STUN-only office voice (turn: false); Personal and Owner: TURN enabled (turn: true).
  const freeRtc=await freeUser('GET',`/api/office/${freeEnv}/rtc`);
  assert.equal(freeRtc.status,200);assert.equal(freeRtc.data.turn,false);
  const personalRtc=await personalUser('GET',`/api/office/${pEnv}/rtc`);
  assert.equal(personalRtc.status,200);assert.equal(personalRtc.data.turn,true);

  // Free: 2 API keys max; Personal: >2 API keys allowed.
  assert.equal((await freeUser('POST','/api/keys',{name:'K1',env:freeEnv,scopes:['read']})).status,201);
  assert.equal((await freeUser('POST','/api/keys',{name:'K2',env:freeEnv,scopes:['read']})).status,201);
  assert.equal((await freeUser('POST','/api/keys',{name:'K3',env:freeEnv,scopes:['read']})).status,400);
  for(let i=1;i<=3;i++)assert.equal((await personalUser('POST','/api/keys',{name:'PK'+i,env:pEnv,scopes:['read']})).status,201);

  // Free new account cannot publish immediately; Personal can publish immediately.
  const freePub=await freeUser('PUT',`/api/workspace?env=${freeEnv}`,{baseRev:freeWs.data.rev,data:{...freeWs.data.data,environment:{...freeWs.data.data.environment,visibility:'public'}}});
  assert.equal(freePub.status,200);assert.ok(freePub.data.publicRefused,'free account waits 7 days');
  const pPub=await personalUser('PUT',`/api/workspace?env=${pEnv}`,{baseRev:pWs.data.rev,data:{...pWs.data.data,environment:{...pWs.data.data.environment,visibility:'public'}}});
  assert.equal(pPub.status,200);assert.equal(pPub.data.publicRefused,undefined,'OnePass Personal publishes immediately');
});

test('/api/billing/onepass reports current usage/plan and starts Stripe checkout and portal',async()=>{
  const freePlan=await freeUser('GET','/api/billing/onepass');
  assert.equal(freePlan.status,200);
  assert.equal(freePlan.data.tier,'free');
  assert.equal(freePlan.data.hasBilling,false);
  assert.equal(freePlan.data.limits.maxEnvironments,2);
  assert.equal(freePlan.data.limits.turnVoice,false);

  const checkout=await freeUser('POST','/api/billing/onepass',{
    action:'checkout',selection:'personal:monthly',adult:true,account:freePlan.data.account,
    shown:{amountCents:1000,interval:'month'},
  });
  assert.equal(checkout.status,200);
  assert.equal(checkout.data.url,'https://checkout.stripe.com/c/pay/personal_monthly');

  const pPlan=await personalUser('GET','/api/billing/onepass');
  assert.equal(pPlan.status,200);
  assert.equal(pPlan.data.tier,'personal');
  assert.equal(pPlan.data.hasBilling,true);
  assert.equal(pPlan.data.limits.maxEnvironments,10);
  assert.equal(pPlan.data.limits.turnVoice,true);

  const portal=await personalUser('POST','/api/billing/onepass',{action:'manage',account:pPlan.data.account});
  assert.equal(portal.status,200);
  assert.equal(portal.data.url,'https://billing.stripe.com/session/flow-portal');
});
