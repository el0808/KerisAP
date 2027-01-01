import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {app,settle,startBrowser,viewport} from './browser.mjs'

const reading=JSON.parse(readFileSync(new URL('../../contracts/snapshot.json',import.meta.url),'utf8'))

test('the wired exterior uses the optimized geometry budget before any X-ray selection',async t=>{
 const browser=await startBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport,reducedMotion:'reduce',offline:true})
 await page.addInitScript(snapshot=>{
  window.webkit={messageHandlers:{keris:{postMessage:async()=>snapshot}}}
  const gl=WebGL2RenderingContext.prototype,upload=gl.bufferData
  window.uploaded=0
  gl.bufferData=function(target,data,...args){
   window.uploaded+=data.byteLength??data
   return upload.call(this,target,data,...args)
  }
 },reading)
 await page.goto(app)
 await settle(page)
 const bytes=await page.evaluate(()=>window.uploaded)
 t.diagnostic('Exterior upload in bytes '+bytes)
 assert.ok(bytes>0&&bytes<=3000000,'exterior mesh upload must fit 3 MB')
})

test('dragging rotates the live exterior, settles, survives physical DPI updates and resets on double click',async t=>{
 const browser=await startBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport,reducedMotion:'reduce',offline:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(snapshot=>{
  window.requests=[]
  window.webkit={messageHandlers:{keris:{postMessage:async request=>{
   window.requests.push(request.op)
   return snapshot
  }}}}
 },reading)
 await page.goto(app)
 await settle(page)
 const canvas=page.locator('.threeMouse')
 const screenshot=()=>canvas.evaluate(c=>c.toDataURL())
 const before=await screenshot()
 const {x,y,width,height}=await canvas.boundingBox()
 await page.mouse.move(x+width*.55,y+height*.5)
 await page.mouse.down()
 await page.mouse.move(x+width*.27,y+height*.5,{steps:9})
 await page.mouse.up()
 await page.mouse.move(0,0)
 await page.waitForTimeout(3000)
 const after=await screenshot()
 assert.ok(after!==before,'motion did not change the camera')
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),{...reading,revision:2,activeStage:3})
 await settle(page)
 assert.equal(await page.locator('.values [data-do=active][aria-pressed=true]').getAttribute('data-v'),'2')
 assert.ok(after===await screenshot(),'the device read changed the camera')
 await page.mouse.dblclick(x+width*.5,y+height*.5)
 await settle(page)
 assert.ok(before===await screenshot(),'double click did not reset the camera')
 assert.deepEqual(await page.evaluate(()=>window.requests),['snapshot'])
 assert.deepEqual(errors,[])
})

test('a device report arriving during inertia keeps the rotated camera',async t=>{
 const browser=await startBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport,reducedMotion:'reduce',offline:true})
 await page.addInitScript(snapshot=>{
  window.webkit={messageHandlers:{keris:{postMessage:async()=>snapshot}}}
 },reading)
 await page.goto(app)
 await settle(page)
 const canvas=page.locator('.threeMouse')
 const before=await canvas.evaluate(c=>c.toDataURL())
 const {x,y,width,height}=await canvas.boundingBox()
 await page.mouse.move(x+width*.6,y+height*.5)
 await page.mouse.down()
 await page.mouse.move(x+width*.3,y+height*.5,{steps:6})
 await page.mouse.up()
 await settle(page)
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),{...reading,revision:2,activeStage:3})
 await settle(page)
 assert.equal(await page.locator('.values [data-do=active][aria-pressed=true]').getAttribute('data-v'),'2')
 assert.ok(before!==await canvas.evaluate(c=>c.toDataURL()),'the DPI push snapped the model back to the preset')
})
