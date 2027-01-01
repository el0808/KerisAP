import {pi,sin,cos,pow,abs,min,max,bound,mix,curve} from './math.js'
import {ensureMeshes} from './asset.js'

export function createSoftware(canvas,s,design){
 const mesh=[]
 const ctx=canvas.getContext('2d'),buffer=document.createElement('canvas'),buf=buffer.getContext('2d')
 const storedLayers=[]
 let N=0,zbuffer,ledMask,img,data,layer
 let zoom,sinY,cosY,sinE,cosE,keys,lights,selected,lightPower,glowColor,glass,project
 const persp=430
 // Softbox reflections in view space. The two finishes share the same studio.
 function spot(a,b,c){return Math.exp(-a*a-b*b-c*c)}
 function raster(obj,mirrored=false){
  // The CPU path only expands the parts reached by this view.
  const verts=obj.verts??=Float32Array.from(obj.packed,(x,i)=>x/(i%6<3?512:2047))
  const {idx,mat}=obj
  const q=obj.screen||(obj.screen=new Float32Array(verts.length/6*10))
  const top=mat==='key1'||mat==='key2',switchCap=mat==='key4'||mat==='key5'
  const satin=mat==='palm',side=mat==='flank'
  const width=top||side?1.34:switchCap?1.04:mat==='center'?.69:1
  for(let i=0,k=0;i<verts.length;i+=6,k+=10){
   const x=verts[i],y=verts[i+1],z=verts[i+2],nx=verts[i+3],ny=verts[i+4],nz=verts[i+5]
   let dy=-sinY*x+cosY*y,dz=mirrored?-z-17.44:z-17,D=dy*cosE+dz*sinE,p=zoom*persp/(persp-D)
   let dx=cosY*x+sinY*y,vy=dy*sinE-dz*cosE
   let u=cosY*nx+sinY*ny,v=-sinY*nx+cosY*ny,w=v*cosE+(mirrored?-nz:nz)*sinE
   v=v*sinE-(mirrored?-nz:nz)*cosE
   if(w*(persp-D)<u*dx+v*vy){u=-u;v=-v;w=-w}
   let diff=.34+.46*abs(nz)+.32*max(0,-.50*u-.82*v+.29*w)+.13*w
   let spec,bounce=0
   if(mirrored){
    diff=.65+.32*abs(nz)
    spec=10+42*pow(1-min(1,abs(w)),2)*curve(0,6,z)+22*max(0,v)
   }else if(layer===0){
    // Tilted area lights across the crown and the injection-molded edges.
    const U=u+dx*.0018,V=v+vy*.00155
    const a=U+.4,b=V+.74
    const left=spot((a*.87-b*.48)/(.50*width),(b*.87+a*.48)/(.16*width),(w-.53)/(.44*width))
    const strip=spot((U-.49)/(.235*width),(V+.59)/(.39*width),(w-.63)/(.26*width))
    const soft=spot((U+.20)/.68,(V+.35)/.65,(w-.88)/.56)
    const floor=spot((U-.69)/.39,(V-.375)/.21,(w-.615)/.36)
    const rim=pow(1-min(1,abs(w-(dx*u+vy*v)/(persp-D))),3)
    const line=spot((U+.59)/.27,(V+.75)/.16,(w-.27)/.29)
    const horizon=spot((U-.66)/.33,(V+.05)/.16,(w-.74)/.255)
    spec=92*left+77*strip+18*soft+38*floor+54*rim+58*line+31*horizon
    if(persp<1e6){
     const ceiling=bound(-v*cosE+w*sinE,0,1),power=design.beam/100
     const hx=-.22-dx/170,hy=-cosE-.064-vy/170,hz=sinE+.89+D/235
     const specN=max(0,(u*hx+v*hy+w*hz)/Math.hypot(hx,hy,hz))
     diff=.5*diff+.10+power*(.18+.53*ceiling)
     spec=.34*spec+power*(80*pow(specN,top?10:15)+16*pow(specN,43)+87*rim*ceiling+22*ceiling)
     const rough=side?1.62:top?1.30:switchCap?1.14:mat==='center'?.80:1
     const keyPanel=spot((a*.87-b*.48)/.49,(b*.87+a*.48)/(.094*rough),(w-.53)/.42)
     const kicker=spot((U-.51)/(.134*rough),(V+.52)/.57,(w-.65)/.29)
     const edgeStrip=spot((U-.68)/.44,(V-.08)/(.085*rough),(w-.72)/.38)
     const skimming=pow(rim,2.6/3)*curve(0,9,z)
     const coating=top?1.36:side?1.24:mat==='wheel'?.45:mat==='base'?.32:1
     spec+=design.satin/100*(.48+.8*power)*coating*(99*keyPanel+68*kicker+42*edgeStrip+62*pow(specN,84/(rough*rough))+37*skimming+spec*.22)
    }
    if(persp<1e6){
     const floorLight=spot((U-.37)/.68,(V-.39)/.215,(w-.77)/.40)
     const shoulder=spot((U-.61)/.27,(V+.65)/.118,(w-.43)/.31)
     spec+=design.satin/100*(.48+.8*design.beam/100)*curve(1,10,z)*((side?82:switchCap?26:19)*floorLight+63*shoulder)
    }
    if(switchCap){
     const exposed=curve(.11,.74,abs(nx))
     diff*=.49+.51*exposed
     spec*=.32+.68*exposed
    }
    bounce=(31*rim+30*spot((U-.18)/.61,(V+.95)/.16,(w-.19)/.32))*curve(-10,21,y)*curve(7,27,z)
   }else{
    spec=123*pow(max(0,-.42*u-.44*v+.794*w),38)+90*pow(max(0,.46*u-.46*v+.760*w),29)+68*pow(1-min(1,abs(w)),4)+42*pow(max(0,.68*u+.22*v+.699*w),19)+32*pow(max(0,-.76*u+.29*v+.58*w),14)
   }
   q[k]=N*.5+dx*p;q[k+1]=N*.5+vy*p;q[k+2]=D;q[k+3]=diff;q[k+4]=spec
   q[k+5]=x;q[k+6]=y;q[k+7]=z;q[k+8]=min(1,abs(w-(dx*u+vy*v)/(persp-D)));q[k+9]=bounce
  }
  const level=s.batteryPct==null?-1:s.batteryPct/100,lowCharge=s.lowCharge
  const rgb=obj.color,shellMat=layer===0,wheel=mat==='wheel',led=mat==='badge'
  const keyNum=mat.startsWith('key')?Number(mat.slice(-1)):(wheel||mat==='rimWheel')?3:0
  const matt=mat==='base'||mat==='rim'||mat==='rubber'
  for(let i=0;i<idx.length;i+=3){
   let A=10*idx[i],B=10*idx[i+1],C=10*idx[i+2]
   const x0=q[A],y0=q[A+1],a=q[B]-x0,b=q[B+1]-y0,c=q[C]-x0,d=q[C+1]-y0,det=a*d-b*c
   if(abs(det)<.00001)continue
   const x1=max(0,Math.ceil(min(x0,x0+a,x0+c))),x2=min(N-1,Math.floor(max(x0,x0+a,x0+c)))
   const y1=max(0,Math.ceil(min(y0,y0+b,y0+d))),y2=min(N-1,Math.floor(max(y0,y0+b,y0+d)))
   const du=d/det,dv=-b/det,eu=-c/det,ev=a/det
   for(let j=y1;j<=y2;j++){
    let U=(x1-x0)*du+(j-y0)*eu,V=(x1-x0)*dv+(j-y0)*ev
    for(let h=x1;h<=x2;h++,U+=du,V+=dv){
     const W=1-U-V
     if(U<-.00002||V<-.00002||W<-.00002)continue
     const t=j*N+h,depth=q[A+2]*W+q[B+2]*U+q[C+2]*V
     if(depth<=zbuffer[t]||(led&&!data[t*4+3]))continue
     zbuffer[t]=depth
     if(mirrored){
      const k=t*4,shade=q[A+3]*W+q[B+3]*U+q[C+3]*V,spec=q[A+4]*W+q[B+4]*U+q[C+4]*V
      data[k]=rgb[0]*shade+spec;data[k+1]=rgb[1]*shade+spec*1.06;data[k+2]=rgb[2]*shade+spec*1.14;data[k+3]=255
      continue
     }
     const x=q[A+5]*W+q[B+5]*U+q[C+5]*V,y=q[A+6]*W+q[B+6]*U+q[C+6]*V,z=q[A+7]*W+q[B+7]*U+q[C+7]*V
     const face=q[A+8]*W+q[B+8]*U+q[C+8]*V,redReflection=q[A+9]*W+q[B+9]*U+q[C+9]*V
     let L=q[A+3]*W+q[B+3]*U+q[C+3]*V,H=q[A+4]*W+q[B+4]*U+q[C+4]*V
     let key=keyNum,edge=false,alpha=1
     if(matt) H*=.48
     if(mat==='etch'){L*=.76;H*=.1}else if(mat==='chipTop'){L=.42+.6*L;H*=.23}
     if(shellMat){
      edge=mat==='groove'||mat==='center'||mat==='rimWheel'
      if(satin){
       H*=.84*(.46+.54*curve(.6,8,z));L*=.78*(.48+.52*curve(.6,8,z))
      }
      if(side){
       L*=1.01;H*=.34
       const frontBase=curve(-46,-50,y)*curve(14,11,z);L*=1-.32*frontBase;H*=1-.48*frontBase
       if(x<-20&&y>-27&&y<22){
        const h=y<2?21.62+(y-2)*.16-.00215*(y-2)**2:21.62+(y-2)*.09
        const ao=curve(-2.3,.05,z-h)*curve(-26,-21,y)*curve(21,16,y)*curve(2,.0,z-h)
        L*=1-.34*ao;H*=1-.44*ao
       }
       const ambient=curve(.95,9,z)
       H*=.35+.65*ambient;L*=.37+.63*ambient
      }
      if(top){
       const centerDist=abs(x-1.2)
       const occlusion=curve(9,4.85,centerDist)*curve(-49,-46,y)*curve(-14,-18,y)
       H*=.45-.2*occlusion
       L*=(.76+.2*curve(-59,-40,y))*(1-.31*occlusion)
      }
      if(switchCap){
       H*=.94
       L*=1.28
       H+=max(0,1-face)*16
      }
      if(mat==='center'){
       const occlusion=curve(-49,-45,y)*curve(-20,-25,y)
       H*=.62-.43*occlusion;L*=.72-.55*occlusion
      }
      if(mat==='groove'){H*=.032;L*=.85}
      if(wheel){
       const rib=Math.atan2(z-22.32,y+34.56)*40+(x-1.23)*.73
       L*=.68-.17*cos(rib)
       H=H*.31+11*max(0,sin(rib))
      }
      if(mat==='rimWheel'){H*=.89;L*=1.08}
      if(mat==='metal')H+=18
      if(lights>.001){L*=1-.2*lights;H*=1-.2*lights}
     }
     const X=Math.floor(8.2*x),Y=Math.floor(8.2*y),Z=Math.floor(8.2*z)
     let hash=Math.imul(X,73856093)^Math.imul(Y,19349663)^Math.imul(Z,83492791)
     hash=Math.imul(hash^(hash>>>16),0x7feb352d)
     const grain=(((hash^(hash>>>15))&255)/255-.5)*(key===1||key===2?9:switchCap?13.5:mat==='flank'?10:mat==='groove'?.8:2.9)
     const spill=redReflection*(satin?.81:top?.3:side?.58:0)
     let r=rgb[0]*L+H+grain+spill*.35,g=rgb[1]*L+H*1.018+grain+spill*.43,bl=rgb[2]*L+H*1.057+grain+spill*.5

     if(shellMat&&sinE<0){
      const fill=curve(.01,.72,-sinE),v=fill*(8+22*face+21*(1-face)**3+(mat==='sole'?143:0))
      r+=v*.97;g+=v*.99;bl+=v
     }
     if(mat==='cell'){
      const fillEnd=16.54-32.12*level
      const filled=level===1?1:level<=0?0:curve(fillEnd-.10,fillEnd+.10,y)

      const lit=.94
      r=mix((level===0?132:79)*L+H,(lowCharge?255:25)*lit*L+H*.65,filled)
      g=mix((level===0?51:96)*L+H,(lowCharge?24:213)*lit*L+H*.42,filled)
      bl=mix((level===0?64:116)*L+H,(lowCharge?40:133)*lit*L+H*.48,filled)
      if(level>0&&level<1&&abs(y-fillEnd)<.17){r+=42;g+=35;bl+=50}
     }
     if(key&&keys>.001){
      const activeKey=key===selected,thumbFocus=selected>=4
      const f=keys*(thumbFocus?(activeKey?.94:key>=4?.09:0):(activeKey?.81:.36))
      const tintLight=thumbFocus&&activeKey?mix(L,1,.40):L
      r=mix(r,235*tintLight+H,f);g=mix(g,15*tintLight+H,f);bl=mix(bl,42*tintLight+H,f)
     }
     if(led){
      const f=lightPower,veil=curve(.07,.33,face),k=t*4
      r=mix(data[k],mix(57*L+H*.44,glowColor[0]+28,f),veil)
      g=mix(data[k+1],mix(59*L+H*.45,glowColor[1]+28,f),veil)
      bl=mix(data[k+2],mix(63*L+H*.46,glowColor[2]+28,f),veil)
     }
     if(layer===0&&glass>.001){
      let rim=pow(1-min(1,face),2.8)
      let line=edge||(led&&z>8)||key>=3
      const glint=curve(38,166,.24*r+.67*g+.09*bl)
      const edgeLight=curve(.28,.94,rim)
      const light=.018+.85*glint+.26*rim+.18*edgeLight
      const peak=max(0,light-.48),shine=min(light,.48)+peak/(1+3.2*peak)
      let strength=.208+.298*glint+.28*rim+.155*edgeLight+(line?.15:0)
      if(mat==='groove'||mat==='wheel'||mat==='base')strength=.69
      alpha=mix(1,min(.9,strength),glass)
      r=mix(r,mix(7,221,shine),glass)
      g=mix(g,mix(11,237,shine),glass)
      bl=mix(bl,mix(19,255,shine),glass)
     }
     if(layer===0)ledMask[t]=led&&face>.25?1:0
     let pos=4*t
     data[pos]=r;data[pos+1]=g;data[pos+2]=bl;data[pos+3]=255*alpha
    }
   }
  }
 }
 const floorCache=document.createElement('canvas'),mirrorCache=document.createElement('canvas')
 let floorKey=''
 function floorPass(cam){
  const id=cam+':'+design.mirror
  if(id!==floorKey){
   const grid=346,old=N,scale=zoom,oldData=data,oldDepth=zbuffer
   const dest=floorCache.getContext('2d'),sample=mirrorCache.getContext('2d')
   if(floorCache.width!==grid){
    floorCache.width=floorCache.height=mirrorCache.width=mirrorCache.height=grid
   }
   dest.clearRect(0,0,grid,grid)
   N=grid;zoom=scale*grid/old
   if(design.mirror>0&&sinE<.99){
    const mirror=sample.createImageData(grid,grid)
    data=mirror.data;zbuffer=new Float32Array(grid*grid).fill(-10000)
    for(const obj of mesh[0])if(obj.mat!=='badge')raster(obj,true)
    sample.putImageData(mirror,0,0)
    data=oldData;zbuffer=oldDepth
    dest.save();dest.globalAlpha=design.mirror/100*(1-curve(.68,.99,sinE))
    dest.filter='blur(1.65px)';dest.drawImage(mirrorCache,0,0);dest.restore()
    const fade=dest.createLinearGradient(0,grid*.64,0,grid)
    fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000')
    dest.save();dest.globalCompositeOperation='destination-in';dest.fillStyle=fade;dest.fillRect(0,0,grid,grid);dest.restore()
   }
   const foot=new Path2D()
   for(let j=0;j<=96;j++){
    const a=j*pi/48,c=cos(a),q=sin(a),e=q<0?.53:.76
    const xy=project(27*Math.sign(c)*pow(abs(c),e),54.5*Math.sign(q)*pow(abs(q),e),-.22)
    // project() uses the display canvas, the shadow lives in a smaller cache.
    foot[j?'lineTo':'moveTo'](xy[0]*grid/old,xy[1]*grid/old)
   }
   foot.closePath()
   for(const [blur,alpha] of [[13,.75],[3,.97]]){
    dest.save();dest.fillStyle='#030407';dest.filter='blur('+blur+'px)';dest.globalAlpha=alpha;dest.fill(foot);dest.restore()
   }
   N=old;zoom=scale;floorKey=id
  }
  ctx.save();ctx.globalAlpha=(1-.35*glass)*curve(-.032,.073,sinE);ctx.drawImage(floorCache,0,0,N,N);ctx.restore()
 }

 return function render(frame){
  ;({zoom,sinY,cosY,sinE,cosE,keys,lights,selected,lightPower,glowColor,glass,project}=frame)
  const {N:size,pose,cell,chip,ledStrength}=frame
  ensureMeshes(mesh,glass>.001)
   if(N!==size){
    N=canvas.width=canvas.height=buffer.width=buffer.height=size
    img=buf.createImageData(N,N);data=img.data;zbuffer=new Float32Array(N*N);ledMask=new Uint8Array(N*N)
   }
   ctx.clearRect(0,0,N,N)
  ledMask.fill(0)

  const cam=[N,pose[0],pose[1],zoom,keys,lights,design.beam,design.satin].join('/')
  if(sinE>-.032)floorPass(cam)
  function pass(n,alpha){
   if(alpha<.003||!mesh[n])return
   const key=cam+'|'+(n===0?[glass,selected,lightPower,...glowColor].join('/'):(n===2?s.batteryPct:''))
   const rec=storedLayers[n]||(storedLayers[n]={canvas:document.createElement('canvas')})
   if(rec.key!==key){
    layer=n;data.fill(0);zbuffer.fill(-10000)
    for(const obj of mesh[n])raster(obj)
    if(rec.canvas.width!==N)rec.canvas.width=rec.canvas.height=N
    rec.canvas.getContext('2d').putImageData(img,0,0)
    if(!n)rec.mask=ledMask.slice()
    rec.key=key
   }else if(!n)ledMask.set(rec.mask)
   ctx.save();ctx.globalAlpha=alpha
   if(n===3&&chip>.1){
    ctx.shadowColor='#ff1e45';ctx.shadowBlur=N*.034
   }
   ctx.drawImage(rec.canvas,0,0)
   ctx.restore()
  }
  pass(1,glass*.60);pass(2,glass*.06+cell*.94);pass(3,glass*.1+chip*.9);pass(0,1)
  if(ledStrength>.01&&glass<.95){
   data.fill(0)
   for(let t=0;t<ledMask.length;t++)if(ledMask[t]){
    const i=4*t;data[i]=glowColor[0];data[i+1]=glowColor[1];data[i+2]=glowColor[2];data[i+3]=255
   }
   buf.putImageData(img,0,0)
   ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=ledStrength*.46
   ctx.shadowColor='rgb('+glowColor.map(Math.round).join(',')+')'
   ctx.shadowBlur=0
   ctx.drawImage(buffer,0,0)
   ctx.restore()
  }
  }

}
