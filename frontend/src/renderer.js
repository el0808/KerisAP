import {feature, pages, thumbPose} from './features'
import {kerisAP, assembly, partsFor} from './geometry.js'
import {emblem} from './artwork.js'
export function makeViewer({s, get, shell, design, tints, on}){
 const pi=Math.PI, sin=Math.sin,cos=Math.cos,pow=Math.pow,abs=Math.abs,min=Math.min,max=Math.max
 const bound=(v,a,b)=>min(b,max(a,v)), mix=(a,b,t)=>a+(b-a)*t
 const curve=(a,b,x)=>{let t=bound((x-a)/(b-a),0,1);return t*t*(3-2*t)}
 const mesh=[[],[],[],[]]
 let layer=0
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
  let p=[],faces=[]
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
   let u=i/nx,v=j/ny,eps=.00008
   const edgeV=cap?bound(v,.0006,.9994):v
   const P=F(u,v),a=F(min(1,u+eps),edgeV),b=F(max(0,u-eps),edgeV),c=F(u,min(1,v+eps)),d=F(u,max(0,v-eps))
   const A=a[0]-b[0],B=a[1]-b[1],C=a[2]-b[2],D=c[0]-d[0],E=c[1]-d[1],G=c[2]-d[2]
   const X=B*G-C*E,Y=C*D-A*G,Z=A*E-B*D,L=Math.sqrt(X*X+Y*Y+Z*Z)||1
   p.push(...P,X/L,Y/L,Z/L)
   if(i&&j){const t=j*(nx+1)+i;faces.push(t-nx-2,t-nx-1,t,t-nx-2,t,t-1)}
  }
  if(cap){
   // Both poles and the perimeter wrap share indices in the exported mesh.
   const vertex=i=>i<=nx?0:i>=ny*(nx+1)?ny*(nx+1):i%(nx+1)===nx?i-nx:i
   const joined=[]
   for(let j=0;j<faces.length;j+=3){
    const a=vertex(faces[j]),b=vertex(faces[j+1]),c=vertex(faces[j+2])
    if(a!==b&&b!==c&&a!==c)joined.push(a,b,c)
   }
   faces=mat==='key5'?scoreRearKey(p,joined):joined
  }
  mesh[layer].push({verts:new Float32Array(p),idx:new Uint16Array(faces),mat})
 }
 // Reconcile tangents where the crown turns down into the sides. The
 // area weighting keeps narrow bands of dense samples from bending highlights.
 surface.fair=()=>{
  const patches=mesh[0].filter(p=>p.mat==='palm')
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
 const hardware=partsFor('full',assembly(mesh[0],false))
 const colors={
  key1:[33,33,37],key2:[33,33,37],palm:[20,20,23],groove:[6,6,8],flank:[32,32,36],center:[20,20,23],socket:[68,70,73],badge:[70,80,92],rimWheel:[77,78,82],
  base:[23,24,27],dark:[19,24,32],metal:[145,156,162],key4:[32,32,35],key5:[32,32,35],wheel:[69,68,68],
  holder:[91,108,133],holderEdge:[149,166,187],sole:[36,37,42],pcb:[66,104,128],switch:[131,146,158],copper:[162,146,123],cell:[36,204,130],cellLead:[94,123,139],cellInk:[26,42,54],
  chip:[109,19,38],chipTop:[241,25,54],pin:[252,205,178],etch:[36,6,11]
 }
 const alias={board:'pcb',core:'dark',gold:'copper',red:'switch',ruby:'switch',white:'switch',nickel:'metal',steel:'metal',solder:'metal',silk:'switch',cyan:'switch',led:'metal',bronze:'metal',axle:'switch'}
 mesh[0]=hardware.filter(p=>p.original)
 for(const p of hardware){
  if(p.original||['Battery_label','Board_silkscreen','Underside_legend'].includes(p.group))continue
  let mat=alias[p.mat]||'dark',pass=1
  if(['Chassis','PTFE_glides','Receiver_bay','Sensor_window','Controls'].includes(p.group)){pass=0;mat=p.group==='PTFE_glides'?'sole':'base'}
  if(p.group==='Battery_cage')mat=p.mat==='rib'?'holderEdge':'holder'
  if(p.group==='Battery'){pass=2;mat='cell'}
  if(p.group==='Battery_wires'){pass=2;mat=p.mat==='wireB'?'cellInk':'cellLead'}
  if(p.group==='Optics'&& !['smoke','crystal'].includes(p.mat)){
   pass=3
   mat=p.mat==='steel'?'chipTop':p.mat==='epoxy'?'chip':['solder','nickel','gold'].includes(p.mat)?'pin':'etch'
  }
  mesh[pass].push({verts:p.verts,idx:p.idx,mat})
 }
 function initGPU(canvas){
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'})
  if(!gl)return null
  const G=gl
  function program(vs,fs){
   const shader=(kind,src)=>{
    const sh=gl.createShader(kind)
    gl.shaderSource(sh,src);gl.compileShader(sh)
    if(!gl.getShaderParameter(sh,G.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
    return sh
   }
   const p=gl.createProgram(),v=shader(G.VERTEX_SHADER,vs),f=shader(G.FRAGMENT_SHADER,fs)
   gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f)
   if(!gl.getProgramParameter(p,G.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
   return p
  }
  const vertex=`#version 300 es
  precision highp float;
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec4 tint;
  uniform vec4 rot;
  uniform vec2 proj;
  out vec3 localPos;
  out vec3 normalV;
  out vec3 direction;
  flat out vec4 pigment;
  out float zNormal;
  vec3 turn(vec3 p) {
    vec2 xy=vec2(dot(p.xy,rot.xy),dot(p.xy,vec2(-rot.y,rot.x)));
    return vec3(xy.x,xy.y*rot.z-p.z*rot.w,xy.y*rot.w+p.z*rot.z);
  }
  void main(){
   vec3 t=turn(pos-vec3(0.,0.,17.));
   float w=1.-t.z/430.;
   gl_Position=vec4(t.x*proj.x+proj.y*w,-t.y*proj.x,-t.z/145.,w);
   normalV=turn(normal);
   direction=vec3(-t.xy,430.-t.z);
   zNormal=abs(normal.z);
   localPos=pos;
   pigment=tint;
  }`
  const fragment=`#version 300 es
  precision highp float;
  precision highp int;
  in vec3 localPos;
  in vec3 normalV;
  in vec3 direction;
  in float zNormal;
  flat in vec4 pigment;
  uniform highp sampler2D emblemMap;
  uniform int groupId;
  uniform vec3 style;
  layout(location=0) out vec4 surface;
  layout(location=1) out vec4 traits;
  float spot(float a,float b,float c){return exp(-a*a-b*b-c*c);}
  float S(float a,float b,float x){return smoothstep(0.,1.,(x-a)/(b-a));}
  float grain(vec3 p){
    uvec3 q=uvec3(ivec3(floor(p*8.2)));
    uint h=(q.x*73856093u)^(q.y*19349663u)^(q.z*83492791u);
    h=(h^(h>>16u))*0x7feb352du;
    return float((h^(h>>15u))&255u)/255.-.5;
  }
  void main(){
   int id=int(pigment.a+.5);
   vec3 P=localPos;
   vec3 n=normalV*inversesqrt(max(.000001,dot(normalV,normalV)));
   if(dot(n,direction)<0.)n=-n;
   float u=n.x,v=n.y,w=n.z;
   float face=min(1.,abs(dot(n,direction)/direction.z));
   float L=.34+.46*zNormal+.32*max(0.,dot(n,vec3(-.50,-.82,.29)))+.13*w;
   float H=0.,noise=2.9,bounce=0.,rim=pow(1.-face,3.);
   traits=vec4(0.);
   float logo=0.;
   if(groupId==0){
    bool top=id==1||id==2;
    bool side=id==7;
    bool cap=id==4||id==5;
    float wd=top||side?1.34:cap?1.04:id==8?.69:1.;
    vec2 uv=n.xy-direction.xy*vec2(.0018,.00155);
    float U=uv.x,V=uv.y,a=U+.4,b=V+.74;
    H=92.*spot((a*.87-b*.48)/(.50*wd),(b*.87+a*.48)/(.16*wd),(w-.53)/(.44*wd))
      +77.*spot((U-.49)/(.235*wd),(V+.59)/(.39*wd),(w-.63)/(.26*wd))
      +18.*spot((U+.20)/.68,(V+.35)/.65,(w-.88)/.56)
      +38.*spot((U-.69)/.39,(V-.375)/.21,(w-.615)/.36)
      +54.*rim+58.*spot((U+.59)/.27,(V+.75)/.16,(w-.27)/.29)
      +31.*spot((U-.66)/.33,(V+.05)/.16,(w-.74)/.255);
    bounce=(31.*rim+30.*spot((U-.18)/.61,(V+.95)/.16,(w-.19)/.32))*S(-10.,21.,P.y)*S(7.,27.,P.z);
    bounce*=id==6?.81:top?.30:side?.58:0.;
    if(id==6){
     H*=.84*(.46+.54*S(.6,8.,P.z));L*=.78*(.48+.52*S(.6,8.,P.z));
     float draft=1.-S(-2.,36.,P.y)*(.133*pow(max(0.,P.z/39.),1.44)-.011);
     vec2 st=vec2((P.x/draft-1.22)/.204+64.,(P.y-31.09)/.194);
     st=(st+vec2(4.,4.))/vec2(136.,76.);
     vec2 dx=dFdx(st),dy=dFdy(st);
     if(P.z>17.&&all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)))){
      float mask=0.;
      for(int a=0;a<2;a++)for(int b=0;b<2;b++){
       vec2 xy=st+dx*(float(a)-.5)*.5+dy*(float(b)-.5)*.5;
       mask+=textureGrad(emblemMap,xy,dx*.42,dy*.42).r;
      }
      logo=mask*.25*S(.025,.26,face);
     }
    }
    if(side){
     L*=1.01;H*=.34;noise=10.;
     float fillet=S(-46.,-50.,P.y)*S(14.,11.,P.z);
     L*=1.-.32*fillet;H*=1.-.48*fillet;
     if(P.x< -20.&&P.y> -27.&&P.y<22.){
      float d=P.y-2.,h=P.z-(21.62+(d<0.?.16*d-.00215*d*d:.09*d));
      float ao=S(-2.3,.05,h)*S(-26.,-21.,P.y)*S(21.,16.,P.y)*S(2.,0.,h);
      L*=1.-.34*ao;H*=1.-.44*ao;
     }
     float amb=S(.95,9.,P.z);
     H*=.35+.65*amb;L*=.37+.63*amb;
    }
    if(top){
     float oc=S(9.,4.85,abs(P.x-1.2))*S(-49.,-46.,P.y)*S(-14.,-18.,P.y);
     H*=.45-.2*oc;L*=(.76+.2*S(-59.,-40.,P.y))*(1.-.31*oc);
     noise=9.;
    }
    if(cap){H=H*.89+16.*(1.-face);L*=1.21;noise=13.5;}
    if(id==8){
     float oc=S(-49.,-45.,P.y)*S(-20.,-25.,P.y);
     H*=.62-.43*oc;L*=.72-.55*oc;
    }
    if(id==9){H*=.032;L*=.85;noise=.8;}
    if(id==3){
     float rib=atan(P.z-22.32,P.y+34.56)*40.+(P.x-1.23)*.73;
     L*=.68-.17*cos(rib);H=H*.31+11.*max(0.,sin(rib));
    }
    if(id==10){H*=.89;L*=1.08;}
    if(id==11)H+=18.;
    if(id==12)H*=.48;
    L*=1.-.20*style.y;H*=1.-.20*style.y;
    bool edge=id==8||id==9||id==10||id==3||cap;
    traits=vec4(edge?.47:.12+.58*rim,logo,rim,1.);
   }else{
    H=123.*pow(max(0.,dot(n,vec3(-.42,-.44,.794))),38.)+90.*pow(max(0.,dot(n,vec3(.46,-.46,.76))),29.)+68.*pow(1.-min(1.,abs(w)),4.)+42.*pow(max(0.,dot(n,vec3(.68,.22,.699))),19.)+32.*pow(max(0.,dot(n,vec3(-.76,.29,.58))),14.);
    if(id==13)traits=vec4(clamp((16.54-P.y)/32.12,0.,1.),L*.5,H/255.,1.);
    if(groupId==3){
     if(id==14){L*=.76;H*=.10;}
     else if(id==15){L=.42+.6*L;H*=.23;}
    }
   }
   vec3 rgb=pigment.rgb*L+vec3(H,H*1.018,H*1.057)+vec3(bounce,bounce*.04,bounce*.12)+grain(P)*noise;
   if(groupId==0&&(id>=1&&id<=5||id==10)){
    bool thumbFocus=style.z>3.5;
    bool activeKey=abs(style.z-float(id==10?3:id))<.1;
    float strength=thumbFocus?(activeKey ? .94 : ((id==4||id==5) ? .09 : 0.)):(activeKey ? .81 : .36);
    float tintLight=thumbFocus&&activeKey?mix(L,1.,.40):L;
    rgb=mix(rgb,vec3(235.,15.,42.)*tintLight+H,style.x*strength);
   }
   surface=vec4(rgb/255.,1.);
  }`
  const flatVS=`#version 300 es
  precision highp float;
  out vec2 uv;
  void main(){
   vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
   uv=p;gl_Position=vec4(p*2.-1.,0.,1.);
  }`
  const composite=`#version 300 es
  precision highp float;
  in vec2 uv;
  uniform sampler2D body,board,pack,optic,details,charge;
  uniform vec4 state,led,shadow;
  uniform bool lowCharge;
  uniform vec3 angle;
  out vec4 outColor;
  vec4 over(vec4 a,vec4 b){return b+a*(1.-b.a);}
  vec4 color(vec3 rgb,float a){return vec4(rgb*a,a);}
  void main(){
   float glass=state.x,cell=state.y,chip=state.z,level=state.w;
   vec2 q=vec2(uv.x-.51,.49-uv.y-.132*shadow.z);
   float dist=length(vec2(dot(q,shadow.xy),dot(q,vec2(-shadow.y,shadow.x)))/vec2(.49-.05*angle.x,.31*max(.62,shadow.w)));
   vec4 base=vec4(0.,0.,0.,(.96-.20*smoothstep(.0,.72,dist))*(1.-smoothstep(.72,1.,dist))*(1.-.84*glass)*(1.-.78*angle.x));
   if(glass>.001){
    vec4 b=texture(board,uv),c=texture(pack,uv),o=texture(optic,uv),m=texture(charge,uv);
    base=over(base,color(b.rgb,.46*glass*b.a));
    if(m.a>.5){
     float filled=level>=.999?1.:level<=0.?0.:1.-smoothstep(level-.003,level+.003,m.r);
     vec3 tint=lowCharge?vec3(255.,19.,43.):vec3(25.,213.,133.);
     c.rgb=mix((level==0.?vec3(132.,51.,64.):vec3(79.,96.,116.))/255.*m.g*2.+m.b,tint/255.*m.g*1.88+m.b*vec3(.65,.42,.48),filled);
    }
    base=over(base,color(c.rgb,c.a*(.08*glass+.92*cell)));
    float aura=textureLod(optic,uv,angle.z+.72).a;
    base=over(base,color(vec3(1.,.035,.11),aura*.69*chip));
    base=over(base,color(o.rgb,o.a*(.15*glass+.85*chip)));
   }
   vec4 shell=texture(body,uv),mat=texture(details,uv);
   float shine=textureLod(details,uv,angle.z-.72).g*.75+textureLod(details,uv,angle.z+.38).g*.55;
   vec3 ink=mix(vec3(.21,.23,.24),min(led.rgb+vec3(.08),vec3(1.)),led.a);
   vec3 face=mix(shell.rgb,ink,mat.g);
   face+=led.rgb*shine*led.a*(.12+.54*angle.y)*(1.-mat.g);
   vec3 clearShell=vec3(.44,.537,.698)+mat.b*vec3(.318,.286,.27);
   base=over(base,color(mix(face,clearShell,glass),shell.a*mix(1.,mat.r,glass)));
   outColor=base;
  }`
  const surface=program(vertex,fragment),finish=program(flatVS,composite)
  const uniforms=(p,names)=>Object.fromEntries(names.split(' ').map(key=>[key,gl.getUniformLocation(p,key)]))
  const U=uniforms(surface,'rot proj groupId style emblemMap'),F=uniforms(finish,'state led angle shadow lowCharge')
  gl.useProgram(finish)
  const units=['body','board','pack','optic','details','charge']
  units.forEach((k,i)=>gl.uniform1i(gl.getUniformLocation(finish,k),i))
  // Upload opaque meshes in four batches. The film on the palm is sampled in surface space.
  const tags={key1:1,key2:2,wheel:3,key4:4,key5:5,palm:6,flank:7,center:8,groove:9,rimWheel:10,metal:11,base:12,cell:13,etch:14,chipTop:15}
  function batch(list){
   list=list.filter(p=>p.mat!=='badge')
   let vc=0,ic=0
   for(const p of list){vc+=p.verts.length/6;ic+=p.idx.length}
   const v=new Float32Array(vc*10),ix=new Uint32Array(ic)
   let count=0,j=0
   for(const {verts:q,idx,mat} of list){
    const offset=count,tag=tags[mat]||0,rgb=colors[mat]
    for(let k=0;k<q.length;k+=6){
     const d=10*count++
     for(let r=0;r<6;r++)v[d+r]=q[k+r]
     v[d+6]=rgb[0];v[d+7]=rgb[1];v[d+8]=rgb[2];v[d+9]=tag
    }
    for(let i=0;i<idx.length;i++)ix[j++]=idx[i]+offset
   }
   const vao=gl.createVertexArray()
   gl.bindVertexArray(vao)
   for(const [buf,arr] of [[G.ARRAY_BUFFER,v],[G.ELEMENT_ARRAY_BUFFER,ix]]){
    gl.bindBuffer(buf,gl.createBuffer());gl.bufferData(buf,arr,G.STATIC_DRAW)
   }
   for(let i=0;i<3;i++){
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,i===2?4:3,G.FLOAT,false,40,12*i)
   }
   gl.bindVertexArray(null)
   return {vao,count:ic}
  }
  const batches=mesh.map(batch)
  function texture(mip){
   const t=gl.createTexture()
   gl.bindTexture(G.TEXTURE_2D,t)
   gl.texParameteri(G.TEXTURE_2D,G.TEXTURE_MIN_FILTER,mip?G.LINEAR_MIPMAP_LINEAR:G.LINEAR)
   gl.texParameteri(G.TEXTURE_2D,G.TEXTURE_MAG_FILTER,G.LINEAR)
   gl.texParameteri(G.TEXTURE_2D,G.TEXTURE_WRAP_S,G.CLAMP_TO_EDGE)
   gl.texParameteri(G.TEXTURE_2D,G.TEXTURE_WRAP_T,G.CLAMP_TO_EDGE)
   return t
  }
  // The same vector artwork as the UI, with a generous transparent border around its tips.
  const maskCanvas=document.createElement('canvas')
  maskCanvas.width=1088;maskCanvas.height=608
  const g=maskCanvas.getContext('2d')
  g.fillStyle='black';g.fillRect(0,0,1088,608)
  g.scale(8,8);g.translate(4,4);g.fillStyle='white';g.fill(new Path2D(emblem))
  const tex=texture(true)
  gl.texImage2D(G.TEXTURE_2D,0,G.RGBA,G.RGBA,G.UNSIGNED_BYTE,maskCanvas)
  gl.generateMipmap(G.TEXTURE_2D)
  const layers=units.map((_,i)=>texture(i===3||i===4)),fb=gl.createFramebuffer(),depth=gl.createRenderbuffer()
  const attach=(n,obj)=>gl.framebufferTexture2D(G.FRAMEBUFFER,G.COLOR_ATTACHMENT0+n,G.TEXTURE_2D,obj,0)
  let size=0,seen=[],lastView=''
  function render(level){
   const orient=[pose[0],pose[1],zoom,keys,lights].join(',')
   const id=[orient,glass,cell,chip,keys?selected:0,lightPower,...glowColor,glass?level:0,N].join(':')
   if(id===lastView)return
   lastView=id
   if(size!==N){
    size=N;seen=[]
    canvas.width=canvas.height=N
    gl.activeTexture(G.TEXTURE0)
    for(let i=0;i<layers.length;i++){
     gl.bindTexture(G.TEXTURE_2D,layers[i])
     gl.texImage2D(G.TEXTURE_2D,0,G.RGBA8,N,N,0,G.RGBA,G.UNSIGNED_BYTE,null)
     if(i===3||i===4)gl.generateMipmap(G.TEXTURE_2D)
    }
    gl.bindRenderbuffer(G.RENDERBUFFER,depth)
    gl.renderbufferStorage(G.RENDERBUFFER,G.DEPTH_COMPONENT24,N,N)
    gl.bindFramebuffer(G.FRAMEBUFFER,fb)
    gl.framebufferRenderbuffer(G.FRAMEBUFFER,G.DEPTH_ATTACHMENT,G.RENDERBUFFER,depth)
    gl.viewport(0,0,N,N)
   }
   gl.useProgram(surface)
   gl.bindFramebuffer(G.FRAMEBUFFER,fb);gl.enable(G.DEPTH_TEST)
   gl.uniform4f(U.rot,cosY,sinY,sinE,cosE)
   gl.uniform2f(U.proj,2*zoom/N,.068*(1-keys-lights))
   gl.uniform3f(U.style,keys,lights,selected)
   gl.activeTexture(G.TEXTURE0);gl.bindTexture(G.TEXTURE_2D,tex)
   gl.uniform1i(U.emblemMap,0)
   for(let i=0;i<(glass>.001?4:1);i++){
    const key=i===0&&keys?orient+':'+selected:orient
    if(seen[i]===key)continue
    const meta=i===0?layers[4]:i===2?layers[5]:null
    attach(0,layers[i]);attach(1,meta)
    gl.drawBuffers([G.COLOR_ATTACHMENT0,meta?G.COLOR_ATTACHMENT1:G.NONE])
    gl.clear(G.COLOR_BUFFER_BIT|G.DEPTH_BUFFER_BIT)
    gl.uniform1i(U.groupId,i)
    const data=batches[i]
    gl.bindVertexArray(data.vao)
    gl.drawElements(G.TRIANGLES,data.count,G.UNSIGNED_INT,0)
    if(i===3||i===0){
     gl.bindTexture(G.TEXTURE_2D,layers[i===0?4:3]);gl.generateMipmap(G.TEXTURE_2D);gl.bindTexture(G.TEXTURE_2D,tex)
    }
    seen[i]=key
   }
   gl.bindVertexArray(null)
   gl.bindFramebuffer(G.FRAMEBUFFER,null);gl.disable(G.DEPTH_TEST)
   gl.useProgram(finish)
   for(let i=0;i<layers.length;i++){
    gl.activeTexture(G.TEXTURE0+i);gl.bindTexture(G.TEXTURE_2D,layers[i])
   }
   gl.uniform4f(F.state,glass,cell,chip,level)
   gl.uniform1i(F.lowCharge,s.lowCharge?1:0)
   gl.uniform4f(F.led,glowColor[0]/255,glowColor[1]/255,glowColor[2]/255,lightPower)
   gl.uniform3f(F.angle,keys,lights,Math.log2(N*.017))
   const turn=Math.atan2(sinE*cosY,sinY)
   gl.uniform4f(F.shadow,cos(turn),sin(turn),cosE,sinE)
   gl.drawArrays(G.TRIANGLES,0,3)
  }
  return {render,gl}
 }

 let cv=document.createElement('canvas'),gpu=null,ctx
 const buffer=document.createElement('canvas'),buf=buffer.getContext('2d')
 function identify(){
  cv.className='threeMouse';cv.setAttribute('aria-label','ROG Keris Wireless AimPoint V7 整机模型，视角随标签切换');cv.setAttribute('role','img')
 }
 try{gpu=initGPU(cv)}catch(error){console.warn('3D acceleration unavailable',error.message)}
 if(!gpu){cv=document.createElement('canvas');ctx=cv.getContext('2d')}
 identify()
 if(gpu)cv.addEventListener('webglcontextlost',()=>{
  if(!gpu)return
  const previous=cv;gpu=null;cv=document.createElement('canvas');identify()
  ctx=cv.getContext('2d');N=0;previous.replaceWith(cv);paint()
 },{once:true})
 const bloom=document.createElement('canvas'),aura=bloom.getContext('2d')
 bloom.className='energyGlow';bloom.setAttribute('aria-hidden','true');bloom.hidden=true
 const storedLayers=[]
 let N=0,zbuffer,ledMask,img,data,sinY,cosY,sinE,cosE,zoom,persp=430,glass=0,keys=0,lights=0,cell=0,chip=0
 let glowColor=[56,161,255],lightPower=.8,selected=1,motion=0,viewTab=-1,intro=true
 let pose=[pi*.75,.63,0,0,0,0,0,1,0]
 const motionPreference=matchMedia('(prefers-reduced-motion: reduce)')
 let reduced=motionPreference.matches
 function project(x,y,z){
  z-=17
  let dy=-sinY*x+cosY*y,depth=dy*cosE+z*sinE
  let p=zoom*persp/(persp-depth)
  return [N*(.5+.034*(1-keys-lights))+(cosY*x+sinY*y)*p,N*.5+(dy*sinE-z*cosE)*p,depth]
 }
 // Softbox reflections in view space. The two finishes share the same studio.
 function spot(a,b,c){return Math.exp(-a*a-b*b-c*c)}
 function raster(obj){
  const {verts,idx,mat}=obj
  const q=obj.screen||(obj.screen=new Float32Array(verts.length/6*10))
  const top=mat==='key1'||mat==='key2',switchCap=mat==='key4'||mat==='key5'
  const satin=mat==='palm',side=mat==='flank'
  const width=top||side?1.34:switchCap?1.04:mat==='center'?.69:1
  for(let i=0,k=0;i<verts.length;i+=6,k+=10){
   const x=verts[i],y=verts[i+1],z=verts[i+2],nx=verts[i+3],ny=verts[i+4],nz=verts[i+5]
   let dy=-sinY*x+cosY*y,dz=z-17,D=dy*cosE+dz*sinE,p=zoom*persp/(persp-D)
   let dx=cosY*x+sinY*y,vy=dy*sinE-dz*cosE
   let u=cosY*nx+sinY*ny,v=-sinY*nx+cosY*ny,w=v*cosE+nz*sinE
   v=v*sinE-nz*cosE
   if(w*(persp-D)<u*dx+v*vy){u=-u;v=-v;w=-w}
   let diff=.34+.46*abs(nz)+.32*max(0,-.50*u-.82*v+.29*w)+.13*w
   let spec,bounce=0
   if(layer===0){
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
    if(switchCap){
     const exposed=curve(.11,.74,abs(nx))
     diff*=.49+.51*exposed
     spec*=.32+.68*exposed
    }
    bounce=(31*rim+30*spot((U-.18)/.61,(V+.95)/.16,(w-.19)/.32))*curve(-10,21,y)*curve(7,27,z)
   }else{
    spec=123*pow(max(0,-.42*u-.44*v+.794*w),38)+90*pow(max(0,.46*u-.46*v+.760*w),29)+68*pow(1-min(1,abs(w)),4)+42*pow(max(0,.68*u+.22*v+.699*w),19)+32*pow(max(0,-.76*u+.29*v+.58*w),14)
   }
   q[k]=N*(.5+.034*(1-keys-lights))+dx*p;q[k+1]=N*.5+vy*p;q[k+2]=D;q[k+3]=diff;q[k+4]=spec
   q[k+5]=x;q[k+6]=y;q[k+7]=z;q[k+8]=min(1,abs(w-(dx*u+vy*v)/(persp-D)));q[k+9]=bounce
  }
  // A negative sentinel renders an unfilled, neutral pack. Zero is a known depleted pack.
  const level=s.batteryPct==null?-1:s.batteryPct/100,lowCharge=s.lowCharge
  const rgb=colors[mat],shellMat=layer===0,wheel=mat==='wheel',led=mat==='badge'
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
     let r=rgb[0]*L+H+grain+spill,g=rgb[1]*L+H*1.018+grain+spill*.04,bl=rgb[2]*L+H*1.057+grain+spill*.12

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
      let strength=line?.47:.12+.58*rim
      alpha=mix(1,strength,glass)
      r=mix(r,112+81*rim,glass);g=mix(g,137+73*rim,glass);bl=mix(bl,178+69*rim,glass)
     }
     if(layer===0)ledMask[t]=led&&face>.25?1:0
     let pos=4*t
     data[pos]=r;data[pos+1]=g;data[pos+2]=bl;data[pos+3]=255*alpha
    }
   }
  }
 }
 // The halo uses the projected edges of the filled part of the pouch.
 // CSS animates only its opacity, even when the 3D renderer is asleep.
 let glowSignature=''
 function energyPass(){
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
  aura.globalAlpha=cell*cell
  aura.shadowBlur=size*.062
  aura.fill(fill);aura.fill(fill)
  aura.shadowBlur=size*.018;aura.fill(fill)
  aura.shadowBlur=0;aura.globalCompositeOperation='destination-out';aura.globalAlpha=1;aura.fill(full)
  aura.globalAlpha=.4*cell*cell;aura.globalCompositeOperation='source-over'
  aura.fillStyle=low?'#ff5562':'#7bffc6'
  aura.fill(face);aura.restore()
 }
 function paint(quick=false,time=performance.now()){
  if(!cv.isConnected)return
  const m=get()
  const css=cv.clientWidth||360
  const size=gpu?Math.round(bound(css*2.65,660,1280)):quick?Math.round(bound(css*1.55,390,650)):Math.round(bound(css*2.55,600,1120))
  if(gpu)N=size
  else{
   if(N!==size){
    N=cv.width=cv.height=buffer.width=buffer.height=size
    img=buf.createImageData(N,N);data=img.data;zbuffer=new Float32Array(N*N);ledMask=new Uint8Array(N*N)
   }
   ctx.clearRect(0,0,N,N)
  }
  sinY=sin(pose[0]);cosY=cos(pose[0]);sinE=sin(pose[1]);cosE=cos(pose[1])
  keys=pose[2];lights=pose[3];glass=pose[4];cell=pose[5];chip=pose[6]
  const emit=cell>.005&&s.batteryPct>0
  if(bloom.hidden===emit)bloom.hidden=!emit
  cv.closest('.stage').querySelector('.racing').style.opacity=1-.86*glass

  const slotHeight=cv.parentElement.parentElement.clientHeight
  const topZoom=min(1,slotHeight*1.03/max(1,cv.clientWidth))
  cv.parentElement.style.top=(45.5+4.5*keys+1.6*lights)+"%"
  zoom=N/141*pose[7]*(design.size/100)*mix(1,topZoom,keys)
  const col=m.color||tints[m.hue]||'#000000'
  glowColor=[1,3,5].map(k=>parseInt(col.slice(k,k+2),16))
  lightPower=!m.light||m.light==='off'||m.light==='unknown'?0:m.intensity/100
  if(m.light==='breathing')lightPower*=.58+.42*sin(time/495)
  if(m.light==='color-cycle')glowColor=[0,2.094,4.189].map(t=>125+123*sin(time/670+t))
  if(m.light==='battery'&&s.batteryPct==null)lightPower=0
  if(m.light==='battery')glowColor=s.lowCharge?[255,18,48]:[45,248,147]
  const ledStrength=(.15+.52*lights)*lightPower*(1-glass)
  if(emit)energyPass()
  if(gpu)gpu.render(s.batteryPct==null?-1:s.batteryPct/100)
  else{
  ledMask.fill(0)

  ctx.save();ctx.translate(N*.51,N*.51+N*.132*cosE);ctx.rotate(Math.atan2(sinE*cosY,sinY))
  ctx.scale(N*(.49-.05*keys),N*.31*max(.62,sinE));let shadow=ctx.createRadialGradient(0,0,0,0,0,1)
  shadow.addColorStop(0,'rgba(0,0,0,.96)');shadow.addColorStop(.72,'rgba(0,0,0,.76)');shadow.addColorStop(1,'rgba(0,0,0,0)')
  ctx.fillStyle=shadow;ctx.globalAlpha=(1-.84*glass)*(1-.78*keys);ctx.fillRect(-1,-1,2,2);ctx.restore()
  const cam=[N,pose[0],pose[1],zoom,keys,lights].join('/')
  function pass(n,alpha){
   if(alpha<.003)return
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
  pass(1,glass*.42);pass(2,glass*.11+cell*.89);pass(3,glass*.19+chip*.81);pass(0,1)
  if(ledStrength>.01&&glass<.95){
   data.fill(0)
   for(let t=0;t<ledMask.length;t++)if(ledMask[t]){
    const i=4*t;data[i]=glowColor[0];data[i+1]=glowColor[1];data[i+2]=glowColor[2];data[i+3]=255
   }
   buf.putImageData(img,0,0)
   ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=ledStrength*.46
   ctx.shadowColor='rgb('+glowColor.map(Math.round).join(',')+')'
   ctx.shadowBlur=N*.012
   ctx.drawImage(buffer,0,0)
   ctx.restore()
  }
  }
  const markers=[[-14,-34,25],[14,-34,25],[1.22,-34.5,32],[-30.7,-13.3,22.6],[-30.38,7.24,25.85]]
  for(const node of cv.parentElement.querySelectorAll('[data-mark]')){
   const i=Number(node.dataset.mark)
   const side=pose[8],thumb=i>=4
   const opacity=curve(.62,.99,keys)*(thumb?1:1-curve(.09,.52,side))
   node.hidden=opacity<.01
   node.style.pointerEvents=opacity>.52?'auto':'none'
   node.setAttribute('aria-pressed',String(i===selected))
   if(node.hidden)continue
   const [X,Y]=project(...markers[i-1])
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
 let animation=0,start=0,from=pose.slice(),target=pose.slice(),last=0
 function scheduleFrame(){
  if(document.hidden||s.prefs||!cv.isConnected)return
  const animateLight=!reduced&&s.tab===feature.lighting&&['breathing','color-cycle'].includes(get().light)
  if(motion||animateLight)animation=requestAnimationFrame(frame)
 }
 function frame(ts){
  animation=0
  if(!cv.isConnected||s.prefs||document.hidden)return
  if(motion){
   const p=bound((ts-start)/motion,0,1),f=p*p*p*(10+p*(6*p-15))
   pose=from.map((x,i)=>mix(x,target[i],f))
   if(p===1)motion=0
   paint(!!motion,ts)
  }else if(ts-last>(gpu?33:74)){last=ts;paint(true,ts)}
  scheduleFrame()
 }
 function move(){
  if(animation)cancelAnimationFrame(animation)
  animation=0
  const next=s.tab===feature.buttons&&selected>=4?thumbPose:pages.find(page=>page.index===s.tab).pose
  const needs=viewTab!==s.tab||target[8]!==next[8]
  if(needs){
   from=pose.slice();target=next.slice()
   const turn=2*pi
   from[0]-=Math.round((from[0]-target[0])/turn)*turn
   const insideMapping=viewTab===feature.buttons&&s.tab===feature.buttons
   motion=intro||reduced?0:insideMapping?Math.max(220,Math.round(820*Math.abs(target[8]-from[8])**.55)):s.tab===feature.buttons||viewTab===feature.buttons?1040:780
   if(!motion)pose=target.slice()
   start=performance.now();viewTab=s.tab;intro=false
  }
  paint(!!motion)
  scheduleFrame()
 }
 function attach(){
  selected=s.mapKey
  let slot=shell.querySelector('.renderSlot')
  if(!slot)return
  slot.prepend(cv,bloom)
  move()
 }
 function choose(i){
  if(s.tab!==feature.buttons||s.prefs||selected===i||![1,2,3,4,5].includes(i))return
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
  if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint()})
 }
 function stop(){
  if(pending)cancelAnimationFrame(pending)
  if(animation)cancelAnimationFrame(animation)
  animation=pending=0
 }
 function resume(){
  if(!cv.isConnected||document.hidden)return
  stop()
  pose=target.slice()
  motion=0
  move()
 }
 on(motionPreference,'change',()=>{
  reduced=motionPreference.matches
  resume()
 })
 on(document,'visibilitychange',()=>document.hidden?stop():resume())
 return {attach,choose,queue,move,stop}
}

