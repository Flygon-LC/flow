// 3D display mode (public/office-stereo.js): half side-by-side stereo for glasses-free 3D monitors. No browser.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../public/vendor/three/three.module.min.js';
import {sbsViewports,stereoPointerX,clampDepth,createStereo,EYE_SEP,DEPTH_MIN,DEPTH_MAX,DEPTH_DEFAULT} from '../public/office-stereo.js';

test('the canvas splits into a left-eye and a right-eye half that cover it exactly',()=>{
  for(const [w,h] of [[3840,2160],[1921,1080]]){
    const [l,r]=sbsViewports(w,h);
    assert.equal(l.x,0);assert.equal(r.x,l.w);assert.equal(l.w+r.w,w);assert.ok(Math.abs(l.w-r.w)<=1);
    assert.equal(l.h,h);assert.equal(r.h,h);
  }
});

test('a click on either half picks what is at that spot of the full picture',()=>{
  assert.equal(stereoPointerX(0,1000),0);
  assert.equal(stereoPointerX(250,1000),500);
  assert.equal(stereoPointerX(750,1000),500);
  assert.equal(stereoPointerX(999,1000),998);
  assert.equal(stereoPointerX(40,0),40);
});

test('depth stays in range and falls back to the default',()=>{
  assert.equal(clampDepth(100),DEPTH_MAX);assert.equal(clampDepth(0),DEPTH_MIN);
  assert.equal(clampDepth('x'),DEPTH_DEFAULT);assert.equal(clampDepth('2'),2);
});

test('each eye renders into its half, offset sideways, converging on the focus',()=>{
  const calls=[];let scissor=false;
  const renderer={getSize:v=>v.set(1600,900),setScissorTest:on=>{scissor=on},setScissor(){},
    setViewport:(x,y,w,h)=>calls.push(['viewport',x,y,w,h]),render:(scene,cam)=>calls.push(['render',cam])};
  const stereo=createStereo(THREE,renderer);stereo.setDepth(2);
  const camera=new THREE.PerspectiveCamera(45,16/9,0.08,1400);camera.position.set(0,5,10);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  stereo.render(new THREE.Scene(),camera,8);
  const renders=calls.filter(c=>c[0]==='render').map(c=>c[1]);
  assert.equal(renders.length,2);
  assert.deepEqual(calls.filter(c=>c[0]==='viewport'),[['viewport',0,0,800,900],['viewport',800,0,800,900],['viewport',0,0,1600,900]]);
  assert.equal(scissor,false);
  const [L,R]=renders.map(c=>new THREE.Vector3().setFromMatrixPosition(c.matrix));
  assert.ok(Math.abs(L.distanceTo(R)-EYE_SEP*2)<1e-6);
  // The left eye sits to the camera's left.
  const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  assert.ok(R.clone().sub(L).dot(right)>0);
  // The camera's own focus is left as it was.
  assert.equal(camera.focus,10);
});
