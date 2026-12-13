// Glasses-free 3D for the 3D office, in the Flow desktop app (apps/desktop) on a Leia SR display such as
// the Samsung Odyssey 3D. The app's bridge streams where your eyes are; each frame the office is drawn
// once per eye from there (off-axis, so the scene stays put and you can look around it by moving your
// head), then the two views are interleaved per subpixel for the monitor's lens, using its factory
// calibration. The canvas must be the whole panel, one canvas pixel per panel pixel, full screen.
// Ported from odyssey3d-starter (MIT, github.com/mazeasdamien/odyssey3d-starter): stereo-composer.ts.
import {createEyeSmoother,kooimaEyes,weaveUniforms} from './office-display3d-core.js';

// The desktop app's 3D display, when there is one (window.flowDesktop is only given to Flow's own pages).
export const desktop3d=()=>globalThis.window?.flowDesktop?.display3d||null;

const VERTEX=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`;
const FRAGMENT=`precision highp float;
uniform sampler2D uLeft,uRight,uCalib0,uCalib1;
uniform int uCorners;
uniform vec4 uA2;            // tl, tr, bl, br
uniform vec4 uTL,uTR,uBL,uBR; // (a3.z, a3.w, a5.x, a5.y) per corner
uniform vec2 uResolution,uPanel,uOrigin;
uniform vec3 uWeaverMm;
uniform float uDotPitchMm,uPx,uSlant,uDoN,uDPhaseDx,uSlope,uXTalk;
varying vec2 vUv;
vec3 toSrgb(vec3 c){c=clamp(c,0.0,1.0);return mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}
void main(){
  // The two views are blended as display (gamma-encoded) values, as the official weaver does.
  vec3 l=toSrgb(texture2D(uLeft,vUv).rgb),r=toSrgb(texture2D(uRight,vUv).rgb);
  float x=uOrigin.x+gl_FragCoord.x,yDown=uOrigin.y+(uResolution.y-gl_FragCoord.y);
  float u=clamp(x/max(1.0,uPanel.x),0.0,1.0),v=clamp(1.0-yDown/max(1.0,uPanel.y),0.0,1.0);
  vec3 phase;
  if(uCorners==1){
    float a2=mix(mix(uA2.z,uA2.w,u),mix(uA2.x,uA2.y,u),v);
    vec4 a35=mix(mix(uBL,uBR,u),mix(uTL,uTR,u),v);
    float corrA=texture2D(uCalib0,vec2(u,v)).r,corrB=texture2D(uCalib1,vec2(u,v)).r;
    float rsq=inversesqrt(a35.x*a35.x+a35.y*a35.y+1.0);
    float base=a2+a35.z*rsq+2.0*a35.w*(corrB-0.5)-corrA;
    phase=vec3(base)+uDPhaseDx*vec3(0.0,0.33333333,0.66666667);
  }else{
    // No factory calibration: a generic approximation (not a clean 3D image).
    float eyeZ=max(250.0,uWeaverMm.z),pxMm=(x-0.5*uPanel.x)*uDotPitchMm;
    float shift=(uDoN*(uWeaverMm.x-pxMm)/eyeZ)/max(0.01,uPx*uDotPitchMm);
    phase=(vec3(x,x+0.3333333,x+0.6666667)+yDown*uSlant)/max(0.1,uPx)+shift;
  }
  vec3 d=r-l;float xt=clamp(uXTalk,0.0,0.25)/max(0.01,1.0-uXTalk);
  vec3 L=l-xt*d,R=r+xt*d,o;
  for(int c=0;c<3;c++){float p=fract(phase[c]+0.25),t=2.0*p-1.0;float w=clamp(-abs(t)*uSlope+uSlope*0.5+0.5,0.0,1.0);o[c]=mix(R[c],L[c],w);}
  gl_FragColor=vec4(clamp(o,0.0,1.0),1.0);
}`;

export function createDisplay3d({THREE,renderer,onEnded=()=>{},onState=()=>{}}){
  const api=desktop3d();
  const lut=(gray,w,h)=>{const rgba=new Uint8Array(w*h*4);for(let i=0;i<w*h;i++){const g=gray[i]??128;rgba[i*4]=rgba[i*4+1]=rgba[i*4+2]=g;rgba[i*4+3]=255}
    const t=new THREE.DataTexture(rgba,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);t.minFilter=t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t};
  const target=()=>new THREE.WebGLRenderTarget(1920,1080,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,colorSpace:THREE.SRGBColorSpace,samples:4,depthBuffer:true});
  const eyesRT=[target(),target()],cams=[new THREE.PerspectiveCamera(),new THREE.PerspectiveCamera()];
  const mat=new THREE.ShaderMaterial({vertexShader:VERTEX,fragmentShader:FRAGMENT,depthTest:false,depthWrite:false,uniforms:{
    uLeft:{value:eyesRT[0].texture},uRight:{value:eyesRT[1].texture},uCalib0:{value:lut([94,94,94,94],2,2)},uCalib1:{value:lut([128,128,128,128],2,2)},
    uCorners:{value:0},uA2:{value:new THREE.Vector4()},uTL:{value:new THREE.Vector4()},uTR:{value:new THREE.Vector4()},uBL:{value:new THREE.Vector4()},uBR:{value:new THREE.Vector4()},
    uResolution:{value:new THREE.Vector2(3840,2160)},uPanel:{value:new THREE.Vector2(3840,2160)},uOrigin:{value:new THREE.Vector2()},uWeaverMm:{value:new THREE.Vector3(0,0,600)},
    uDotPitchMm:{value:0.1554},uPx:{value:1.8},uSlant:{value:0.29},uDoN:{value:1.5},uDPhaseDx:{value:0.554},uSlope:{value:10},uXTalk:{value:0.012854}}});
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat);quad.frustumCulled=false;
  const quadScene=new THREE.Scene();quadScene.add(quad);const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const smoother=createEyeSmoother(),buf=new THREE.Vector2(),off=new THREE.Vector3();
  let state=null,on=false,unsub=[],beat=null,calibrated=false;

  async function loadCalibration(){
    const c=await api.calibration().catch(()=>null);
    if(!c?.data)return;
    const n=c.width*c.height,data=c.data instanceof Uint8Array?c.data:new Uint8Array(c.data);
    for(const [k,i] of [['uCalib0',0],['uCalib1',1]]){mat.uniforms[k].value.dispose();mat.uniforms[k].value=lut(data.subarray(i*n,(i+1)*n),c.width,c.height)}
    calibrated=true;
  }

  return {
    get on(){return on},
    get state(){return state},
    async start(){
      if(!api||on)return {ok:on};
      const r=await api.start().catch(()=>({ok:false}));
      if(!r?.ok)return r||{ok:false};
      on=true;state=null;
      unsub=[api.onState(s=>{state=s;onState(s)}),api.onEnded(why=>{if(!on)return;on=false;cleanup();onEnded(why)})];
      beat=setInterval(()=>api.beat(),1000);api.beat();
      if(!calibrated)loadCalibration();
      return r;
    },
    stop(){if(!on)return;on=false;cleanup();api?.stop().catch(()=>{})},
    // Draws the frame woven for the lens; false when there is nothing to weave with yet (draw it flat).
    render(scene,camera,focus){
      if(!on||!state?.connected)return false;
      renderer.getDrawingBufferSize(buf);
      const disp=state.display||{},panelW=disp.physResW||buf.x,panelH=disp.physResH||buf.y;
      const eyes=smoother.update(state,performance.now());
      const k=kooimaEyes({fovDeg:camera.fov,focus,near:camera.near,widthCm:disp.widthCm,heightCm:disp.heightCm,aspect:camera.aspect},eyes.left,eyes.right);
      camera.updateMatrixWorld();
      // The views at the size the runtime recommends (half the panel each way): the weave samples them.
      const vw=disp.recViewW||Math.round(buf.x/2),vh=disp.recViewH||Math.round(buf.y/2);
      if(eyesRT[0].width!==vw||eyesRT[0].height!==vh)for(const t of eyesRT)t.setSize(vw,vh);
      const prev=renderer.getRenderTarget();
      [k.left,k.right].forEach((e,i)=>{
        const c=cams[i];
        off.set(...e.offset).applyQuaternion(camera.quaternion);
        c.position.copy(camera.position).add(off);c.quaternion.copy(camera.quaternion);c.near=camera.near;c.far=camera.far;c.updateMatrixWorld();
        const f=e.frustum;c.projectionMatrix.makePerspective(f.left,f.right,f.top,f.bottom,camera.near,camera.far);c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
        renderer.setRenderTarget(eyesRT[i]);renderer.clear();renderer.render(scene,c);
      });
      renderer.setRenderTarget(prev);
      const u=mat.uniforms,w=weaveUniforms(state.weaveCorners,panelW);
      u.uResolution.value.set(buf.x,buf.y);u.uPanel.value.set(panelW,panelH);u.uOrigin.value.set(0,0); // full screen: the canvas starts at the panel's corner
      u.uCorners.value=w&&calibrated?1:0;
      if(w){u.uA2.value.set(...w.a2);u.uTL.value.set(...w.a35.tl);u.uTR.value.set(...w.a35.tr);u.uBL.value.set(...w.a35.bl);u.uBR.value.set(...w.a35.br);u.uDPhaseDx.value=w.dPhaseDx}
      const o=state.optics||{};
      u.uWeaverMm.value.set(...(state.weavePosMm||[0,0,600]));u.uDotPitchMm.value=(disp.dotPitchCm||0.01554)*10;
      u.uPx.value=o.px||1.8;u.uSlant.value=o.slant||0.29;u.uDoN.value=o.doN||1.5;u.uSlope.value=o.viewFilterSlope||10;u.uXTalk.value=o.xtalkFactor??0.012854;
      const tm=renderer.toneMapping;renderer.toneMapping=THREE.NoToneMapping;
      renderer.render(quadScene,quadCam);
      renderer.toneMapping=tm;
      return true;
    },
    dispose(){this.stop();for(const t of eyesRT)t.dispose();mat.uniforms.uCalib0.value.dispose();mat.uniforms.uCalib1.value.dispose();mat.dispose();quad.geometry.dispose()},
  };
  function cleanup(){clearInterval(beat);beat=null;for(const f of unsub)f?.();unsub=[];state=null}
}
