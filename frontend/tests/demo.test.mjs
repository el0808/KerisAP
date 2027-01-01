import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PNG} from 'pngjs'
import {startBrowser,open,visitAll,settle,viewport} from './browser.mjs'
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})

test('offline demo preserves seven approved views, one canvas, one fixed thumbnail and no native requests',async t=>{
 const {page,errors,calls}=await open(browser,'?demo=1',{status:'offline',v:1})
 assert.deepEqual(errors,[])
 assert.match(await page.locator('body').innerText(),/演示/)
 const canvas=await page.locator('.threeMouse').elementHandle()
 // The studio backdrop changes behind the transparent device rail. Compare
 // the actual image and orientation here, and its on-screen pixels per view below.
 const photo=()=>page.locator('.thumb img').evaluate(async el=>{
  await el.decode()
  const style=getComputedStyle(el)
  return [el.src,style.transform,style.rotate,el.clientWidth,el.clientHeight]
 })
 const thumb=await photo()
 await visitAll(page, async(name,area)=>{
  assert.equal(await page.locator('.threeMouse').count(),1)
  assert.ok(await canvas.evaluate(c=>c.isConnected))
  assert.deepEqual(await photo(),thumb)
  const reference=PNG.sync.read(readFileSync('baseline/studio/'+name+'.png'))
  const image=PNG.sync.read(await area.screenshot())
  assert.equal(image.width,reference.width)
  assert.equal(image.height,reference.height)
  const thumbBox=await page.locator('.thumb').boundingBox()
  let changed=0, thumbChanges=0
  for(let i=0;i<image.data.length;i+=4){
   // Explicit demo label is the only permitted layout difference.
   if(image.width===viewport.width && (i/4%image.width)<105 && (i/4/image.width)>175 && (i/4/image.width)<210)continue
   if([0,1,2,3].some(c=>Math.abs(image.data[i+c]-reference.data[i+c])>8)){
    changed++
    const x=i/4%image.width,y=Math.floor(i/4/image.width)
    if(image.width===viewport.width&&x>=thumbBox.x&&x<thumbBox.x+thumbBox.width&&
       y>=thumbBox.y&&y<thumbBox.y+thumbBox.height)thumbChanges++
   }
  }
  t.diagnostic(name+' '+changed+' changed pixels')
  assert.equal(thumbChanges,0,'top view must match the approved Studio preview')
  assert.ok(changed<image.width*image.height*.004,name+': '+changed+' pixels differ')
 })
 assert.deepEqual(calls,[])
 assert.deepEqual(errors,[])
 await page.close()
})

test('all five physical targets use row space, focus and off-number hitboxes without accidental dropdowns',async()=>{
 const {page,errors}=await open(browser,'?demo=1')
 const current=()=>page.locator('.mapPick[aria-pressed=true]').getAttribute('data-v')
 for(const i of [2,3,1,4,5]){
   const key=page.locator('[data-mark="'+i+'"]')
   const rect=await key.boundingBox()
   assert.ok(rect)
   await page.mouse.click(rect.x-5,rect.y+rect.height/2)
   assert.equal(await current(),String(i))
   assert.equal(await page.locator('[role=listbox]').count(),0)
 }
 for(const i of [4,1,2,3,5]){
   const row=page.locator('[data-maprow="'+i+'"]')
   const area=await row.boundingBox()
   await page.mouse.click(area.x+area.width*.4,area.y+area.height/2)
   assert.equal(await current(),String(i))
   assert.equal(await page.locator('[role=listbox]').count(),0)
 }
 for(const i of [1,3,5,4]){
   await page.locator('.mapPick[data-v="'+i+'"]').focus()
   assert.equal(await current(),String(i))
 }
 const pin=page.locator('[data-mark="4"]')
 await page.setViewportSize({width:960,height:624})
 await settle(page)
 await page.getByLabel('性能设置',{exact:true}).click()
 await page.getByLabel('按键映射',{exact:true}).click()
 assert.equal(await current(),'4')
 assert.equal(await pin.getAttribute('aria-pressed'),'true')
 await page.getByLabel('灯光效果',{exact:true}).click()
 await page.locator('[data-picker="light"]').click()
 assert.equal(await page.locator('[role=listbox]').count(),1)
 await page.keyboard.press('Escape')
 assert.equal(await page.locator('[role=listbox]').count(),0)
 assert.deepEqual(errors,[])
 await page.close()
})

test('rapid selection reaches the final pose, allows dragging and settles without ongoing redraw',async()=>{
 const {page,errors}=await open(browser,'?demo=1',null,'no-preference')
 for(const i of [2,0,3,4,1])await page.locator('[data-do="tab"][data-v="'+i+'"]').click()
 await page.locator('.mapPick[data-v="5"]').click()
 await page.locator('[data-mark="1"]').waitFor({state:'hidden'})
 await page.waitForTimeout(1100)
 assert.equal(await page.locator('[data-mark="5"]').getAttribute('aria-pressed'),'true')
 const stage=page.locator('.stage')
 await page.mouse.move(0,0)
 const still=await stage.screenshot()
 await page.mouse.move(300,350)
 await page.mouse.down()
 await page.mouse.move(510,480,{steps:10})
 await page.mouse.up()
 await page.mouse.move(0,0)
 await settle(page)
 assert.equal(await page.evaluate(()=>window.getSelection().toString()),'')
 await page.waitForTimeout(2900)
 const rotated=await stage.screenshot()
 assert.ok(!still.equals(rotated),'drag should change the free camera')
 await page.waitForTimeout(200)
 assert.ok(rotated.equals(await stage.screenshot()),'released camera did not settle')
 assert.deepEqual(errors,[])
 await page.close()
})

test('simulated capabilities and accent are isolated from the native bridge',async()=>{
 const {page,calls,errors}=await open(browser,'?demo=1&power=0&theme=ice',{v:1,status:'offline'})
 assert.equal(await page.locator('.choice [data-pct]').count(),0)
 assert.equal(await page.locator('[data-do=tab][data-v="3"]').count(),0)
 assert.equal(await page.locator('[data-do=tab]').count(),4)
 assert.notEqual(await page.locator('.shell').evaluate(el=>getComputedStyle(el).getPropertyValue('--scarlet')),'#eb0031')
 assert.deepEqual(calls,[])
 assert.deepEqual(errors,[])
 await page.close()
})

test('turning on reduced motion while running stops a transition immediately',async()=>{
 const {page,errors}=await open(browser,'?demo=1',null,'no-preference')
 await page.locator('.mapPick[data-v="5"]').click()
 await page.emulateMedia({reducedMotion:'reduce'})
 await settle(page)
 assert.ok(await page.locator('[data-mark="1"]').isHidden())
 assert.ok(await page.locator('[data-mark="5"]').isVisible())
 assert.deepEqual(errors,[])
 await page.close()
})
