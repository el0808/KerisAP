import {test, before, after} from 'node:test'
import assert from 'node:assert/strict'
import {app, settle, startBrowser, viewport} from './browser.mjs'

let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})

test('uploaded meshes stay compact and a lost WebGL context recovers the shell and X-ray on one canvas',async t=>{
 const page=await browser.newPage({viewport,reducedMotion:'reduce'})
 t.after(()=>page.close())
 page.setDefaultTimeout(6000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>{
  // Exercise the older WebKit path along with context loss.
  Object.defineProperty(Uint8Array,'fromBase64',{value:undefined})
  Object.defineProperty(ArrayBuffer.prototype,'transferToFixedLength',{value:undefined})
  const gl=WebGL2RenderingContext.prototype
  const upload=gl.bufferData
  window.uploaded=0
  gl.bufferData=function(target,bytes,...rest){
   window.uploaded+=bytes.byteLength??bytes
   return upload.call(this,target,bytes,...rest)
  }
 })
 await page.goto(app+'?demo=1')
 await settle(page)
 const select=async index=>{
  await page.locator('[data-do=tab][data-v="'+index+'"]').click()
  await settle(page)
 }
 const canvas=page.locator('.threeMouse')
 const shell=await page.evaluate(()=>window.uploaded)
 await select(3)
 const full=await page.evaluate(()=>window.uploaded)
 t.diagnostic(JSON.stringify({shell,full}))
 assert.ok(shell>0&&shell<8_000_000,'shell exceeded its WebGL upload budget')
 assert.ok(full>shell&&full<15_000_000,'X-ray exceeded its WebGL upload budget')
 assert.equal(await canvas.evaluate(c=>{
  const gl=c.getContext('webgl2'),error=gl.getError()
  gl.getExtension('WEBGL_lose_context').loseContext()
  return error
 }),0)
 await page.waitForFunction(()=>!!document.querySelector('.threeMouse')?.getContext('2d'))
 await settle(page)
 const image=()=>canvas.evaluate(c=>{
  const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height)
  let count=0
  for(let i=3;i<data.length;i+=64)if(data[i])count++
  return count
 })
 const battery=await image()
 assert.ok(battery>100)
 await select(4)
 assert.ok((await image())>100)
 const firmware=await canvas.screenshot()
 await select(3)
 assert.equal(await image(),battery)
 assert.ok(!firmware.equals(await canvas.screenshot()))
 await select(0)
 assert.ok((await image())>100)
 assert.equal(await canvas.count(),1)
 assert.equal(await page.evaluate(()=>window.uploaded),full)
 assert.deepEqual(errors,[])
})
