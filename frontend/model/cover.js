// Executed in Node at build time. No device or display input is involved.
import {kerisAP} from '../src/geometry.js'
import {gridIndices} from '../src/cover.js'

export function createCover(){
 const surfaces=[]
 const pi=Math.PI, sin=Math.sin,cos=Math.cos,abs=Math.abs,min=Math.min,max=Math.max
 const bound=(v,a,b)=>min(b,max(a,v)), mix=(a,b,t)=>a+(b-a)*t
 const curve=(a,b,x)=>{let t=bound((x-a)/(b-a),0,1);return t*t*(3-2*t)}
 // Score the back button without introducing a gap or a separate piece.
 // Split the triangles on planes parallel to the mark so that its width
 // stays constant through the rolled edges. Adjacent triangles share cuts.
 function scoreRearKey(p,faces){
  const m=.635,scale=1/Math.hypot(1,m),half=.098,depth=.054
  const dist=i=>scale*(p[6*i+1]-2.56+m*(p[6*i+2]-22.73))
  for(const u of [-1,-.75,-.5,-.25,0,.25,.5,.75,1]){
   const level=u*half,edges=new Map(),result=[]
   function split(a,b){
    const tag=min(a,b)*65536+max(a,b)
    if(edges.has(tag))return edges.get(tag)
    const t=(level-dist(a))/(dist(b)-dist(a)),next=p.length/6
    for(let k=0;k<6;k++)p.push(mix(p[6*a+k],p[6*b+k],t))
    edges.set(tag,next)
    return next
   }
   for(let j=0;j<faces.length;j+=3){
    const a=faces[j],b=faces[j+1],c=faces[j+2]
    const A=dist(a)<level,B=dist(b)<level,C=dist(c)<level
    if(A===B&&B===C){result.push(a,b,c);continue}
    const i=A===B?c:B===C?a:b,k=A===B?a:B===C?b:c,l=A===B?b:B===C?c:a
    const x=split(i,k),y=split(i,l)
    result.push(i,x,y,x,k,l,x,l,y)
   }
   faces=result
  }
  for(let j=0;j<p.length;j+=6){
   const r=dist(j/6)/half
   if(abs(r)>1)continue
   const h=.5*depth*(1+cos(pi*r)),dh=-.5*depth*pi*sin(pi*r)*scale/half
   const a=p[j+3],b=p[j+4]-a*dh,c=p[j+5]-m*a*dh,L=Math.hypot(a,b,c)||1
   p[j]+=h;p[j+3]=a/L;p[j+4]=b/L;p[j+5]=c/L
  }
  return faces
 }
 function surface(nx,ny,F,mat){
  const cap=mat==='key4'||mat==='key5'
  let p=[]
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
   let u=i/nx,v=j/ny,eps=.00008
   const edgeV=cap?bound(v,.0006,.9994):v
   const P=F(u,v),a=F(min(1,u+eps),edgeV),b=F(max(0,u-eps),edgeV),c=F(u,min(1,v+eps)),d=F(u,max(0,v-eps))
   const A=a[0]-b[0],B=a[1]-b[1],C=a[2]-b[2],D=c[0]-d[0],E=c[1]-d[1],G=c[2]-d[2]
   const X=B*G-C*E,Y=C*D-A*G,Z=A*E-B*D,L=Math.sqrt(X*X+Y*Y+Z*Z)||1
   p.push(...P,X/L,Y/L,Z/L)
  }
  let faces=gridIndices(nx,ny)
  if(cap){
   // Both poles and the perimeter wrap share indices in the exported mesh.
   const vertex=i=>i<=nx?0:i>=ny*(nx+1)?ny*(nx+1):i%(nx+1)===nx?i-nx:i
   const joined=[]
   for(let j=0;j<faces.length;j+=3){
    const a=vertex(faces[j]),b=vertex(faces[j+1]),c=vertex(faces[j+2])
    if(a!==b&&b!==c&&a!==c)joined.push(a,b,c)
   }
   faces=new Uint16Array(mat==='key5'?scoreRearKey(p,joined):joined)
  }
  surfaces.push({verts:new Float32Array(p),idx:faces,mat,columns:cap?0:nx})
 }
 // Reconcile tangents where the crown turns down into the sides. The
 // area weighting keeps narrow bands of dense samples from bending highlights.
 surface.fair=()=>{
  const patches=surfaces.filter(p=>p.mat==='palm')
  const cells=new Map(),unit=2.2,inv=1/unit,R=4.65,rr=R*R
  const key=(x,y,z)=>Math.floor(x*inv)+128*Math.floor(y*inv)+16384*Math.floor(z*inv)
  for(const {verts:p,idx:f} of patches)for(let j=0;j<f.length;j+=3){
   const i=6*f[j],b=6*f[j+1],c=6*f[j+2]
   const X=(p[i]+p[b]+p[c])/3,Y=(p[i+1]+p[b+1]+p[c+1])/3,Z=(p[i+2]+p[b+2]+p[c+2])/3
   const a1=p[b]-p[i],a2=p[b+1]-p[i+1],a3=p[b+2]-p[i+2]
   const b1=p[c]-p[i],b2=p[c+1]-p[i+1],b3=p[c+2]-p[i+2]
   const x=a2*b3-a3*b2,y=a3*b1-a1*b3,z=a1*b2-a2*b1
   const area=Math.sqrt(x*x+y*y+z*z)
   if(area<1e-8)continue
   const n=key(X,Y,Z)
   let list=cells.get(n)
   if(!list)cells.set(n,list=[])
   list.push(X,Y,Z,x,y,z)
  }
  for(const {verts:p} of patches)for(let j=0;j<p.length;j+=6){
   const x=p[j],y=p[j+1],z=p[j+2],a=p[j+3],b=p[j+4],c=p[j+5]
   const w=curve(12,24,abs(x))*curve(-11,2,y)+curve(36,53,y)*(1-curve(12,24,abs(x)))
   if(w<.01)continue
   let X=0,Y=0,Z=0
   const cell=key(x,y,z)
   for(let k=-2;k<=2;k++)for(let l=-2;l<=2;l++)for(let m=-2;m<=2;m++){
    const v=cells.get(cell+k*16384+l*128+m)
    if(!v)continue
    for(let i=0;i<v.length;i+=6){
     const dx=x-v[i],dy=y-v[i+1],dz=z-v[i+2],q=1-(dx*dx+dy*dy+dz*dz)/rr
     if(q<=0)continue
     const t=(a*v[i+3]+b*v[i+4]+c*v[i+5]<0?-1:1)*q*q*q
     X+=v[i+3]*t;Y+=v[i+4]*t;Z+=v[i+5]*t
    }
   }
   const d=Math.hypot(X,Y,Z)||1
   X=mix(a,X/d,w);Y=mix(b,Y/d,w);Z=mix(c,Z/d,w)
   const r=Math.hypot(X,Y,Z)||1
   p[j+3]=X/r;p[j+4]=Y/r;p[j+5]=Z/r
  }
 }
 kerisAP(surface)
 return surfaces
}

const encode=typed=>Buffer.from(typed.buffer,typed.byteOffset,typed.byteLength).toString('base64')
export function packCover(patches){
 return patches.map(({mat,verts,idx,columns})=>[mat,encode(verts),columns||encode(idx)])
}
