import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'

const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const permissions=['activeStage','dpi','rate','angle','snap']
const device={
 ...base,dpiXY:base.dpi.map(n=>[n,n]),
 dpiColors:['#aa0011','#00aa88','#003399','#cc00ff'],
 capabilities:{rates:[125,250,500,1000],power:true,editable:permissions,writable:permissions}
}
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})

async function begin(t,showLogo=false){
 const {page,calls,errors}=await open(browser,'',request=>request.op==='draft'?{v:1,status:'draft'}:device)
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 if(showLogo){
  // The low front preset hides the rear emblem. Raise the real camera first.
  const {x,y,width,height}=await page.locator('.threeMouse').boundingBox()
  await page.mouse.move(x+width*.5,y+height*.34)
  await page.mouse.down()
  await page.mouse.move(x+width*.5,y+height*.58,{steps:6})
  await page.mouse.up()
  await page.waitForTimeout(2600)
 }
 const pencil=page.getByRole('button',{name:'编辑第 1 档 DPI'})
 await pencil.click({timeout:10000})
 const field=page.getByRole('spinbutton')
 const push=async(delta)=>{
  await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),{...device,revision:2,...delta})
  await settle(page)
 }
 return {page,calls,pencil,field,push}
}

test('a pushed angle is visible while typing and Escape leaves the new baseline in place',async t=>{
 const {page,calls,pencil,field,push}=await begin(t)
 const angle=page.getByLabel('当前角度')
 await field.fill('1250')
 await field.evaluate(input=>input.setSelectionRange(1,3))
 await push({angle:15})
 assert.equal(await angle.textContent(),'+15°')
 assert.equal(await field.inputValue(),'1250')
 assert.deepEqual(await field.evaluate(input=>[input.matches(':focus'),input.selectionStart,input.selectionEnd]),[true,1,3])
 await field.press('Escape')
 assert.equal(await angle.textContent(),'+15°')
 assert.ok(await pencil.evaluate(button=>button.matches(':focus')))
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 await page.getByRole('button',{name:'增大角度'}).click()
 await settle(page)
 assert.equal(await angle.textContent(),'+16°')
 assert.deepEqual(calls.slice(1),[{v:1,op:'draft',revision:2,changes:{angle:16}}])
})

const slot=(page,index)=>page.locator('[data-do=active][data-v="'+index+'"]')
const stageColor=(page,index)=>slot(page,index).locator('[data-dpi-color]').evaluate(marker=>marker.style.backgroundColor)

test('Enter saves only the edited stage while other readings and the hardware selection update',async t=>{
 const {page,calls,pencil,field,push}=await begin(t)
 const range=page.getByRole('slider')
 const next={
  activeStage:4,dpi:[400,850,null,1000],dpiXY:[[400,400],[850,850],[800,1600],[1000,1000]],
  dpiColors:['#aa0011','#112233','#003399','#cc00ff'],issues:{'dpi.3':'xy-mismatch'},
  rate:500,snap:true,angle:20,capabilities:{...device.capabilities,rates:[250,500]}
 }
 await field.fill('450')
 await push(next)
 assert.equal(await slot(page,1).locator('.digit').innerText(),'850')
 assert.equal(await stageColor(page,1),'rgb(17, 34, 51)')
 assert.equal(await slot(page,2).locator('.digit').innerText(),'800 × 1600')
 assert.equal(await page.getByRole('button',{name:'编辑第 3 档 DPI'}).count(),0)
 assert.equal(await page.locator('.scaleLine b').count(),3)
 assert.equal(await slot(page,3).getAttribute('aria-current'),'true')
 assert.equal(await slot(page,3).getAttribute('aria-pressed'),'true')
 assert.equal(await slot(page,3).locator('.digit').innerText(),'1000')
 assert.equal(await range.getAttribute('aria-valuetext'),'450 DPI')
 assert.deepEqual(await page.locator('[data-do=rate] .digit').allTextContents(),['250','500'])
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.ok(await page.getByRole('switch').isChecked())
 assert.ok(await page.getByRole('button',{name:'增大角度'}).isDisabled())
 assert.equal(calls.length,1)
 await field.press('Enter')
 await settle(page)
 assert.ok(await pencil.evaluate(button=>button.matches(':focus')))
 assert.equal(await range.getAttribute('aria-valuetext'),'1000 DPI')
 assert.deepEqual(calls.slice(1),[{v:1,op:'draft',revision:2,changes:{dpi:{1:450}}}])
 await push({...next,revision:3})
 assert.equal(await slot(page,3).locator('.digit').innerText(),'1000')
 await range.press('ArrowRight')
 await settle(page)
 assert.equal(await slot(page,3).locator('.digit').innerText(),'1050')
 assert.deepEqual(calls.slice(2),[{v:1,op:'draft',revision:3,changes:{dpi:{1:450,4:1050}}}])
})

test('a partial input survives missing readings and revoked controls without exposing stale actions',async t=>{
 const {page,calls,pencil,field,push}=await begin(t)
 const slider=page.getByRole('slider')
 await field.fill('45')
 await push({
  capabilities:{...device.capabilities,editable:['dpi']},
  dpiColors:['#aa0011',null,null,'#cc00ff'],rate:null,angle:null
 })
 assert.equal(await field.inputValue(),'45')
 assert.equal(await field.getAttribute('aria-invalid'),'true')
 assert.equal(await slider.count(),0)
 assert.equal(await page.locator('[data-do=edit]').count(),2)
 assert.equal(await slot(page,1).locator('[data-dpi-color]').count(),0)
 assert.equal(await page.getByLabel('当前角度').textContent(),'—°')
 assert.equal(await page.locator('.seg .active').count(),0)
 assert.ok(await page.getByRole('switch').isDisabled())
 assert.equal(await page.locator('[data-do=rate]:enabled').count(),0)
 assert.equal(await page.locator('[data-do=active]:enabled').count(),0)
 await field.press('Enter')
 assert.ok(await field.evaluate(input=>input.matches(':focus')))
 await push({revision:3,activeStage:1,snap:null})
 assert.equal(await field.inputValue(),'45')
 assert.equal(await page.getByRole('switch').count(),0)
 assert.equal(await slider.getAttribute('aria-valuetext'),'400 DPI')
 await field.press('Escape')
 assert.ok(await pencil.evaluate(button=>button.matches(':focus')))
 assert.ok(await slot(page,0).isEnabled())
 assert.equal(await slot(page,0).getAttribute('aria-current'),'true')
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('the focused slider follows the open pen until the active stage becomes unreadable',async t=>{
 const {page,calls,field,push}=await begin(t)
 const range=page.getByRole('slider')
 await range.focus()
 await range.press('ArrowRight')
 await push({angle:5,activeStage:3})
 assert.ok(await range.evaluate(slider=>slider.matches(':focus')))
 await page.keyboard.press('ArrowRight')
 assert.equal(await field.inputValue(),'500')
 await push({revision:3,activeStage:4,dpi:[400,800,1600,null],dpiXY:[...device.dpiXY.slice(0,3),null]})
 assert.equal(await range.count(),0)
 assert.ok(await field.evaluate(input=>input.matches(':focus')))
 await page.keyboard.press('Enter')
 await settle(page)
 assert.equal(await slot(page,3).locator('.digit').innerText(),'—')
 assert.equal(await page.locator('.scaleLine .current').count(),0)
 assert.equal(await page.getByRole('button',{name:'编辑第 4 档 DPI'}).count(),0)
 assert.deepEqual(calls.slice(1),[{v:1,op:'draft',revision:3,changes:{dpi:{1:500}}}])
})

test('editing keeps the device list and tabs aligned with the current power capability',async t=>{
 const {page,calls,field,push}=await begin(t)
 const tab=page.getByRole('button',{name:'电源管理'})
 const percentage=page.locator('.choice [data-pct]')
 await field.fill('1350')
 await push({capabilities:{...device.capabilities,power:false}})
 assert.equal(await percentage.count(),0)
 assert.equal(await tab.count(),0)
 assert.doesNotMatch(await page.locator('aside .sourceLabel').innerText(),/充电中/)
 await push({revision:3,battery:19})
 assert.equal(await percentage.textContent(),'19%')
 assert.equal(await tab.count(),1)
 assert.match(await page.locator('aside .sourceLabel').innerText(),/充电中/)
 assert.equal(await field.inputValue(),'1350')
 assert.ok(await field.evaluate(input=>input.matches(':focus')))
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('a new Logo reading updates the model without replacing the editor',async t=>{
 const {page,calls,field,push}=await begin(t,true)
 const model=page.locator('.stage')
 const before=await model.screenshot()
 await push({angle:10})
 assert.ok(before.equals(await model.screenshot()))
 await push({revision:3,angle:10,light:{mode:'off',brightness:0}})
 assert.ok(!before.equals(await model.screenshot()))
 assert.ok(await field.evaluate(input=>input.matches(':focus')))
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('a keyboard user can cancel from the focused Apply button after a refresh',async t=>{
 const {page,calls,pencil,field,push}=await begin(t)
 const apply=page.getByRole('button',{name:'应用'})
 await field.fill('450')
 await page.getByRole('slider').focus()
 await apply.focus()
 await push({rate:250,angle:-3,activeStage:3})
 assert.ok(await apply.evaluate(button=>button.matches(':focus')))
 assert.equal(await field.inputValue(),'450')
 await page.keyboard.press('Escape')
 assert.ok(await pencil.evaluate(button=>button.matches(':focus')))
 assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'),'1600 DPI')
 assert.equal(await page.locator('.seg .active .digit').innerText(),'250')
 assert.equal(await page.getByLabel('当前角度').textContent(),'-3°')
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('losing the active stage retires all DPI editors without staging the typed value',async t=>{
 const {page,calls,field,push}=await begin(t)
 await field.fill('450')
 await push({activeStage:null,angle:8})
 assert.equal(await field.count(),0)
 assert.equal(await page.getByRole('slider').count(),0)
 assert.equal(await page.locator('[data-do=edit]').count(),0)
 assert.equal(await slot(page,0).locator('.digit').innerText(),'400')
 assert.equal(await page.getByLabel('当前角度').textContent(),'+8°')
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('a physical stage change updates the card, tick and slider without dropping keyboard focus',async t=>{
 const {page,calls,errors}=await open(browser,'',()=>device)
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 const rate=page.locator('[data-do="rate"][data-v="500"]')
 await rate.focus()
 await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),
  {...device,revision:2,activeStage:3,battery:19})
 await settle(page)
 assert.equal(await page.locator('.values .active .digit').textContent(),'1600')
 assert.equal(await page.locator('.values [aria-current=true]').getAttribute('data-v'),'2')
 assert.equal(await page.locator('.scaleLine b.current').getAttribute('data-stage'),'2')
 assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'),'1600 DPI')
 assert.equal(await page.locator('aside [data-pct]').innerText(),'19%')
 assert.ok(await rate.evaluate(button=>document.activeElement===button))
 assert.ok(await page.locator('[data-do=apply]').isDisabled())
 assert.deepEqual(calls.map(r=>r.op),['snapshot'])
})
