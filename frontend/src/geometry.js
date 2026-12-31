// Dimensions are in millimetres. World coordinates: X across, Y towards the palm, Z up.
// Smoothed loft in millimetres. Stations fit the Keris AP front, shoulder
// and rear silhouettes, with a continuous crown and independent underside.
export function kerisAP(sample){
 // The photographed rear housing flares into the base. Apply its draft
 // angle uniformly to all mating surfaces, including the inset badge.
 function put(nx,ny,F,material){
  sample(nx,ny,(a,t)=>{
   const p=F(a,t)
   // Fit all mating edges together. The side photo locates the shoulder
   // slightly higher under the rear switch, tapering out towards the heel.
   if(p[0]<-13&&p[1]>-46&&p[1]<42){
    const factor=ramp(-13,-29,p[0])*(1-ramp(17,42,p[1]))
    const lift=ramp(-39,-4,p[1])*factor
    p[2]+=1.18*lift*ramp(1,26,p[2])
    p[1]+=.66*factor*ramp(-46,-26,p[1])*ramp(1,16,p[2])
   }
   if(p[1]<-32){
    const w=ramp(12,26,abs(p[0])),h=clamp(p[2]/mix(5.3,8.6,w))
    p[1]+=ramp(-32,-53,p[1])*mix(6.5,8.6,w)*(1-h)**3
   }
   if(p[1]>-2){
    const draft=ramp(-2,36,p[1])
    p[0]*=1-draft*(.133*(p[2]/39)**1.44-.011)
   }
   return p
  },material)
 }
 const {PI,cos,sin,sqrt,abs,min,max,pow,exp}=Math
 const clamp=(v,a=0,b=1)=>max(a,min(b,v)),mix=(a,b,t)=>a+(b-a)*t
 function ramp(a,b,x){let k=clamp((x-a)/(b-a));return k*k*(3-2*k)}
 // Longitudinal guides interpolated with natural cubic splines. The last
 // section wraps around the heel, so its width never degenerates to a point.
 const stations=[
  [-59,27.79,28.17,16.97,10.67,11.2],
  [-48,29.12,29.49,22.78,14.11,13.99],
  [-31,29.61,29.11,30.86,20.32,17.96],
  [-17,29.77,28.77,35.4,25.34,22.24],
  [ -4,29.31,29.28,38.27,28.36,25.21],
  [ 10,29.01,30.15,38.99,29.4,26.86],
  [ 23,29.37,30.97,37.35,28.25,26.26],
  [ 35,29.75,30.46,33.03,24.27,22.82],
  [ 47,28.08,28.27,24.57,16.62,15.91],
  [ 55,25.97,26.03,16.05,9.47,9.29],
  [ 59,24.53,24.53,9.68,6.24,6.14]
 ]
 const guides=stations[0].map((_,j)=>{
   const x=stations.map(a=>a[0]),v=stations.map(a=>a[j]),n=x.length
   const c=new Float64Array(n),d=new Float64Array(n)
   for(let i=1;i<n-1;i++){
    const a=x[i]-x[i-1],b=x[i+1]-x[i],r=1/(2*(a+b)-a*c[i-1])
    c[i]=b*r
    d[i]=(6*((v[i+1]-v[i])/b-(v[i]-v[i-1])/a)-a*d[i-1])*r
   }
   for(let i=n-2;i>=0;i--)d[i]-=c[i]*d[i+1]
   return y=>{
    let i=0
    while(i<n-2&&x[i+1]<y)i++
    const h=x[i+1]-x[i],b=(y-x[i])/h,a=1-b
    return a*v[i]+b*v[i+1]+h*h*((a*a-1)*a*d[i]+(b*b-1)*b*d[i+1])/6
   }
 })
 const spine=q=>1.19-.36*(max(0,(-q-20)/39)**3)-1.19*(max(0,q/59)**3)
 const edge=(d,q)=>d<0?-guides[1](q):guides[2](q)
 const cheekZ=(d,q)=>guides[d<0?4:5](q)
 const crown=guides[3]
 const frontSweep=q=>7.12*max(0,(-q-8)/51)**3
 const backSweep=q=>12.66*max(0,(q+4)/63)**2.45
 function sweep(u,q){
  const a=u*u
  return q+frontSweep(q)*a*(.55+.45*a)-backSweep(q)*a*(.74+.26*a)
 }
 function capZ(u,q){
  const a=abs(u),v=a*a,high=crown(q),drop=high-cheekZ(u,q)
  const tail=.5+.5*Math.tanh((q+3.6)/27)
  const heel=pow(max(0,(q-4)/55),2.85),toe=pow(max(0,(-q-12)/47),4)
  const round=mix(1-sqrt(max(0,1-a**(6.21-4.21*tail-.32*exp(-(((q-20)/24)**2))))),v*(.69+.31*v),.995*heel+.84*toe)
  const hollow=(.5+.26*exp(-(((q+35)/19)**2)))*(1-tail)*(1-.99*toe)
  const scoop=hollow*16*v*(1-a)**2
  const bias=u>0?1.06*4*v*(1-v)*exp(-(((q+5)/30)**2)):0
  const noseCurve=v*(.15+.85*v*v)
  return high-drop*mix(.083*v+.917*round,noseCurve,.34*toe)-scoop-bias
 }
 function deck(u,q,pad=0){
  const mid=spine(q)
  const blend=max(0,(q-25)/34)**3,tip=max(0,(-q-40)/19)**6
  const a=abs(u),v=a*a
  const z=capZ(u,q)+pad
  const noseRounding=exp(-(q+59)/2.15)*v**15
  return [mix(mid,edge(u,q),a)-Math.sign(u)*.46*noseRounding,sweep(u,q),z+.86*noseRounding-.30*tip*(1-v)**3-.17*blend*v]
 }
 function upper(x,y,off=0){
   let q=y,u=0
   for(let i=0;i<6;i++){
    const mid=spine(q)
    u=clamp((x-mid)/abs(edge(x-mid,q)-mid),-1,1)
    q+=y-sweep(u,q)
   }
   return [x,y,deck(u,q,off)[2]]
 }
 const seam=u=>-15.67+13.88*(1-sqrt(1-.992*u*u))
 const sine=t=>sin(PI*.5*t)
 const arc=t=>(1-cos(PI*t))*.5
 // Each button has its own inboard edge. The wheel opening is a void in the deck.
 const split=y=>.16+.035*ramp(-53,-48,y)
 const slotStart=-47.32
 const bezel=y=>4.87*sqrt(max(0,1-clamp((-44.98-y)/2.34)**4))
 const span=(d,y)=>abs(edge(d,y)-spine(y))
 const inner=y=>max(split(y),bezel(y)+.1)
 const wheelStart=-45.85,wheelEnd=-23.35
 const well=y=>4.35*sqrt(max(0,1-clamp((abs(y+34.6)-8.54)/2.71)**2))
 for(const d of [-1,1]){
  const mat=d<0?'key1':'key2'
  function plate(a,t){
   const f=sine(a),uEnd=mix(inner(-15)/span(d,-15),1,f)
   const y=mix(-59,seam(uEnd)-.18,arc(t))
   const u=d*mix(inner(y)/span(d,y),1,f)
   const rim=abs(u)*span(d,y)-inner(y)
   return deck(u,y,-.19*ramp(.42,0,rim)-.16*ramp(.57,0,seam(u)-y))
  }
  put(52,112,plate,mat)
  put(3,110,(a,t)=>{
   const [x,y,z]=plate(0,t)
   return [x-d*.15*a,y,z-.56*a]
  },mat)
  put(5,23,(a,t)=>{
   const y=mix(-59,slotStart+.05,t)
   return upper(spine(y)+d*a*(split(y)+.22),y,-.29)
  },'groove')
  put(68,6,(a,t)=>{
   const u=d*sine(a)
   return deck(u,seam(u)+mix(-.27,.22,t),-.13-.29*sin(t*PI))
  },'groove')
  put(60,103,(a,t)=>{
   const u=d*sine(a),y=mix(seam(u)+.15,59,arc(t))
   return deck(u,y,-.14*ramp(.75,0,y-seam(u)))
  },'palm')
  // Two continuous rails enclose the roller, with a filleted edge and a dark inner wall.
  const rails=(y,w)=>{
   const x=spine(y)+d*w
   const lift=-.18+.29*(1-(w/4.9)**2)
   return upper(x,y,lift)
  }
  for(const [start,end,open] of [[slotStart,wheelStart,0],[wheelStart,wheelEnd,1],[wheelEnd,-15.52,0]]){
   put(12,open?72:30,(a,t)=>{
    const y=mix(start,end,arc(t)),hi=bezel(y),lo=open?well(y):min(split(y),hi)
    const w=mix(lo,hi,a)
    const p=rails(y,w)
    p[2]-=.15*ramp(.28,0,w-lo)+.13*ramp(.33,0,hi-w)
    return p
   },'center')
   if(!open)put(5,24,(a,t)=>{
    const y=mix(start,end,arc(t))
    return upper(spine(y)+d*.38*a,y,-.25)
   },'groove')
  }
  put(84,5,(a,t)=>{
   const y=mix(wheelStart,wheelEnd,arc(a)),w=well(y),v=rails(y,w)
   return [v[0],y,mix(v[2]-.115,16,t)]
  },'groove')
  put(10,52,(a,t)=>{
   const y=mix(wheelStart,wheelEnd,t)
   return [spine(y)+d*well(y)*a,y,16]
  },'groove')
  put(7,82,(a,t)=>{
   const y=mix(slotStart,-15.50,arc(t))
   return upper(spine(y)+d*(bezel(y)+mix(-.23,.46,a)),y,-.42-.08*sin(PI*a))
  },'groove')
 }
 // One perimeter shared by the upper lip, lower shell and bottom.
 // At the front it sweeps across X, along the sides it sweeps in Q, and
 // around the tail it sweeps back to the center. No vertical end squeeze.
 const lastSide=seam(1)
 function perimeter(d,k,a){
  if(k===0)return deck(d*sine(a),-59)
  if(k===2)return deck(d*sine(1-a),59)
  return deck(d,mix(-59,59,a))
 }
 // A continuous rear shell meets the base along a single sweeping line.
 function lowLimit(d,y){
  const a=perimeter(d,2,0)
  return mix(.72,a[2],clamp((y-19)/(a[1]-19))**1.75)
 }
 function under(p,d,t,k){
  const [x,y,z]=p,nose=ramp(-34,-54,y),heel=ramp(15,46.34,y)
  const grip=exp(-(((y+8)/24)**2))*(d<0?2.24:.89)
  const turn=t*t*(2-t)
  const amount=(.58*t*t+1.34*t**6+grip*sin(turn*PI*.83))*(1+.75*nose)*(1-heel)
  const X=x*(1-amount/30)
  let Z=mix(z,lowLimit(d,y),t),Y=y+5.5*nose*t
  if(y<-47){
   const u=abs(X-.65)
   const w=13.85-.29*Z
   const socket=ramp(w+.8,w-.63,u)*ramp(11.57,10.21,Z)*ramp(-47,-54,y)
   Y=mix(Y,-52.31+.0007*(X-.65)**2,socket)
  }
  return [X,Y,Z]
 }
 function baseWall(p,t){
  const a=ramp(19,47,p[1])
  return [p[0]*(1-a*(.077*t+.10*t**3)),p[1]-a*(5.05*t+.97*t**4),mix(p[2],.72,t)]
 }
 const inset=(p,t)=>[p[0]*(1-.034*t),p[1]*(1-.018*t),.72*(1-t)]
 // The left side is lofted from the edges of a single switch opening.
 // Both caps meet at the forward-leaning cut in this opening.
 const lerp3=(a,b,c,d,t)=>mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t)
 const yAt=x=>(x-662)/11.7+lastSide
 const zAt=(x,v)=>28.55+(201-v-.042*(x-662))/12.05
 function railQ(y){
  let q=y
  for(let i=0;i<6;i++)q+=y-sweep(1,q)
  return q
 }
 const gapY=yAt(397),lugY=yAt(720),tailY=yAt(928),gapQ=railQ(gapY),lugQ=railQ(lugY),tailQ=railQ(tailY)
 const rootQ=railQ(16.72)
 const lipDepth=y=>1.56+.72*ramp(-38,-54,y)-.43*ramp(-48,-29,y)
 function cheek(q,z,push=0){
  const e=deck(-1,q)
  if(q>=58.999999)return e
  const p=under(e,-1,(e[2]-z)/(e[2]-lowLimit(-1,e[1])),1)
  p[0]+=push
  return p
 }
 function sideCasing(){
  // Rails in longitudinal and vertical millimetres. Two independent
  // spans align the housing seam with the rear key's molded detail.
  const noseZ=deck(-1,gapQ)[2]-lipDepth(gapY),heelZ=26.93
  function lower(j,u){
   if(j===0){
    if(u<.21){
     const t=u/.21
     return [yAt(lerp3(397,413,426,453,t)),lerp3(noseZ,18.45,16.28,16.87,t)]
    }
    const t=(u-.21)/.79
    return [yAt(lerp3(453,536,642,720,t)),lerp3(16.87,18.61,20.53,21.63,t)]
   }
   if(u<.72){
    const t=u/.72
    return [yAt(lerp3(720,781,846,883,t)),lerp3(21.63,22.49,22.64,22.99,t)]
   }
   const t=(u-.72)/.28
   return [yAt(lerp3(883,910,928,928,t)),lerp3(22.99,23.24,25.85,heelZ,t)]
  }
  function upper(j,u){
   if(j===0){
    const y=mix(gapY,lastSide,u)
    return [y,deck(-1,railQ(y))[2]-.51]
   }
   if(u<.83){
    const t=u/.83,y=yAt(mix(662,898,t))
    return [y,deck(-1,railQ(y))[2]-.51+.39*sin(t*PI*.94)]
   }
   const t=(u-.83)/.17,y=yAt(lerp3(898,919,928,928,t))
   const h=deck(-1,railQ(yAt(898)))[2]-.51+.39*sin(.94*PI)
   return [y,lerp3(h,h-.15,27.99,heelZ,t)]
  }
  const run=(q,t)=>q+(rootQ-lugQ)*t*(q<lugQ?(q-gapQ)/(lugQ-gapQ):(59-q)/(59-lugQ))
  function below(y,z,t){
   const q=railQ(y),h=run(q,t)+(.76*t*(t-1))*max(0,1-abs(q-lugQ)/18)
   return [h,mix(z,lowLimit(-1,sweep(1,h)),t)]
  }
  function flank(u,t){
   const q=mix(-59,gapQ,u),p=deck(-1,q)
   const s=ramp(-43,gapQ,q)*lipDepth(gapY)/(p[2]-.72)
   return under(p,-1,mix(s,1,t),1)
  }
  put(67,42,flank,'flank')
  // Match the front slit to the lower shoulder of the recess.
  put(48,6,(u,t)=>{
    const q=mix(-43,gapQ,u),p=deck(-1,q)
    return under(p,-1,ramp(-43,gapQ,q)*lipDepth(gapY)*t/(p[2]-.72),1)
  },'flank')
  for(let j=0;j<2;j++){
   const n=j===0?100:90,mat=j===0?'flank':'palm'
   const rail=(u,t)=>below(...lower(j,u),t)
   const shell=(u,t)=>{
    const [q,z]=rail(u,t)
    const adjust=j===0?-.234*u**5:.234*(1-u)**5
    return cheek(q+adjust,z)
   }
   put(n,35,shell,mat)
   // Rounded return into the opening, dark side wall, then the floor.
   for(const top of [false,true]){
    const p=(a,t,depth)=>{
     const [y,z]=(top?upper:lower)(j,a)
     const q=railQ(y),f=sin(PI*t*.5)
     const tangent=top?upper:lower
     const before=tangent(j,max(0,a-.0004)),after=tangent(j,min(1,a+.0004))
     const dy=after[0]-before[0],dz=after[1]-before[1],norm=Math.hypot(dy,dz)||1
     const offset=top?0:j===0?-.234*a**5:.234*(1-a)**5
     const k=top?ramp(lastSide,lastSide+1.6,y):1
     const r=k*(top?-.19:.238)*f
     return cheek(q+offset*(1-f)-r*dz/norm,z+r*dy/norm,depth+k*.184*(1-cos(t*PI*.5)))
    }
    put(n,6,(a,t)=>p(a,t,0),top&&j===0?'groove':'flank')
    put(n,2,(a,t)=>p(a,1,1.18*t),'groove')
    if(top&&j===1)put(n,7,(u,t)=>{
     const [y,z]=upper(j,u),q=railQ(y)
     return cheek(q,mix(z,deck(-1,q)[2],t))
    },'palm')
   }
   put(n,10,(a,t)=>{
    const [l,b]=lower(j,a),[r,h]=upper(j,a)
    const y=mix(l,r,t),z=mix(b,h,t)
    return cheek(railQ(y),z,1.07)
   },'groove')
  }
  put(4,6,(a,t)=>{
   const q=lastSide+mix(-.19,.11,a)
   return cheek(q,deck(-1,q)[2]-.58*t,-.025-.15*sin(PI*t))
  },'groove')
  // The rear part of the housing wraps around the rounded end of the slot.
  put(76,10,(u,t)=>{
    const q=mix(tailQ,59,u),p=deck(-1,q)
    return cheek(q,p[2]-(deck(-1,tailQ)[2]-heelZ)*(1-u)**2*t)
  },'palm')
  put(76,35,(u,t)=>{
    const q=mix(tailQ,59,u),p=deck(-1,q)
    const z=p[2]-(deck(-1,tailQ)[2]-heelZ)*(1-u)**2
    return cheek(run(q,t),mix(z,lowLimit(-1,sweep(1,run(q,t))),t))
  },'palm')
  // A true rolled lip on either side of the diagonal part line.
  const jointFace=(t,q,depth)=>{
    const [a,z]=below(lugY,21.63,t)
    return cheek(a+q,z,depth)
  }
  for(const d of [-1,1]){
   put(6,35,(s,t)=>jointFace(t,d*(.234-.142*sine(s)),.145*(1-cos(PI*s*.5))),'flank')
   put(2,35,(s,t)=>jointFace(t,d*.092,.145+.34*s),'groove')
  }
  put(4,35,(s,t)=>jointFace(t,.095*(2*s-1),.43),'groove')
 }
 sideCasing()
 for(const d of [-1,1]){
  const joint=t=>d<0?mix(lugQ,rootQ,t):.4+15.9*t
  function grip(q,t){
   return under(deck(d,q),d,t,1)
  }
  const toNose=(a,t)=>grip(mix(-59,joint(t),a),t)
  const toHeel=(a,t)=>grip(mix(joint(t),59,a),t)
  const atFront=(a,t)=>under(perimeter(d,0,a),d,t,0)
  put(124,44,atFront,'flank')
  if(d>0){
  put(87,32,toNose,'flank')
  put(95,32,toHeel,'palm')
  put(5,51,(a,t)=>{
   const p=grip(joint(t)+(a-.5)*.335,t)
   return [p[0]+d*.063,p[1],p[2]]
  },'groove')
  }
  const heelEdge=a=>perimeter(d,2,a)
  const lower=a=>toHeel(a,1)
  for(const [ring,n] of [[a=>atFront(a,1),124],[a=>toNose(a,1),87],[lower,95],[heelEdge,84]]){
   if(ring===lower||ring===heelEdge){
    put(n,15,(a,t)=>baseWall(ring(a),t),'base')
    put(n,4,(a,t)=>{
      const p=baseWall(ring(a),t*.055)
      return [p[0]*1.0008,p[1]*1.0006,p[2]]
    },'groove')
   }
   const foot=a=>baseWall(ring(a),1)
   put(n,6,(a,t)=>inset(foot(a),t),'base')
   put(n,1,(a,t)=>{const p=inset(foot(a),1);return [t*p[0],t*p[1],0]},'base')
  }
  for(const k of [0,1]){
   const frontMat=d<0?'key1':'key2'
   function lip(a,t,r){
    const p=k===0?perimeter(d,k,a):deck(d,mix(-59,lastSide,a))
    const width=d<0?lipDepth(p[1]):1.03+1.25*ramp(-38,-54,p[1])
    const v=under(p,d,t*width/(p[2]-.72),k)
    const alpha=k===0?PI*.5*a:PI*.5
    return [v[0]+d*r*sin(alpha),v[1]-r*cos(alpha),v[2]]
   }
   const near=d<0&&k===1
   const edgeQ=a=>mix(-59,lastSide,a)
   put(96,7,(a,t)=>lip(a,t,near?.055*(1-ramp(-55,-42,edgeQ(a))*(1-ramp(0,.33,t)))-1.05*ramp(gapQ,gapQ+1.5,edgeQ(a))*ramp(.35,.95,t):.055),'groove')
   put(96,8,(a,t)=>{
    const q=edgeQ(a),round=near?ramp(-55,-42,q):0
    const h=(.34+(near?.112*ramp(-48,-29,q):0))*t
    const p=lip(a,h,.065*(1-round*(1-ramp(0,.42,t)))+.105*sin(PI*t))
    if(near)p[2]-=.16*ramp(.57,0,lastSide-q)*(1-t)
    return p
   },frontMat)
   if(d>0||k===0)put(96,6,(a,t)=>lip(a,1+.3*t,.028+.10*sin(PI*t)),'flank')
   else put(80,6,(a,t)=>lip(a*(gapQ+59)/(lastSide+59),1+.20*t,.024+.085*sin(PI*t)),'flank')
  }
 }
 // Molded diagonal ribs, slightly eased at the edges.
 const wy=-34.56,wz=22.32,wr=11.13
 function wheel(w,r,a){return [1.23+w,wy+r*cos(a),wz+r*sin(a)]}
 put(24,320,(u,v)=>{
   const x=(u-.5)*7.68,theta=2*PI*v
   const rib=pow(.5+.5*cos(theta*40+x*.73),5)
   return wheel(x,wr-.49*pow(abs(2*u-1),6)-.106*rib,theta)
 },'wheel')
 for(const d of [-1,1]){
  put(8,80,(a,t)=>wheel(d*(3.84+.27*sin(a*PI)),10.64-a*1.52,2*PI*t),'rimWheel')
  put(3,72,(a,t)=>wheel(d*3.84,9.15*a,2*PI*t),'groove')
 }
 // The forward and rear switches share a pocket. The triangular tip
 // is part of the rear cap, including its top rim and rolled lower edge.
 const forward=[
  [406.5,298.8],[490,260.7,576.4,231.6,659.4,214.8],
  [661.9,214.3,663.4,215.8,662.9,218.5],
  [658.9,241.5,654.1,266.8,649.6,289.6],
  [649.1,292.2,647.5,293.3,644.9,293.9],
  [581.2,309.1,507,330.3,452.4,345.6],
  [437.5,349.8,431,342.5,423.8,334.6],
  [416.2,326.1,410.4,315,404.3,304.1],
  [403,301.7,403.9,299.9,406.5,298.8]
 ]
 const backward=[
  [671.1,212.6],[750.6,193.5,822.7,187,898.3,196.2],
  [920.4,198.8,926.8,202.4,920,217.4],
  [915.4,228.3,909.3,239.2,902.2,245.6],
  [897.3,250.2,892.1,252.2,882.8,253.4],
  [819,260.7,765.5,267.1,719.6,276.7],
  [698.4,281,679.3,285.2,656.7,291.1],
  [654.5,291.6,653.4,290.2,653.9,287.8],
  [658.4,264.9,663.2,239.2,667.3,216.7],
  [667.7,214.3,668.8,213.2,671.1,212.6]
 ]
 function thumb(outline,cx,cy,name,radius,bevel){
   const counts=outline.slice(1).map((p,j)=>{
    const a=outline[j].slice(-2)
    return max(5,Math.ceil(Math.hypot(p[4]-a[0],p[5]-a[1])/3.5))
   })
   const n=counts.reduce((a,b)=>a+b)
   const yc=yAt(cx),zc=zAt(cx,cy)
   function trace(u){
    let i=0,a=n*u
    while(i<counts.length-1&&a>counts[i])a-=counts[i++]
    const t=a/counts[i],s=1-t
    const p=outline[i],x=p[p.length-2],y=p[p.length-1]
    const [x1,y1,x2,y2,x3,y3]=outline[i+1]
    const U=lerp3(x,x1,x2,x3,t),V=lerp3(y,y1,y2,y3,t)
    const dy=((x1-x)*s*s+2*(x2-x1)*s*t+(x3-x2)*t*t)/11.7
    const dz=-((y1-y)*s*s+2*(y2-y1)*s*t+(y3-y2)*t*t+.042*dy*11.7)/12.05
    const len=Math.hypot(dy,dz)||1
    return [yAt(U),zAt(U,V),-dz/len,dy/len]
   }
   function face(y,z,depth){
    const middle=name==='key4'?23.55+.287*(y+13)-.0039*(y+13)**2:25.65+.061*(y-7)-.0056*(y-7)**2
    const x=-30.66+.00125*(y+7.1)**2+.021*(z-middle)**2-.009*(z-middle)
    return [x+depth,y,z]
   }
   function fillet(u,t,depth=0){
    const [y,z,ny,nz]=trace(u),inset=radius*(1-sine(t))
    return face(y-ny*inset,z-nz*inset,depth+bevel*(1-cos(t*.5*PI)))
   }
   // Sweep a single closed shell from the middle of the face, over
   // the rounded perimeter and down the skirt, to the inside of the cap.
   put(n,25,(u,v)=>{
    const k=25*v
    if(k<10){
     const [,y,z]=fillet(u,0)
     return face(mix(yc,y,k/10),mix(zc,z,k/10),0)
    }
    if(k<=17)return fillet(u,(k-10)/7)
    const [x,y,z]=fillet(u,1)
    if(k<=21)return [mix(x,-26.6,(k-17)/4),y,z]
    return [-26.6,mix(y,yc,(k-21)/4),mix(z,zc,(k-21)/4)]
   },name)
 }
 thumb(forward,542,277,'key4',.182,.236)
 thumb(backward,785,228,'key5',.195,.24)
 // Inlaid illuminated badge follows the actual double curvature of the palm.
 const outline=[
  [[0,31],[24,47],[17,34],[37,43],[65,18],[77,11],[91,6],[106,3],[123,1],[99,11],[77,23],[58,36],[37,54],[48,68],[33,59],[19,44],[26,55],[12,46]],
  [[42,54],[62,40],[80,29],[105,18],[128,12],[123,19],[96,30],[73,42],[54,54],[73,59],[84,60],[90,58],[98,49],[104,38],[71,48],[121,24],[112,42],[103,56],[94,65],[84,67],[66,64]]
 ]
 for(const poly of outline){
   for(let i=0;i<68;i++){
    const cuts=poly.map((a,j)=>[a,poly[(j+1)%poly.length]]).filter(([a,b])=>(a[1]>i+.5)!==(b[1]>i+.5))
    const cross=(seg,z)=>mix(seg[0][0],seg[1][0],(z-seg[0][1])/(seg[1][1]-seg[0][1]))
    cuts.sort((a,b)=>cross(a,i+.5)-cross(b,i+.5))
    for(let j=0;j<cuts.length-1;j+=2){
      put(10,1,(u,v)=>{
        const x=mix(cross(cuts[j],i+v),cross(cuts[j+1],i+v),u)
        return upper(1.22+(x-64)*.204,31.09+(i+v)*.194,.063)
      },'badge')
    }
   }
 }
 // USB-C tongue, socket and rolled metal rim.
 const port=(a,r,y)=>{
  const t=PI*2*a
  return [.65+Math.sign(cos(t))*2.87+r*cos(t),y,6.45+r*sin(t)]
 }
 put(120,6,(a,t)=>port(a,2.14+.49*t,-52.8+.64*t),'groove')
 put(120,6,(a,t)=>port(a,1.88+.3*sin(t*PI),-53.21+.58*t),'socket')
 put(120,2,(a,t)=>port(a,1.97*t,-53.01),'groove')
 put(120,5,(a,t)=>port(a,1.72+.20*t,-53.21-.04*sin(t*PI)),'metal')
 put(8,2,(a,t)=>[.65+6.45*(a-.5),-53.13,6.45+(t-.5)*.65],'socket')
 sample.fair?.()
}

// The viewer builds the shell and hidden components separately. Print
// detail is supplied only by the offline authoring preview.
export function assembly({shell=[],artwork}={}){
 const {abs,max,min,PI,cos,sin,hypot}=Math,TAU=PI*2
 const items=[],cache=new Map(),left=[],right=[]
 const rev=v=>v.slice().reverse()
 for(let i=0;i<shell.length;i++){
  const p=shell[i],V=p.verts
  if(i>=26&&i<90){
   for(let j=0;j<V.length;j+=6){
    const x=V[j],y=V[j+1],z=V[j+2],b=max(0,1-z/5.7)**2
    if(y<-27&&y>-54.5)V[j+1]-=min(1,(-27-y)/12)*5.85*b
    if(abs(x)>16)V[j]+=Math.sign(x)*min(1,(abs(x)-16)/8)*1.05*b
   }
  }
  if([51,53,57,61,73,75,79,83].includes(i)){
   let path=[]
   for(let k=V.length/2;k<V.length;k+=6)path.push([V[k],V[k+1]])

   ;(i<72?left:right).push(...path)
   continue
  }
  const group=i>=90&&i<=94?'Wheel':i>=95&&i<=96?'Keys':i>=301?'Socket':i>=26&&i<=30||i===44||i===45||i>=49&&i<=61||i===64||i===67||i===68||i>=72&&i<=83||i===86?'Chassis':i===69||i===89?'Right_wall':'Cover'
  if(i===11||i===24)continue
  items.push({...p,group,original:true})
 }
 let group='Chassis'
 // Each small part is a run of independent quads. Store final Float32 values
 // as they are built and emit the predictable triangle order just once.
 // A run of adjacent faces usually uses the same material. Preserve the
 // original 55k-vertex split so every group still fits Uint16 indices.
 const full=part=>!part||part.used>6*55000
 let recent
 function part(mat){
  if(full(recent)||recent.group!==group||recent.mat!==mat){
   const key=group+':'+mat
   recent=cache.get(key)
   if(full(recent)){
    recent={group,mat,verts:new Float32Array(24*32),used:0}
    cache.set(key,recent)
    items.push(recent)
   }
  }
  const bucket=recent
  if(bucket.used===bucket.verts.length){
   const bigger=new Float32Array(bucket.used*2)
   bigger.set(bucket.verts)
   bucket.verts=bigger
  }
  return bucket
 }
 // Cable vertices are offset from a centerline along the supplied normal.
 function put(o,p,n,r=0){
  const v=o.verts,i=o.used
  v[i]=r?p[0]+n[0]*r:p[0];v[i+1]=r?p[1]+n[1]*r:p[1];v[i+2]=r?p[2]+n[2]*r:p[2]
  v[i+3]=n[0];v[i+4]=n[1];v[i+5]=n[2]
  o.used+=6
 }
 const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,k)=>a.map(x=>x*k)
 const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x],lerp=(a,b,u)=>a+(b-a)*u
 function unit(a){
  const k=1/(hypot(...a)||1)
  return a.length===3?[a[0]*k,a[1]*k,a[2]*k]:scale(a,k)
 }
 function direction(a,b){
  const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2],k=1/(hypot(x,y,z)||1)
  return [x*k,y*k,z*k]
 }
 function quad(a,b,c,d,m,n=null,t=null){
  const N=n||unit(cross(sub(b,a),sub(d,a)))
  const o=part(m)
  put(o,a,N);put(o,b,t||N);put(o,c,t||N);put(o,d,N)
 }
 const flat=(x,y,z)=>[x,y,z],axial=(x,y,z)=>[z,x,y],across=(x,y,z)=>[x,-z,y]
 const area=p=>p.reduce((s,a,j)=>s+(a[0]*p[(j+1)%p.length][1]-a[1]*p[(j+1)%p.length][0]),0)
 function tidy(path){
  const out=[]
  for(const p of path)if(!out.length||hypot(...sub(p,out.at(-1)))>.00005)out.push(p)
  if(out.length>2&&hypot(...sub(out[0],out.at(-1)))<.00005)out.pop()
  return out
 }
 function sweep(loops,z,mat,sign=1,T=flat){
  const lines=[],ySet=new Set()
  for(const ring of loops){
   for(let i=0;i<ring.length;i++){
    let a=ring[i],b=ring[(i+1)%ring.length]
    if(a[1]===b[1])continue
    if(a[1]>b[1])[a,b]=[b,a]
    const m=(b[0]-a[0])/(b[1]-a[1])
    lines.push([a[1],b[1],a[0],m]);ySet.add(a[1]);ySet.add(b[1])
   }
  }
  const cuts=[...ySet].sort((a,b)=>a-b)
  const x=(l,y)=>l[2]+l[3]*(y-l[0]),norm=direction(T(0,0,sign),T(0,0,0))
  for(let j=1;j<cuts.length;j++){
   let a=cuts[j-1],b=cuts[j],y=(a+b)/2
   if(b-a<1e-7)continue
   const tracks=lines.filter(l=>l[0]<y&&l[1]>y).sort((l,r)=>x(l,y)-x(r,y))
   for(let k=0;k+1<tracks.length;k+=2){
    const l=tracks[k],r=tracks[k+1]
    let P=T(x(l,a),a,z),Q=T(x(r,a),a,z),R=T(x(r,b),b,z),S=T(x(l,b),b,z)
    if(sign<0)quad(Q,P,S,R,mat,norm);else quad(P,Q,R,S,mat,norm)
   }
  }
 }
 function strip(A,B,z0,z1,mat,T=flat,smooth=false){
  const P=A.map(([x,y])=>T(x,y,z0)),Q=B.map(([x,y])=>T(x,y,z1)),n=A.length
  const N=P.map((p,i)=>unit(cross(sub(P[(i+1)%n],p),sub(Q[i],p))))
  const avg=N.map((a,i)=>unit(add(a,N[(i+n-1)%n])))
  for(let i=0;i<n;i++){let j=(i+1)%n;quad(P[i],P[j],Q[j],Q[i],mat,smooth?avg[i]:N[i],smooth?avg[j]:N[i])}
 }
 function slab(outer,lo,hi,mat,holes=[],T=flat,side=mat,smooth=false){
  const rings=[outer,...holes].map((r,j)=>(area(r)>0)===(j===0)?r:rev(r))
  sweep(rings,lo,mat,-1,T);sweep(rings,hi,mat,1,T)
  for(const r of rings)strip(r,r,lo,hi,side,T,smooth)
 }
 function box(x,y,z,w,l,h,m,rot=0){
  const cs=cos(rot),sn=sin(rot)
  const q=(u,v,t)=>[x+(u*w*cs-v*l*sn)/2,y+(u*w*sn+v*l*cs)/2,z+t*h/2]
  const a=q(-1,-1,-1),b=q(1,-1,-1),c=q(1,1,-1),d=q(-1,1,-1)
  const e=q(-1,-1,1),f=q(1,-1,1),g=q(1,1,1),k=q(-1,1,1)
  quad(d,c,b,a,m);quad(e,f,g,k,m);quad(a,b,f,e,m);quad(b,c,g,f,m);quad(c,d,k,g,m);quad(d,a,e,k,m)
 }
 function oval(x,y,rx,ry=rx,n=48,start=0,end=TAU){
  return Array.from({length:n},(_,i)=>[x+rx*cos(lerp(start,end,i/(end===TAU&&start===0?n:n-1))),y+ry*sin(lerp(start,end,i/(end===TAU&&start===0?n:n-1)))])
 }
 function rr(x,y,w,l,r,n=6){
  let p=[]
  r=min(w/2-.0001,l/2-.0001,r)
  for(let j=0;j<4;j++){
   const a=j*PI/2
   p.push(...oval(x+(j===0||j===3?1:-1)*(w/2-r),y+(j<2?1:-1)*(l/2-r),r,r,n,a,a+PI/2))
  }
  return tidy(p)
 }
 function soft(x,y,z,w,l,h,r,m,b=.1,n=5){
  b=min(b,r*.85,h*.44)
  const outer=rr(x,y,w,l,r,n),inner=rr(x,y,w-2*b,l-2*b,r-b,n)
  const lo=z-h/2,hi=z+h/2
  sweep([inner],lo,m,-1);sweep([inner],hi,m)
  strip(inner,outer,lo,lo+b,m,flat,true);strip(outer,outer,lo+b,hi-b,m,flat,true);strip(outer,inner,hi-b,hi,m,flat,true)
 }
 function lathe(x,y,profile,m,T=flat,n=40){
  const origin=T(0,0,0)
  for(let i=0;i<profile.length-1;i++){
   const [r,z]=profile[i],[R,Z]=profile[i+1]
   if(!r&&!R)continue
   // Neighbouring quads share an edge and its normal.
   let a,b,normal
   for(let j=0;j<=n;j++){
    const angle=TAU*j/n,c=cos(angle),s=sin(angle)
    const upper=T(x+r*c,y+r*s,z),lower=T(x+R*c,y+R*s,Z)
    const next=direction(T((Z-z)*c,(Z-z)*s,r-R),origin)
    if(j)quad(a,upper,lower,b,m,normal,next)
    a=upper;b=lower;normal=next
   }
  }
 }
 function disk(x,y,z,r,h,m,b=.06,n=32,T=flat){
  b=min(b,.42*h,.8*r)
  lathe(x,y,[[0,z],[r-b,z],[r,z+b],[r,z+h-b],[r-b,z+h],[0,z+h]],m,T,n)
 }
 function ring(x,y,z,r,q,h,m,b=.06,n=48,T=flat){
  b=min(b,.42*h,(r-q)*.4)
  lathe(x,y,[[q+b,z],[r-b,z],[r,z+b],[r,z+h-b],[r-b,z+h],[q+b,z+h],[q,z+h-b],[q,z+b],[q+b,z]],m,T,n)
 }
 function bar(a,b,w,z,h,m){box((a[0]+b[0])/2,(a[1]+b[1])/2,z,hypot(...sub(b,a)),w,h,m,Math.atan2(b[1]-a[1],b[0]-a[0]))}
 function line(p,w,z,h,m,loop=false){
  for(let i=1;i<p.length;i++)bar(p[i-1],p[i],w,z,h,m)
  if(loop)bar(p.at(-1),p[0],w,z,h,m)
 }
 function curvePath(points,n=8){
  const out=[points[0]]
  for(let i=1;i<points.length;i++){
   const a=out.at(-1),v=points[i]
   if(v.length==2)out.push(v);else for(let j=1;j<=n;j++){
    const t=j/n,s=1-t;out.push(a.map((k,b)=>s*s*s*k+3*s*s*t*v[b]+3*s*t*t*v[b+2]+t*t*t*v[b+4]))
   }
  }
  return tidy(out)
 }
 function cable(points,r,m,N=10){
  let tangent=[1,0,0],last
  const p=[]
  for(let j=0;j<points.length-1;j++){
   const A=points[max(0,j-1)],B=points[j],C=points[j+1],D=points[min(points.length-1,j+2)]
   for(let i=0;i<10;i++){const t=i/10;p.push(B.map((x,k)=>x+.5*t*(C[k]-A[k]+t*(2*A[k]-5*x+4*C[k]-D[k]+t*(3*(x-C[k])+D[k]-A[k])))))}
  }
  p.push(points.at(-1))
  for(let j=0;j<p.length;j++){
   const d=direction(p[min(j+1,p.length-1)],p[max(0,j-1)])
   if(abs(d[0])>.94&&!j)tangent=[0,1,0]
   const b=unit(cross(d,tangent));tangent=unit(cross(b,d))
   const rows=Array.from({length:N},(_,i)=>add(scale(tangent,cos(TAU*i/N)),scale(b,sin(TAU*i/N))))
   if(last)for(let i=0;i<N;i++){
    const k=(i+1)%N
    const out=part(m)
    put(out,p[j-1],last[i],r);put(out,p[j-1],last[k],r)
    put(out,p[j],rows[k],r);put(out,p[j],rows[i],r)
   }
   last=rows
  }
 }

 const detail=artwork?.({curvePath,oval,rr,slab,line,box,sweep,ring,bar,disk,axial,flat})
 const sensor=[.65,1.25],posts=[[-20.45,25.65],[20.95,25.65]]
 const [sx,sy]=sensor
 if(shell.length){
 // Underside as seen with the nose up. Left/right are reversed in this view.
 const foot=tidy([...right,...rev(left)])
 const dpi=[[16.85,-4.12],[16.85,7.2]],slider=[-16.55,1.35]
 const features=[oval(...sensor,5.68),...dpi.map(a=>oval(...a,3.87)),rr(...slider,8.8,14.9,4.34),...posts.map(a=>oval(...a,3.83))]
 const receiver=rr(.62,39.65,11.45,10.05,.68)
 slab(foot,0,1.47,'abs',[...features,receiver],flat,'lacquer')
 function outlineCoat(path,x,y,z,mat,w,h){
  const inner=path.map(([a,b])=>[x+(a-x)*w,y+(b-y)*w])
  const out=area(path)>0?path:rev(path),inn=area(inner)>0?inner:rev(inner)
  sweep([inn],z-h,mat,-1)
  strip(inn,out,z-h,z,mat,flat,true)
  strip(out,out,z,.055,mat,flat,true)
 }
 const toPad=([x,y])=>[(250-x)/(7.34+.012*max(0,y-610)),(y-414)/7.08]
 const pad1=curvePath([[168,75],[174,73,178,75,179,83],[195,173],[199,196,184,207,162,201],[73,168],[62,164,64,158,69,150],[89,119,132,84,168,75]],12).map(toPad)
 const pad2=curvePath([[72,657],[150,632],[179,623,195,639,189,661],[164,754],[162,765,155,766,146,761],[108,739,80,706,64,670],[61,663,64,659,72,657]],12).map(toPad).map(([x,y])=>[x*.978,y-1.5-.065*(y-38)])
 group='PTFE_glides'
 for(const [p,x,y] of [[pad1,15.6,-38.5],[pad2,15.6,38.6]])for(const s of [-1,1]){
  const a=p.map(([u,v])=>[u*s+.1,v])
  outlineCoat(a.map(([u,v])=>[s*x+(u-s*x)*1.057,y+(v-y)*1.06]),s*x,y,-.05,'lacquer',.991,.115)
  outlineCoat(a,s*x,y,-.20,'tread',.965,.38)
 }
 if(detail){
  group='Underside_legend'
  detail.underside(sensor,dpi,slider)
 }
 group='Sensor_window'
 ring(sx,sy,-.18,10.32,5.72,.22,'lacquer',.08,76)
 ring(sx,sy,-.575,9.36,5.98,.444,'tread',.135,90)
 ring(sx,sy,-.202,5.94,5.05,1.83,'abs',.15,64)
 ring(sx,sy,.37,5.04,4.07,1.69,'smoke',.22,56)
 disk(sx,sy,1.42,4.23,1.22,'lens',.28,56)
 soft(sx,sy,1.44,4.22,6.22,.87,.73,'crystal',.22)
 soft(sx,sy,1.015,3.12,3.46,.58,.55,'smoke',.15)
 disk(sx,sy,.56,1.05,.4,'void',.08,38);disk(sx-.31,sy-.24,.513,.23,.07,'crystal',.03,16)
 group='Controls'
 for(const [x,y] of dpi){
  ring(x,y,-.143,4.42,3.42,1.69,'lacquer',.21)
  disk(x,y,.31,3.59,1.7,'void')
  disk(x,y,-.233,2.994,1.4,'satin',.283,56)
 }
 const [rx,ry]=slider
 slab(rr(rx,ry,9.27,15.38,4.55),-.131,1.8,'lacquer',[rr(rx,ry,7.7,13.84,3.8)],flat,'abs',true)
 soft(rx,ry,1.08,8.3,14.34,1.18,4.1,'void',.13)
 soft(rx,ry-.62,.24,5.99,10.4,1.15,2.94,'graphite',.24)
 for(let j=-3;j<4;j++)box(rx,ry-.62+j*1.24,-.384,5.65-1.9*(abs(j)/3)**4,.55,.24,'satin',.353)
 group='Receiver_bay'
 slab(rr(.62,39.65,12.15,10.79,.85),.035,3.93,'abs',[receiver])
 soft(.62,39.65,3.94,12.08,10.66,.6,.75,'void')
 soft(.62,39.65,1.28,10.56,8.95,1.86,.61,'lacquer')
 box(.62,43.4,.29,9.9,.72,.27,'rib')
 if(!detail)return finish()
 }
 function screw(x,y,z,r,down=false){
  const b=down?-1:1
  const recess=curvePath([[-.17,-.71],[.17,-.71],[.17,-.19],[.7,-.19],[.7,.19],[.17,.19],[.17,.71],[-.17,.71],[-.17,.19],[-.7,.19],[-.7,-.19],[-.17,-.19]]).map(([a,c])=>[x+r*(.96*a-.28*c),y+r*(.96*c+.28*a)])
  const z1=z-.39*b
  disk(x,y,z1-(b>0?.58:0),r,.58,'steel',.1,28)
  slab(oval(x,y,r*.95,r*.95,30),min(z,z1),max(z,z1),down?'bronze':'steel',[recess])
  sweep([recess],z1+b*.011,'void',b)
 }
 group='Fasteners'
 for(const [x,y] of posts){
  ring(x,y,-.086,4.25,3.57,1.63,'lacquer',.18,46)
  ring(x,y,1.45,4.32,3.48,6.73,'abs',.19,42)
  ring(x,y,6.25,3.51,2.09,1.98,'rib',.13,40)
  disk(x,y,2.27,3.6,3.6,'void',.1,32)
  screw(x,y,1.33,2.49,true)
 }

 // Injection ribs and the two lower side returns. The long right cheek
 // is revealed only with the lid removed. Its outside is on the cover in V5.
 group='Ribs'
 for(let d of [-1,1]){
  const nodes=[[23,-43],[24.1,-37],[24.4,-28],[24.2,-21],[24,-17],[24.1,-11],[24.1,0],[24.7,8],[25,15.2],[25.6,21],[25.6,28],[24.7,31],[22,36],[18.9,41],[14,44.6],[8,48.5]].map(([x,y])=>[d*x,y])
  for(let j=1;j<nodes.length;j++){
   const [x,y]=nodes[j],h=y<16?5.21:y<27?4.72:5.78
   bar(nodes[j-1],nodes[j],.73,1.2+h/2,h,'abs')
   if(y>28||y<-22||y<17&&y>-15){
    const l=y<=17?1.45:y<=31?6.6:y<40?5.95:4.1
    box(x-d*l/2,y,1.16+h*.47,l,.76,h*.95,'rib')
   }
  }
  for(const [x,y,l,h] of [[22,-34,18,8.94],[23,-25,4.3,13.2],[24,-8,16.4,6.6],[24,14,5.2,10.55],[18.5,34,6.85,8.7],[12.75,41.3,8.2,7.8],[8.9,43.6,12.8,7.6]]){
   box(x*d,y,h/2+1.3,.83,l,h,'abs')
  }
  for(const [x,y,w,h] of [[20.6,31,8.7,6.5],[15.65,38.7,7.3,7.5],[10.9,44.1,6.7,6.51],[12.77,35.15,9.8,6.42],[23.83,18.76,3.1,7.73]]){
   box(d*x,y,1.3+h/2,w,.76,h,'rib')
  }
  box(d*17.22,34.33,6.87,2.8,1.5,1.89,'abs')
  box(d*16.95,34.63,7.92,3.23,.92,.85,'rib')
  box(d*19.75,-48.97,9.45,4.37,4.04,8.92,'abs')
  box(d*19.86,-49.35,13.96,4.14,2.86,.41,'edge')
  for(let i=0;i<2;i++)box(d*(18.81+2.05*i),-49.35,14.31,1.34,2.46,.48,'nickel')
  for(let i=0;i<4;i++){
   const x=3.72+4.24*i
   const y=-54.9+(x/18)**2*2.4,h=15.8-(x/18)**2*2.2
   slab([[-51.5,9.6],[-49.45,9.6],[-49.45,h],[y-1.6,h],[y-1.6,12.54],[-51.5,11.92]],d*x-.27,d*x+.27,'rib',[],axial)
  }
 }
 // Raised rear light pipe ramp and receiver retainer.
 const rampPlate=[ [34.6,6.85],[48.29,9.16],[48.32,9.79],[34.6,7.36] ]
 slab(rampPlate,-6.43,8.14,'graphite',[],axial)
 for(const x of [-6,7.71])slab([[36.3,1.42],[47.7,1.42],[47.7,9.22],[36.3,7.23]],x-.43,x+.43,'abs',[],axial)
 box(.91,49.47,4.14,14.33,.66,5.31,'rib')
 for(const d of [-1,1])box(d*5,47.84,4.07,1.18,5.23,4.88,'abs')
 if(detail){
  group='Inner_cheek'
  detail.cheek()
 }
 group='Ribs'
 for(let y of [-40,-29,-22,-5,14])box(-24.07,y,6.63,2.38,.58,10.45,'abs')
 box(-24.44,-10.9,12.45,.82,14.4,9.1,'abs')
 for(let y of [-12.4,8.48]){
  box(-24.18,y,14.31,4.25,4.64,3.6,'abs')
  box(-22.77,y,14.83,1.24,4.81,5.1,'rib')
  box(-24.68,y,17.35,4.33,4.66,1.42,'abs')
 }
 // USB shell and wheel hub. Axle, encoder and two bearing forks are separate.
 group='Connector'
 soft(.65,-47.86,6.94,10.71,8.44,4.94,.82,'nickel',.42)
 box(.65,-47.08,9.33,9.15,5.58,.39,'steel')
 for(let i of [-1,1])box(.65+i*3.2,-48.77,9.46,1.41,1.99,.19,'graphite')
 group='Wheel'
 const wy=-34.56,wz=22.32,wx=1.23
 for(const d of [-1,1]){
  const x=wx+(d===1?3.84:-4.2)
  ring(wy,wz,x,10.54,9.64,.39,'axle',.108,64,axial)
  ring(wy,wz,x,9.65,5.8,.38,'graphite',.13,64,axial)
  disk(wy,wz,x,5.82,.43,'axle',.14,56,axial)
  disk(wy,wz,x+(d===1?.12:-.38),3.29,.79,'pale',.17,40,axial)
 }
 disk(wy,wz,-10.49,1.61,23.9,'axle',.16,40,axial)
 for(const d of [-1,1]){
  const x=wx+6.28*d
  const support=[[wy-5.77,9.54],[wy+5.24,9.54],[wy+5.24,12.59],[wy+3.96,14],[wy+3.96,24.1],[wy+2.41,24.1],[wy+1.73,22.6],[wy+1.7,21.15],[wy-1.76,21.15],[wy-2.7,24.1],[wy-3.81,24.1],[wy-4.44,13],[wy-5.77,12.1]]
  slab(support,x-.89,x+.89,'abs',[],axial)
  box(x,wy,11.4,3.6,10.2,3.6,'lacquer')
  box(x,wy+3.8,16.38,3,1.04,9.42,'rib')
 }
 group='Encoder'
 const enc=[[-39.97,9.54],[-29.43,9.54],[-29.43,22.5],[-30.1,24.89],[-33.57,26.67],[-35.29,26.67],[-39.25,24.65],[-39.97,22.5]]
 slab(enc,-10.89,-7.56,'edge',[oval(wy,wz,1.76)],axial)
 for(let x of [-11.18,-7.71]){
  slab(enc,x,x+.29,'bronze',[oval(wy,wz,1.76)],axial)
  ring(wy,wz,x-.14,2.51,1.58,.49,'nickel',.075,32,axial)
  for(let k of [-1,1])disk(wy+k*3.59,18.84,x-.17,.63,.68,'steel',.06,16,axial)
 }
 box(-9.45,wy,11.4,4.66,10.7,3.53,'graphite')
 box(10.3,wy,13.56,6.7,8.17,7.73,'epoxy')
 box(10.4,wy,18.97,4.92,5.01,3.39,'elastic')
 for(const d of [-1,1])box(10.2,wy+d*4.15,12.71,6.25,.41,6.39,'gold')

 // Main board outline, castellations, two scallops around the case screws.
 group='Main_board'
 const Z=9.55, pcb=curvePath([[-14.9,-45.85],[14.3,-45.85],[22.48,-39.71],[22.62,5.68],[21.63,6.01],[21.63,20.52],[20.96,20.52],[18.02,20.52,15.92,22.74,15.92,25.65],[15.92,36.77],[-15.33,36.77],[-15.33,25.65],[-15.33,22.74,-17.55,20.52,-20.45,20.52],[-20.45,9.94],[-19,9.94],[-19,-4.27],[-21.75,-4.27],[-21.75,-39.3]],12)
 const mounts=[[3.14,-12.19],[-5.9,20.76],[16.12,15.84]]
 const plated=[[-12.85,-38.3],[10.31,-38.1],[-13.81,34.73],[12.7,34.73],[-13.79,32.48],[19.93,-15.16]]
 const openings=[...mounts.map(a=>oval(...a,1.31,1.31,28)),...plated.map(a=>oval(...a,.58,.58,14)),rr(.67,1.25,7.42,8.44,.64,5)]
 slab(pcb,8.28,Z,'board',openings,flat,'core')
 line(pcb,.37,Z+.046,.096,'gold',true)
 for(const [x,y] of plated)ring(x,y,Z,.93,.56,.073,'gold',.023,18)
 for(const [x,y] of mounts){
  disk(x,y,1.3,2.79,6.95,'abs');ring(x,y,Z,2.79,2.6,.04,'silk',.012,26)
  disk(x,y,9.48,1.71,.65,'lacquer',.12,22);screw(x,y,10.39,1.31)
 }
 for(let s of [-1,1])for(const [x,y] of [[14,-38],[13,33],[19,-25]]){
  ring(x*s,y,1.42,2.05,1.12,6.85,'rib',.14,20)
 }
 // Left antenna meander and copper clearances.
 line([[-15.81,-42.6],[-20.59,-38.4],[-20.59,-22.4],[-15.84,-22.4]],.71,Z+.043,.064,'gold')
 for(const k of [-25.07,-27.7])box(-18.55,k,Z+.045,4.4,.69,.08,'gold')
 line([[-12.13,-40.74],[-12.13,-26.1],[12.32,-26.1],[12.32,-40.74],[-12.13,-40.74]],.38,Z+.063,.098,'gold')
 for(let i=0;i<6;i++)for(let j=0;j<3;j++){
  const x=17.42+j*1.21,y=-24.9+i*1.31
  if(!i&&!j)box(18.56,-21.64,10.51,4.03,8.34,1.81,'epoxy')
  disk(x,y,11.39,.31,.09,'gold',.031,10);disk(x,y,11.47,.185,.04,'void',.012,10)
 }
 for(let j=0;j<6;j++)box(15.71,-24.86+j*1.31,9.73,1.62,.64,.3,'nickel')
 function trace(c,w=.13,mat='edge'){line(c,w,9.577,.031,mat)}
 for(let i=0;i<5;i++){
  trace([[-6.3+i*.38,-15.11],[-6.3+i*.38,-11+i*.39],[-2.6+i*.41,-7.3+i*.4],[-2.6+i*.41,3.62]])
  trace([[5.6,-2.2+i*.51],[11,-2.2+i*.51],[16.41,3.21+i*.51],[16.41,9.13+i*.5]])
  trace([[-8.61,6.2+i*.54],[-5.9,6.2+i*.54],[-2.4+i*.53,9.7+i*1.07],[-2.4+i*.53,22.87]])
  trace([[5.7+i*.42,8.15],[5.7+i*.42,16.1],[2+i*.42,19.8],[2+i*.42,27]])
 }
 for(let i=0;i<3;i++)trace([[12.65+i*.53,-26],[12.65+i*.53,-18.55],[10.76+i*.53,-16.66],[10.76+i*.53,-8.48]],.173)
 group='Click_switches'
 for(const d of [-1,1]){
  const x=wx+d*17.22,y=-34.26
  soft(x,y,10.78,8.93,16,2.32,.73,'lacquer',.25)
  soft(x,y,12.26,7.96,14.57,1.48,.62,'wine',.24)
  soft(x,y,14.27,6.96,13.31,3.81,.54,'red',.26)
  soft(x,y,16.37,6.65,13.03,.57,.42,'ruby',.13)
  for(let i=0;i<14;i++){
   const a=-7.15+i*1.105
   bar([x+d*(-2.94+max(0,(a-3.7)*1.22)),y+min(6.1,a+2.2)],[x+d*(2.91-max(0,(-a-3.81)*1.22)),y+max(-6.1,a-2.21)],.185,16.701,.099,'wine')
  }
  for(const s of [-1,1])box(x+3.44*s,y,14.29,.31,9.9,3.67,'wine')
  box(x,y+4.1,16.64,3.31,2.63,.18,'red')
  soft(x,y-1.93,17.18,3.85,1.67,1.19,.42,'epoxy',.16)
  for(const s of [-1,1])box(x+s*3.83,y,11.3,.5,10.8,1.29,'abs')
 }
 group='Thumb_switches'
 for(const y of [-12.51,8.71]){
  const x=-13.03
  soft(x,y,11.79,13.42,5.89,4.36,.42,'epoxy',.17)
  soft(x,y,14.15,13.29,5.76,.72,.36,'abs',.123)
  box(x-2.59,y,14.53,1.93,3.54,.21,'void')
  soft(x-2.59,y,14.87,1.03,3.09,.63,.17,'cyan',.076)
  for(let d of [-1,1]){
   box(x+5.94*d,y,11.62,.67,5.93,3.39,'lacquer')
   box(x+5.27*d,y-3.04,9.86,.89,.68,.49,'solder')
  }
  detail?.type('SW',x+2.86,y,14.53,2.71,1.31,'edge')
 }
 group='Optics'
 soft(sx,sy,4.87,8.6,9.56,4.51,1.12,'smoke',.46)
 soft(sx,sy,7.69,6.76,7.81,2.42,1.14,'crystal',.29)
 soft(1.38,.08,10.86,9.66,16.85,2.55,.59,'epoxy',.29)
 soft(1.38,.08,12.15,9.2,16.51,.5,.57,'steel',.115)
 for(const y of [-7.28,7.38])box(1.35,y,12.43,3.66,.66,.07,'void')
 for(const y of [-6.67,6.88])for(const d of [-1,1])disk(1.33+3.55*d,y,12.4,.271,.046,'lacquer',.01,12)
 disk(1.38,.34,12.41,.61,.089,'graphite',.02,16)
 for(const d of [-1,1])for(let i=0;i<7;i++){
  const y=-6.55+2.18*i
  box(1.4+5.52*d,y,9.78,1.77,1.17,.42,'solder')
  box(1.4+5.01*d,y,10.43,.45,.82,1.37,'gold')
  box(1.4+4.73*d,y,11.14,.81,.78,.33,'nickel')
 }
 // Package seen immediately behind the left encoder. The marking is unreadable.
 group='Logic_package'
 soft(-7.92,-19.53,10.42,7.48,7.27,1.57,.24,'chip',.139)
 disk(-10.66,-21.91,11.2,.28,.033,'edge',.007,14)
 for(let i=0;i<8;i++){
  for(const s of [-1,1]){
   box(-7.92+3.69*s,-22.29+.79*i,9.76,.7,.33,.33,'nickel')
   box(-10.72+.8*i,-19.53+3.61*s,9.76,.33,.64,.33,'nickel')
  }
 }
 group='Components'
 const ic=(x,y,w,l,pins)=>{
  box(x,y,10.08,w,l,.98,'epoxy')
  disk(x-w*.28,y-l*.29,10.59,.154,.026,'edge',.009,8)
  for(let j=0;j<pins;j++)for(const d of [-1,1])box(x+d*w*.52,y+l*((j+.5)/pins-.5),9.82,.86,l/pins*.52,.38,'solder')
 }
 ic(8.42,-19.08,4.62,3.7,4);ic(-11.01,-1.14,2.86,3.53,4);ic(3.67,24.22,3.36,3.22,4)
 ic(-6.48,30.71,3.3,3.61,3);ic(7.61,30.6,2.51,3.39,4);ic(12.43,29.73,1.93,2.63,3)
 soft(16.36,-11.54,10.69,3.84,3.83,2.21,.39,'flux',.19)
 detail?.type('2R2',16.36,-11.54,11.814,2.65,1.08,'void',PI*.5)
 soft(10.3,12.6,10.39,2.64,2.68,1.62,.35,'flux',.21)
 let seed=707
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function resistor(x,y,vertical=false,s=1){
  const l=s*(1.04+random()*.37),w=s*.67,h=s*(.29+.21*random()),rot=vertical?PI/2:0
  const m=['tan','ceramic','chip','graphite','ceramic','flux'][Math.floor(random()*6)]
  box(x,y,Z+h*.5+.08,l*.75,w,h,m,rot)
  for(const t of [-1,1]){
   const u=t*l*.424
   box(x+(vertical?0:u),y+(vertical?u:0),Z+h*.45+.053,l*.265,w*1.09,h*.98,'nickel',rot)
  }
  if(detail){
   const a=vertical?w:l,b=vertical?l:w
   for(const t of [-1,1])box(x+t*(a*.5+.14),y,Z+.028,.063,b+.33,.03,'silk')
   for(const t of [-1,1])box(x,y+t*(b*.5+.14),Z+.028,a+.33,.063,.03,'silk')
  }
 }
 const grids=[
  [-17,-22,3,3,1.67,1.11,0,.74],[-15.5,-18.7,2,3,1.28,1.88,1,.89],
  [7.45,-44,4,2,1.71,1.26,0,.82],[-11.74,-43.9,3,2,1.86,1.31,0,.86],
  [-3.01,-19.25,4,2,1.72,1.46,0,.8],[-5.14,-15.4,2,4,2,1.26,0,.86],
  [10.38,-15.53,5,1,1.79,1.3,0,.96],[10.64,-13.79,2,4,1.89,1.43,0,.9],[7.88,-6.4,2,5,1.88,1.4,0,.88],
  [-16.33,-8.12,5,2,1.45,2.02,1,.85],[-16.5,-3.8,2,4,1.7,1.29,0,.74],
  [-8.31,-5.47,2,6,1.33,1.79,1,.77],[-15.43,1.26,3,3,1.79,1.29,0,.83],
  [7.17,9.64,4,2,1.42,1.81,1,.84],[4.24,15.65,4,2,1.48,1.97,1,.74],
  [-2.37,17.98,3,4,1.98,1.37,0,.88],[-11.77,24.94,5,2,1.47,2.22,1,1],
  [-3.72,23.5,3,3,1.54,1.81,1,.82],[7.38,21.48,4,3,1.4,1.95,1,.81],
  [-10.9,28.3,2,4,1.56,1.75,1,.84],[2.5,27.16,3,3,1.48,1.88,1,.83],
  [5.47,33.38,4,2,1.86,1.2,0,.83],[-4.5,33.52,4,2,1.78,1.28,0,.86],[9.83,28.99,1,3,1.23,1.41,0,.73]]
 for(const [x,y,cols,rows,dx,dy,v,s] of grids)for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)if(random()>.095)resistor(x+dx*i,y+dy*j,v,s)
 for(let i=0;i<145;i++){
   const x=(random()-.5)*30,y=-23+random()*56.83
   if(abs(x)<6&&abs(y)<10||abs(y-19.91)<3&&x<0)continue
   disk(x,y,9.559,.127,.028,i%3?'edge':'gold',.005,7)
 }
 soft(.87,31.47,10.32,3.52,3.57,1.38,.33,'white',.21)
 disk(.87,31.47,11.01,1.18,.26,'led',.1,24)
 if(detail){
  group='Board_silkscreen'
  detail.board(Z)
 }
 group='Battery_socket'
 soft(-15.53,18.65,10.05,6.12,4.59,1,.56,'plastic')
 for(const s of [-1,1]){
  box(-15.53+s*2.69,18.65,11.64,.66,4.57,3.38,'white')
  box(-15.53,18.65+s*2.01,11.63,5.4,.54,3.24,'plastic')
 }
 for(let i=0;i<3;i++){
  box(-17.02+i*1.46,18.65,11.54,.35,.5,2.49,'gold')
  box(-17.02+i*1.46,15.99,9.91,.61,1.17,.62,'nickel')
 }

 // Clip-on battery carrier. The underside of the tray is inferred.
 group='Battery_cage'
 const bx=3.31,by=.48
 for(const [x,y] of mounts){
  ring(x,y,9.76,2.47,1.53,5.12,'abs',.16,38)
  ring(x,y,14.64,2.6,1.39,.58,'rib',.15,36)
  screw(x,y,15.13,1.41)
 }
 soft(bx,by,15.39,28.78,35.35,1.02,1.48,'abs',.32)
 // The wire fork and the near sidewall form one continuous moulding.
 // Construct separate offset curves at the two bevels of its Y/Z profile.
 function carrierSide(x,form,width,bevel){
  const edge=offset=>{
   const out=[]
   for(let j=0;j<form.length;j++){
    const v=form[j].slice(0,2),a=unit(sub(form[(j+form.length-1)%form.length].slice(0,2),v)),b=unit(sub(form[(j+1)%form.length].slice(0,2),v))
    const h=Math.acos(min(1,max(-1,a[0]*b[0]+a[1]*b[1])))/2
    const k=unit(add(a,b)),r=form[j][2]
    const m=add(v,scale(k,r/sin(h)))
    const dir=Math.sign(a[1]*b[0]-a[0]*b[1])
    const start=Math.atan2(a[0]*dir,-a[1]*dir)
    const n=Math.max(4,Math.ceil((PI-2*h)*7))
    for(let i=0;i<=n;i++){
     const angle=start+dir*(PI-2*h)*i/n
     out.push(add(m,scale([cos(angle),sin(angle)],r-dir*offset)))
    }
   }
   return out
  }
  const A=edge(0),B=edge(bevel),x1=x-width/2,x2=x+width/2
  sweep([B],x1,'abs',-1,axial);sweep([B],x2,'abs',1,axial)
  strip(B,A,x1,x1+bevel,'rib',axial,true);strip(A,A,x1+bevel,x2-bevel,'abs',axial,true);strip(A,B,x2-bevel,x2,'rib',axial,true)
 }
 const forkX=-10.62
 const cheek=[
  [-16.93,15.07,.48],[20.72,15.07,.81],[25.81,16.02,1.07],[26.58,18.46,.97],
  [26.39,29.43,.36],[24.49,29.43,.36],[24.25,20.64,1.76],
  [20.56,20.64,1.76],[20.25,29.53,.52],[16.75,29.53,.52],
  [16.75,20.07,.49],[15.37,18.87,.74],[-10.47,18.87,.49],
  [-11.74,20.45,.72],[-11.74,24.64,.43],[-16.93,24.64,.48]]
 carrierSide(forkX,cheek,1.85,.133)
 // Form a short return on the trailing edge and a web to the fixing boss.
 soft(-9.58,25.61,23.8,1.17,1.44,10.86,.31,'abs',.121)
 const brace=[[-11.42,17.39],[-7.54,17.39],[-6.97,18.66],[-8.02,20.47],[-7.73,22.13],[-5.94,23.17],[-7.61,23.41],[-9.82,26.32],[-11.14,25.91]]
 slab(brace,14.86,16.03,'abs')
 soft(-9.29,23.63,17.11,1.41,4.39,3.27,.48,'abs',.21)
 soft(-10.54,20.01,15.39,1.84,9.69,1.17,.49,'abs',.16)
 const farCheek=[[-16.92,15.15,.45],[17.79,15.15,.36],[17.79,24.68,.38],[16.28,24.68,.36],[15.86,20.54,.34],[14.66,18.82,.63],[-10.68,18.82,.56],[-11.83,20.08,.44],[-11.83,24.64,.45],[-16.92,24.64,.42]]
 carrierSide(bx+14.06,farCheek,1.15,.105)
 // A central cutout in the low transverse stop releases the leads from the pouch.
 for(const d of [-1,1]){
  soft(bx+d*8.03,17.51,18.78,11.47,1.21,6.99,.31,'abs',.136)
  soft(bx+d*8.03,17.53,21.98,11.51,1.32,.65,.27,'rib',.15)
 }
 soft(3.31,17.41,16.55,5.06,1.07,2.48,.37,'abs',.147)
 soft(13.46,18.03,15.13,7.51,3,1.48,.58,'rib')
 box(bx,-16.83,18.92,27.33,1.22,7.42,'abs')
 box(bx,-16.93,22.47,26.93,1.48,.49,'rib')

 box(14.92,16.83,16.41,3.42,2.99,2.29,'abs')
 box(-10.75,-19.34,14.18,11.33,7.44,1.35,'abs')
 box(-10.58,-17.03,15,11.46,2.84,1.1,'abs')
 box(11.52,-15.98,12.47,2.45,2.28,5.57,'abs')
 // Welded pouch with top and bottom folds and an inset printed label.
 group='Battery'
 soft(bx,by,18.69,26.3,32.12,5.58,1.62,'film',.76,8)
 soft(bx,by-.27,19.37,25.47,30.33,5.68,1.81,'pouch',1.05,9)
 for(const d of [-1,1]){
  soft(bx+d*12.49,by,19,1.32,29.85,4.91,.63,'amber',.33)
  soft(bx,by+d*15.09,19.15,24.96,1.92,4.69,.86,'film',.31)
  soft(bx,by+d*14.69,21.17,23.46,2.29,1.42,.63,'amber',.43)
  for(let i=0;i<6;i++){
   let X=bx+10.44-i*.82
   bar([X*d+(1-d)*bx,by+d*15.2],[(X-.87)*d+(1-d)*bx,by+d*14.38],.108,21.91,.066,'film')
  }
 }
 if(detail){
  group='Battery_label'
  detail.cell(bx,by,random)
 }
 group='Battery_wires'
 soft(-15.53,18.65,13.36,4.86,3.27,2.29,.34,'white',.12)
 // Wires rise from the rear tab, bow over the mounting screw, pass through
 // the open fork from inside to outside, then bend downward to the plug.
 soft(bx,16.23,19.14,3.71,.92,1.89,.31,'fold',.12)
 soft(bx,16.353,20.21,4.06,.878,.446,.16,'amber',.093)
 for(const side of [-1,1]){
  soft(-15.53+side*2.23,18.57,14.36,.4,2.97,.91,.129,'white',.082)
  soft(-15.53+side*1.76,20.15,14.06,.75,.39,1.08,.09,'plastic',.061)
 }
 soft(-15.53,16.99,14.12,2.62,.38,.63,.118,'plastic',.064)
 for(let i=0;i<3;i++){
  const t=i-1,xx=-15.53+t*1.38
  soft(xx,18.49,14.44,1.25,1.68,.31,.173,'plastic',.06)
  slab(rr(xx,18.49,1.22,1.66,.16),14.57,14.96,'white',[rr(xx,18.49,.878,1.08,.268)])
  soft(xx,18.49,14.622,.941,1.21,.073,.23,'edge',.027)
  soft(xx,19.694,14.57,.69,.385,.08,.091,'ceramic',.033)
  box(xx,19.724,14.613,.425,.236,.04,'nickel')
  const path=[
   [bx+.79*t,16.08,19.24],
   [bx-.07+.8*t,17.45,19.47+.08*t],
   [2.26+.72*t,20.33+.24*t,20.48+.19*t],
   [-.25+.51*t,23.13+.54*t,21.73+.37*t],
   [-3.43+.19*t,24.43+.66*t,23.26+.49*t],
   [-6.48-.12*t,24.11+.62*t,25.02+.52*t],
   [-8.85-.21*t,23.23+.58*t,26.22+.57*t],
   [-10.61-.24*t,22.45+.54*t,26.53+.61*t],
   [-12.56-.39*t,21.63+.6*t,26.14+.52*t],
   [-14.23-.49*t,20.78+.74*t,24.98+.26*t],
   [-15.19-.05*t,19.9+.805*t,23.10-.21*t],
   [-15.54+.72*t,19.16+.52*t,20.41-.23*t],
   [xx-.18*t,18.65+.14*t,17.74],[xx,18.49,15.86],[xx,18.49,14.56]]
  cable(path,.357,['wireR','wireB','wireY'][i],18)
 }

 return finish()
 function finish(){
  for(const p of items)if(!p.original){
   // Software rendering retains this array, so trim unused capacity.
   if(p.verts.length!==p.used){
    const bytes=p.used*Float32Array.BYTES_PER_ELEMENT,buffer=p.verts.buffer
    p.verts=new Float32Array(buffer.transferToFixedLength?.(bytes)??buffer.slice(0,bytes))
   }
   const n=p.used/6
   const idx=new Uint16Array(n*3/2)
   p.idx=idx
   for(let i=0,j=0;i<n;i+=4){
    idx[j++]=i;idx[j++]=i+1;idx[j++]=i+2
    idx[j++]=i;idx[j++]=i+2;idx[j++]=i+3
   }
  }
  return items
 }
}
