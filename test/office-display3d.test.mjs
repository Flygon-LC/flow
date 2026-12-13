// Glasses-free 3D maths (public/office-display3d-core.js) and the desktop app's head filters
// (apps/desktop/sr-filters.cjs). No browser, no runtime.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {kooimaEyes,createEyeSmoother,weaveUniforms,leftShare,NOMINAL_EYE_M} from '../public/office-display3d-core.js';
const require=createRequire(import.meta.url);
const {OneEuro,HeadPredictor,classifyEyePair}=require('../apps/desktop/sr-filters.cjs');
const near=(a,b,eps=1e-9)=>Math.abs(a-b)<=eps;
const opts={fovDeg:45,focus:8,near:0.08,widthCm:59.6736,heightCm:33.5664,aspect:16/9};

test('a head at the nominal place sees what the office camera sees',()=>{
  const k=kooimaEyes(opts,[0,0,600],[0,0,600]); // one point: a nominal 63 mm IPD around it
  const half=0.0315*opts.focus/NOMINAL_EYE_M;
  assert.ok(near(k.left.offset[0],-half)&&near(k.right.offset[0],half));
  for(const e of [k.left,k.right]){assert.ok(near(e.offset[1],0));assert.ok(near(e.offset[2],0))}
  // Between the eyes, the frustum is the camera's own: near·tan(fov/2) up and down.
  const mid=(k.left.frustum.top+k.right.frustum.top)/2;
  assert.ok(near(mid,opts.near*Math.tan(opts.fovDeg*Math.PI/360),1e-12));
  assert.ok(near(k.screenW/k.screenH,opts.widthCm/opts.heightCm,1e-12));
});

test('moving the head moves the eyes the same way, scaled, and skews the frustum to keep the screen',()=>{
  const k=kooimaEyes(opts,[68.5,40,500],[131.5,40,500]);
  const s=opts.focus/NOMINAL_EYE_M;
  assert.ok(near(k.left.offset[0],0.0685*s,1e-12));assert.ok(near(k.left.offset[1],0.04*s,1e-12));assert.ok(near(k.left.offset[2],0.5*s-opts.focus,1e-12));
  // The frustum's edges still pass through the screen's edges at the eye's distance.
  const e=k.left,z=0.5*s,f=opts.near/z;
  assert.ok(near(e.frustum.left/f+e.offset[0],-k.screenW/2,1e-9));assert.ok(near(e.frustum.right/f+e.offset[0],k.screenW/2,1e-9));
  assert.ok(near(e.frustum.top/f+e.offset[1],k.screenH/2,1e-9));
});

test('the smoother centres the eyes on the predicted mid-eye, level, with the learnt IPD',()=>{
  const sm=createEyeSmoother();
  const st={tracking:true,leftEyeMm:[-32,10,600],rightEyeMm:[32,14,600],weaverPosMm:[0,12,600],weavePosMm:[5,12,600]};
  let e;for(let t=0;t<2000;t+=8)e=sm.update(st,t);
  assert.ok(near(e.mid[0],5,1e-6));assert.ok(near(e.left[1],e.right[1],1e-9));
  assert.ok(Math.abs(e.right[0]-e.left[0]-64)<0.5);
});

test('weave uniforms keep the phase small and give its slope across the panel',()=>{
  const c={valid:true,tl:[8763.19,0.44,0.18,3.45,0.66],tr:[10890.43,-0.18,0.18,-0.89,-0.17],bl:[9108.85,0.44,-0.17,2.75,0.52],br:[11236.09,-0.18,-0.17,-1.6,-0.3]};
  const w=weaveUniforms(c,3840);
  assert.ok(w.a2[0]>=0&&w.a2[0]<1);assert.ok(near(w.a2[1]-w.a2[0],10890.43-8763.19,1e-6));
  assert.ok(near(w.dPhaseDx,(10890.43-8763.19+(-0.89-3.45))/3840,1e-12));
  assert.deepEqual(w.a35.tl,[0.44,0.18,3.45,0.66]);
  assert.equal(weaveUniforms({valid:false},3840),null);
});

test('each subpixel shows the left view on half the lens cycle and the right on the other',()=>{
  assert.equal(leftShare(0.25),1);assert.equal(leftShare(0.75),0);assert.equal(leftShare(1.25),1);
  let left=0;for(let i=0;i<1000;i++)left+=leftShare(i/1000);
  assert.ok(Math.abs(left/1000-0.5)<0.01);
});

test('eye pairs: a face, nobody, or noise',()=>{
  assert.equal(classifyEyePair([-31,0,600],[32,0,600]).kind,'face');
  assert.equal(classifyEyePair([0,0,600],[0,0,600]).kind,'nobody');
  assert.equal(classifyEyePair([0,0,100],[63,0,100]).kind,'noise');
});

test('the head predictor extrapolates sideways, never in depth, and the One Euro filter settles',()=>{
  const h=new HeadPredictor();
  for(let i=0;i<=30;i++)h.add(i/60,[i*5,0,600+i],i/60); // 300 mm/s sideways, 60 mm/s towards
  const p=h.predict(30/60,0.05);
  assert.ok(p[0]>150+10&&p[0]<150+20,'about 15 mm ahead sideways: '+p[0]);
  assert.equal(p[2],630);
  const f=new OneEuro(1,0.03);let out;for(let i=0;i<200;i++)out=f.filter(i/120,[10,20,600]);
  assert.deepEqual(out.map(v=>Math.round(v)),[10,20,600]);
});
