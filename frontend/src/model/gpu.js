import {ensureMeshes} from './asset.js'
import {sin,cos} from './math.js'
import vertex from './vertex.glsl?raw'
import fragment from './fragment.glsl?raw'
import flatVS from './flatVS.glsl?raw'
import composite from './composite.glsl?raw'
export function initGPU(canvas,design,emblem){
  const gl=canvas.getContext('webgl2',{antialias:false,depth:false,alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'})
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

  const surface=program(vertex,fragment),finish=program(flatVS,composite)
  const uniforms=(p,names)=>Object.fromEntries(names.split(' ').map(key=>[key,gl.getUniformLocation(p,key)]))
  const U=uniforms(surface,'rot proj groupId style emblemMap flip power finishLevel'),F=uniforms(finish,'state led angle shadow plane lowCharge coverage')
  gl.useProgram(finish)
  const units=['body','board','pack','optic','details','charge','reflection']
  units.forEach((k,i)=>gl.uniform1i(gl.getUniformLocation(finish,k),i))
  // Upload opaque meshes in four batches. The film on the palm is sampled in surface space.
  const tags={key1:1,key2:2,wheel:3,key4:4,key5:5,palm:6,flank:7,center:8,groove:9,rimWheel:10,metal:11,base:12,sole:16,cell:13,etch:14,chipTop:15}
  function batch(list){
   list=list.filter(p=>p.mat!=='badge')
   let vc=0,ic=0
   for(const p of list){vc+=p.packed.length/6;ic+=p.idx.length}
   const v=new Int16Array(vc*8),material=new Uint8Array(v.buffer),ix=new Uint32Array(ic)
   let count=0,j=0
   for(const {packed:q,idx,mat,color:rgb} of list){
    const offset=count,tag=tags[mat]||0
    for(let k=0;k<q.length;k+=6){
     const d=8*count++
     for(let r=0;r<6;r++)v[d+r]=q[k+r]
     material.set(rgb,2*d+12);material[2*d+15]=tag
    }
    for(let i=0;i<idx.length;i++)ix[j++]=idx[i]+offset
   }
   const vao=gl.createVertexArray(),buffers=[]
   gl.bindVertexArray(vao)
   for(const [buf,arr] of [[G.ARRAY_BUFFER,v],[G.ELEMENT_ARRAY_BUFFER,ix]]){
    const handle=gl.createBuffer()
    buffers.push(handle)
    gl.bindBuffer(buf,handle);gl.bufferData(buf,arr,G.STATIC_DRAW)
   }
   for(let i=0;i<3;i++){
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,i===2?4:3,i===2?G.UNSIGNED_BYTE:G.SHORT,false,16,6*i)
   }
   gl.bindVertexArray(null)
   return {vao,count:ic,buffers}
  }
  const batches=[]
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
  gl.texImage2D(G.TEXTURE_2D,0,G.R8,G.RED,G.UNSIGNED_BYTE,maskCanvas)
  maskCanvas.width=maskCanvas.height=0
  gl.generateMipmap(G.TEXTURE_2D)
  const mipmaps=new Set(['optic','reflection'])
  const details=units.indexOf('details')
  let detailBlur=false
  // Cell, wiring and sensor lie within 28 mm of the pivot. Even at
  // maximum zoom their projections fit the central half of each axis.
  // Crop this empty margin without losing a single sample on the model.
  const cropped=new Set(['pack','charge','optic'])
  const interior=new Set(['board',...cropped])
  const layers=[],layerSizes=[]
  let fb=null,depth=null,halfDepth=null,idle=0
  // The canvas preserves the final composite. Only the intermediate layer
  // textures and depth storage are expendable once the pose is stationary.
  function cancelIdle(){
   if(idle)clearTimeout(idle)
   idle=0
  }
  function scheduleRelease(background=false){
   if(background)cancelIdle()
   if(!layers.length||idle)return
   // Keep recently used X-ray layers through short visits to other tabs.
   // The retained canvas still displays the final image after eviction.
   const delay=background?1000:layers[units.indexOf('board')]?12000:8000
   idle=setTimeout(releaseTargets,delay)
  }
  function releaseTargets(){
   cancelIdle()
   if(fb)gl.deleteFramebuffer(fb)
   if(depth)gl.deleteRenderbuffer(depth)
   if(halfDepth)gl.deleteRenderbuffer(halfDepth)
   layers.forEach(t=>gl.deleteTexture(t))
   fb=depth=halfDepth=null
   layers.length=layerSizes.length=0
   detailBlur=false
   size=0
   seen=[]
  }
  const needsMips=i=>mipmaps.has(units[i])
  function ensureLayer(i,N){
   if(layerSizes[i]===N)return
   layers[i]??=texture(needsMips(i))
   gl.bindTexture(G.TEXTURE_2D,layers[i])
   gl.texImage2D(G.TEXTURE_2D,0,G.RGBA8,N,N,0,G.RGBA,G.UNSIGNED_BYTE,null)
   layerSizes[i]=N
  }
  // Reserve the three small targets only on an explicit X-ray transition.
  // The board and the internal meshes follow when the shell starts fading.
  function reserveInterior(N){
   cancelIdle()
   gl.activeTexture(G.TEXTURE0)
   for(const name of cropped)ensureLayer(units.indexOf(name),N/2)
   gl.bindTexture(G.TEXTURE_2D,layers[0]||null)
   scheduleRelease()
  }
  const attach=(n,obj)=>gl.framebufferTexture2D(G.FRAMEBUFFER,G.COLOR_ATTACHMENT0+n,G.TEXTURE_2D,obj,0)
  let size=0,seen=[],logoRect=null

  // The palm shader projects the emblem between these bounds (millimetres).
  // Include the top of the dome, the texture border and two filter pixels.
  function emblemBounds(project){
   let left=size,bottom=size,right=0,top=0
   for(const x of [-15,18])for(const y of [29,47])for(const z of [16,43]){
    const [u,v]=project(x,y,z)
    left=Math.min(left,u);right=Math.max(right,u)
    bottom=Math.min(bottom,size-v);top=Math.max(top,size-v)
   }
   return [Math.floor(left)-2,Math.floor(bottom)-2,Math.ceil(right-left)+5,Math.ceil(top-bottom)+5]
  }
  function setLED(rgb,power){
   gl.uniform4f(F.led,rgb[0]/255,rgb[1]/255,rgb[2]/255,power)
  }
  // This context is private to the viewer. Its previous composite, program
  // and samplers remain valid until a full render or a target release.
  function relight(rgb,power,project){
   if(!fb)return false
   cancelIdle()
   logoRect??=emblemBounds(project)
   gl.enable(G.SCISSOR_TEST)
   gl.scissor(...logoRect)
   setLED(rgb,power)
   gl.drawArrays(G.TRIANGLES,0,3)
   gl.disable(G.SCISSOR_TEST)
   return true
  }

  function render({level,viewport,orient,zoom,keys,lights,glass,cell,chip,selected,lightPower,glowColor,N,cosY,sinY,sinE,cosE,lowCharge}){
   cancelIdle()
   logoRect=null
   gl.activeTexture(G.TEXTURE0)
   ensureMeshes(batches,glass>.001,batch)
   for(const [i,name] of units.entries()){
    if(interior.has(name)&&glass<=.001)continue
    ensureLayer(i,name==='reflection'||cropped.has(name)?N/2:N)
   }
   if(size!==N){
    size=N;seen=[]
    if(canvas.width!==N||canvas.height!==N)canvas.width=canvas.height=N
    fb??=gl.createFramebuffer()
    depth??=gl.createRenderbuffer()
    halfDepth??=gl.createRenderbuffer()
    for(const [handle,side] of [[depth,N],[halfDepth,N/2]]){
     gl.bindRenderbuffer(G.RENDERBUFFER,handle)
     gl.renderbufferStorage(G.RENDERBUFFER,G.DEPTH_COMPONENT24,side,side)
    }
   }
   gl.useProgram(surface)
   gl.bindFramebuffer(G.FRAMEBUFFER,fb);gl.enable(G.DEPTH_TEST)
   gl.uniform4f(U.rot,cosY,sinY,sinE,cosE)
   gl.uniform2f(U.proj,2*zoom/N,0)
   gl.activeTexture(G.TEXTURE0);gl.bindTexture(G.TEXTURE_2D,tex)
   gl.uniform1i(U.emblemMap,0)
   gl.uniform1f(U.power,design.beam/100)
   gl.uniform1f(U.finishLevel,design.satin/100)
   // Cropped targets share the half-size depth buffer with the reflection.
   const reflect=sinE>-.032 && sinE<.99 && design.mirror>0
   function pass(slot,group,meta,flip){
    const key=slot===0 && keys?orient+':'+selected:orient
    if(seen[slot]===key)return
    const data=batches[group]
    const side=layerSizes[slot]
    const width=flip<0?viewport/2:viewport
    const offset=(side-width)/2
    gl.viewport(offset,offset,width,width)
    gl.framebufferRenderbuffer(G.FRAMEBUFFER,G.DEPTH_ATTACHMENT,G.RENDERBUFFER,side<N?halfDepth:depth)
    attach(0,layers[slot]);attach(1,meta===null?null:layers[meta])
    gl.drawBuffers([G.COLOR_ATTACHMENT0,meta===null?G.NONE:G.COLOR_ATTACHMENT1])
    gl.clear(G.COLOR_BUFFER_BIT|G.DEPTH_BUFFER_BIT)
    gl.uniform1f(U.flip,flip)
    if(flip<0)gl.uniform3f(U.style,0,0,0)
    else gl.uniform3f(U.style,keys,lights,selected)
    gl.uniform1i(U.groupId,group)
    gl.bindVertexArray(data.vao)
    gl.drawElements(G.TRIANGLES,data.count,G.UNSIGNED_INT,0)
    const mip=meta??slot
    if(mipmaps.has(units[mip])){
     gl.bindTexture(G.TEXTURE_2D,layers[mip])
     gl.generateMipmap(G.TEXTURE_2D)
     gl.bindTexture(G.TEXTURE_2D,tex)
    }
    seen[slot]=key
    return true
   }
   if(reflect)pass(6,0,null,-1)
   const shellChanged=pass(0,0,details,1)
   if(glass>.001){
    pass(1,1,null,1)
    pass(2,2,5,1)
    pass(3,3,null,1)
   }
   gl.bindVertexArray(null)
   gl.bindFramebuffer(G.FRAMEBUFFER,null);gl.disable(G.DEPTH_TEST)
   gl.viewport(0,0,N,N)
   gl.useProgram(finish)
   for(let i=0;i<units.length;i++){
    gl.activeTexture(G.TEXTURE0+i);gl.bindTexture(G.TEXTURE_2D,layers[i]||tex)
    // Only the translucent shell samples blurred normals. A stationary
    // camera can enter X-ray without rerunning the geometry pass.
    if(i===details){
     const blur=glass>.001||(!shellChanged&&detailBlur)
     if(blur!==detailBlur)gl.texParameteri(G.TEXTURE_2D,G.TEXTURE_MIN_FILTER,blur?G.LINEAR_MIPMAP_LINEAR:G.LINEAR)
     if(blur&&(shellChanged||!detailBlur))gl.generateMipmap(G.TEXTURE_2D)
     detailBlur=blur
    }
   }

   gl.uniform4f(F.state,glass,cell,chip,level)
   gl.uniform1i(F.lowCharge,lowCharge?1:0)
   setLED(glowColor,lightPower)
   gl.uniform1f(F.coverage,viewport/N)
   gl.uniform3f(F.angle,keys,lights,Math.log2(viewport*.017))
   const turn=Math.atan2(sinE*cosY,sinY)
   gl.uniform4f(F.plane,zoom/N,cosY,sinY,reflect?design.mirror/100:0)
   gl.uniform4f(F.shadow,cos(turn),sin(turn),cosE,sinE)
   gl.drawArrays(G.TRIANGLES,0,3)
  }
  function dispose(){
   gl.useProgram(null)
   for(const {vao,buffers} of batches){
    gl.deleteVertexArray(vao)
    for(const buffer of buffers)gl.deleteBuffer(buffer)
   }
   releaseTargets()
   gl.deleteTexture(tex)
   gl.deleteProgram(surface)
   gl.deleteProgram(finish)
  }
  return {render,reserveInterior,relight,dispose,cancelIdle,scheduleRelease}
 }
