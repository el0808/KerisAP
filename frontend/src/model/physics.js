import {pi,min,max,bound,curve} from './math.js'
 // Angular displacement is integrated independently of pointer and display rates.
 const rad=pi/180,ground=1*rad,ceiling=pi/2,lower=11*rad,upper=82*rad
 function axis(){return {gap:0,velocity:0,coast:0,glideTime:0,rate:0,returning:null}}
 // Give the last few degrees increasing resistance without allowing the camera below the floor.
 function rubber(p,delta){
  if(delta<0&&p+delta<lower){
   const edge=min(p,lower),space=max(0,edge-ground)
   return ground+space*Math.exp((p+delta-edge)/(lower-ground))
  }
  if(delta>0&&p+delta>upper){
   const edge=max(p,upper),space=max(0,ceiling-edge)
   return ceiling-space*Math.exp((edge-p-delta)/(ceiling-upper))
  }
  return bound(p+delta,ground,ceiling)
 }
 function advanceAxis(a,pos,dt,rate,tau,vertical){
  // Add drag smoothly late in the glide, without altering the initial release or spring.
  if(a.coast!==0){
   const phase=(a.glideTime+dt*.5)/tau
   tau*=1-.36*curve(.55,1.75,phase)
   a.glideTime+=dt
  }
  const decay=Math.exp(-dt/tau)
  const carry=a.coast*tau*(1-decay)
  a.coast*=decay
  const goal=pos+a.gap
  let dest=goal+carry
  if(vertical){
   if(a.returning){
    const r=a.returning
    r.elapsed+=dt
    const t=max(0,r.elapsed-r.delay)/105
    dest=r.edge+r.offset*(1+t)*Math.exp(-t)
    if(t>10){dest=r.edge;a.returning=null}
   }else if(carry!==0){
    dest=rubber(goal,carry)
    if((dest<lower&&carry<0)||(dest>upper&&carry>0)){
     const edge=carry<0?lower:upper
     const tip=rubber(dest,a.coast*96)
     a.returning={edge,offset:tip-edge,elapsed:0,delay:95}
     a.coast=0
     dest=tip
    }
   }
  }
  const distance=(goal+dest)*.5-pos
  const fall=Math.exp(-rate*dt),force=rate*distance-a.velocity
  const shift=distance*(1-fall)-force*dt*fall
  a.velocity=(a.velocity+rate*force*dt)*fall
  const next=vertical?bound(pos+shift,ground,ceiling):pos+shift
  if(vertical&&next!==pos+shift)a.velocity=0
  a.gap=dest-next
  return next
 }
export {axis,rubber,advanceAxis,ground,ceiling,lower,upper}
