import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRequest,creationTarget,searchWorkspace,companionUrl,destinations} from '../public/onesky-core.js';

const owner={id:'me',email:'owner@example.test'};
const db=()=>({
  environment:{id:'sample',ownerEmail:owner.email},active:'map',
  charts:[{id:'map',name:'Map',nodes:[{id:'person',type:'person',name:'Sam',notes:'Painter'}]},
    {id:'two',name:'Team',nodes:[{id:'person',type:'person',name:'Sam'}]}],
  devops:{cards:[{id:'a',title:'Paint trim',number:4},{id:'cx.other.b',title:'Paint walls',number:4}],
    columns:[{id:'requests',name:'New work'}]},
  combined:[{env:'other',name:'Other board'}],
  projects:[{id:'p',name:'Paint'}],timeline:[{id:'i',title:'Paint day',start:'2027-01-02'}],
  agentflow:{agents:[{id:'a',name:'Paint bot'}],workflows:[{id:'w',name:'Painting workflow'}]},
});

test('OneSky opens all named views and accepts spoken aliases',()=>{
  for(const view of destinations)assert.equal(parseRequest('Open '+view.label).view?.id,view.id);
  for(const [request,id] of [['One Sky, go to my office','office'],['Please open the mind map.','chart'],
    ['switch to dev ops','devops'],['show me agent flow','agentflow'],['take me to calendar','calendar']]){
    assert.equal(parseRequest(request).view?.id,id,request);
  }
  assert.equal(parseRequest('Open DevOps and move everything to done').type,'search');
  assert.equal(parseRequest('Delete every card').type,'search');
});
test('OneSky proposes one explicit creation, resolving dates against the local day',()=>{
  const now=new Date(2026,11,31,23,59);
  assert.deepEqual(parseRequest('Please create a DevOps card called “Run QA” due tomorrow',now),
    {type:'create',kind:'card',record:'card',title:'Run QA',date:'2027-01-01'});
  assert.deepEqual(parseRequest('Schedule a milestone First preview on 2028-02-29',now),
    {type:'create',kind:'milestone',record:'item',title:'First preview',date:'2028-02-29'});
  assert.equal(parseRequest('Add timeline item First preview',now).date,'2026-12-31');
  assert.equal(parseRequest('New deadline Test 2027-02-29',now).type,'error');
  assert.equal(parseRequest('Create a card File report').date,'');
  assert.equal(parseRequest('Add a mind map note Think tomorrow').title,'Think tomorrow');
  for(const word of ['person','entity','area','note','node'])assert.equal(parseRequest('Create '+word+' Alpha').record,'node');
  for(const word of ['workflow','agent'])assert.equal(parseRequest('Create an '+word+' Alpha').record,word);
});
test('OneSky search preserves ambiguity, chart ids and combined sources without changing the workspace',()=>{
  const data=db(),before=structuredClone(data);
  assert.deepEqual(searchWorkspace(data,'paint').map(x=>x.record).sort(),['agent','card','card','item','node','project','workflow']);
  assert.equal(searchWorkspace(data,'Paint')[0].record,'project');
  assert.deepEqual(searchWorkspace(data,'sam').map(x=>x.chartId),['map','two']);
  const matches=searchWorkspace(data,parseRequest('Open card number 4').query);
  assert.deepEqual(matches.map(x=>x.id),['a','cx.other.b']);
  assert.match(matches[1].detail,/Other board/);
  assert.deepEqual(searchWorkspace(data,'#44'),[]);
  assert.deepEqual(data,before);
});
test('OneSky finds blocked and due cards and scopes searches without editing filters',()=>{
  const data=db(),now=new Date(2026,11,31,18,30);
  const find=raw=>{const intent=parseRequest(raw,now);return searchWorkspace(data,intent.query,intent,now).map(x=>x.id)};
  data.devops.cards[0].column='blocked';data.devops.cards[0].due='2026-12-30';
  data.devops.cards[1].due='2027-01-01';
  data.devops.cards.push({id:'closed',title:'Other task',column:'done',due:'2026-12-31'});
  assert.deepEqual(find('What’s due today?'),[]);
  assert.deepEqual(find('Show me cards due tomorrow'),['cx.other.b']);
  assert.deepEqual(find('List all blocked cards'),['a']);
  assert.deepEqual(find('Find overdue cards'),['a']);
  assert.deepEqual(find('Search for cards about paint'),['a','cx.other.b']);
  assert.deepEqual(find('Open workflow Painting'),['w']);
  assert.deepEqual(find('Find notes Sam'),[]);
});
test('OneSky previews respect ownership, share policy, the active map and AgentFlow limits',()=>{
  const data=db(),card=parseRequest('New card A'),note=parseRequest('New note A'),agent=parseRequest('New agent A');
  assert.equal(creationTarget(data,owner,card).where,'DevOps · New work');
  assert.ok(creationTarget(data,null,card).error);
  assert.ok(creationTarget(data,{email:'viewer@example.test'},card).error);
  data.opened={permission:'view',adds:'direct'};
  assert.ok(creationTarget(data,owner,card).error);
  data.opened={permission:'edit',adds:'off'};
  assert.ok(creationTarget(data,owner,note).error);
  data.opened.adds='approve';
  assert.equal(creationTarget(data,owner,note).approval,true);
  assert.ok(creationTarget(data,owner,agent).error);
  data.opened.adds='direct';
  assert.equal(creationTarget(data,owner,card).approval,false);
  delete data.opened;
  data.active=data.charts[0].id='sh.s.chart';
  assert.ok(creationTarget(data,owner,note).error);
  data.shares=[{id:'s',permission:'edit',adds:'approve'}];
  assert.equal(creationTarget(data,owner,note).approval,true);
  assert.equal(creationTarget(data,owner,card).shared,false);
  data.agentflow.agents=Array(500).fill({});
  assert.ok(creationTarget(data,owner,agent).error);
});
test('OneSky protocol includes exactly the reviewed request, origin and environment and rejects common secrets',()=>{
  const prompt='Compare #4 & #5 + review “café” ?env=bad';
  for(const origin of ['http://127.0.0.1:4317','https://flow.example.test','https://[::1]:8443']){
    const url=new URL(companionUrl(origin,'sample-2',prompt));
    assert.equal(url.protocol,'onesky:');assert.equal(url.host,'flow');
    assert.deepEqual([...url.searchParams],[['origin',origin],['env','sample-2'],['prompt',prompt]]);
    assert.equal(url.hash,'');
  }
  for(const origin of ['https://example.test/?invite=abc','https://user:pass@example.test','file:///app','invalid'])
    assert.equal(companionUrl(origin,'sample','hello'),null);
  for(const text of ['  ','x'.repeat(1001),'key flow_test_'+'q'.repeat(40),'password: unsafe','Authorization: Bearer secret',
    'token=123','password is 1234','Bearer abc','https://user:pass@example.test/','-----BEGIN RSA PRIVATE KEY-----'])
    assert.equal(companionUrl('https://example.test','sample',text),null);
  assert.equal(companionUrl('https://example.test','wrong&env=x','hello'),null);
});
