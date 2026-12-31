import {test,before,after} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {startBrowser,open,settle} from './browser.mjs'

const original=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const fields=['rate','dpi','activeStage','snap','angle','idle','low']
const ap={...original,dpiXY:original.dpi.map(x=>[x,x]),
 dpiColors:['#ff0000','#c100ff','#003dff','#31ff00'],
 capabilities:{editable:fields,writable:fields,power:true,powerIdle:[1,2,3,5,10,0],powerLow:[10,20,30,40,50],rates:[125,250,500,1000]}}
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})
async function setup(t,current=ap,reply=()=>undefined){
 const ctx=await open(browser,'',req=>reply(req)??(req.op==='draft'?{v:1,status:'draft'}:current))
 t.after(async()=>{await ctx.page.close();assert.deepEqual(ctx.errors,[])})
 return ctx
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const push=(page,data)=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),data)
const menu=page=>page.evaluate(()=>window.dispatchEvent(new Event('keris:refresh')))

test('footer stays quiet before and after a confirmed save and while editing again',async t=>{
 const {page,calls}=await setup(t,ap,r=>r.op==='apply'
   ?{v:1,status:'saved',applied:['rate'],pending:[],snapshot:{...ap,revision:2,rate:500}}:undefined)
 assert.equal(await button(page,'刷新').count(),0)
 assert.equal(await page.locator('footer button').count(),2)
 assert.match(await page.locator('aside').innerText(),/有线/)
 assert.equal((await page.locator('footer .status').innerText()).trim(),'')
 await page.locator('[data-do=rate][data-v="500"]').click()
 await button(page,'应用').click()
 await settle(page)
 assert.ok(await button(page,'应用').isDisabled())
 assert.ok(await button(page,'还原').isDisabled())
 assert.equal(await page.locator('footer .status').innerText(),'')
 await button(page,'编辑第 1 档 DPI').click()
 await page.getByRole('spinbutton').fill('450')
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await button(page,'应用').isEnabled())
 assert.deepEqual(calls.filter(x=>x.op==='apply').map(x=>x.changes),[{rate:500}])
})
test('refresh is available from menu and Command-R even when disconnected, with no refresh button',async t=>{
 let rev=1
 const {page,calls}=await setup(t,{v:1,status:'offline',revision:1},r=>r.op==='refresh'?{...ap,activeStage:++rev,revision:rev}:undefined)
 assert.equal(await button(page,'刷新').count(),0)
 await menu(page)
 await page.locator('.choice').waitFor()
 await page.keyboard.press('Meta+r')
 await settle(page)
 assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'),'1600 DPI')
 assert.deepEqual(calls.map(r=>r.op),['snapshot','refresh','refresh'])
})
test('manual review after an uncertain save keeps the warning until the host verifies it',async t=>{
 const {page,calls}=await setup(t,{...ap,uncertain:['rate'],draftConflict:'uncertain'},r=>
  r.op==='refresh'?{...ap,rate:500,revision:2}:undefined)
 assert.match(await page.locator('footer').innerText(),/未确认/)
 assert.ok(await page.locator('[data-do=rate][data-v="250"]').isDisabled())
 await menu(page)
 await settle(page)
 assert.ok(await page.locator('[data-do=rate][data-v="250"]').isEnabled())
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.deepEqual(calls.map(r=>r.op),['snapshot','refresh'])
})

test('abandoning a previous unresolved target needs a confirmation and starts from a fresh empty session',async t=>{
 const previous={...ap,draftConflict:'previousTarget',canStartNewSession:true}
 let reads=0
 const {page,calls}=await setup(t,previous,r=>{
  if(r.op==='startNewSession'){
   reads++
   return reads===1?previous:{...ap,revision:2,rate:500}
  }
 })
 const begin=button(page,'新会话')
 assert.ok(await begin.isVisible())
 await begin.click()
 const dialog=page.getByRole('dialog')
 assert.match(await dialog.innerText(),/未确认/)
 await button(page,'取消').click()
 assert.equal(calls.length,1)
 await begin.click()
 await button(page,'开始新会话').click()
 await settle(page)
 assert.ok(await begin.isVisible(),'stale result must not release the lock')
 assert.ok(await page.locator('[data-do=rate][data-v="500"]').isDisabled())
 await begin.click()
 await button(page,'开始新会话').click()
 await settle(page)
 assert.ok(await begin.isHidden())
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.ok(await button(page,'还原').isDisabled())
 assert.ok(await page.locator('[data-do=rate][data-v="250"]').isEnabled())
 const start={v:1,op:'startNewSession',revision:1,confirm:true}
 assert.deepEqual(calls.slice(1),[start,start])
})
test('a new snapshot while asking for confirmation cannot transfer the previous choice',async t=>{
 const previous={...ap,draftConflict:'previousTarget',canStartNewSession:true}
 const {page,calls}=await setup(t,previous)
 await button(page,'新会话').click()
 await push(page,{...previous,id:'usb:other',revision:2})
 await settle(page)
 if(await page.getByRole('dialog').isVisible())await button(page,'开始新会话').click()
 assert.equal(calls.length,1)
 assert.ok(await button(page,'应用').isDisabled())
 await push(page,{...previous,revision:3,canStartNewSession:false})
 await settle(page)
 assert.equal(await button(page,'新会话').count(),0)
})
