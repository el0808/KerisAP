import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})
const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const buttons=['primary','secondary','middle','back','forward'].map((action,n)=>({
 position:n+1,slot:[0,1,2,4,3][n],source:[496,497,498,485,484][n],
 code:[496,497,498,484,485][n],action,verified:false
}))
const push=async(page,detail)=>{
 await page.evaluate(delta=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:delta})),detail)
 await settle(page)
}
const info=page=>page.getByRole('button',{name:'偏好设置'}).click()
const tab=(p,i)=>p.locator('[data-do=tab][data-v="'+i+'"]').click()
const body=p=>p.locator('main').innerText()
const launch=async(t,snapshot)=>{
 const view=await open(browser,'',r=>r.op==='preferences'?{v:1,status:'preferences',login:false,notifications:false}:snapshot)
 t.after(()=>view.page.close())
 return view
}

test('position, action and unknown codes remain distinct when side keys swap in replay',async t=>{
 const original={...base,buttons,replay:true}
 const {page,calls,errors}=await launch(t,original)
 await tab(page,1)
 const front=page.locator('[data-maprow="4"]')
 const rear=page.locator('[data-maprow="5"]')
 assert.match(await front.innerText(),/前侧键[\s\S]*后退/)
 assert.match(await rear.innerText(),/后侧键[\s\S]*前进/)
 assert.match(await body(page),/未验证/)
 await front.locator('.mapPick').click()
 assert.equal(await front.locator('.mapPick').getAttribute('aria-pressed'),'true')
 const next=structuredClone(buttons)
 next[3].code=0xabcd;next[3].action=null
 await push(page,{...original,revision:2,buttons:next})
 assert.match(await front.innerText(),/ABCD/i)
 assert.equal(await front.locator('.mapPick').getAttribute('aria-pressed'),'true')
 await push(page,{...original,revision:3,buttons:null})
 assert.match(await rear.innerText(),/未读取/)
 assert.equal(calls.length,1)
 assert.deepEqual(errors,[])
})

test('wrong positions, untrusted live reads and unsupported Mac actions cannot introduce bindings',async t=>{
 const {page,calls,errors}=await launch(t,{...base,buttons})
 await tab(page,1)
 assert.equal(await page.locator('.keyGroup .hint').allInnerTexts().then(x=>x.filter(v=>v==='未读取').length),5)
 assert.match(await body(page),/常驻/)
 assert.match(await body(page),/权限/)
 for(const [n,x] of [{position:4},{source:0},{slot:4},{code:65536},{action:'<b>html</b>'}].entries()){
  const bad=structuredClone(buttons)
  Object.assign(bad[4],x)
  await push(page,{...base,buttons:bad,replay:true,revision:2+n})
  assert.doesNotMatch(await page.locator('[data-maprow="5"]').innerText(),/前进|html/i)
 }
 assert.equal(await page.locator('.keyGroup select').count(),0)
 assert.equal(calls.length,1)
 assert.deepEqual(errors,[])
})

test('hardware information separates the profile from DPI and explains sensor risks',async t=>{
 const {page,calls,errors}=await launch(t,base)
 await page.setViewportSize({width:850,height:553})
 await info(page)
 const text=await body(page)
 assert.match(text,/板载配置/)
 assert.match(text,/12 ms/i)
 assert.match(text,/误双击/)
 assert.match(text,/延迟/)
 assert.match(text,/抬升高度.*校准/)
 assert.equal(await page.locator('main select').count(),0)
 assert.equal(await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true)
 assert.deepEqual(calls.map(r=>r.op),['snapshot','preferences'])
 assert.deepEqual(errors,[])
})

test('receiver-only is never an active AP, distinguishes dedicated, Omni and multiple receivers',async t=>{
 const {page,calls,errors}=await launch(t,base)
 for(const [n,[receiver,pattern]] of [['dongle',/2\.4 GHz/i],['omni',/Omni/i],['multiple',/多个接收器/]].entries()){
  await push(page,{v:1,status:'offline',reason:'receiver-only',revision:n+2,receiver})
  assert.match(await body(page),pattern)
  assert.equal(await page.locator('.choice').count(),0)
  assert.equal(await page.locator('[data-do=apply]').count(),0)
 }
 assert.equal(calls.length,1)
 assert.deepEqual(errors,[])
})

test('receiver replay is always read-only, preserves firmware provenance and cannot cross to USB',async t=>{
 const capabilities={rates:[500,1000],editable:['rate','activeStage'],writable:['rate','activeStage'],power:true}
 const source={...base,replay:true,receiverFirmware:'4.02.01',capabilities}
 const {page,calls,errors}=await launch(t,{...source,connection:'dongle',id:'dongle:a'})
 assert.match(await body(page),/2\.4 GHz.*只读/i)
 await page.locator('[data-do=rate][data-v="500"]').click({force:true})
 assert.equal(await page.locator('[data-do=apply]').isDisabled(),true)
 await push(page,{...source,connection:'omni',id:'omni:b',revision:2})
 assert.match(await body(page),/Omni.*只读/i)
 await tab(page,4)
 const text=await body(page)
 assert.match(text,/鼠标固件[\s\S]*未读取[\s\S]*接收器固件[\s\S]*4\.02\.01/)
 await info(page)
 assert.match(await body(page),/Omni/i)
 await push(page,{...source,connection:'omni',id:'usb:faked',revision:3})
 assert.equal(await page.locator('.choice').count(),0)
 await push(page,{...source,connection:'omni',id:'omni:c',replay:false,revision:4})
 assert.equal(await page.locator('.choice').count(),0)
 await push(page,{...source,connection:'wired',receiver:'dongle',id:'usb:other',revision:5})
 assert.equal(await page.locator('.choice').count(),0)
 await push(page,{...source,connection:'omni',receiver:'dongle',id:'omni:a',revision:6})
 assert.equal(await page.locator('.choice').count(),0)
 assert.deepEqual(calls.map(c=>c.op),['snapshot','preferences'])
 assert.deepEqual(errors,[])
})

test('sensor offer never invents support from a stray numeric value',async t=>{
 const {page,calls}=await launch(t,{...base,capabilities:{sensor:{debounce:'unsupported',lift:'unverified'}}})
 await info(page)
 assert.doesNotMatch(await body(page),/12 ms/i)
 assert.match(await body(page),/不支持/)
 assert.deepEqual(calls.map(c=>c.op),['snapshot','preferences'])
})

test('wired model and instance mismatches cannot masquerade as an editable AP',async t=>{
 const standard={...base,capabilities:{editable:['rate'],writable:['rate'],rates:[500,1000]}}
 const {page,calls}=await launch(t,standard)
 for(const [n,delta] of [{model:'other'},{id:'omni:mislabelled'},{id:'dongle:mislabelled'}].entries()){
  await push(page,{...standard,...delta,revision:n+2})
  assert.equal(await page.locator('.choice').count(),0)
 }
 const legacy={...standard,revision:5}
 delete legacy.model
 await push(page,legacy)
 assert.equal(await page.locator('.choice').count(),1)
 assert.equal(await page.locator('[data-do=rate]:enabled').count(),0)
 assert.equal(calls.length,1)
})

const action=(page,name)=>page.getByRole('button',{name,exact:true})
const received={...base,replay:false,inspectionRoute:'buttons'}
const observed={...base,replay:false,buttons,inspection:'buttons',capabilities:{writable:[],editable:[]}}
test('a one-shot binding check needs consent and never makes candidate buttons editable',async t=>{
 const {page,calls,errors}=await open(browser,'',r=>r.op==='inspect'?observed:received)
 t.after(()=>page.close())
 await tab(page,1)
 const inspect=action(page,'读取绑定')
 assert.equal(await inspect.count(),1)
 await inspect.click()
 await action(page,'取消').click()
 assert.equal(calls.length,1)
 await inspect.click()
 await action(page,'只读核验').click()
 await settle(page)
 assert.match(await page.locator('[data-maprow="4"]').innerText(),/后退/)
 assert.match(await page.locator('[data-maprow="5"]').innerText(),/前进/)
 assert.match(await body(page),/未验证/)
 assert.equal(await page.locator('.keyGroup select').count(),0)
 assert.deepEqual(calls.slice(1),[{v:1,op:'inspect',revision:1,route:'buttons',confirm:true}])
 await push(page,{...received,revision:2})
 assert.match(await page.locator('[data-maprow="4"]').innerText(),/未读取/)
 assert.deepEqual(errors,[])
})

test('an untrusted inspection result cannot supply button names or replace the active AP',async t=>{
 const {page,errors}=await open(browser,'',r=>r.op==='inspect'?{...observed,id:'different'}:received)
 t.after(()=>page.close())
 await tab(page,1)
 await action(page,'读取绑定').click()
 await action(page,'只读核验').click()
 await settle(page)
 assert.match(await body(page),/未通过|变化/)
 assert.match(await page.locator('[data-maprow="4"]').innerText(),/未读取/)
 assert.deepEqual(errors,[])
})

test('wireless inspection has separate receiver data and never mounts a wired editor',async t=>{
 const receiverId='receiver:usb:00000000000000a1'
 for(const route of ['omni','dongle']){
  const presence={v:1,status:'offline',revision:1,reason:'receiver-only',receiver:route,replay:false,receiverId,inspectionRoute:route}
  const reply={...base,inspection:route,receiver:route,connection:route,receiverId,id:route+':usb:001',replay:false,
   firmware:null,receiverFirmware:'03.1A.2B',capabilities:{editable:[],writable:[]}}
  const {page,calls,errors}=await open(browser,'',r=>r.op==='inspect'?reply:presence)
  t.after(()=>page.close())
  const inspect=action(page,'检测鼠标')
  assert.equal(await inspect.count(),1)
  await inspect.click()
  assert.equal(calls.length,1)
  await action(page,'只读核验').click()
  await settle(page)
  assert.match(await body(page),/800 DPI/i)
  assert.doesNotMatch(await body(page),/仅检测到/)
  assert.equal(await page.locator('.renderSlot canvas').count()>0,true)
  assert.match(await body(page),/03\.1A\.2B/)
  assert.match(await body(page),/鼠标固件\s*未读取/)
  assert.equal(await page.locator('.choice,footer,[data-do=apply]').count(),0)
  assert.deepEqual(calls.slice(1),[{v:1,op:'inspect',revision:1,route,confirm:true}])
  await push(page,{...presence,revision:2,receiver:'multiple',receiverId:undefined})
  assert.equal(await inspect.count(),0)
  assert.doesNotMatch(await body(page),/03\.1A\.2B/)
  assert.deepEqual(errors,[])
 }
})

test('missing power, light and debounce readings expose the individual reason',async t=>{
 const {page}=await launch(t,{...base,low:null,light:null,debounce:null,issues:{low:'timeout',light:'rejected',debounce:'short'}})
 await tab(page,3)
 assert.match(await body(page),/低电量预警读取超时/)
 await tab(page,2)
 assert.match(await body(page),/Logo 灯效读取被拒绝/i)
 await info(page)
 assert.match(await body(page),/按键防抖数据不完整/)
})

test('explicit inspection failures use local, actionable reasons and never show the raw reply',async t=>{
 const failures=[
  ['missingOriginal',/配置.*⌘R/],['wrong-route',/连接方式/],['invalid-reply',/回复不完整/],
  ['io',/通信中断/],['receiver-only',/仅检测到接收器/],['<b>serial<\/b>',/核验未通过/]
 ]
 let reason=''
 const {page,calls,errors}=await open(browser,'',r=>r.op==='inspect'?{v:1,status:'error',reason}:received)
 t.after(()=>page.close())
 await tab(page,1)
 for(const [next,pattern] of failures){
  reason=next
  await action(page,'读取绑定').click()
  await action(page,'只读核验').click()
  await settle(page)
  assert.match(await body(page),pattern)
  assert.doesNotMatch(await body(page),/serial/)
  assert.match(await page.locator('[data-maprow="4"]').innerText(),/未读取/)
 }
 assert.equal(calls.filter(r=>r.op==='inspect').length,failures.length)
 assert.deepEqual(errors,[])
})
