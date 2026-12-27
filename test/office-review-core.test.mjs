import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agentGlance} from '../public/office-panel-core.js';
import {reviewsOf,workSteps,reviewIndex} from '../public/office-review-core.js';
import {cleanReport,viewAgent} from '../lib/office.mjs';

const posts=[{id:'new',status:'captured'},{id:'old',status:'failed'}];
test('a review belongs only to the owner of a visible live agent',()=>{
  const agent={mine:true,activity:'Running tests',reviews:posts,transcript:[{role:'tool',text:'Run: npm test'}]};
  assert.deepEqual(reviewsOf(agent),posts);
  assert.deepEqual(reviewsOf({...agent,mine:false}),[]);
  assert.deepEqual(reviewsOf({...agent,private:true}),[]);
  assert.deepEqual(workSteps({...agent,private:true}),[]);
  assert.deepEqual(workSteps({...agent,mine:false}),[{title:'Running tests'}]);
  assert.match(agentGlance(agent),/of-review-slot/);
  assert.doesNotMatch(agentGlance({...agent,private:true,steer:true}),/of-review-slot|of-steer-slot/);
});

test('recent work uses up to three live tools, then the transcript, never inferring a result',()=>{
  const agent={mine:true,activity:'Testing',transcript:[{role:'tool',text:'Run: npm test',at:'before'},{role:'assistant',text:'done'}]};
  const steps=['one','two','three','four'].map((text,at)=>({kind:'tool',text,at}));
  assert.deepEqual(workSteps({...agent,live:{steps:[...steps,{kind:'writing',text:'draft'}]}}),
    [{title:'four',at:3},{title:'three',at:2},{title:'two',at:1}]);
  assert.deepEqual(workSteps(agent),[{title:'Run: npm test',at:'before'}]);
  assert.deepEqual(reviewsOf(agent),[]);
  assert.deepEqual(workSteps(null),[]);
});

test('an older report stays selected as posts arrive and falls back to the latest on expiry',()=>{
  assert.equal(reviewIndex(posts,null),0);
  assert.equal(reviewIndex(posts,'old'),1);
  assert.equal(reviewIndex([{id:'next'},...posts],'old'),2);
  assert.equal(reviewIndex(posts,'expired'),0);
});

test('a shell command in the activity cannot expose a review title or local filename to project viewers',()=>{
  const activity='flow office review publish --title private-note --image @screenshot.png';
  const [a]=cleanReport({source:'test',agents:[{id:'task',status:'running',activity,activityKind:'run'}]}).agents;
  assert.equal(viewAgent(a,{owner:true}).activity,activity);
  const shared=viewAgent(a,{full:true});
  assert.equal(shared.activity,'Running a command');
  assert.doesNotMatch(JSON.stringify(shared),/private-note|screenshot/);
});
