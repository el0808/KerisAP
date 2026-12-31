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
