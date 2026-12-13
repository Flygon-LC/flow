'use strict';
// Head filters for the eye-tracking bridge (sr-bridge.cjs). Pure: tested without the runtime.
// Ported from odyssey3d-starter's sr_bridge.py (MIT, github.com/mazeasdamien/odyssey3d-starter).

// One Euro filter (Casiez et al., CHI 2012) on a 3D point: strong smoothing while the head is still
// (the tracker's millimetre jitter, amplified by the prediction), light smoothing while it moves.
// Positions in mm, time in seconds.
class OneEuro{
  constructor(minCutoffHz,beta,dCutoffHz=1){this.minCutoff=minCutoffHz;this.beta=beta;this.dCutoff=dCutoffHz;this.t=null;this.x=[0,0,0];this.dx=[0,0,0]}
  static alpha(dt,cutoff){const tau=1/(2*Math.PI*cutoff);return 1/(1+tau/dt)}
  reset(){this.t=null}
  filter(t,x){
    if(this.t===null||t-this.t>0.3){this.t=t;this.x=[...x];this.dx=[0,0,0];return [...this.x]}
    const dt=t-this.t;if(dt<=0)return [...this.x];
    this.t=t;
    const ad=OneEuro.alpha(dt,this.dCutoff);
    for(let i=0;i<3;i++)this.dx[i]+=ad*((x[i]-this.x[i])/dt-this.dx[i]);
    const speed=Math.hypot(...this.dx),a=OneEuro.alpha(dt,this.minCutoff+this.beta*speed);
    for(let i=0;i<3;i++)this.x[i]+=a*(x[i]-this.x[i]);
    return [...this.x];
  }
}

// Where the mid-eye will be `lead` from now: the last tracked position plus a smoothed velocity times
// (the sample's age + lead). The tracker reports at 60 Hz; extrapolating by the sample's age turns its
// steps into smooth motion at 120 Hz. Depth (z) is the tracker's noisiest axis, so it is only filtered.
class HeadPredictor{
  constructor(){this.t=null;this.arrival=0;this.x=[0,0,0];this.v=[0,0,0]}
  add(t,x,arrival){
    if(this.t===null||t<this.t||t-this.t>0.2){this.t=t;this.arrival=arrival;this.x=[...x];this.v=[0,0,0];return}
    const dt=t-this.t;if(dt<0.002)return; // the same tracker sample delivered again
    const a=1/(1+1/(2*Math.PI*HeadPredictor.VELOCITY_CUTOFF_HZ*dt));
    for(let i=0;i<3;i++)this.v[i]+=a*((x[i]-this.x[i])/dt-this.v[i]);
    this.t=t;this.arrival=arrival;this.x=[...x];
  }
  predict(now,leadS){
    if(this.t===null)return null;
    const speed=Math.hypot(...this.v),k=speed<=HeadPredictor.MAX_SPEED_MM_S?1:HeadPredictor.MAX_SPEED_MM_S/speed;
    const ahead=Math.min(HeadPredictor.MAX_AHEAD_S,leadS+Math.min(HeadPredictor.MAX_SAMPLE_AGE_S,Math.max(0,now-this.arrival)));
    return this.x.map((v,i)=>v+this.v[i]*k*HeadPredictor.AXIS_GAIN[i]*ahead);
  }
}
HeadPredictor.VELOCITY_CUTOFF_HZ=5;HeadPredictor.MAX_SPEED_MM_S=1500;HeadPredictor.MAX_AHEAD_S=0.15;HeadPredictor.AXIS_GAIN=[1,1,0];HeadPredictor.MAX_SAMPLE_AGE_S=0.025;

// One eye-pair sample from the tracker: a face (IPD 25–100 mm, over 15 cm away), nobody (the runtime's
// default viewing position for both eyes), or noise.
function classifyEyePair(l,r){
  const ipd=Math.hypot(r[0]-l[0],r[1]-l[1],r[2]-l[2]);
  if(l[2]>150&&r[2]>150&&ipd>=25&&ipd<=100)return {kind:'face',ipd};
  if(l[2]>150&&ipd<5)return {kind:'nobody',ipd};
  return {kind:'noise',ipd};
}

module.exports={OneEuro,HeadPredictor,classifyEyePair};
