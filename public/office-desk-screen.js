// Yacht monitors are part of the scene (including stereo). Only a visible monitor
// gets a texture. It is repainted on a change, never on every animation frame.
import * as THREE from './vendor/three/three.module.min.js';
import {reviewsOf,RESULTS} from './office-review-core.js';
import {batch} from './office-batch.js';
import {shownKind} from './office-activity.js';

// A teak writing desk with a brass edge, navy cabinet and a little potted plant.
// The whole workstation shares one static mesh across desks. Only its display changes.
export function deskFurniture(){
  const b=batch(),navy='#253c4a',brass='#dbaa5f',trim='#172833',ivory='#faf3df';
  b.box(0,0,1.7,.8,.68,.76,'#a36542',0,{top:'#daa16a',bottom:true})
    .box(0,0,1.67,.78,.66,.68,brass)
    .box(0,-.31,1.52,.06,.24,.66,navy)
    .box(-.73,0,.07,.68,.02,.66,navy)
    .box(.61,0,.37,.68,.025,.66,navy);
  for(let i=0;i<3;i++){
    const y=.08+i*.19;
    b.box(.61,.35,.32,.02,y,y+.165,'#33515e').box(.61,.37,.14,.02,y+.09,y+.113,brass);
  }
  b.box(0,-.22,.38,.2,.76,.783,trim)
    .box(0,-.25,.115,.07,.78,.9,navy)
    .box(0,-.25,1.2,.07,.87,1.57,trim,0,{bottom:true})
    .flat(.09,.19,1.14,.37,.762,'#325159')
    .box(0,.27,.62,.2,.763,.785,trim)
    .box(.45,.21,.1,.16,.763,.806,ivory);
  for(let row=0;row<3;row++)for(let col=0;col<10;col++)
    b.flat((col-4.5)*.058,.215+row*.055,.049,.04,.787,row===2&&col===9?brass:'#b0c0bc');
  b.prism(-.7,-.165,.76,.925,.085,.105,9,ivory,'#714933')
    .prism(-.7,-.165,.92,1.21,.09,0,6,'#449669')
    .prism(-.65,-.13,.92,1.1,.063,0,6,'#71b36c')
    .prism(-.76,-.18,.92,1.12,.067,0,6,'#367958')
    .prism(.71,-.125,.76,.91,.069,.075,10,ivory)
    .prism(.71,-.125,.91,.912,.059,.059,10,'#73452b');
  return b.mesh(new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));
}

const W=256,H=144;
const color={running:'#82e3ae',waiting:'#ffca69',idle:'#adbdc9'};
function paint(g,a,review,img){
  const result=RESULTS[review?.status];
  const title=a.private?'Private project':a.seat?.card?`#${a.seat.card.number} ${a.seat.card.title}`:a.title||'Agent';
  const line=(s,y,size,ink)=>{
    g.font=`bold ${size}px system-ui`;g.fillStyle=ink;
    let t=s.slice(0,32);
    while(t&&g.measureText(t+'…').width>W-28)t=t.slice(0,-1);
    g.fillText(t===s?s:t+'…',14,y);
  };
  g.fillStyle='#101f2a';g.fillRect(0,0,W,H);
  if(img){
    const scale=Math.min(W/img.width,(H-30)/img.height),w=img.width*scale,h=img.height*scale;
    g.drawImage(img,(W-w)/2,(H-30-h)/2,w,h);
  }else if(review?.image){
    g.fillStyle='#2b3c48';g.fillRect(6,6,W-12,H-42);
    line(review.title,64,19,'#d9e6e9');
  }else{
    line(title,36,23,'#fff');
    line(review?.title||(!a.private&&a.activity)||shownKind(a)[1],76,18,'#b0d2db');
  }
  g.fillStyle=result?.color||color[a.status];g.fillRect(0,H-31,W,31);
  line((result?.name||shownKind(a)[1]).toUpperCase(),H-8,18,'#102a34');
  // The lamp is live even while the screen holds an earlier result.
  g.fillStyle='#102a34';g.fillRect(W-29,H-25,19,19);
  g.fillStyle=color[a.status];g.fillRect(W-25,H-21,11,11);
}

export function deskScreen(mesh,desk,images){
  let ctx,from,previous,thumb,signature,began=0;
  const mat=mesh.material;
  mesh.userData.own=true;
  mesh.userData.dispose=()=>mat.map?.dispose();
  mesh.onBeforeRender=()=>{
    const a=desk.userData.agent,review=reviewsOf(a)[0],img=review?.image?images.image(a):null;
    if(previous!==a||thumb!==img){
      previous=a;thumb=img;
      const next=JSON.stringify([a.private,a.title,a.activity,a.activityKind,a.status,a.seat?.card,review?.id,!!img]);
      if(next!==signature){
        if(!ctx){
          const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
          ctx=canvas.getContext('2d');
          mat.map=new THREE.CanvasTexture(canvas);mat.map.colorSpace=THREE.SRGBColorSpace;mat.needsUpdate=true;
        }else if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
          from??=ctx.canvas.cloneNode();from.getContext('2d').drawImage(ctx.canvas,0,0);began=performance.now();
        }
        signature=next;
      }else if(!began)return;
    }else if(!began)return;
    paint(ctx,a,review,img);
    if(began){
      ctx.globalAlpha=Math.max(0,1-(performance.now()-began)/180);
      if(ctx.globalAlpha>0)ctx.drawImage(from,0,0);
      else{began=0;from=null}
      ctx.globalAlpha=1;
    }
    mat.map.needsUpdate=true;
  };
}
