import {test,before,after} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {startBrowser,app,viewport,settle} from './browser.mjs'
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})

// Compare the very same camera and material under two light levels. Allow
// two CSS pixels for the antialiased vector boundary, not a blurred second image.
function coverage(dark,lit){
 const {width,height}=lit
 const core=new Uint8Array(width*height)
 const redGain=i=>lit.data[4*i]-dark.data[4*i]
 let area=0,spill=0
 for(let i=0;i<core.length;i++){
  if(redGain(i)<115)continue
  area++
  for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)core[i+y*width+x]=1
 }
 for(let i=0;i<core.length;i++)if(redGain(i)>6&&!core[i])spill++
 return {area,spill}
}

for(const software of [false,true])test('a lit Logo stays within its own contour on '+(software?'canvas fallback':'WebGL'),async t=>{
 const device=JSON.parse(readFileSync('../contracts/practice-1.json','utf8'))
 device.light={mode:'static',brightness:0,color:'#ff1236'}
 const page=await browser.newPage({viewport,reducedMotion:'reduce'})
 t.after(()=>page.close())
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(({device,software})=>{
  window.webkit={messageHandlers:{keris:{postMessage:async message=>message.op==='draft'?{v:1,status:'draft'}:device}}}
  if(software){
   const original=HTMLCanvasElement.prototype.getContext
   HTMLCanvasElement.prototype.getContext=function(kind,...args){
    return kind==='webgl2'?null:original.call(this,kind,...args)
   }
  }
 },{device,software})
 await page.goto(app)
 await page.locator('[data-do=tab][data-v="2"]').click()
 const canvas=page.locator('.threeMouse')
 const read=async()=>{await settle(page);return PNG.sync.read(await canvas.screenshot())}
 const dark=await read()
 assert.equal(await canvas.evaluate(c=>!!c.getContext('webgl2')),!software)
 await page.locator('[data-field=intensity]').fill('100')
 const result=coverage(dark,await read())
 t.diagnostic(JSON.stringify(result))
 assert.ok(result.area>180,'logo did not illuminate')
 assert.ok(result.spill<8,'red light leaked beyond the Logo')
 assert.deepEqual(errors,[])
})
