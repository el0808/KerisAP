import {pi,abs,min,max,bound,mix,curve,wrap} from './math.js'
import {axis,rubber,advanceAxis,ground,ceiling,lower,upper} from './physics.js'

// A drag belongs to the current canvas only. Delegate input to the stable
// panel so rebuilding controls never adds listeners to discarded DOM nodes.
export function mountOrbit({shell,on,design,angles,turn,begin,paint,finish,tap,reset}){
 let drag=null,spin=null,orbitFrame=0
 function advance(d,now){
  let elapsed=bound(now-d.time,0,6000)
  d.time=max(now,d.time)
  const rate=2/design.weight,tau=design.inertia
  let [yaw,pitch]=angles()
  while(elapsed>.0001){
   const dt=min(8,elapsed)
   yaw=advanceAxis(d.h,yaw,dt,rate,tau,false)
   pitch=advanceAxis(d.v,pitch,dt,rate,tau*.65,true)
   elapsed-=dt
  }
  setAngles(yaw,pitch)
 }
 function scheduleOrbit(){
  if(!orbitFrame)orbitFrame=requestAnimationFrame(orbitTick)
 }
 function cancelOrbit(){
  if(orbitFrame)cancelAnimationFrame(orbitFrame)
  orbitFrame=0
  spin=null
  if(drag){
   const {area,capture,id}=drag
   drag=null
   area.classList.remove('orbiting')
   if(capture.hasPointerCapture(id))capture.releasePointerCapture(id)
  }
 }
 function setAngles(yaw,pitch){
  turn(wrap(yaw),bound(pitch,ground,ceiling))
 }
 function finishOrbit(){
  spin=null
  finish()
 }
 function orbitTick(now){
  orbitFrame=0
  const d=spin||drag
  if(!d||!d.moved)return
  advance(d,now)
  const stopped=a=>!a.returning&&abs(a.gap)<.0026&&abs(a.velocity)<.000020&&abs(a.coast)<.000015
  if(stopped(d.h)&&stopped(d.v)){
   const [yaw,pitch]=angles()
   setAngles(yaw+d.h.gap,pitch+d.v.gap)
   d.h.gap=d.v.gap=d.h.velocity=d.v.velocity=0
   if(spin){finishOrbit();return}
   paint(true,now)
   return
  }
  paint(true,now)
  scheduleOrbit()
 }
 function orbitStart(e){
  if(drag||e.button!==0||!e.isPrimary||e.target.closest('button'))return
  const area=e.target.closest('.art')
  if(!area||document.hidden)return
  const canvas=area.querySelector('.threeMouse')
  const capture=e.target===canvas?canvas:area
  if(spin){cancelOrbit();finishOrbit()}
  drag={area,capture,id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),lastInput:e.timeStamp,vertical:false,h:axis(),v:axis(),moved:false,unit:pi/max(180,canvas.clientWidth*.95)}
  capture.setPointerCapture(e.pointerId)
  area.classList.add('orbiting')
  e.preventDefault()
 }
 function orbitSample(e){
  const d=drag
  if(!d||d.id!==e.pointerId)return
  const x=e.clientX-d.x,y=e.clientY-d.y
  if(!d.moved&&Math.hypot(x,y)<3)return
  if(!x&&!y)return
  if(!d.moved){
   d.moved=true
   begin()
  }
  // Only the target moves with the hand. The model itself always has mass.
  advance(d,performance.now())
  // Measure hand velocity separately from the lagging camera, including sparse pointer events.
  const dt=bound(e.timeStamp-d.lastInput,5,190)
  const blend=1-Math.exp(-dt/74)
  const dx=x*d.unit,dy=y*d.unit*.84
  d.h.rate=mix(d.h.rate,dx/dt,blend)
  d.v.rate=mix(d.v.rate,dy/dt,blend)
  d.lastInput=e.timeStamp
  d.vertical=d.vertical||abs(y)>.01
  d.h.gap+=dx
  const pitch=angles()[1]
  d.v.gap=rubber(pitch+d.v.gap,dy)-pitch
  d.x=e.clientX;d.y=e.clientY
  scheduleOrbit()
 }
 function orbitEnd(e){
  if(!drag||drag.id!==e.pointerId)return
  if(e.type==='pointerup')orbitSample(e)
  const d=drag
  cancelOrbit()
  if(!d.moved){
   if(e.type==='pointerup')tap(e,d.area)
   return
  }
  advance(d,performance.now())
  // A short gap before mouse-up is common on trackpads. A deliberate pause is a brake.
  const release=e.type==='pointercancel'?0:1-curve(68,245,max(0,e.timeStamp-d.lastInput))
  function launch(a,cap){
   const recent=.76*a.rate+.24*a.velocity
   const speed=abs(recent)
   return release*cap*Math.tanh(recent*1.27/cap)*curve(.00006,.0006,speed)
  }
  d.h.coast=launch(d.h,.0062)
  d.v.coast=launch(d.v,.00375)
  const goal=angles()[1]+d.v.gap
  if(d.vertical&&((goal<lower&&d.v.coast<=0)||(goal>upper&&d.v.coast>=0))){
   const edge=goal<lower?lower:upper
   const tip=rubber(goal,d.v.coast*96)
   d.v.returning={edge,offset:tip-edge,elapsed:0,delay:abs(d.v.coast)>.0002?95:0}
   d.v.coast=0
  }
  spin=d
  scheduleOrbit()
 }
 function resetView(e){
  if(e.target.closest('button')||!e.target.closest('.art'))return
  cancelOrbit()
  reset()
 }
 on(shell,'pointerdown',orbitStart)
 on(shell,'pointermove',orbitSample)
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(shell,type,orbitEnd)
 on(shell,'dblclick',resetView)
 return {cancel:cancelOrbit,moving:()=>!!drag?.moved||!!spin}
}
