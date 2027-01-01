import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {open,startBrowser,settle} from './browser.mjs'

const wired=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})
async function setup(t,snapshot=wired,reply=()=>null){
 const ctx=await open(browser,'',request=>reply(request)??(request.op==='preferences'
  ?{v:1,status:'preferences',login:false,notifications:false}:request.op==='draft'?{v:1,status:'draft'}:snapshot))
 const {page,errors}=ctx
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 const control=(name,n)=>page.locator('[data-do="'+name+'"]'+(n===undefined?'':'[data-v="'+n+'"]'))
 const click=async(name,n)=>{await control(name,n).click();await settle(page)}
 const push=async detail=>{
  await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),detail)
  await settle(page)
 }
 return {...ctx,control,click,push}
}

test('folding keeps the device and the last tab across preferences without extra requests',async t=>{
 const {page,click,control,calls}=await setup(t)
 assert.equal(await page.locator('aside [data-pct]').innerText(),'86%')
 await click('tab',3)
 await click('fold')
 assert.equal(await control('fold').getAttribute('aria-expanded'),'false')
 assert.ok(await page.locator('.energyGlow').isHidden())
 await click('prefs')
 await click('prefs')
 assert.ok(await control('back').isVisible())
 await click('dev')
 assert.equal(await control('fold').getAttribute('aria-expanded'),'false')
 await click('fold')
 assert.equal(await control('tab',3).getAttribute('aria-pressed'),'true')
 assert.equal(await page.locator('output[data-pct]').innerText(),'86%')
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences'])
})

test('quick rate edits use the native draft and apply path and only the allowed options',async t=>{
 const ap={...wired,capabilities:{power:true,editable:['rate'],writable:['rate'],rates:[500,1000]}}
 const {page,calls,control,click}=await setup(t,ap,r=>r.op==='apply'
  ?{v:1,status:'saved',applied:['rate'],pending:[],snapshot:{...ap,revision:2,rate:500}}:null)
 await click('fold')
 await click('spot',0)
 assert.equal(await control('rate').count(),2)
 assert.equal(await page.locator('.quickBox [data-do=active]:disabled').count(),4)
 await click('rate',500)
 assert.deepEqual(calls.map(r=>r.op),['snapshot','draft'])
 await click('dismiss')
 await click('fold')
 assert.equal(await control('rate',500).getAttribute('aria-pressed'),'true')
 await click('fold')
 await click('spot',0)
 await click('apply')
 assert.deepEqual(calls.filter(r=>r.op==='apply').map(r=>r.changes),[{rate:500}])
 assert.ok(await control('apply').isDisabled())
 await page.keyboard.press('Escape')
 assert.equal(await page.locator('.quickBox').count(),0)
})

test('quick controls follow a hardware change, keep missing values distinct and close on removal',async t=>{
 const {page,click,control,calls,push}=await setup(t)
 await click('tab',4)
 await click('fold')
 const visible=()=>page.locator('.hot.shown [data-do=spot]').allTextContents()
 assert.deepEqual(await visible(),['性能','按键','固件'])
 await click('spot',0)
 await push({...wired,revision:2,battery:19,activeStage:3,dpi:[null,800,1600,3200]})
 assert.equal(await control('active',0).innerText(),'—')
 assert.equal(await control('active',2).getAttribute('aria-pressed'),'true')
 assert.equal(await page.locator('aside [data-pct]').innerText(),'19%')
 assert.ok(await control('apply').isDisabled())
 await click('prefs')
 await click('back')
 assert.ok(await page.locator('.quickBox').isVisible())
 await click('dismiss')
 await click('fold')
 assert.equal(await control('tab',4).getAttribute('aria-pressed'),'true')
 await click('fold')
 await click('spot',4)
 assert.doesNotMatch(await page.locator('.quickBox').innerText(),/1\.02\.0|模拟|示例/)
 await push({v:1,status:'offline',revision:3})
 assert.equal(await page.locator('.quickBox,.threeMouse,.choice').count(),0)
 await push({...wired,revision:4})
 assert.equal(await page.locator('.values .active .digit').innerText(),'800')
 assert.equal(await control('fold').getAttribute('aria-expanded'),'true')
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences'])
})

test('keyboard navigation between settings keeps focus and the 3D stage mounted',async t=>{
 const {page,control}=await setup(t)
 const buttons=control('tab',1)
 const children=()=>page.locator('main').evaluate(panel=>panel.childNodes.length)
 const mounted=await children()
 await buttons.focus()
 await page.evaluate(()=>{
  const stage=document.querySelector('.stage')
  window.removedStage=false
  new MutationObserver(records=>{
   if(records.some(r=>Array.from(r.removedNodes).some(n=>n===stage||n.contains(stage))))window.removedStage=true
  }).observe(document.querySelector('.shell'),{childList:true})
 })
 await page.keyboard.press('Enter')
 await settle(page)
 assert.equal(await buttons.getAttribute('aria-pressed'),'true')
 assert.ok(await buttons.evaluate(b=>b===document.activeElement))
 assert.equal(await page.locator('[data-mark]').count(),5)
 await control('tab',3).click()
 await settle(page)
 assert.equal(await page.locator('[data-mark]').count(),0)
 assert.equal(await page.evaluate(()=>window.removedStage),false)
 assert.equal(await children(),mounted)
})
