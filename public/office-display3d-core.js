// Glasses-free 3D for the 3D office (office-display3d.js): the maths, without WebGL. Eye positions come
// from the Flow desktop app's eye-tracking bridge (apps/desktop), in millimetres from the centre of the
// panel (+x right, +y up, +z towards the viewer). Ported from odyssey3d-starter (MIT,
// github.com/mazeasdamien/odyssey3d-starter): kooima-camera.ts, sr-client.ts, stereo-composer.ts.

// Where the head is expected: 60 cm in front of the screen's centre.
export const NOMINAL_EYE_M=0.6;

// Smooths the tracked eyes for the two views: the predicted, filtered mid-eye ± half a slowly learnt
// IPD along a smoothed eye direction (kept level). The tracker's raw eye separation jumps during fast
// moves, and taken as measured it shook the stereo.
export function createEyeSmoother(){
  const L=[-31.5,0,600],R=[31.5,0,600],M=[0,0,600],dir=[1,0,0];
  let last=0,ipd=63,samples=0,rejects=0,started=false;
  return {
    update(s,nowMs){
      const dt=Math.min(100,Math.max(0,started?nowMs-last:100));last=nowMs;
      const ahead=[0,1,2].map(i=>{const d=s.weavePosMm[i]-s.weaverPosMm[i];return Number.isFinite(d)&&Math.abs(d)<150?d:0});
      const hx=s.rightEyeMm[0]-s.leftEyeMm[0],hy=s.rightEyeMm[1]-s.leftEyeMm[1],hz=s.rightEyeMm[2]-s.leftEyeMm[2],len=Math.hypot(hx,hy,hz);
      if(s.tracking&&len>40&&len<90){
        const learning=samples<60;
        if(learning||Math.abs(len-ipd)<6){
          ipd+=(len-ipd)*(learning?0.1:1-Math.exp(-dt/2000));samples++;rejects=0;
          const a=1-Math.exp(-dt/20);
          dir[0]+=(hx/len-dir[0])*a;dir[1]=0;dir[2]+=(hz/len-dir[2])*a;
          const n=Math.hypot(...dir)||1;for(let i=0;i<3;i++)dir[i]/=n;
        }else if(++rejects>120)samples=0; // someone else: learn again
      }
      const half=ipd/2,a=started?1-Math.exp(-dt/12):1;started=true;
      for(let i=0;i<3;i++){
        const mid=s.weaverPosMm[i]+ahead[i];
        L[i]+=(mid-dir[i]*half-L[i])*a;R[i]+=(mid+dir[i]*half-R[i])*a;M[i]+=(mid-M[i])*a;
      }
      return {left:L,right:R,mid:M};
    },
  };
}

// The two eye cameras (Kooima's generalised perspective projection). The physical screen becomes a window
// in the world at `focus` in front of the office camera, as wide as the camera sees there; each eye is
// the physical eye times one factor on all axes (so the scene stays put while the head moves, and you
// look around it), the nominal head landing on the office camera itself.
// Returns per eye: its offset in the camera's frame (right, up, back) and its frustum at `near`.
export function kooimaEyes({fovDeg,focus,near,widthCm,heightCm,aspect},leftMm,rightMm){
  const dist=Math.max(0.25,focus);
  const screenH=2*dist*Math.tan(fovDeg*Math.PI/360);
  const physAspect=widthCm>1&&heightCm>1?widthCm/heightCm:aspect||16/9;
  const screenW=screenH*physAspect;
  const k=dist/NOMINAL_EYE_M;
  const virt=e=>[k*e[0]*0.001,k*e[1]*0.001,k*Math.max(0.25,e[2]*0.001)];
  let l=virt(leftMm),r=virt(rightMm);
  const ipd=Math.hypot(rightMm[0]-leftMm[0],rightMm[1]-leftMm[1],rightMm[2]-leftMm[2])*0.001;
  if(!(ipd>0.03&&ipd<0.12)){const m=l.map((v,i)=>(v+r[i])/2),h=0.0315*k;l=[m[0]-h,m[1],m[2]];r=[m[0]+h,m[1],m[2]]}
  const eye=p=>{
    // The eye sits at p relative to the screen's centre, which is `dist` in front of the camera.
    const z=Math.max(0.2,p[2]),s=near/Math.max(0.05,z);
    return {offset:[p[0],p[1],p[2]-dist],frustum:{left:(-screenW/2-p[0])*s,right:(screenW/2-p[0])*s,bottom:(-screenH/2-p[1])*s,top:(screenH/2-p[1])*s}};
  };
  return {left:eye(l),right:eye(r),screenW,screenH,scale:k};
}

// The weave shader's per-corner uniforms from the bridge's weaveCorners ([a2.x, a3.z, a3.w, a5.x, a5.y]
// at each corner of the panel). a2 is reduced by its whole part, so float precision stays on the phase.
export function weaveUniforms(c,panelW){
  if(!c?.valid)return null;
  const base=Math.floor(c.tl[0]);
  return {
    a2:[c.tl[0]-base,c.tr[0]-base,c.bl[0]-base,c.br[0]-base],
    a35:{tl:c.tl.slice(1),tr:c.tr.slice(1),bl:c.bl.slice(1),br:c.br.slice(1)},
    // d(phase)/dx per panel pixel: the lens term (a2) plus the view-dependent term (a5.x).
    dPhaseDx:(c.tr[0]-c.tl[0]+(c.tr[3]-c.tl[3]))/Math.max(1,panelW),
  };
}

// The share of the LEFT view a subpixel at this lens phase shows: a trapezoid over the lens cycle.
export function leftShare(phase,slope=10){
  const p=((phase+0.25)%1+1)%1,t=2*p-1;
  return Math.min(1,Math.max(0,-Math.abs(t)*slope+slope*0.5+0.5));
}
