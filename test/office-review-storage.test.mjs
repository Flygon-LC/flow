import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officeState} from '../lib/office.mjs';

const owner='dev@example.test',other='guest@example.test',source='bridge:laptop',agentId='task',agent={source,id:agentId};
const report={source,agents:[{id:agentId}]},post={source,agentId,title:'Sign-in page',status:'captured'};
// A plain 8×8 red JPEG.
const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABgEBAQAAAAAAAAAAAAAAAAAABgcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAIAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCLAE1/f//Z';

test('reviews stay with one agent, source and owner only for the lifetime of the report',()=>{
  let t=0;
  const st=officeState({now:()=>t,staleMs:2000});
  assert.throws(()=>st.publishReview(owner,post),{status:404});
  st.report(owner,report);
  st.report(owner,{...report,source:'other'});
  st.report(other,report);
  const first=st.publishReview(owner,{...post,image,title:'token=private123'});
  assert.equal(first.title,'token=•••');
  assert.equal(st.reviewImage(owner,first.id).type,'image/jpeg');
  assert.equal(st.reviewImage(other,first.id),null);
  assert.deepEqual(st.reviews(other,agent),[]);
  assert.deepEqual(st.reviews(owner,{...agent,source:'other'}),[]);
  assert.deepEqual(st.reviews(owner,{...agent,id:'other'}),[]);
  st.report(owner,{...report,agents:[]});
  st.report(owner,report);
  assert.deepEqual(st.reviews(owner,agent),[],'reused ids do not inherit old posts');
  const second=st.publishReview(owner,{...post,image});
  t+=2001;
  assert.equal(st.reviewImage(owner,second.id),null,'already expired before a sweep');
  assert.throws(()=>st.publishReview(owner,post),{status:404});
  st.report(owner,report);
  assert.deepEqual(st.reviews(owner,agent),[],'a report after a stale interval starts fresh');
  st.publishReview(owner,post);
  t+=2001;st.sweep();
  assert.deepEqual(st.reviews(owner,agent),[]);
});

test('publishing a review preserves the latest live step and stays out of durable reports',async()=>{
  let stored;
  const storage={saveReport(email,data){stored={email,data:structuredClone(data)};return true},reports:()=>[stored],claim:()=>[]};
  const st=officeState({storage});
  await st.report(owner,{...report,agents:[{id:agentId,status:'running'}]});
  st.patchLive(owner,{source,agents:[{id:agentId,live:{phase:'tool',text:'Run tests'}}]});
  const result=await st.publishReview(owner,{...post,image});
  assert.equal(st.live(owner)[0].live.text,'Run tests');
  assert.equal(st.live(owner)[0].reviews,undefined);
  const restarted=officeState({storage});
  await restarted.refresh();
  assert.equal(restarted.live(owner)[0].id,agentId);
  assert.deepEqual(restarted.reviews(owner,agent),[]);
  assert.equal(restarted.reviewImage(owner,result.id),null);
});

test('desk review limits apply to the account and the process, including text-only posts',()=>{
  let t=0;
  const st=officeState({now:()=>t});
  st.report(owner,report);
  const first=st.publishReview(owner,{...post,image});
  for(let i=1;i<8;i++)st.publishReview(owner,{...post,title:String(i)});
  assert.deepEqual(st.reviews(owner,agent).map(p=>p.title),['7','6','5','4','3']);
  assert.equal(st.reviewImage(owner,first.id),null);
  assert.throws(()=>st.publishReview(owner,post),{status:429});
  t+=1000;
  const five=Array.from({length:5},(_,i)=>({id:String(i)}));
  st.report(owner,{source,agents:[...five,agent]});
  for(const a of five)for(let i=0;i<4;i++){
    st.publishReview(owner,{...post,agentId:a.id});
    t+=1000;
  }
  assert.deepEqual(st.reviews(owner,agent),[],'a twenty-first post evicts the oldest for that owner');
  const changed=[];
  st.on(e=>{if(e.type==='reviews')changed.push(e.email)});
  for(let i=0;i<109;i++){
    const user='viewer'+i+'@example.test';
    st.report(user,report);
    st.publishReview(user,post);
  }
  assert.equal(st.reviews(owner,{source,id:'0'}).length,3,'a global eviction removes the oldest post');
  assert.equal(changed.at(-1),owner,'the affected owner learns of a global eviction');
});

test('reject remote URLs, MIME mismatches, animation formats, truncated, malformed or oversized data',()=>{
  let t=0;
  const st=officeState({now:()=>t});
  st.report(owner,report);
  const huge=Buffer.from(image.split(',')[1],'base64');
  huge.writeUInt16BE(4097,huge.indexOf(Buffer.from('ffc0','hex'))+5);
  for(const invalid of ['https://example.test/p.png','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,AAAA',
    image.replace('jpeg','png'),image.slice(0,-4),image+'!', 'data:image/jpeg;base64,'+huge.toString('base64'),
    'data:image/png;base64,'+Buffer.alloc(512*1024+1).toString('base64')]){
    t+=1000;
    assert.throws(()=>st.publishReview(owner,{...post,image:invalid}),{status:400});
  }
  assert.throws(()=>st.publishReview(owner,{...post,title:'   '}),{status:400});
  assert.deepEqual(st.reviews(owner,agent),[]);
});
