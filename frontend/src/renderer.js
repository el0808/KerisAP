import {feature,physicalKey,poseFor} from './features'
import {emblem} from './artwork.js'
import {pi,sin,cos,abs,min,max,bound,mix,curve,wrap} from './model/math.js'
import {initGPU} from './model/gpu.js'
import {createSoftware} from './model/software.js'
import {makeHalo} from './model/halo.js'
import {createSpots} from './model/spots.js'
import {mountOrbit} from './model/orbit.js'

export function makeViewer({s,get,shell,design,tints,on,overview=()=>false,showQuick,hideQuick,canSpot=()=>true}){
 let cv=document.createElement('canvas'),gpu=null,software,lastView=''
 const canTrigger=()=>s.tab===feature.lighting&&!s.prefs&&!overview()&&get()?.light==='react'&&get().intensity>0
 function identify(){
  const trigger=canTrigger()
  cv.className='threeMouse'
  cv.setAttribute('role',trigger?'button':'img')
  cv.setAttribute('aria-label',trigger?'预览 Logo 触发灯效':'ROG Keris Wireless AimPoint V7 整机模型，拖动旋转，双击复位')
  cv.style.pointerEvents=trigger?'auto':''
  cv.style.cursor=trigger?'pointer':''
  if(trigger){
   cv.tabIndex=0
   cv.title='点击预览 Logo 触发灯效'
  }else{
   cv.removeAttribute('tabindex')
   cv.removeAttribute('title')
  }
 }
 function useSoftware(){
  gpu?.cancelIdle()
  const previous=cv;gpu=null;cv=document.createElement('canvas');identify()
  software=createSoftware(cv,s,design);N=0;lastView='';previous.replaceWith(cv)
 }
 function prepare(){
  try{gpu=initGPU(cv,design,emblem)}catch(error){console.warn('3D acceleration unavailable',error.message)}
  if(!gpu)return useSoftware()
  cv.addEventListener('webglcontextlost',()=>{
   if(!gpu)return
   useSoftware()
   paint()
  },{once:true})
 }
 const bloom=document.createElement('canvas')
 bloom.className='energyGlow';bloom.setAttribute('aria-hidden','true');bloom.hidden=true
 let N=0,sinY,cosY,sinE,cosE,zoom,persp=430,glass=0,keys=0,lights=0,cell=0,chip=0
 let glowColor=[56,161,255],lightPower=.8,lightTime=0,selected=1,motion=0,viewTab=-1,intro=true
 let pose=[pi*.75,.63,0,0,0,0,0,1,0]
 const motionPreference=matchMedia('(prefers-reduced-motion: reduce)')
 let reduced=motionPreference.matches
 function project(x,y,z){
  z-=17
  let dy=-sinY*x+cosY*y,depth=dy*cosE+z*sinE
  let p=zoom*persp/(persp-depth)
  return [N*.5+(cosY*x+sinY*y)*p,N*.5+(dy*sinE-z*cosE)*p,depth]
 }

 const energyPass=makeHalo(bloom)
 const {positionSpots,hit:spotAt,stop:stopSpots}=createSpots({shell,canSpot,overview,project,camera:()=>({cv,N,pose,sinE})})
 function updateLight(m,time){
  const col=m.color||tints[m.hue]||'#000000'
  glowColor=[1,3,5].map(k=>parseInt(col.slice(k,k+2),16))
  lightPower=!m.light||m.light==='off'||m.light==='unknown'?0:m.intensity/100
  if(animatesLogo(m))lightTime=time
  if(m.light==='breathing')lightPower*=.58+.42*sin(lightTime/495)
  if(m.light==='color-cycle')glowColor=[0,2.094,4.189].map(t=>125+123*sin(lightTime/670+t))
  if(m.light==='react'){
   const fade=pulseStart==null?0:pulseTimer?1:1-curve(30,540,time-pulseStart)
   lightPower*=fade
   if(!fade)pulseStart=null
  }
  if(m.light==='battery'&&s.batteryPct==null)lightPower=0
  if(m.light==='battery')glowColor=s.lowCharge?[255,18,48]:[45,248,147]
 }
 // Stable light effects only change the ink on the shell. Avoid measuring
 // and relaying out the room or the projected controls on animation ticks.
 function paintLight(time,quick=true){
  if(gpu&&!motion&&!orbit.moving()){
   const m=get()
   updateLight(m,time)
   if(gpu.relight(glowColor,lightPower,project)){
    lastView=''
    if(!animatesLogo(m)&&pulseStart===null)gpu.scheduleRelease()
    return
   }
  }
  paint(quick,time)
 }
 // Keep the display buffer stable. Reduce only the geometry viewport
 // during motion, aligning the half-size layers to whole pixels.
 function renderSize(css,quick){
  const dragging=orbit.moving()
  if(!gpu)return Math.round(quick||dragging?bound(css*1.55,390,650):bound(css*2.55,600,1120))
  return 4*Math.round(bound(css*2.65,660,1280)/4)
 }
 function viewportSize(){
  if(!gpu)return N
  const scale=orbit.moving() ? .75 : motion&&lateFrames>=2 ? .70 : 1
  return 4*Math.round(N*scale/4)
 }
 // Keep a fixed pivot 17 mm above the base. Bounds change as the mouse turns.
 function paint(quick=false,time=performance.now()){
  if(document.hidden||!cv.isConnected)return
  if(!gpu&&!software)prepare()
  const m=get()
  const css=cv.clientWidth||360
  const slotHeight=cv.parentElement.parentElement.clientHeight
  N=renderSize(css,quick)
  sinY=sin(pose[0]);cosY=cos(pose[0]);sinE=sin(pose[1]);cosE=cos(pose[1])
  keys=pose[2];lights=pose[3];glass=pose[4];cell=pose[5];chip=pose[6]
  const emit=!s.prefs&&!overview()&&s.tab===feature.power&&cell>.005&&s.batteryPct>0
  if(bloom.hidden===emit)bloom.hidden=!emit
  const room=shell.querySelector('.studio')
  room?.style.setProperty('--power',(design.beam/100)*(1-.60*glass))
  room?.style.setProperty('--overhead',curve(.42,.99,abs(sinE)))
  room?.style.setProperty('--floor',.32+.68*curve(-.28,.07,sinE))

  cv.parentElement.style.setProperty('--fit',String(1.28-.24*curve(.39,.94,abs(sinE))))
  const topZoom=min(1,slotHeight*1.03/max(1,css))
  const vertical=curve(.52,.96,abs(sinE))
  zoom=N/141*min(pose[7]*(design.size/100)*mix(1,topZoom,max(keys,vertical)),1.10)
  updateLight(m,time)
  const level=s.batteryPct==null?-1:s.batteryPct/100
  const viewport=viewportSize()
  const orient=[pose[0],pose[1],zoom,viewport,keys,lights,design.beam,design.satin].join(',')
  const id=[orient,glass,cell,chip,keys?selected:0,lightPower,...glowColor,glass?level:0,N,design.mirror].join(':')
  const ledStrength=(.15+.52*lights)*lightPower*(1-glass)
  const scene={level,viewport,lowCharge:s.lowCharge,N,pose,zoom,keys,lights,glass,cell,chip,selected,lightPower,glowColor,cosY,sinY,sinE,cosE,project,ledStrength,orient}
  if(emit)energyPass({...scene,s})
  positionMarkers(css)
  positionSpots(css)
  if(id!==lastView){
   lastView=id
   if(gpu)gpu.render(scene)
   else software(scene)
  }
  if(!motion&&!animatesLogo(m)&&pulseStart===null)gpu?.scheduleRelease()
 }
 function positionMarkers(css){
  for(const node of cv.parentElement.querySelectorAll('[data-mark]')){
   const i=Number(node.dataset.mark)
   const key=physicalKey(i)
   const side=pose[8],thumb=key.side
   const visible=thumb?max(sinE,sinY*cosE):sinE
   const opacity=curve(.62,.99,keys)*(thumb?1:1-curve(.09,.52,side))*curve(.03,.36,visible)
   node.hidden=opacity<.01
   node.style.pointerEvents=opacity>.52?'auto':'none'
   node.setAttribute('aria-pressed',String(i===selected))
   if(node.hidden)continue
   const [X,Y]=project(...key.anchor)
   const margin=min(N*.075,N*13/max(1,css))
   const rise=thumb?curve(.22,.96,side)*max(.175,48/css):0
   node.style.left=(100*bound(X,margin,N-margin)/N)+'%'
   node.style.top=(100*bound(Y-N*rise,margin,N-margin)/N)+'%'
   node.style.opacity=String(opacity)
   if(thumb){
    node.style.setProperty('--raise',rise*css+'px')
    node.style.setProperty('--leader',curve(.38,.82,side))
   }
  }
 }
 let lateFrames=0,lastMotionFrame=0
 let animation=0,start=0,from=pose.slice(),target=pose.slice(),last=0
 const angles=()=>[wrap(pose[0]),pose[1]]
 const orbit=mountOrbit({
  shell,on,design,angles,paint,
  begin(){
   cancelAnimationFrame(animation)
   animation=0
   if(motion)pose=[...angles(),...target.slice(2)]
   motion=0
  },
  turn(yaw,pitch){
   pose[0]=yaw
   pose[1]=pitch
   // Device reports may rebuild the panel before the coast finishes.
   // Keep its window-local pose synchronized without touching a draft.
   s.orbit=[yaw,pitch]
   target=pose.slice()
  },
  finish:()=>move(),
  reset(){
   s.orbit=null
   move(true)
  },
  tap(event,area){
   if(!s.collapsed||canTrigger())return
   if(s.quick>=0)return hideQuick()
   const rect=area.getBoundingClientRect()
   const hit=spotAt(event.clientX-rect.left,event.clientY-rect.top,max(21,cv.clientWidth*.069))
   if(hit)showQuick(hit.id)
  }
 })
 let pulseStart=null,pulseTimer=0
 function clearPulse(){
  clearTimeout(pulseTimer)
  pulseStart=null
  pulseTimer=0
 }
 function trigger(){
  if(!canTrigger()||document.hidden||!cv.isConnected)return
  clearPulse()
  pulseStart=performance.now()
  // A short on/off preview avoids animation under reduced motion and
  // repeated software rasterization when WebGL is unavailable.
  if(reduced||!gpu)pulseTimer=setTimeout(()=>{clearPulse();paintLight(performance.now(),false)},250)
  paintLight(pulseStart,!!motion)
  scheduleFrame()
 }
 on(shell,'click',ev=>{if(ev.target===cv&&!orbit.moving())trigger()})
 on(shell,'keydown',ev=>{
  if(ev.target!==cv||!canTrigger()||!['Enter',' '].includes(ev.key))return
  ev.preventDefault()
  if(!ev.repeat)trigger()
 })
 function animatesLogo(m){
  return !reduced&&!s.prefs&&(s.tab===feature.lighting||overview())&&m.intensity>0&&
   (m.light==='breathing'||m.light==='color-cycle')
 }
 function scheduleFrame(){
  if(animation||document.hidden||s.prefs||!cv.isConnected)return
  if(motion||animatesLogo(get())||pulseStart!=null&&!pulseTimer)animation=requestAnimationFrame(frame)
 }
 function frame(ts){
  animation=0
  if(!cv.isConnected||s.prefs||document.hidden)return
  if(motion){
   const p=bound((ts-start)/motion,0,1),f=p*p*p*(10+p*(6*p-15))
   // Keep the full geometry viewport while frames are on time. Only
   // downshift after consecutive missed frames, then hold until settled.
   const moving=from[0]!==target[0]||from[1]!==target[1]||from[7]!==target[7]
   if(lateFrames<2&&moving&&p<.75)lateFrames=ts-lastMotionFrame>25?lateFrames+1:0
   lastMotionFrame=ts
   pose=p===1?target.slice():from.map((x,i)=>mix(x,target[i],f))
   if(p===1)motion=0
   paint(!!motion,ts)
  }else{
   // Accept a slightly early display tick without accumulating drift.
   // Re-anchor after a missed tick instead of trying to catch up.
   const interval=gpu?1000/30:75
   const slack=gpu?4:1
   const elapsed=ts-last
   if(elapsed>=interval-slack){
    last=elapsed>interval+slack?ts:last+interval
    paintLight(ts)
   }
  }
  scheduleFrame()
 }
 function move(force=false){
  if(animation)cancelAnimationFrame(animation)
  animation=0
  if(!canTrigger())clearPulse()
  identify()
  const preset=poseFor(s.tab,selected)
  const next=s.orbit?[...s.orbit,...preset.slice(2)]:preset.slice()
  if(s.quick>=0)next[7]=1.056
  if(overview())next.fill(0,2,7)
  const materialChanged=next.slice(2,7).some((value,i)=>target[i+2]!==value)
  const needs=force||materialChanged||target[7]!==next[7]||viewTab!==s.tab||target[8]!==next[8]||abs(wrap(target[0]-next[0]))>.00001||abs(target[1]-next[1])>.00001
  if(needs){
   if(!motion||lateFrames<2)lateFrames=0
   from=pose.slice();target=next.slice()
   const turn=2*pi
   from[0]-=Math.round((from[0]-target[0])/turn)*turn
   const insideMapping=viewTab===feature.buttons&&s.tab===feature.buttons
   motion=intro||reduced?0:materialChanged&&s.tab===viewTab?440:force&&s.tab===viewTab?520:insideMapping?Math.max(220,Math.round(design.duration.side*Math.abs(target[8]-from[8])**.55)):s.tab===feature.buttons||viewTab===feature.buttons?design.duration.buttons:design.duration.page
   if(!motion)pose=target.slice()
   start=performance.now()
   lastMotionFrame=start
   viewTab=s.tab;intro=false
  }
  bloom.style.animationPlayState=document.hidden||s.prefs?'paused':''
  paint(!!motion)
  if(needs&&motion&&target[4]&&!document.hidden&&cv.isConnected)gpu?.reserveInterior(N)
  scheduleFrame()
 }
 function panelChanged(){
  if(orbit.moving()||motion)s.orbit=angles()
  orbit.cancel()
  move()
 }
 let showingPrefs=false
 function attach(force){
  orbit.cancel()
  // A route change restores a snapshot, not a new tab's camera animation.
  if(showingPrefs!==s.prefs){
   showingPrefs=s.prefs
   intro=true
   force=true
  }
  selected=s.mapKey
  let slot=shell.querySelector('.renderSlot')
  if(!slot)return
  if(cv.parentElement!==slot)slot.prepend(cv,bloom)
  move(force)
 }
 function choose(i){
  if(s.tab!==feature.buttons||s.prefs||selected===i||!physicalKey(i))return
  orbit.cancel()
  s.orbit=s.quick>=0?angles():null
  selected=s.mapKey=i
  shell.querySelectorAll('[data-maprow]').forEach(row=>{
   const active=+row.dataset.maprow===i
   row.classList.toggle('keyActive',active)
   row.querySelector('.mapPick').setAttribute('aria-pressed',String(active))
  })
  move()
 }
 let pending=0
 function queue(){
  if(!pending&&cv.isConnected&&!document.hidden)pending=requestAnimationFrame(()=>{pending=0;paint()})
 }
 function stop(){
  orbit.cancel()
  stopSpots()
  clearPulse()
  bloom.style.animationPlayState='paused'
  if(pending)cancelAnimationFrame(pending)
  if(animation)cancelAnimationFrame(animation)
  animation=pending=0
  gpu?.scheduleRelease(true)
 }
 function dispose(){
  stop()
  gpu?.dispose()
  gpu=null
  software=null
  for(const surface of [cv,bloom]){
   surface.remove()
   surface.width=surface.height=0
  }
 }
 function resume(){
  if(!cv.isConnected||document.hidden)return
  stop()
  gpu?.cancelIdle()
  pose=target.slice()
  motion=0
  move()
 }
 on(motionPreference,'change',()=>{
  reduced=motionPreference.matches
  resume()
 })
 on(document,'visibilitychange',()=>document.hidden?stop():resume())
 return {attach,choose,queue,move,stop,dispose,panelChanged,angles}
}

