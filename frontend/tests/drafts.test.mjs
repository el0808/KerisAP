import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const editable={
 ...base,dpiXY:base.dpi.map(x=>[x,x]),
 dpiColors:['#aa0011','#00aa88','#003399','#cc00ff'],
 capabilities:{rates:[125,250,500,1000],power:true,editable:['activeStage','dpi']}
}
const respond=(snapshot)=>request=>request.op==='draft'?{v:1,status:'draft'}:snapshot
const noWrite=calls=>{
 assert.deepEqual(calls[0],{v:1,op:'snapshot'})
 assert.ok(calls.slice(1).every(request=>request.op==='draft'))
}
const push=async(page,detail)=>{
 await page.evaluate(delta=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:delta})),detail)
 await settle(page)
}
const slot=(page,i)=>page.locator('[data-do=active][data-v="'+i+'"]')
const pen=(page,i)=>page.getByRole('button',{name:'编辑第 '+(i+1)+' 档 DPI'})
const tab=(page,i)=>page.locator('[data-do=tab][data-v="'+i+'"]').click()
const selected=page=>page.locator('.values .active [data-do=active]').getAttribute('data-v')
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})

test('DPI validates exact typed values, supports escape and non-active editing without writes',async()=>{
 const {page,calls,errors}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 assert.equal(await page.locator('[data-do=edit]').count(),4)
 assert.equal(await selected(page),'1')
 await pen(page,0).click()
 const field=page.getByRole('spinbutton')
 for(const raw of ['','50','36050','125','401','400x']){
   await field.fill(raw)
   await field.press('Enter')
   assert.equal(await field.getAttribute('aria-invalid'),'true',raw)
   assert.match(await page.locator('footer').innerText(),/50/)
   assert.ok(await page.locator('[data-do=apply]').isDisabled())
 }
 await field.fill('100')
 assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'),'100 DPI')
 await field.press('Enter')
 assert.equal(await slot(page,0).locator('.digit').innerText(),'100')
 assert.equal(await selected(page),'1')
 await pen(page,0).click()
 await field.fill('36000')
 await field.press('Escape')
 assert.equal(await slot(page,0).locator('.digit').innerText(),'100')
 await pen(page,0).click()
 await field.fill('36000')
 await field.press('Enter')
 assert.equal(await slot(page,0).locator('.digit').innerText(),'36000')
 await tab(page,3)
 await tab(page,0)
 assert.equal(await slot(page,0).locator('.digit').innerText(),'36000')
 await page.getByRole('button',{name:'还原'}).click()
 assert.equal(await slot(page,0).locator('.digit').innerText(),'400')
 assert.equal(await selected(page),'1')
 noWrite(calls)
 assert.deepEqual(errors,[])
 await page.close()
})

test('real active-stage events sync clean UI without clobbering a typed or confirmed draft',async()=>{
 const {page,calls,errors}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 const next={...editable,activeStage:4,revision:2}
 await push(page,next)
 assert.equal(await selected(page),'3')
 assert.ok(await slot(page,1).isEnabled())
 await slot(page,1).click()
 assert.equal(await selected(page),'1')
 assert.equal(await slot(page,3).getAttribute('aria-current'),'true')
 assert.equal(await page.getByRole('spinbutton').count(),0)
 await page.getByRole('button',{name:'还原'}).click()
 assert.equal(await selected(page),'3')
 await pen(page,1).click()
 const field=page.getByRole('spinbutton')
 await field.fill('1250')
 await push(page,{...next,revision:3,battery:20})
 assert.equal(await field.inputValue(),'1250')
 await field.press('Enter')
 await push(page,{...next,revision:4,activeStage:1})
 assert.equal(await slot(page,1).locator('.digit').innerText(),'1250')
 assert.equal(await slot(page,0).getAttribute('aria-current'),'true')
 await page.getByRole('button',{name:'还原'}).click()
 assert.equal(await slot(page,1).locator('.digit').innerText(),'800')
 assert.equal(await selected(page),'0')
 noWrite(calls)
 assert.deepEqual(errors,[])
 await page.close()
})

test('a focused slider belongs to the open editor, Escape and revert restore the last confirmed values',async()=>{
 const {page,calls,errors}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 await pen(page,0).click()
 const field=page.getByRole('spinbutton'),range=page.getByRole('slider')
 await range.focus()
 await range.press('ArrowRight')
 assert.equal(await field.inputValue(),'450')
 assert.equal(await selected(page),'1')
 await range.press('Escape')
 assert.equal(await slot(page,0).locator('.digit').innerText(),'400')
 assert.equal(await range.getAttribute('aria-valuetext'),'800 DPI')
 await range.press('ArrowRight')
 assert.equal(await slot(page,1).locator('.digit').innerText(),'850')
 await page.getByRole('button',{name:'还原'}).click()
 assert.equal(await slot(page,1).locator('.digit').innerText(),'800')
 noWrite(calls)
 assert.deepEqual(errors,[])
 await page.close()
})

test('empty colors and unequal axes disable dependent edits. Unplug during input leaves no active editor',async()=>{
 const fixture={...editable,dpiColors:[null,...editable.dpiColors.slice(1)],dpiXY:[[400,400],[800,800],[800,1600],[3200,3200]]}
 const {page,calls,errors}=await open(browser,'',respond(fixture))
 await page.locator('.choice').waitFor({timeout:10000})
 assert.equal(await pen(page,0).count(),0)
 assert.equal(await pen(page,2).count(),0)
 await pen(page,3).click()
 await page.getByRole('spinbutton').fill('700')
 await push(page,{v:1,status:'offline',revision:2})
 assert.equal(await page.getByRole('spinbutton').count(),0)
 assert.equal(await page.locator('.choice').count(),0)
 await push(page,{...editable,id:'next-ap',revision:3})
 assert.equal(await slot(page,3).locator('.digit').innerText(),'3200')
 noWrite(calls)
 assert.deepEqual(errors,[])
 await page.close()
})

const writable={...editable,capabilities:{...editable.capabilities,editable:['activeStage','dpi','rate'],writable:['activeStage','dpi','rate']}}
const apply=page=>page.getByRole('button',{name:'应用'})
const undo=page=>page.getByRole('button',{name:'还原'})
const rate=(page,hz)=>page.locator('[data-do=rate][data-v="'+hz+'"]')

test('host draft restores after reopening, conflicts block submission; rollback sends only an empty draft',async()=>{
 const fixture={...writable,draft:{dpi:{'2':850},rate:500}}
 const {page,calls,errors}=await open(browser,'',respond(fixture))
 await page.locator('.choice').waitFor({timeout:10000})
 assert.equal(await slot(page,1).locator('.digit').innerText(),'850')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 await push(page,{...writable,revision:2,activeStage:4})
 assert.equal(await selected(page),'3')
 assert.equal(await slot(page,1).locator('.digit').innerText(),'850')
 await push(page,{...writable,revision:3,rate:250,draftConflict:'changedValue'})
 assert.ok(await apply(page).isDisabled())
 assert.match(await page.locator('footer').innerText(),/变化|冲突/)
 await undo(page).click()
 await settle(page)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.equal(await slot(page,1).locator('.digit').innerText(),'800')
 assert.deepEqual(calls.slice(1),[{v:1,op:'draft',revision:3,changes:{}}])
 assert.deepEqual(errors,[])
 await page.close()
})

test('explicit rate apply follows draft acknowledgement, ignores repeat and requires a confirmed readback',async()=>{
 let acknowledge
 const result={v:1,status:'saved',snapshot:{...writable,rate:500,revision:2}}
 const {page,calls,errors}=await open(browser,'',request=>{
  if(request.op==='draft')return new Promise(resolve=>acknowledge=resolve)
  return request.op==='apply'?result:writable
 })
 await page.locator('.choice').waitFor({timeout:10000})
 assert.ok(await rate(page,500).isEnabled())
 assert.ok(await apply(page).isDisabled())
 await rate(page,500).click()
 await settle(page)
 assert.deepEqual(calls[1],{v:1,op:'draft',revision:1,changes:{rate:500}})
 await apply(page).evaluate(button=>{button.click();button.click()})
 await settle(page)
 assert.equal(calls.length,2)
 acknowledge({v:1,status:'draft'})
 await settle(page)
 assert.deepEqual(calls.slice(2),[{v:1,op:'apply',revision:1,changes:{rate:500}}])
 assert.ok(await apply(page).isDisabled())
 assert.ok(await undo(page).isDisabled())
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 assert.deepEqual(errors,[])
 await page.close()
})

test('unverified settings allow a local draft only and expose the limitation',async()=>{
 const {page,calls,errors}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 await slot(page,2).click()
 await settle(page)
 assert.deepEqual(calls[1],{v:1,op:'draft',revision:1,changes:{activeStage:3}})
 assert.ok(await apply(page).isDisabled())
 assert.match(await page.locator('footer').innerText(),/预览|未验证/)
 assert.deepEqual(errors,[])
 await page.close()
})

test('one-based slot edits and switching submit independent deltas, never rewriting colors or other stages',async()=>{
 const samples=[
  {changeSlot:true,switchSlot:false},
  {changeSlot:false,switchSlot:true},
  {changeSlot:true,switchSlot:true}
 ]
 for(const {changeSlot,switchSlot} of samples){
  const revision=2
  const expected={}
  if(changeSlot)expected.dpi={1:450}
  if(switchSlot)expected.activeStage=3
  const after={...writable,revision,activeStage:switchSlot?3:2,dpi:changeSlot?[450,...writable.dpi.slice(1)]:writable.dpi,dpiXY:changeSlot?[[450,450],...writable.dpiXY.slice(1)]:writable.dpiXY}
  const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'
    ?{v:1,status:'saved',snapshot:after}:respond(writable)(request))
  await page.locator('.choice').waitFor({timeout:10000})
  if(changeSlot){
   await pen(page,0).click()
   await page.getByRole('spinbutton').fill('450')
   await page.getByRole('spinbutton').press('Enter')
  }
  if(switchSlot)await slot(page,2).click()
  await apply(page).click()
  await settle(page)
  assert.deepEqual(calls.filter(c=>c.op==='apply'),[{v:1,op:'apply',revision:1,changes:expected}])
  assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
  assert.equal(await selected(page),switchSlot?'2':'1')
  assert.equal(await slot(page,0).locator('.digit').innerText(),changeSlot?'450':'400')
  assert.deepEqual(errors,[])
  await page.close()
 }
})
test('partial failure preserves the pending field, distinguishes temporary settings, never retries',async()=>{
 const after={...writable,revision:2,rate:500,draft:{dpi:{1:450}}}
 const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'?
  {v:1,status:'partial',applied:['rate'],pending:['dpi.1'],snapshot:after}:respond(writable)(request))
 await page.locator('.choice').waitFor({timeout:10000})
 await rate(page,500).click()
 await pen(page,0).click()
 await page.getByRole('spinbutton').fill('450')
 await page.getByRole('spinbutton').press('Enter')
 await apply(page).click()
 await settle(page)
 assert.match(await page.locator('footer').innerText(),/临时生效/)
 assert.equal(await slot(page,0).locator('.digit').innerText(),'450')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.ok(await apply(page).isDisabled())
 await undo(page).click()
 assert.match(await resultText(page),/临时生效.*刷新/)
 assert.doesNotMatch(await resultText(page),/待处理|已还原/)
 assert.ok(await rate(page,250).isDisabled())
 assert.equal(await slot(page,0).locator('.digit').innerText(),'400')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 assert.deepEqual(errors,[])
 await page.close()
})

test('stale acknowledgement after a refresh cannot apply to a new revision or device',async()=>{
 let acknowledge
 const {page,calls,errors}=await open(browser,'',request=>{
  if(request.op==='draft')return new Promise(resolve=>acknowledge=resolve)
  return writable
 })
 await page.locator('.choice').waitFor({timeout:10000})
 await rate(page,500).click()
 await settle(page)
 await apply(page).click()
 await push(page,{...writable,revision:2,profile:3})
 acknowledge({v:1,status:'draft'})
 await settle(page)
 assert.equal(calls.filter(c=>c.op==='apply').length,0)
 assert.ok(await apply(page).isDisabled())
 assert.match(await page.locator('footer').innerText(),/变化|冲突/)
 assert.deepEqual(errors,[])
 await page.close()
})

test('a saved reply with a contradictory readback is treated as unconfirmed',async()=>{
 const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'
  ?{v:1,status:'saved',snapshot:{...writable,revision:2,rate:250}}:respond(writable)(request))
 await page.locator('.choice').waitFor({timeout:10000})
 await rate(page,500).click()
 await apply(page).click()
 await settle(page)
 assert.match(await page.locator('footer').innerText(),/未确认/)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 assert.ok(await apply(page).isDisabled())
 assert.deepEqual(errors,[])
 await page.close()
})

test('reconnect warning prioritizes actual values and distinguishes a replaced instance',async()=>{
 const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'
  ?{v:1,status:'saved',snapshot:{...writable,revision:2,rate:500}}:respond(writable)(request))
 await page.locator('.choice').waitFor({timeout:10000})
 await rate(page,500).click()
 await apply(page).click()
 await settle(page)
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 await push(page,{v:1,status:'offline',revision:3})
 await push(page,{...writable,revision:4,rate:250,persistenceWarning:true})
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.match(await page.locator('footer').innerText(),/与上次保存不同/)
 assert.doesNotMatch(await page.locator('footer').innerText(),/已保存/)
 assert.ok(await apply(page).isDisabled())
 await push(page,{...writable,id:'new-ap',revision:5,persistenceWarning:'unverified'})
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 assert.match(await page.locator('footer').innerText(),/无法确认上次保存/)
 assert.doesNotMatch(await page.locator('footer').innerText(),/与上次保存不同/)
 assert.deepEqual(calls.map(x=>x.op),['snapshot','draft','apply'])
 assert.deepEqual(errors,[])
 await page.close()
})

test('uncertain execution takes precedence over a reported success, failure or duplicate pending field',async()=>{
 for(const status of ['failed','saved','partial']){
  const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'
   ?{v:1,status,uncertain:['rate'],pending:['rate'],snapshot:{...writable,revision:2,rate:250}}:respond(writable)(request))
  await page.locator('.choice').waitFor({timeout:10000})
  await rate(page,500).click()
  await apply(page).click()
  await settle(page)
  const statusText=await page.locator('footer').innerText()
  assert.match(statusText,/已发送/)
  assert.match(statusText,/复核/)
  assert.doesNotMatch(statusText,/已保存|应用失败/)
  assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
  assert.ok(await apply(page).isDisabled())
  await push(page,{...writable,revision:3,rate:500})
  assert.ok(await apply(page).isDisabled())
  assert.equal(calls.filter(x=>x.op==='apply').length,1)
  assert.deepEqual(errors,[])
  await page.close()
 }
})

test('blocked application exposes an actual hardware validation reason',async()=>{
 const {page}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 await slot(page,0).click()
 assert.ok(await apply(page).isDisabled())
 assert.match(await apply(page).getAttribute('title')||'',/此项尚未通过实机验证/)
 assert.match(await apply(page).getAttribute('aria-description')||'',/此项尚未通过实机验证/)
 await page.close()
})

test('a sent field without readback cannot silently remain as a pending retry',async()=>{
 const {page,calls,errors}=await open(browser,'',request=>request.op==='apply'
  ?{v:1,status:'failed',uncertain:['rate']}:respond(writable)(request))
 await page.locator('.choice').waitFor({timeout:10000})
 await rate(page,500).click()
 await apply(page).click()
 await settle(page)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 assert.match(await page.locator('footer').innerText(),/已发送/)
 assert.ok(await apply(page).isDisabled())
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 assert.deepEqual(errors,[])
 await page.close()
})

for(const key of ['Enter','Escape'])test(key+' during a hardware stage change keeps the pen and slider targets separate',async()=>{
 const {page,calls,errors}=await open(browser,'',respond(editable))
 await page.locator('.choice').waitFor({timeout:10000})
 await pen(page,0).click()
 const field=page.getByRole('spinbutton'),range=page.getByRole('slider')
 await field.fill('450')
 const next={...editable,activeStage:4,revision:2}
 await push(page,next)
 assert.equal(await field.inputValue(),'450')
 assert.ok(await field.evaluate(el=>el===document.activeElement))
 assert.equal(await range.getAttribute('aria-valuetext'),'450 DPI')
 assert.equal(calls.length,1)
 await field.press(key)
 assert.equal(await selected(page),'3')
 assert.equal(await slot(page,3).getAttribute('aria-current'),'true')
 assert.equal(await slot(page,3).getAttribute('aria-pressed'),'true')
 assert.equal(await slot(page,1).getAttribute('aria-current'),null)
 assert.ok(await pen(page,0).evaluate(el=>el===document.activeElement))
 assert.equal(await range.getAttribute('aria-valuetext'),'3200 DPI')
 await push(page,{...next,revision:3})
 assert.equal(await selected(page),'3')
 await range.press('ArrowRight')
 await settle(page)
 const dpi=key==='Enter'?{1:450,4:3250}:{4:3250}
 assert.deepEqual(calls.at(-1),{v:1,op:'draft',revision:3,changes:{dpi}})
 await pen(page,0).click()
 await pen(page,1).click()
 assert.equal(await field.inputValue(),'800')
 assert.equal(await selected(page),'3')
 assert.ok(calls.slice(1).every(call=>!('activeStage' in call.changes)))
 noWrite(calls)
 assert.deepEqual(errors,[])
 await page.close()
})

test('a lost current stage is not coerced to stage one in a pending selection',async()=>{
 const {page,calls}=await open(browser,'',respond(writable))
 await slot(page,2).click()
 await push(page,{...writable,activeStage:null,revision:2})
 assert.match(await page.locator('.forms .hint').innerText(),/未读取/)
 assert.doesNotMatch(await page.locator('.forms .hint').innerText(),/当前 1 档/)
 assert.ok(await apply(page).isDisabled())
 noWrite(calls)
 await page.close()
})

for(const field of ['rate','activeStage'])test('successful save is silent and newer real readings override '+field,async()=>{
 const after={...writable,revision:2,[field]:field==='rate'?500:3}
 const {page,calls}=await open(browser,'',request=>request.op==='apply'
  ?{v:1,status:'saved',snapshot:after}:respond(writable)(request))
 await (field==='rate'?rate(page,500):slot(page,2)).click()
 await apply(page).click()
 await settle(page)
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 await push(page,{...after,battery:81,revision:3})
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 await push(page,{...writable,revision:4})
 assert.doesNotMatch(await page.locator('footer').innerText(),/已保存/)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 assert.equal(await selected(page),'1')
 assert.equal(calls.filter(x=>x.op==='apply').length,1)
 await page.close()
})

const refresh=page=>page.keyboard.press('Meta+r')
const resultText=page=>page.locator('footer .status').innerText()

test('unplug during apply shows the risk before the late reply, on reconnect and until explicit refresh',async()=>{
 let reply
 const {page,calls,errors}=await open(browser,'',request=>{
  if(request.op==='apply')return new Promise(resolve=>reply=resolve)
  if(request.op==='refresh')return {...writable,revision:5,rate:250}
  return respond(writable)(request)
 })
 await rate(page,500).click()
 await apply(page).click()
 await settle(page)
 assert.equal(calls.at(-1).op,'apply')
 await push(page,{v:1,status:'offline',revision:2})
 assert.match(await page.locator('main').innerText(),/可能已发送.*未确认/)
 reply({v:1,status:'unconfirmed',uncertain:['rate'],snapshot:{...writable,revision:1,rate:500}})
 await settle(page)
 assert.match(await page.locator('main').innerText(),/未连接.*|未确认/)
 assert.equal(await page.locator('.choice').count(),0)
 await push(page,{...writable,revision:3,draftConflict:'uncertain',uncertain:['rate']})
 assert.match(await resultText(page),/回报率.*已发送.*未确认.*核对/)
 assert.ok(await apply(page).isDisabled())
 await push(page,{...writable,revision:4})
 assert.match(await resultText(page),/未确认/)
 await refresh(page)
 await settle(page)
 assert.doesNotMatch(await resultText(page),/未确认/)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.ok(await apply(page).isDisabled())
 assert.deepEqual(calls.map(c=>c.op),['snapshot','draft','apply','refresh'])
 assert.deepEqual(errors,[])
 await page.close()
})

test('reopened window keeps an uncertain host warning on offline and online snapshots',async()=>{
 const risk={v:1,status:'offline',revision:1,draftConflict:'uncertain',uncertain:['dpi.2','rate']}
 const {page,calls}=await open(browser,'',risk)
 await page.getByRole('alert').waitFor()
 assert.match(await page.locator('main').innerText(),/DPI 2.*回报率.*未确认/)
 await push(page,{...writable,revision:2,draftConflict:'uncertain'})
 assert.match(await resultText(page),/已发送，结果未确认，请刷新核对/)
 assert.ok(await apply(page).isDisabled())
 assert.equal(calls.length,1)
 await page.close()
})

test('partial receipt lists each outcome and only explicitly refreshed host drafts can continue',async()=>{
 const after={...writable,revision:2,rate:500,draft:{dpi:{1:450,2:850}},draftConflict:'uncertain',uncertain:['activeStage']}
 const fresh={...writable,revision:4,rate:250,activeStage:4,draft:{dpi:{1:450}},
  dpi:[400,900,1600,3200],dpiXY:[[400,400],[900,900],[1600,1600],[3200,3200]]}
 let first=true
 const {page,calls,errors}=await open(browser,'',request=>{
  if(request.op==='apply'){
   if(first){
    first=false
    return {v:1,status:'partial',applied:['rate'],uncertain:['activeStage'],pending:['dpi.1','dpi.2'],snapshot:after}
   }
   return {v:1,status:'saved',snapshot:{...fresh,revision:5,draft:{},dpi:[450,...fresh.dpi.slice(1)],dpiXY:[[450,450],...fresh.dpiXY.slice(1)]}}
  }
  if(request.op==='refresh')return fresh
  return respond(writable)(request)
 })
 await rate(page,500).click()
 await slot(page,2).click()
 for(const [index,dpi] of [[0,450],[1,850]]){
  await pen(page,index).click()
  await page.getByRole('spinbutton').fill(String(dpi))
  await page.getByRole('spinbutton').press('Enter')
 }
 await apply(page).click()
 await settle(page)
 const receipt=await resultText(page)
 assert.match(receipt,/回报率.*临时生效/)
 assert.match(receipt,/档位.*未确认/)
 assert.match(receipt,/DPI 1.*DPI 2.*待处理/)
 assert.match(receipt,/刷新/)
 await page.setViewportSize({width:850,height:553})
 await settle(page)
 const footer=await page.locator('footer').boundingBox()
 const message=await page.locator('footer .status').boundingBox()
 assert.ok(message.y>=footer.y&&message.y+message.height<=footer.y+footer.height,'the outcome must fit the footer')
 assert.ok(await apply(page).isDisabled())
 await push(page,{...after,revision:3,battery:34})
 assert.equal(await resultText(page),receipt)
 assert.ok(await apply(page).isDisabled())
 await refresh(page)
 await settle(page)
 assert.equal(await selected(page),'3')
 assert.equal(await slot(page,1).locator('.digit').innerText(),'900')
 assert.equal(await slot(page,0).locator('.digit').innerText(),'450')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.ok(await apply(page).isEnabled())
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 await apply(page).click()
 await settle(page)
 assert.deepEqual(calls.filter(c=>c.op==='apply').at(-1),{v:1,op:'apply',revision:4,changes:{dpi:{1:450}}})
 assert.equal(await resultText(page),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 assert.deepEqual(errors,[])
 await page.close()
})

test('temporary changes survive a closed window and require an explicit field review',async t=>{
 const original={...writable,rate:500,temporary:['rate'],draft:{dpi:{1:450}}}
 const {page,calls,errors}=await open(browser,'',r=>r.op==='refresh'?{...original,revision:2,temporary:[]}:original)
 t.after(()=>page.close())
 await page.locator('.choice').waitFor()
 assert.match(await resultText(page),/回报率.*临时.*DPI 1.*待处理/)
 assert.equal(await apply(page).isDisabled(),true)
 await refresh(page)
 await settle(page)
 assert.equal(await apply(page).isEnabled(),true)
 assert.equal(await slot(page,0).locator('.digit').innerText(),'450')
 assert.deepEqual(calls.map(c=>c.op),['snapshot','refresh'])
 assert.deepEqual(errors,[])
})

test('a draft conflict without evidence of transmission never claims it was sent',async t=>{
 const {page}=await open(browser,'',{...writable,draftConflict:'uncertain'})
 t.after(()=>page.close())
 await page.locator('.choice').waitFor()
 assert.doesNotMatch(await resultText(page),/已发送/)
 assert.equal(await apply(page).isDisabled(),true)
})

test('a reverted rate after an unconfirmed save displays the actual value until reviewed',async t=>{
 const stale={...writable,rate:1000,saveUnconfirmed:true}
 const {page,calls}=await open(browser,'',r=>r.op==='refresh'?{...writable,rate:1000,revision:2,draft:{rate:500}}:stale)
 t.after(()=>page.close())
 await page.locator('.choice').waitFor()
 assert.match(await resultText(page),/保存未确认/)
 assert.doesNotMatch(await resultText(page),/已发送/)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 assert.equal(await apply(page).isDisabled(),true)
 await refresh(page)
 await settle(page)
 assert.equal(await apply(page).isEnabled(),true)
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.deepEqual(calls.map(c=>c.op),['snapshot','refresh'])
})

test('a missing current stage blocks all submissions while keeping local rate preview available',async t=>{
 const {page,calls,errors}=await open(browser,'',respond({...writable,activeStage:null}))
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 await rate(page,500).click()
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.ok(await apply(page).isDisabled())
 assert.match(await apply(page).getAttribute('title'),/档位/)
 noWrite(calls)
})

test('a receipt for another mouse or profile is never shown as a result on this one',async t=>{
 const first={...writable,temporary:['rate'],rate:500}
 const {page,calls,errors}=await open(browser,'',r=>r.op==='refresh'?{...writable,revision:5}:respond(first)(r))
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 assert.match(await resultText(page),/回报率.*临时生效/)
 await push(page,{...writable,id:'second',draftConflict:'previousTarget',revision:2})
 assert.equal(await page.locator('.seg .active .digit').innerText(),'1000')
 assert.doesNotMatch(await resultText(page),/临时生效/)
 assert.match(await resultText(page),/上次.*配置.*刷新/)
 await undo(page).click()
 assert.match(await resultText(page),/上次.*配置.*刷新/)
 assert.ok(await rate(page,250).isDisabled())
 await push(page,{...first,revision:4})
 assert.match(await resultText(page),/回报率.*临时生效/)
 await refresh(page)
 await settle(page)
 assert.ok(await rate(page,250).isEnabled())
 assert.equal(calls.filter(cmd=>cmd.op==='apply').length,0)
})

test('conflict elsewhere keeps the pencil focused and follows all current unedited readings',async t=>{
 const {page,calls,errors}=await open(browser,'',respond(writable))
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 await rate(page,500).click()
 await pen(page,0).click()
 const field=page.getByRole('spinbutton')
 await field.fill('450')
 await field.evaluate(node=>node.setSelectionRange(1,2))
 await push(page,{...writable,rate:250,angle:8,activeStage:3,revision:2,draftConflict:'changedValue'})
 assert.equal(await page.getByLabel('当前角度').textContent(),'+8°')
 assert.equal(await selected(page),'2')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.equal(await field.inputValue(),'450')
 assert.deepEqual(await field.evaluate(n=>[n.matches(':focus'),n.selectionStart,n.selectionEnd]),[true,1,2])
 assert.ok(await apply(page).isDisabled())
 await field.press('Escape')
 assert.ok(await apply(page).isDisabled())
 assert.match(await resultText(page),/变化/)
 await undo(page).click()
 assert.equal(await selected(page),'2')
 assert.equal(await page.getByLabel('当前角度').textContent(),'+8°')
 noWrite(calls)
})
