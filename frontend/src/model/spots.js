import {pi,sin,cos,abs,max,bound,mix,curve,wrap} from './math.js'
import spotPoints from '../../model/studio/anchors.json'
import {visibilityTable} from './asset.js'
export function createSpots({shell,overview,project,camera,canSpot}){
 let visibility
 function visibleParts(yaw,elevation){
  const row=bound(Math.round(elevation*360/pi),0,180)
  const col=(Math.round(yaw*360/pi)%720+720)%720
  visibility??=visibilityTable()
  const mask=visibility[720*row+col]
  return [0,1,2,3,4].filter(i=>(mask&(1<<i))&&canSpot(i))
 }
 let spotViews=[],labelFrame=0
 const leaderAngles=new WeakMap()
 function positionSpots(css,now=performance.now()){
  if(labelFrame)cancelAnimationFrame(labelFrame)
  labelFrame=0
  let settling=false
  if(!overview()){spotViews=[];return}
  const {cv,N,pose,sinE}=camera()
  const area=cv.parentElement.parentElement
  const deck=area.querySelector('.hotDeck')
  if(!deck)return
  const w=area.clientWidth,h=area.clientHeight
  const small=shell.clientWidth<596
  const nodes=new Map(Array.from(deck.children,node=>[Number(node.dataset.spot),node]))
  const ids=visibleParts(pose[0],pose[1]).filter(id=>nodes.has(id))
  const coords=ids.map(id=>{
   const point=spotPoints[id]
   const [u,v]=project(...point)
   return {id,x:w/2+(u/N-.5)*css,y:h/2+(v/N-.5)*css}
  })
  // Relative distances keep labels close to their anchors regardless of the camera pitch.
  const limit=w/2-(small?37:1)
  const reach=bound(css*.19,small?48:62,small?60:106)
  const half=small?22:bound(css*.058,24,32)
  for(const item of coords){
   const {id,x,y}=item
   const lateral=(x-w*.5)/css,depth=(y-h*.5)/css
   const bias=(id===2||id===4) ? .075 : -.075
   const upper=id===2||id===0
   // Blend from a raised label to a radial one as the camera approaches overhead.
   const overhead=upper?curve(.51,.90,sinE):0
   const side=Math.tanh((lateral+bias)*6)
   const outward=Math.tanh(depth*7)
   const dy=upper?mix(-.91,outward,overhead):1.02
   const dx=mix(side,Math.tanh(lateral*7),overhead)
   // Follow the projected point immediately. Only the direction of its short arm is damped.
   const node=nodes.get(id)
   const prior=leaderAngles.get(node)
   const continuous=prior&&(node.classList.contains('shown')||now-prior.time<180)
   const requested=Math.atan2(dy,dx)
   let heading=requested
   if(continuous){
    const dt=bound(now-prior.time,0,32)
    const delta=wrap(requested-prior.heading)
    const confidence=curve(.045,.34,Math.hypot(dx,dy))
    const step=bound(delta*(1-Math.exp(-dt/61))*confidence,-.0075*dt,.0075*dt)
    heading=wrap(prior.heading+step)
    if(confidence>.05&&abs(delta-step)>.002)settling=true
    else if(confidence>.05)heading=requested
   }
   leaderAngles.set(node,{time:now,heading})
   const distance=reach*(upper?1.10:1.17)
   const tx=bound(x+distance*cos(heading),w/2-limit,w/2+limit)
   let lowerLimit=small?72:52
   if(!upper&&(id===1||id===3)){
    const p=spotPoints[id]
    const floor=h/2+(project(p[0],p[1],0)[1]/N-.5)*css
    lowerLimit=floor+(small?26:34)
   }
   const ty=bound(y+distance*sin(heading),lowerLimit,h-25)
   Object.assign(item,{tx,ty})
  }
  spotViews=coords
  for(const node of deck.children){
   const entry=coords.find(p=>p.id===Number(node.dataset.spot))
   const button=node.lastElementChild
   node.classList.toggle('shown',!!entry)
   button.disabled=!entry
   if(!entry)continue
   const {x,y,tx,ty}=entry
   // Stop the single straight leader just short of the text and its red accent.
   const labelY=ty-(small?13:16)
   const dx=tx-x,dy=labelY-y
   const edge=Math.hypot(dx/(half+5),dy/(small?15:18))
   const t=max(0,1-1/max(edge,.001))
   const svg=node.firstElementChild
   svg.firstElementChild.setAttribute('d','M'+x+' '+y+' L'+(x+dx*t)+' '+(y+dy*t))
   svg.lastElementChild.setAttribute('cx',x)
   svg.lastElementChild.setAttribute('cy',y)
   button.style.left=tx+'px'
   button.style.top=labelY+'px'
  }
  if(settling)labelFrame=requestAnimationFrame(()=>{
   labelFrame=0
   if(deck.isConnected)positionSpots(cv.clientWidth)
  })
 }

 function stop(){
  if(labelFrame)cancelAnimationFrame(labelFrame)
  labelFrame=0
  spotViews=[]
 }
 return {positionSpots,stop,hit:(x,y,r)=>spotViews.find(v=>Math.hypot(x-v.x,y-v.y)<r)}
}
