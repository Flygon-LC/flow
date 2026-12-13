// 3D display mode: the office drawn as half side-by-side stereo (a left-eye and a right-eye view, each squeezed
// into half the width) for glasses-free 3D monitors such as Samsung's Odyssey 3D. The monitor's own hub
// stretches each half back to full width and shows one to each eye, so it needs the window full screen and its
// "Side by side" 3D mode picked. Zero parallax sits at your own avatar: what is behind you goes into the
// screen, what is between you and the camera comes out of it.
const DEPTH_KEY='flow.office.stereoDepth';
// Eye separation in world units (metres) at depth 1: a real interocular distance.
export const EYE_SEP=0.064;
export const DEPTH_MIN=0.5,DEPTH_MAX=4,DEPTH_DEFAULT=1.5;

export const clampDepth=d=>{const n=Number(d);return Number.isFinite(n)?Math.min(DEPTH_MAX,Math.max(DEPTH_MIN,n)):DEPTH_DEFAULT};

// The two eye viewports of a w×h canvas, left eye first (CSS pixels; three.js viewports start bottom left).
export function sbsViewports(w,h){const half=Math.floor(w/2);return [{x:0,y:0,w:half,h},{x:half,y:0,w:w-half,h}]}

// A click on either half lands where it would on the full-width picture: the x the 2D view would have had.
export function stereoPointerX(x,width){const half=width/2;if(!(half>0))return x;const local=x>=half?x-half:x;return Math.min(width,Math.max(0,local*2))}

export function loadDepth(){try{const v=localStorage.getItem(DEPTH_KEY);if(v!=null)return clampDepth(v)}catch{}return DEPTH_DEFAULT}
export function saveDepth(d){try{localStorage.setItem(DEPTH_KEY,String(clampDepth(d)))}catch{}}

export function createStereo(THREE,renderer){
  const eyes=new THREE.StereoCamera(),size=new THREE.Vector2();
  // aspect 1: each eye keeps the full screen's field of view, squeezed into its half (half SBS).
  eyes.aspect=1;
  let depth=loadDepth();
  return {
    get depth(){return depth},
    setDepth(d){depth=clampDepth(d);saveDepth(depth)},
    // focus: the distance from the camera to the plane that should sit on the screen surface.
    render(scene,camera,focus){
      camera.updateMatrixWorld();
      const prevFocus=camera.focus;
      camera.focus=Math.max(camera.near*4,Number.isFinite(focus)&&focus>0?focus:prevFocus);
      eyes.eyeSep=EYE_SEP*depth;
      eyes.update(camera);
      renderer.getSize(size);
      const [l,r]=sbsViewports(size.x,size.y);
      renderer.setScissorTest(true);
      for(const [v,cam] of [[l,eyes.cameraL],[r,eyes.cameraR]]){renderer.setScissor(v.x,v.y,v.w,v.h);renderer.setViewport(v.x,v.y,v.w,v.h);renderer.render(scene,cam)}
      renderer.setScissorTest(false);renderer.setViewport(0,0,size.x,size.y);
      camera.focus=prevFocus;
    },
  };
}
