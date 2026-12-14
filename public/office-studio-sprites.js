// Pixel counterparts of office-mascots.js, using its exact model-family keys.
import {tint} from './office-studio-art.js';
const ink='#172e29',white='#fff7de',eye='#281f25';
export function mascot(b,kind,frame,color){
  const {rect:r,oval:o,line:l,poly}=b;
  const blink=frame===2;
  const box=(x,y,w,h,c,shade=tint(c,-39))=>{
    r(x,y,w,h,ink);r(x+1,y+1,w-2,h-2,shade);r(x+1,y+1,w-4,h-4,c);r(x+2,y+1,w-5,1,tint(c,41));
  };
  if(kind==='claude'){
    const c='#eb8159';
    for(let i=0;i<4;i++)box(-13+i*7,-9,5,(i+frame)%2?9:8,c);
    box(-21,-20,42,8,c);box(-16,-29,32,23,c);
    r(-15,-27,29,3,'#ffa77b');r(-13,-26,10,1,'#ffd397');
    for(const s of [-1,1]){
      if(blink)r(s*7-3,-19,6,2,eye);
      else for(const i of [-1,0,1])r(s*(6+Math.abs(i)*3)-2,-19+3*i,4,3,eye);
      r(s*10-2,-13,4,2,'#c65741');
    }
  }else if(kind==='openai'){
    const c='#388bed';
    for(const s of [-1,1]){box(s*4-3,-10,6,10,c);box(s*9-3,-16+(frame===1?2:0),6,7,c)}
    box(-7,-18,14,13,c);
    for(let i=0;i<3;i++)for(const [x,y,a] of [[-11,-21,8],[10,-22,9],[3,-28,10],[-5,-28,9],[0,-21,13]])
      o(x,y-i,a-i,a-1-i,[ink,'#265fb3',c][i]);
    r(-10,-31,4,2,'#9bd9ff');r(-7,-34,6,2,'#9bd9ff');r(0,-36,6,2,'#9bd9ff');
    box(-12,-28,24,14,'#162a42','#162238');
    l(-7,-25,-4,-22,'#a1ecff',2);l(-4,-22,-7,-19,'#a1ecff',2);
    if(!blink)r(0,-20,7,2,white);
  }else if(kind==='gemini'){
    for(let y=-21;y<=21;y++){
      const w=Math.round(21*(1-Math.sqrt(Math.abs(y)/21))**2+3*(1-Math.abs(y)/21));
      const fill=y<-10?'#bc91fa':y<-5?'#a57ff5':y<0?'#8c70f5':y<6?'#5875ec':y<11?'#438aee':'#4fb4f7';
      r(-w-2,y-22,w*2+5,1,'#2b3463');r(-w,y-22,w*2+1,1,fill);
      if(w>1)r(-w,y-22,2,1,'#b7dcff');
    }
    poly([[0,-33],[2,-24],[12,-22],[2,-20],[0,-12],[-2,-20],[-12,-22],[-2,-24]],'#d2efff');
    r(-2,-24,5,5,white);
    for(const [x,y] of [[12,-36],[-14,-11]]){r(x-3,y,7,1,white);r(x,y-3,1,7,white)}
  }else if(kind==='deepseek'){
    box(-17,-23,28,19,'#556ff8');box(-12,-27,18,8,'#637eff');
    box(9,-19,9,10,'#425fe8');box(14,-27,6,13,'#5378ff');box(11,-30,12,6,'#648bff');
    r(-15,-11,23,5,white);r(-12,-7,18,3,white);o(-10,-17,4,4,white);o(-11,-17,2,blink?1:3,ink);
  }else if(kind==='meta'){
    for(const [size,c] of [[7,'#192957'],[5,'#2977ee'],[2,'#73bbff']])
      for(let i=0;i<150;i++){const a=i*Math.PI/75;r(15*Math.sin(a)-size/2,-18+9*Math.sin(2*a)-size/2,size,size,c)}
  }else if(kind==='cursor'){
    for(const s of [-1,1])box(s*12-5,-13,10,13,'#293438');
    box(-13,-17,26,11,'#e5ede8');box(-9,-28,18,14,'#232936');r(-8,-27,15,3,white);
    for(const s of [-1,1])r(s*4-1,-22,3,blink?1:5,'#a3ecff');
    r(-6,-33,2,5,ink);box(-8,-36,6,5,white);
  }else if(kind==='chief'||kind==='automation'||kind==='team'){
    const gold=kind==='chief'?'#f7b946':kind==='team'?'#62b7cb':'#8fb98b';
    for(const s of [-1,1]){box(s*5-3,-10,6,10,ink);box(s*12-3,-19,6,11,gold)}
    box(-9,-21,18,15,white);box(-13,-36,26,18,white);r(-10,-32,20,10,ink);
    for(const s of [-1,1])r(s*5-1,-30,3,blink?1:5,'#b3f7d3');
    if(kind==='chief'){box(5,-20,12,16,'#ca8d32');r(7,-17,8,11,white);r(9,-19,5,3,ink)}
    else{r(-1,-41,2,6,ink);o(0,-41,3,3,ink);o(0,-41,2,2,gold);r(-4,-15,8,4,gold)}
  }else{
    const c=kind==='grok'?'#282936':color||'#629972';
    o(0,-17,17,16,ink);o(0,-17,16,15,tint(c,-20));o(-2,-20,14,12,c);
    r(-10,-27,5,2,tint(c,60));r(-6,-29,5,2,tint(c,60));
    for(const s of [-1,1])o(s*5,-17,2,blink?1:5,white);
  }
}

// Four poses per facing. Feet, arms and the back of the head read separately at walking scale.
export function person(b,look,frame,back,wave){
  const {rect:r,oval:o,line:l}=b;
  const {skin,hairColor:hair,topColor:shirt,bottomsColor:pants,shoesColor:shoe,accent}=look;
  const edge=tint(hair,-27),dark=tint(shirt,-40),shadow=tint(skin,-35);
  const step=frame===1?1:frame===3?-1:0;
  for(const s of [-1,1]){
    const x=s*5+s*step*2-4,y=Math.min(0,s*step*3);
    r(x,-15,8,15+y,ink);r(x+1,-14,6,10+y,pants);r(x+2,-12,2,7+y,tint(pants,24));
    r(x,-5+y,10,5,ink);r(x+1,-4+y,8,3,shoe);r(x+1,-2+y,7,1,'#eadfbf');
  }
  const dy=step?-1:0;
  b.g.save();b.g.translate(0,dy);
  r(-10,-28,20,15,ink);r(-8,-30,16,19,ink);r(-8,-27,16,14,dark);r(-5,-28,12,13,shirt);
  r(-3,-27,9,1,tint(shirt,32));r(-6,-15,13,1,tint(shirt,22));
  if(look.pattern==='stripes'||look.pattern==='band')for(const y of [-22,-18])r(-7,y,15,2,accent);
  if(look.top==='hoodie'||look.top==='blazer'){r(1,-26,1,12,ink);r(4,-26,1,5,white);r(-2,-26,1,5,white)}
  if(look.pattern==='badge')r(4,-22,3,3,accent);
  for(const s of [-1,1]){
    const x=s===-1?-13:7,y=s*step*2;
    r(x,-24+y,6,11,ink);r(x+1,-26+y,4,14,ink);r(x+1,-24+y,4,7,s===1?shirt:dark);r(x+1,-17+y,4,4,skin);
    r(x+1,-17+y,4,1,shadow);r(x+1,-23+y,2,3,tint(shirt,21));
    if(s===1&&wave){r(x+4,-33,6,15,ink);r(x+5,-32,4,8,skin);r(x+5,-24,4,5,shirt)}
  }
  r(-4,-32,9,6,ink);r(-3,-32,7,6,shadow);
  const big=look.hair==='afro'||look.hair==='curly';
  if(['long','braids','ponytail','bob'].includes(look.hair)){o(-6,-33,7,12,edge);o(-8,-33,4,11,hair)}
  o(0,-38,12,12,ink);o(1,-37,11,10,shadow);r(-8,-42,20,12,skin);r(-6,-30,15,3,shadow);r(-6,-30,14,2,skin);
  if(!back){
    o(-10,-35,3,3,ink);o(-9,-35,3,2,shadow);
    for(const x of [-2,7]){
      r(x-1,-39,4,1,edge);r(x-1,-37,4,4,white);r(x,-37,3,4,eye);r(x,-37,1,1,white);
      r(x-2,-32,3,1,shadow);
      if(look.glasses!=='none'){r(x-3,-39,8,1,ink);r(x-3,-33,8,1,ink);r(x-3,-39,1,6,ink);r(x+4,-39,1,6,ink)}
    }
    if(look.beard!=='none')r(-3,-31,11,3,hair);
    r(2,-30,4,1,edge);r(6,-31,1,1,edge);r(-5,-32,3,1,'#cb795d');
  }
  if(look.hair!=='bald'){
    const cut=look.hair==='buzz'?3:0;
    o(-1,-44-cut,12+Number(big)*2,8,edge);o(-1,-44-cut,11+Number(big)*2,7,hair);
    r(-12,-45,5,10,edge);r(-11,-44,5,7,hair);
    for(const [x,y] of [[-10,-49],[-6,-52],[-2,-51],[3,-52],[7,-50]]){r(x,y-cut,4,3,edge);r(x,y+1-cut,3,3,hair)}
    if(big)for(let i=0;i<5;i++)o(-10+i*5,-48+(i%2)*2,4,4,hair);
    if(back){o(-1,-39,11,11,hair);r(-10,-38,18,7,hair)}
    else{r(-5,-42,5,5-cut,hair);r(0,-42,3,3,hair);r(4,-41,5,1,hair)}
    r(-7,-48,7,2,tint(hair,34));r(-9,-46,4,2,tint(hair,29));r(1,-49,4,1,tint(hair,29));
    if(look.hair==='bun')o(-7,-52,6,5,hair);
  }
  if(look.hat!=='none'){
    const hat=look.hatColor;
    if(look.hat==='headphones'){l(-10,-46,-10,-40,ink,3);r(-13,-42,6,9,ink);r(-12,-41,4,7,hat)}
    else{o(-1,-47,13,7,ink);o(-1,-47,12,6,hat);r(-12,-46,look.hat==='cap'?29:24,4,ink);r(-11,-45,23,2,tint(hat,23))}
  }
  b.g.restore();
}

// Small animated props use the same activityKind as the session panel and yacht.
export function activity(b,task,time){
  const {g,rect:r,line:l,oval:o}=b;
  const beat=Math.floor(time*3)%4;
  g.save();g.translate(19,-9);
  if(task==='edit'){
    r(-8,-4,17,8,ink);r(-7,-3,15,5,'#a8b9a6');
    for(let y=0;y<2;y++)for(let i=0;i<5;i++)r(-6+3*i,-3+y*3,2,2,beat===i+y?'#f9be52':white);
  }else if(task==='read'){
    for(const s of [-1,1]){
      r(6*s-5,-8,11,12,ink);r(5*s-4,-9,9,11,white);
      for(let i=0;i<3;i++)r(5*s-3,i*3-7,6,1,'#a69373');
    }
    l(0,2,beat-2,-9,ink);r(1,0,2,4,'#c05440');
  }else if(task==='search'){
    g.translate(beat-2,0);l(-1,-2,4,3,ink,4);
    o(-3,-6,7,7,ink);o(-3,-6,5,5,'#78bbc6');l(-6,-7,-4,-9,white,2);
  }else if(task==='run'){
    r(-10,-10,20,14,ink);r(-9,-9,18,12,'#203236');
    l(-7,-7,-4,-4,'#88ffb1',2);l(-4,-4,-7,-1,'#88ffb1',2);
    if(beat<3)r(0,0,6,2,white);
  }else if(task==='test'){
    r(-4,-10,9,13,ink);r(-3,-9,7,11,white);r(-6,-12,13,3,ink);
    r(-2,-4,5,6,'#58b875');r(-2,-4-beat*4,2,2,'#acff89');r(1,-14+beat,2,2,'#dafa96');
  }else if(task==='web'){
    o(0,-4,8,8,ink);o(0,-4,7,7,'#5b98da');
    for(let i=0;i<3;i++)r(-6+(beat+i*4)%10,-8+i*3,5,3,'#8adb87');
    r(-4,-9,2,1,white);
  }else if(task==='think'){
    for(let i=0;i<3;i++)o(i*5-3,-4,2,2,i===beat?white:ink);
  }
  g.restore();
}
