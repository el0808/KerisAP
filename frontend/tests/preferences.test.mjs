import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'

const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const online={...base,capabilities:{power:true,rates:[125,250,500,1000],editable:['rate'],writable:['rate']}}
const initial={v:1,status:'preferences',login:false,notifications:false}
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})
const releasePreferences={...initial,appVersion:'0.3.2',appBuild:'8'}
const show=async page=>{
 const button=page.getByRole('button',{name:'偏好设置'})
 assert.equal(await button.count(),1)
 await button.click()
 await settle(page)
}
const control=(page,kind)=>page.getByRole('switch',{name:kind==='login'?/登录时启动/:/低电量通知/})
const back=page=>page.getByRole('button',{name:'返回设备'}).click()
const chooseRate=page=>page.locator('[data-do=rate][data-v="500"]').click()

test('preferences are requested on entry only, honor native values and preserve the device draft',async t=>{
 let saved={...initial}
 const {page,calls,errors}=await open(browser,'',request=>{
  if(request.op==='snapshot')return online
  if(request.op==='draft')return {v:1,status:'draft'}
  if(request.op==='setPreference')saved={...saved,[request.key]:request.enabled}
  return saved
 })
 t.after(()=>page.close())
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 await chooseRate(page)
 await show(page)
 assert.equal(await control(page,'login').isChecked(),false)
 await control(page,'login').click()
 await settle(page)
 assert.equal(await control(page,'login').isChecked(),true)
 assert.equal(await control(page,'notifications').isChecked(),false)
 await control(page,'notifications').click()
 await settle(page)
 await back(page)
 assert.equal(await page.getByRole('button',{name:'应用'}).isEnabled(),true)
 await show(page)
 assert.equal(await control(page,'notifications').isChecked(),true)
 assert.equal(await control(page,'login').isChecked(),true)
 assert.deepEqual(calls.slice(2),[
  {v:1,op:'preferences'},{v:1,op:'setPreference',key:'login',enabled:true},
  {v:1,op:'setPreference',key:'notifications',enabled:true},{v:1,op:'preferences'}
 ])
 assert.deepEqual(errors,[])
})

test('local preferences work without a mouse and denial leaves notifications off',async t=>{
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return {v:1,status:'offline',revision:1}
  if(r.op==='setPreference')return {...initial,reason:'denied'}
  return initial
 })
 t.after(()=>page.close())
 await show(page)
 await control(page,'notifications').click()
 await settle(page)
 assert.equal(await control(page,'notifications').isChecked(),false)
 assert.match(await page.locator('main').innerText(),/系统设置.*通知/)
 assert.equal(await page.locator('[data-do=apply]').count(),0)
 await back(page)
 assert.equal(await page.getByRole('button',{name:'刷新'}).count(),0)
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences','setPreference'])
 assert.deepEqual(errors,[])
})

test('a malformed reply disables the controls without hiding device details',async t=>{
 const {page,calls,errors}=await open(browser,'',r=>r.op==='snapshot'?online:{...initial,login:'true'})
 t.after(()=>page.close())
 await page.setViewportSize({width:850,height:553})
 await show(page)
 assert.equal(await control(page,'login').isDisabled(),true)
 assert.equal(await control(page,'notifications').isDisabled(),true)
 const text=await page.locator('main').innerText()
 assert.match(text,/暂时无法/)
 assert.match(text,/按键防抖/)
 assert.match(text,/12 ms/i)
 assert.equal(calls.length,2)
 assert.deepEqual(errors,[])
})

test('leaving during a notification request does not replace the selected page',async t=>{
 let complete
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return online
  if(r.op==='setPreference')return new Promise(resolve=>{complete=resolve})
  return initial
 })
 t.after(()=>page.close())
 await show(page)
 await control(page,'notifications').click()
 await settle(page)
 assert.equal(await control(page,'login').isDisabled(),true)
 await back(page)
 complete({...initial,notifications:true})
 await settle(page)
 assert.equal(await page.locator('[data-do=tab]').count(),5)
 assert.equal(calls.length,3)
 assert.deepEqual(errors,[])
})

test('a device disconnect on the preferences page keeps local options accessible',async t=>{
 const {page,calls,errors}=await open(browser,'',r=>r.op==='snapshot'?online:{...initial,login:true,reason:'requiresApproval'})
 t.after(()=>page.close())
 await show(page)
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:{v:1,status:'offline',revision:2}})))
 await settle(page)
 assert.equal(await control(page,'login').isChecked(),true)
 assert.match(await page.locator('main').innerText(),/登录项/)
 assert.equal(await page.locator('[data-do=dev]').count(),0)
 assert.equal(calls.length,2)
 assert.deepEqual(errors,[])
})

test('pending login remains visible and reversible after notification success and denial',async t=>{
 const pending={...initial,login:true,loginPending:true}
 let reads=0
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return online
  if(r.op==='preferences')return {...pending,reason:reads++?'denied':'requiresApproval'}
  return r.key==='notifications'?{...pending,notifications:true}:initial
 })
 t.after(()=>page.close())
 await page.setViewportSize({width:850,height:553})
 const status=page.locator('[data-preferences] [role=status]')
 await show(page)
 assert.equal((await status.innerText()).match(/登录项/g)?.length,1)
 await control(page,'notifications').click()
 await settle(page)
 assert.match(await status.innerText(),/登录项/)
 assert.equal(await control(page,'notifications').isChecked(),true)
 await back(page)
 await show(page)
 assert.match(await status.innerText(),/登录项/)
 assert.match(await status.innerText(),/系统设置 → 通知/)
 assert.equal(await control(page,'notifications').isChecked(),false)
 assert.equal(await control(page,'login').isChecked(),true)
 assert.match(await page.locator('[data-preferences] .login').innerText(),/待批准/)
 await control(page,'login').click()
 await settle(page)
 assert.equal(await control(page,'login').isChecked(),false)
 assert.doesNotMatch(await status.innerText(),/登录项/)
 assert.deepEqual(calls.filter(r=>r.op==='setPreference').map(r=>[r.key,r.enabled]),
  [['notifications',true],['login',false]])
 assert.deepEqual(errors,[])
})

test('check for updates is manual, works with no device and never submits a device request',async t=>{
 let finish
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return {v:1,status:'offline',revision:1}
  if(r.op==='checkForUpdates')return new Promise(resolve=>{finish=resolve})
  return releasePreferences
 })
 t.after(()=>page.close())
 await show(page)
 const update=page.getByRole('button',{name:'检查更新',exact:true})
 assert.equal(await update.count(),1)
 assert.match(await page.locator('main').innerText(),/0\.3\.2.*8/)
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences'])
 await update.click()
 await settle(page)
 assert.equal(await page.getByRole('button',{name:/正在检查/}).isDisabled(),true)
 assert.deepEqual(calls.at(-1),{v:1,op:'checkForUpdates'})
 finish({v:1,status:'appUpdate',result:'current'})
 await settle(page)
 assert.ok(await update.isEnabled())
 assert.match(await page.locator('main').innerText(),/已是最新/)
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences','checkForUpdates'])
 assert.deepEqual(errors,[])
})

test('check for updates links to this project only on a valid response and does not touch a draft',async t=>{
 const results=[
  {result:'available',version:'0.3.10',url:'https://example.invalid/foo'},
  {result:'available',version:'x<script>'},
  {result:'limited'},{result:'unavailable'},{result:'missing'}
 ]
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return online
  if(r.op==='draft')return {v:1,status:'draft'}
  if(r.op==='checkForUpdates')return {v:1,status:'appUpdate',...results.shift()}
  return releasePreferences
 })
 t.after(()=>page.close())
 await page.setViewportSize({width:850,height:553})
 await chooseRate(page)
 await show(page)
 const update=page.getByRole('button',{name:'检查更新'})
 const link=page.getByRole('link',{name:'打开下载页'})
 await update.click()
 await settle(page)
 assert.match(await page.locator('main').innerText(),/0\.3\.10/)
 assert.equal(await link.getAttribute('href'),'https://github.com/el0808/KerisAP/releases/latest')
 for(const detail of [/未能检查/,/请求次数/,/未能检查/,/尚无/]){
  await update.click()
  await settle(page)
  const text=await page.locator('main').innerText()
  assert.match(text,detail)
  assert.doesNotMatch(text,/已是最新|0\.3\.10/)
  assert.equal(await link.count(),0)
 }
 await back(page)
 assert.equal(await page.getByRole('button',{name:'应用'}).isEnabled(),true)
 assert.equal(calls.some(r=>r.op==='apply'),false)
 assert.deepEqual(errors,[])
})

test('an update started in the menu reports busy and the settings remain usable',async t=>{
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return online
  if(r.op==='checkForUpdates')return {v:1,status:'appUpdate',result:'busy'}
  return releasePreferences
 })
 t.after(()=>page.close())
 await show(page)
 await page.getByRole('button',{name:'检查更新'}).click()
 await settle(page)
 assert.match(await page.locator('main').innerText(),/正在检查更新/)
 assert.equal(await control(page,'login').isEnabled(),true)
 assert.equal(calls.filter(r=>r.op==='checkForUpdates').length,1)
 assert.deepEqual(errors,[])
})

test('first opening preferences from a lit device keeps both system settings and application updates usable',async t=>{
 const unit={...online,light:{mode:'off',brightness:0,color:'#000000'},
  capabilities:{...online.capabilities,editable:['light','rate'],lightModes:['static','off']}}
 const {page,calls,errors}=await open(browser,'',r=>{
  if(r.op==='snapshot')return unit
  if(r.op==='draft')return {v:1,status:'draft'}
  if(r.op==='checkForUpdates')return {v:1,status:'appUpdate',result:'current'}
  return releasePreferences
 })
 t.after(()=>page.close())
 await page.getByRole('button',{name:'灯光效果'}).click()
 await page.getByRole('button',{name:'点亮预览'}).click()
 await show(page)
 assert.deepEqual(errors,[])
 assert.equal(await control(page,'login').isEnabled(),true)
 await page.getByRole('button',{name:'检查更新'}).click()
 await settle(page)
 assert.match(await page.locator('main').innerText(),/已是最新/)
 await back(page)
 assert.equal(await page.getByRole('button',{name:'结束预览'}).isVisible(),true)
 assert.equal(await page.locator('[data-field=intensity]').inputValue(),'100')
 assert.equal(calls.some(r=>r.op==='apply'),false)
 assert.deepEqual(errors,[])
})
