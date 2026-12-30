import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
let browser
const snapshot=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const push=async(page,detail)=>{
 await page.evaluate(delta=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:delta})),detail)
 await settle(page)
}
const tab=(page,i)=>page.locator('[data-do="tab"][data-v="'+i+'"]').click()
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})

test('unavailable native bridge is an empty list with refresh, never a sample',async()=>{
 const {page,errors}=await open(browser)
 assert.equal(await page.locator('.choice').count(),0)
 assert.match(await page.locator('body').innerText(),/无法连接/)
 assert.equal(await page.getByRole('button',{name:'刷新'}).count(),1)
 assert.deepEqual(errors,[])
 await page.close()
})
test('wired snapshot, fields unknown, stale push, removal and refresh',async()=>{
 const {page,errors,calls}=await open(browser,'',snapshot)
 await page.locator('.choice').waitFor({timeout:10000})
 assert.match(await page.locator('.choice').innerText(),/86%/)
 assert.match(await page.locator('footer').innerText(),/有线.*只读/)
 assert.equal(await page.locator('[data-do=apply]:disabled').count(),1)
 assert.equal(await page.locator('[data-do=undo]:disabled').count(),1)
 assert.equal(await page.getByRole('button',{name:'刷新'}).count(),1)
 assert.equal(await page.locator('.values .active .digit').innerText(),'800')
 assert.equal(await page.locator('[data-do=edit]').count(),0)
 await tab(page,1)
 await page.getByLabel('定位后侧键').click()
 assert.equal(await page.locator('.mapPick[aria-pressed=true]').getAttribute('data-v'),'5')
 assert.doesNotMatch(await page.locator('main').innerText(),/主键点击|后退/)
 await tab(page,2)
 assert.match(await page.locator('main').innerText(),/常亮/)
 assert.match(await page.locator('main').innerText(),/70%/)
 await tab(page,4)
 assert.doesNotMatch(await page.locator('main').innerText(),/1.02.0|模拟|示例/)
 await push(page,{...snapshot,revision:2,battery:null,dpi:[null,450,900,null],rate:null,light:null,firmware:'<img src=x>'})
 assert.equal(await page.locator('main img').count(),0)
 await tab(page,0)
 assert.deepEqual(await page.locator('.values .digit').allInnerTexts(),['—','450','900','—'])
 assert.equal(await page.locator('.seg .active').count(),0)
 await push(page,snapshot)
 assert.equal(await page.locator('.choice [data-pct]').innerText(),'—')
 for(const [revision,status,re] of [[3,'offline',/未连接/],[4,'ambiguous',/多个/],[5,'asleep',/休眠/],[6,'error',/读取失败/]]) {
  await push(page,{v:1,revision,status})
  assert.equal(await page.locator('.choice').count(),0)
  assert.match(await page.locator('body').innerText(),re)
 }
 await page.getByRole('button',{name:'刷新'}).click()
 await settle(page)
 assert.deepEqual(calls,[{v:1,op:'snapshot'},{v:1,op:'refresh'}])
 assert.equal(await page.locator('.choice').count(),0)
 assert.deepEqual(errors,[])
 await page.close()
})

test('power respects measured charge 0 to 100, unknown hides fill and warning threshold is independent',async()=>{
 const {page,errors,calls}=await open(browser,'',snapshot)
 await page.locator('.choice').waitFor({timeout:10000})
 await tab(page,3)
 let revision=1
 const colors=new Map()
 let unknown
 for(const battery of [null,0,19,20,21,83,100]){
  await push(page,{...snapshot,revision:++revision,battery,idle:0,low:40})
  const pct=battery===null?'—':battery+'%'
  assert.equal(await page.locator('.choice [data-pct]').innerText(),pct)
  assert.equal(await page.locator('output[data-pct]').innerText(),pct)
  assert.match(await page.locator('main').innerText(),/从不/)
  assert.match(await page.locator('main').innerText(),/40%/)
  assert.equal(await page.locator('input[type=range]').count(),0)
  assert.equal(await page.locator('meter').count(),battery===null?0:1)
  assert.equal(await page.locator('.energyGlow:visible').count(),battery>0?1:0)
  if(battery===null){unknown=await page.locator('.stage').screenshot();continue}
  if(battery===0)assert.ok(!unknown.equals(await page.locator('.stage').screenshot()),'unknown cannot render as a depleted red pack')
  assert.equal(await page.locator('meter').getAttribute('value'),String(battery))
  const color=await page.locator('.batteryTrack i').evaluate(el=>getComputedStyle(el).backgroundColor)
  assert.equal(await page.locator('output[data-pct]').evaluate(el=>getComputedStyle(el).color),color)
  colors.set(battery,color)
  if(battery>0)assert.equal(await page.locator('.energyGlow').evaluate(el=>getComputedStyle(el).animationName),'none')
 }
 assert.equal(colors.get(0),colors.get(20))
 assert.equal(colors.get(19),colors.get(20))
 assert.notEqual(colors.get(20),colors.get(21))
 assert.equal(colors.get(21),colors.get(100))
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
 await page.close()
})

test('single Logo reports off, unknown and unread separately. Firmware separates sources and only links to ASUS',async()=>{
 const {page,errors,calls}=await open(browser,'',snapshot)
 await page.locator('.choice').waitFor({timeout:10000})
 await tab(page,2)
 let revision=1
 for(const [light,label] of [[{mode:'off'},'关闭'],[{mode:'unknown'},'未知模式'],[null,'未读取']]){
  await push(page,{...snapshot,revision:++revision,light})
  assert.match(await page.locator('main').innerText(),/Logo/i)
  assert.equal(await page.locator('[data-mode]').innerText(),label)
 }
 await tab(page,4)
 await push(page,{...snapshot,revision:++revision,receiverFirmware:'1.04',firmware:null})
 assert.doesNotMatch(await page.locator('.forms .group').first().innerText(),/1\.04/)
 assert.match(await page.locator('.forms .group').nth(1).innerText(),/1\.04/)
 assert.doesNotMatch(await page.locator('main').innerText(),/已是最新|可用更新|模拟|示例/)
 assert.equal(await page.locator('a').getAttribute('href'),'https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/')
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
 await page.close()
})

test('partial performance metadata remains distinct from profile and does not combine asymmetric axes',async()=>{
 const input={...snapshot, profile:4, activeStage:1, rate:null, angle:null, snap:null,
   dpi:[400,null,null,36000], dpiXY:[[400,400],[500,800],null,[36000,36000]],
   dpiColors:['#1200aa',null,'malformed','#aaaaaa'], issues:{'dpi.2':'xy-mismatch','dpi.3':'range',rate:'unknown'}}
 const {page,errors}=await open(browser,'',input)
 await page.locator('.choice').waitFor({timeout:10000})
 assert.match(await page.locator('.forms').innerText(),/配置 4/)
 assert.equal(await page.locator('.values .active .digit').innerText(),'400')
 assert.match(await page.locator('.values .slope').nth(1).innerText(),/500\s*×\s*800/)
 assert.match(await page.locator('.values .slope').nth(2).getAttribute('title'),/范围/)
 assert.equal(await page.locator('.values [data-dpi-color]').count(),2)
 assert.match(await page.locator('.rateTitle').innerText(),/未知/)
 assert.equal(await page.locator('.snap').innerText().then(v=>v.includes('未读取')),true)
 assert.doesNotMatch(await page.locator('.angle').innerText(),/null/)
 await push(page,{v:1,status:'online',id:'other',connection:'wired',battery:55,revision:2})
 assert.equal(await page.locator('.values .active').count(),0)
 assert.equal(await page.locator('.seg .active').count(),0)
 assert.equal(await page.locator('.choice [data-pct]').innerText(),'55%')
 assert.deepEqual(errors,[])
 await page.close()
})
test('850px live footer fits read-only status, refresh, disabled revert and apply without clipping',async()=>{
 const {page,calls}=await open(browser,'',snapshot)
 await page.locator('.choice').waitFor({timeout:10000})
 await page.setViewportSize({width:850,height:553})
 await settle(page)
 const footer=page.locator('footer')
 const buttons=footer.getByRole('button')
 assert.equal(await buttons.count(),3)
 assert.equal(await footer.getByRole('button',{name:'刷新'}).count(),1)
 for(const name of ['还原','应用'])assert.ok(await footer.getByRole('button',{name}).isDisabled())
 assert.ok(await footer.evaluate(el=>el.scrollWidth<=el.clientWidth))
 await footer.getByRole('button',{name:'刷新'}).click()
 await settle(page)
 assert.deepEqual(calls,[{v:1,op:'snapshot'},{v:1,op:'refresh'}])
 await page.close()
})

test('a duplicate push during refresh cannot hide a newer reply, a newer push still wins',async()=>{
 const {page,errors}=await open(browser,'',snapshot)
 await page.locator('.choice').waitFor({timeout:10000})
 for(const [pushed,reply,expected] of [[1,2,2],[4,3,4]]){
  await page.evaluate(()=>{
    window.webkit.messageHandlers.keris.postMessage=()=>new Promise(resolve=>{window.finish=resolve})
  })
  await page.getByRole('button',{name:'刷新'}).click()
  await push(page,{...snapshot,revision:pushed,battery:pushed})
  await page.evaluate(value=>window.finish(value),{...snapshot,revision:reply,battery:reply})
  await settle(page)
  assert.equal(await page.locator('.choice [data-pct]').innerText(),expected+'%')
 }
 assert.deepEqual(errors,[])
 await page.close()
})

test('replay stays marked and an uncertain refusal is not reported as confirmed sleep',async()=>{
 const {page}=await open(browser,'',{...snapshot,replay:true})
 await page.locator('.choice').waitFor({timeout:10000})
 assert.match(await page.locator('aside').innerText(),/回放/)
 await push(page,{v:1,status:'error',reason:'rejected',replay:true,revision:2})
 assert.match(await page.locator('main').innerText(),/可能休眠/)
 assert.match(await page.locator('aside').innerText(),/回放/)
 await push(page,{v:1,status:'error',reason:'timeout',revision:3})
 assert.match(await page.locator('main').innerText(),/读取超时/)
 assert.doesNotMatch(await page.locator('aside').innerText(),/回放/)
 await page.close()
})
