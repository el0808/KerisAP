import {pi,sin,cos,min} from './math.js'
export function makeHalo(bloom){
 const aura=bloom.getContext('2d')
 let glowSignature=''
 return function energyPass({s,pose,zoom,N,keys,lights,cell,project}){
  const id=[s.batteryPct,pose[0],pose[1],zoom/N,keys,lights,cell].join(',')
  if(id===glowSignature)return
  glowSignature=id
  const size=416
  if(bloom.width!==size)bloom.width=bloom.height=size
  aura.clearRect(0,0,size,size)
  if(cell<.005||!s.batteryPct)return
  const low=s.lowCharge
  const first=16.54-32.12*s.batteryPct/100
  function outline(yStart,zBase){
  const dots=[]
  const radius=min(1.52,(16.54-yStart)*.49)
  for(const z of [zBase,21.94])for(let i=0;i<24;i++){
   const a=(i+.5)*pi/12
   const x=3.31+Math.sign(cos(a))*(12.96-radius)+radius*cos(a)
   const y=(sin(a)>0?16.54-radius:yStart+radius)+radius*sin(a)
   const q=project(x,y,z)
   dots.push([q[0]*size/N,q[1]*size/N])
  }
  dots.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const hull=points=>{
   const h=[]
   for(const c of points){
    while(h.length>1){
     const a=h[h.length-2],b=h[h.length-1]
     if((b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]))break
     h.pop()
    }
    h.push(c)
   }
   return h.slice(0,-1)
  }
  const path=hull(dots).concat(hull(dots.reverse()))
  const clip=new Path2D()
  for(const p of path)clip.lineTo(...p)
  clip.closePath()
  return clip
  }
  const full=outline(-15.58,16.35),fill=outline(first,16.35),face=outline(first,21.91)
  aura.save()
  aura.fillStyle=low?'#ff1937':'#12ff93'
  aura.shadowColor=low?'#ff002e':'#06ff92'
  aura.globalAlpha=cell*cell*.68
  aura.shadowBlur=size*.062
  aura.fill(fill);aura.fill(fill)
  aura.shadowBlur=size*.018;aura.fill(fill)
  aura.shadowBlur=0;aura.globalCompositeOperation='destination-out';aura.globalAlpha=1;aura.fill(full)
  aura.globalAlpha=.29*cell*cell;aura.globalCompositeOperation='source-over'
  aura.fillStyle=low?'#ff5562':'#7bffc6'
  aura.fill(face);aura.restore()
 }
}
