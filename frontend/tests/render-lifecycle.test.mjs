import {test, before, after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {app, settle, startBrowser, viewport} from './browser.mjs'

let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})
const reading=JSON.parse(readFileSync(new URL('../../contracts/snapshot.json',import.meta.url),'utf8'))

// Observe WebGL traffic at the browser boundary, leaving the app and GPU
// implementation intact. Totals exclude the small offscreen logo mask.
async function scene(t,{native=null,hidden=false,software=false,clock=false}={}) {
 const page=await browser.newPage({viewport,reducedMotion:'reduce'})
 if(clock)await page.clock.install()
 page.setDefaultTimeout(5000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 await page.addInitScript(({snapshot,hidden,software})=>{
  if(hidden)Object.defineProperty(document,'hidden',{configurable:true,value:true})
  if(snapshot)window.webkit={messageHandlers:{keris:{postMessage:async()=>snapshot}}}
  const totals=window.traffic={buffers:0,pixels:0,geometry:0,frames:0,handles:0}
  if(software){
   const getContext=HTMLCanvasElement.prototype.getContext
   HTMLCanvasElement.prototype.getContext=function(kind,...args){
    return kind==='webgl2'?null:getContext.call(this,kind,...args)
   }
  }
  const clear=CanvasRenderingContext2D.prototype.clearRect
  CanvasRenderingContext2D.prototype.clearRect=function(...args){
   if(this.canvas.matches('.threeMouse'))totals.frames++
   return clear.apply(this,args)
  }
  const gl=WebGL2RenderingContext.prototype
  for(const type of ['Buffer','Texture','Framebuffer','Renderbuffer','VertexArray','Shader','Program']){
   const create=gl['create'+type],destroy=gl['delete'+type]
   gl['create'+type]=function(...args){totals.handles++;return create.apply(this,args)}
   gl['delete'+type]=function(...args){totals.handles--;return destroy.apply(this,args)}
  }
  const {bufferData,texImage2D}=gl
  for(const [name,key] of [['drawElements','geometry'],['drawArrays','frames']]){
   const draw=gl[name]
   gl[name]=function(...args){totals[key]++;return draw.apply(this,args)}
  }
  gl.bufferData=function(target,array,...args){
   totals.buffers+=array.byteLength??array
   return bufferData.call(this,target,array,...args)
  }
  gl.texImage2D=function(...args){
   if(args.length===9&&args[8]===null)totals.pixels+=args[3]*args[4]
   return texImage2D.apply(this,args)
  }
 },{snapshot:native,hidden,software})
 await page.goto(app+(native?'':'?demo=1'))
 await settle(page)
 return page
}
const stats=page=>page.evaluate(()=>window.traffic)
const allocations=page=>page.evaluate(()=>({buffers:traffic.buffers,pixels:traffic.pixels}))
async function tab(page,index){
 await page.locator('[data-do=tab][data-v="'+index+'"]').click()
 await settle(page)
}

test('outer views defer internal meshes and render targets until first X-ray, then reuse both',async t=>{
 const page=await scene(t)
 const shell=await allocations(page)
 assert.ok(shell.buffers>0&&shell.pixels>0,'requires WebGL2')
 for(const i of [0,2,1])await tab(page,i)
 assert.deepEqual(await allocations(page),shell)
 await tab(page,3)
 const full=await allocations(page)
 t.diagnostic(JSON.stringify({shell,full}))
 assert.ok(shell.buffers<full.buffers,'first X-ray uploads internal meshes')
 assert.ok(shell.pixels<full.pixels,'first X-ray allocates additional render targets')
 for(const i of [4,0,3])await tab(page,i)
 assert.deepEqual(await allocations(page),full)
})

test('resizing outside X-ray only resizes the visible render targets',async t=>{
 const page=await scene(t)
 const pixels=()=>page.locator('.threeMouse').evaluate(c=>c.width*c.height)
 const initial=(await allocations(page)).pixels/await pixels()
 await tab(page,3)
 await tab(page,0)
 const full=await allocations(page)
 await page.setViewportSize({width:900,height:600})
 await settle(page)
 const resized=await allocations(page)
 assert.equal(resized.buffers,full.buffers)
 assert.equal((resized.pixels-full.pixels)/await pixels(),initial)
 await tab(page,4)
 assert.ok((await allocations(page)).pixels>resized.pixels)
})

async function setHidden(page,hidden){
 await page.evaluate(value=>{
  Object.defineProperty(document,'hidden',{configurable:true,value})
  Object.defineProperty(document,'visibilityState',{configurable:true,value:value?'hidden':'visible'})
  document.dispatchEvent(new Event('visibilitychange'))
 },hidden)
 await settle(page)
}
async function push(page,changes){
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),{...reading,...changes})
 await settle(page)
}

test('hidden battery updates pause the glow and drawing, then present the latest level once',async t=>{
 const page=await scene(t,{native:reading})
 await tab(page,3)
 await page.emulateMedia({reducedMotion:'no-preference'})
 await settle(page)
 const glow=page.locator('.energyGlow')
 const state=()=>glow.evaluate(el=>getComputedStyle(el).animationPlayState)
 assert.equal(await state(),'running')
 const visible=await stats(page)
 await setHidden(page,true)
 await push(page,{revision:2,battery:43})
 await push(page,{revision:3,battery:19})
 t.diagnostic(JSON.stringify({visible,hidden:await stats(page),glow:await state()}))
 assert.deepEqual(await stats(page),visible)
 assert.equal(await state(),'paused')
 await setHidden(page,false)
 assert.equal(await state(),'running')
 assert.equal(await page.locator('output[data-pct]').innerText(),'19%')
 assert.deepEqual(await stats(page),{...visible,frames:visible.frames+1})
 await page.waitForTimeout(120)
 assert.deepEqual(await stats(page),{...visible,frames:visible.frames+1})
})

const powerTab=3
// Use the application's actual transitions with a paused browser clock so
// the first and middle frames can be checked even on a slow renderer.
async function controlMotion(page){
 await page.emulateMedia({reducedMotion:'no-preference'})
 await settle(page)
 await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+3000)))
 return i=>page.locator('[data-do=tab][data-v="'+i+'"]').dispatchEvent('click')
}

for(const software of [false,true]){
 test('leaving power hides its glow on the first frame without skipping the model transition on '+(software?'Canvas':'WebGL'),async t=>{
  const page=await scene(t,{native:{...reading,battery:software?19:100},software,clock:true})
  await tab(page,powerTab)
  const select=await controlMotion(page)
  const glow=page.locator('.energyGlow')
  const leaks=[]
  for(const target of [2,4,0,1]){
   assert.ok(await glow.isVisible(),'power should still have a glow')
   const start=await stats(page)
   await select(target)
   if(await glow.isVisible())leaks.push([target,'first'])
   await page.clock.fastForward(420)
   if(await glow.isVisible())leaks.push([target,'moving'])
   const moving=await stats(page)
   assert.ok(moving.frames>start.frames,'the model should transition')
   await page.clock.fastForward(700)
   assert.ok((await stats(page)).frames>moving.frames,'the transition should finish')
   assert.ok(await glow.isHidden())
   await select(powerTab)
   await page.clock.fastForward(1100)
  }
  t.diagnostic(JSON.stringify({leaks}))
  assert.deepEqual(leaks,[],'battery glow should only appear on the power page')
 })
}

test('interrupted power transitions do not carry glow into settings or the next tab',async t=>{
 const page=await scene(t,{native:reading,clock:true})
 await tab(page,powerTab)
 const glow=page.locator('.energyGlow')
 await page.locator('[data-do=prefs]').click()
 assert.ok(await glow.isHidden(),'preferences should not inherit the power glow')
 await page.locator('[data-do=back]').click()
 assert.ok(await glow.isVisible())
 const select=await controlMotion(page)
 for(const i of [2,powerTab,1,4,powerTab,0]){
  await select(i)
  await page.clock.fastForward(160)
  assert.equal(await glow.isVisible(),i===powerTab)
 }
 await page.clock.fastForward(1600)
 assert.ok(await glow.isHidden())
})

test('a window starting hidden creates no GPU resources before its first visible frame',async t=>{
 const page=await scene(t,{native:reading,hidden:true})
 await push(page,{revision:2,activeStage:3})
 assert.equal((await stats(page)).handles,0)
 await setHidden(page,false)
 const shown=await stats(page)
 assert.ok(shown.handles>0)
 assert.equal(shown.frames,1)
})

test('closing a non-cached window releases every GL resource and ignores late updates',async t=>{
 const page=await scene(t,{native:reading})
 await tab(page,4)
 const hide=persisted=>page.evaluate(persisted=>{
  window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted}))
 },persisted)
 const before=await stats(page)
 assert.ok(before.handles>0)
 await hide(true)
 assert.deepEqual(await stats(page),before)
 await hide(false)
 await push(page,{revision:2,battery:21,activeStage:1})
 assert.equal(await page.locator('.threeMouse').count(),0)
 assert.deepEqual(await stats(page),{...before,handles:0})
 await page.reload()
 await settle(page)
 assert.equal(await page.locator('.threeMouse').count(),1)
 assert.equal((await stats(page)).frames,1)
})

test('trigger lighting previews the selected color on click and keyboard with two reduced-motion frames',async t=>{
 const page=await scene(t)
 await tab(page,2)
 await page.locator('[data-picker="light"]').click()
 await page.getByRole('option',{name:'触发',exact:true}).click()
 await settle(page)
 const preview=page.getByRole('button',{name:'预览 Logo 触发灯效'})
 assert.equal(await preview.count(),1)
 const idle=await stats(page)
 // Sample only the rendered mouse. The red stage and the blue UI swatch
 // cannot make a failed Logo pulse look successful.
 const [rest,lit]=await preview.evaluate(canvas=>{
  const sample=document.createElement('canvas')
  sample.width=sample.height=160
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  function cyan(){
   ctx.clearRect(0,0,160,160)
   ctx.drawImage(canvas,0,0,160,160)
   const pixels=ctx.getImageData(0,0,160,160).data
   let count=0
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+1]>pixels[i]+60&&pixels[i+2]>pixels[i]+60)count++
   }
   return count
  }
  const rest=cyan()
  canvas.click()
  return [rest,cyan()]
 })
 assert.ok(lit>rest+10,'the Logo lights up in cyan')
 for(const [index,action] of [null,'click','Enter','Space'].entries()){
  if(action==='click')await preview.click()
  else if(action)await preview.press(action)
  const frames=idle.frames+2*(index+1)
  await page.waitForFunction(n=>window.traffic.frames>=n,frames,{timeout:2000})
  assert.deepEqual(await stats(page),{...idle,frames})
 }
 await tab(page,1)
 assert.equal(await preview.count(),0)
 assert.equal(await page.locator('[data-mark]').count(),5)
})

test('without WebGL an unchanged camera stays idle and the next battery reading repaints once',async t=>{
 const page=await scene(t,{native:reading,software:true})
 const first=await stats(page)
 t.diagnostic(JSON.stringify(first))
 assert.equal(first.handles,0)
 assert.equal(first.frames,1)
 await push(page,{revision:2,activeStage:3})
 assert.deepEqual(await stats(page),first)
 await tab(page,3)
 const normal=await page.locator('.stage').screenshot()
 await push(page,{revision:3,activeStage:3,battery:19})
 assert.equal((await stats(page)).frames,3)
 assert.ok(!normal.equals(await page.locator('.stage').screenshot()))
 await tab(page,1)
 await page.locator('.mapPick[data-v="5"]').click()
 await settle(page)
 assert.equal(await page.locator('[data-mark="5"]').getAttribute('aria-pressed'),'true')
 assert.ok(await page.locator('[data-mark="1"]').isHidden())
})

test('animated lighting freezes under reduced motion, reuses geometry and stops at zero brightness',async t=>{
 const light={mode:'color-cycle',brightness:80}
 const page=await scene(t,{native:{...reading,light}})
 await tab(page,2)
 const idle=await stats(page)
 await push(page,{revision:2,activeStage:3,light})
 assert.deepEqual(await stats(page),idle,'unrelated hardware input must not advance a frozen effect')
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.waitForFunction(n=>window.traffic.frames>n+1,idle.frames)
 assert.equal((await stats(page)).geometry,idle.geometry)
 await push(page,{revision:3,light:{...light,brightness:0}})
 const dark=await stats(page)
 await page.waitForTimeout(150)
 assert.deepEqual(await stats(page),dark)
})

test('a normal Logo pulse fades to the same idle image, survives rapid retrigger and makes no host request',async t=>{
 const light={mode:'react',brightness:90,color:'#00dffb'}
 const page=await scene(t,{native:{...reading,light}})
 await tab(page,2)
 await page.emulateMedia({reducedMotion:'no-preference'})
 await settle(page)
 const preview=page.getByRole('button',{name:'预览 Logo 触发灯效'})
 const idle=await stats(page)
 const image=await page.locator('.stage').screenshot()
 await page.evaluate(()=>{
  window.previewRequests=[]
  window.webkit.messageHandlers.keris.postMessage=async req=>window.previewRequests.push(req)
 })
 await preview.click()
 await page.waitForFunction(n=>window.traffic.frames>n+1,idle.frames)
 await preview.click()
 await page.waitForTimeout(700)
 const final=await stats(page)
 assert.equal(final.geometry,idle.geometry)
 await page.mouse.move(0,0)
 assert.ok((await page.locator('.stage').screenshot()).equals(image))
 assert.deepEqual(await stats(page),final)
 assert.deepEqual(await page.evaluate(()=>window.previewRequests),[])
})

test('a 60 Hz clock with whole milliseconds keeps breathing within 24–30 fps without geometry redraws',async t=>{
 const light={mode:'breathing',brightness:85,color:'#fe1234'}
 const page=await scene(t,{native:{...reading,light}})
 await tab(page,2)
 await page.evaluate(()=>{
  // WebKit can deliver alternating 16 and 17 ms intervals. Drive a fixed
  // number of display ticks and count real WebGL composite draws.
  let id=0
  const callbacks=new Map()
  window.requestAnimationFrame=cb=>{callbacks.set(++id,cb);return id}
  window.cancelAnimationFrame=key=>callbacks.delete(key)
  window.nextTick=now=>{
   const pending=[...callbacks.values()]
   callbacks.clear()
   for(const callback of pending)callback(now)
  }
 })
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.waitForTimeout(100)
 const run=await page.evaluate(()=>{
  const start=Math.ceil(performance.now())+3000
  nextTick(start)
  const before={...traffic}
  for(let i=1;i<=120;i++)nextTick(start+Math.round(1000*i/60))
  const frames=traffic.frames-before.frames
  // A missed deadline after a pause may advance once, never catch up in a burst.
  nextTick(start+12000)
  nextTick(start+12016)
  return {frames,extra:traffic.frames-before.frames-frames,geometry:traffic.geometry-before.geometry}
 })
 t.diagnostic(JSON.stringify(run))
 assert.ok(run.frames>=48&&run.frames<=60,'two seconds should composite 48 to 60 frames')
 assert.equal(run.extra,1)
 assert.equal(run.geometry,0)
})

test('an idle model sheds its render targets and resumes without losing the displayed frame',async t=>{
 const page=await scene(t,{clock:true})
 const remember=()=>page.evaluate(()=>{
  const image=document.querySelector('.threeMouse').toDataURL()
  if(image.length<5000)throw Error('blank preview')
  window.heldFrame=image
 })
 const same=()=>page.evaluate(()=>window.heldFrame===document.querySelector('.threeMouse').toDataURL())
 const sleep=()=>page.clock.fastForward(15000)
 await remember()
 const loaded=await stats(page)
 await sleep()
 const resting=await stats(page)
 t.diagnostic(JSON.stringify({loaded,resting}))
 assert.ok(resting.handles<=loaded.handles-2,'release both full-sized exterior targets on idle')
 assert.equal(resting.frames,loaded.frames)
 assert.equal(await same(),true)
 await tab(page,3)
 const inside=await stats(page)
 assert.ok(inside.handles>loaded.handles)
 await remember()
 await sleep()
 const idleInside=await stats(page)
 assert.ok(idleInside.handles<=inside.handles-6,'release X-ray targets too')
 assert.equal(await same(),true)
 await tab(page,4)
 assert.equal(await same(),false)
 await tab(page,3)
 assert.equal(await same(),true)
 assert.equal((await stats(page)).buffers,inside.buffers)
 await sleep()
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')))
 assert.equal((await stats(page)).handles,0)
})

test('a hidden breathing preview releases its targets and resumes from the retained model',async t=>{
 const light={mode:'breathing',brightness:85,color:'#fe1234'}
 const page=await scene(t,{native:{...reading,light},clock:true})
 await tab(page,2)
 await page.emulateMedia({reducedMotion:'no-preference'})
 await settle(page)
 const loaded=await stats(page)
 await setHidden(page,true)
 const hidden=await stats(page)
 await page.clock.fastForward(15000)
 const asleep=await stats(page)
 assert.equal(asleep.frames,hidden.frames)
 assert.ok(asleep.handles<=loaded.handles-4,'hidden dynamic view held on to its frame targets')
 await setHidden(page,false)
 const awake=await stats(page)
 assert.equal(awake.buffers,loaded.buffers)
 assert.equal(awake.handles,loaded.handles)
 assert.ok(awake.frames>asleep.frames)
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')))
 assert.equal((await stats(page)).handles,0)
})
