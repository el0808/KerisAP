import {test,before,after} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {startBrowser,open,settle} from './browser.mjs'
const [one,two]=[1,2].map(n=>JSON.parse(readFileSync('../contracts/practice-'+n+'.json','utf8')))
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser?.close()})
async function setup(t,initial=one,handle=()=>undefined){
 const ctx=await open(browser,'',r=>handle(r)??(r.op==='draft'?{v:1,status:'draft'}:initial))
 t.after(async()=>{await ctx.page.close();assert.deepEqual(ctx.errors,[])})
 return ctx
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const field=(page,name)=>page.getByRole('combobox',{name,exact:true})
const choose=async(page,name,label)=>{
 await field(page,name).click()
 await page.getByRole('option',{name:label,exact:true}).click()
 await settle(page)
}
const push=(page,detail)=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),detail)
const applied=(snapshot,name,status='saved')=>({v:1,status,applied:[name],pending:[],snapshot})
const next={...one,revision:2,replayGeneration:2}

test('a practice binding uses position, preserves fixed sources, and never removes the only primary',async t=>{
 const buttons=structuredClone(one.buttons)
 Object.assign(buttons[3],{action:'back',code:484})
 const {page,calls}=await setup(t,one,r=>r.op==='apply'?applied({...next,buttons},'buttons.4'):undefined)
 await button(page,'按键映射').click()
 assert.equal(await field(page,'前侧键功能').count(),1)
 assert.match(await field(page,'前侧键功能').innerText(),/前进/)
 assert.equal(await field(page,'左键功能').count(),0)
 assert.match(await page.locator('[data-maprow="1"]').innerText(),/主键点击/)
 await choose(page,'前侧键功能','后退')
 assert.equal(await page.locator('[data-maprow="4"] .mapPick').getAttribute('aria-pressed'),'true')
 assert.deepEqual(calls.slice(1),[{v:1,op:'draft',revision:1,changes:{button:{position:4,code:484}}}])
 await button(page,'电源管理').click()
 assert.equal(await field(page,'自动休眠').count(),0)
 await button(page,'按键映射').click()
 assert.match(await field(page,'前侧键功能').innerText(),/后退/)
 await button(page,'应用').click()
 await settle(page)
 assert.ok(await button(page,'应用').isDisabled())
 assert.match(await field(page,'后侧键功能').innerText(),/后退/)
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 await choose(page,'前侧键功能','前进')
 await button(page,'还原').click()
 assert.match(await field(page,'前侧键功能').innerText(),/后退/)
})

test('profile confirmation explicitly discards old edits, reloads the new profile and ignores late replies',async t=>{
 const {page,calls}=await setup(t,one,r=>r.op==='apply'?applied(two,'profile','switched'):undefined)
 const select=field(page,'板载配置')
 assert.equal(await select.count(),1)
 await page.locator('[data-do=rate][data-v="125"]').click()
 await choose(page,'板载配置','配置 2')
 assert.match(await page.getByRole('dialog').innerText(),/丢弃.*草稿/)
 await button(page,'取消').click()
 assert.match(await select.innerText(),/配置 1/)
 assert.ok(await button(page,'应用').isEnabled())
 assert.ok(!calls.some(r=>r.changes?.profile))
 await choose(page,'板载配置','配置 2')
 await button(page,'切换配置').click()
 await settle(page)
 assert.match(await select.innerText(),/配置 2/)
 assert.equal(await page.locator('.values .digit').first().innerText(),'500')
 assert.equal(await page.locator('.values .active .digit').innerText(),'1600')
 assert.ok(await button(page,'应用').isDisabled())
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.deepEqual(calls.filter(r=>r.op==='apply').map(r=>r.changes),[{profile:{number:2,discardDraft:true}}])
 await push(page,one)
 await settle(page)
 assert.match(await select.innerText(),/配置 2/)
})
test('the practice sensor exposes exactly the backend values and applies one field on demand',async t=>{
 const restricted=structuredClone(one)
 restricted.capabilities.sensor.debounceValues=[12,20]
 const {page,calls}=await setup(t,restricted,r=>r.op==='apply'?applied({...next,debounce:20},'debounce'):undefined)
 const control=field(page,'按键防抖')
 assert.equal(await control.count(),1)
 await control.click()
 assert.deepEqual(await page.getByRole('option').locator('.pickName').allInnerTexts(),['12 ms','20 ms'])
 await page.getByRole('option',{name:'20 ms'}).click()
 await settle(page)
 assert.ok(!calls.some(r=>r.op==='apply'))
 assert.ok(await page.locator('[data-do=rate][data-v="500"]').isDisabled())
 await button(page,'应用').click()
 await settle(page)
 assert.deepEqual(calls.filter(r=>r.op==='apply').map(r=>r.changes),[{debounce:20}])
 assert.match(await control.innerText(),/20 ms/i)
 assert.ok(await button(page,'应用').isDisabled())
})
test('candidates and partial replies cannot grant editing, each power list comes from this snapshot',async t=>{
 const initial=structuredClone(one)
 initial.replay=false
 initial.capabilities.powerIdle=[1,3]
 initial.capabilities.powerLow=[10,30]
 const {page,calls}=await setup(t,initial)
 assert.equal(await field(page,'按键防抖').count(),0)
 assert.equal(await field(page,'板载配置').count(),0)
 await button(page,'按键映射').click()
 assert.equal(await field(page,'前侧键功能').count(),0)
 await button(page,'电源管理').click()
 for(const [name,expected] of [['自动休眠',['1 分钟','3 分钟']],['低电量提醒',['10%','30%']]]){
  await field(page,name).click()
  assert.deepEqual(await page.getByRole('option').locator('.pickName').allInnerTexts(),expected)
  await page.keyboard.press('Escape')
 }
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})
test('a stale confirm cannot switch an unseen new profile',async t=>{
 const {page,calls}=await setup(t)
 await choose(page,'板载配置','配置 2')
 await push(page,{...one,revision:2})
 await button(page,'切换配置').click()
 await settle(page)
 assert.ok(!calls.some(r=>r.changes?.profile))
 assert.match(await field(page,'板载配置').innerText(),/配置 1/)
})

test('Mac actions simulate opt-in only after a choice, preserve the board and can be revoked',async t=>{
 let enabled=false
 const base={...one,practiceActions:{}}
 const {page,calls}=await setup(t,base,r=>{
  if(r.op!=='practiceAction')return
  if(r.command==='enable')enabled=r.allow
  if(r.command==='revoke'||r.command==='restore')enabled=false
  return {v:1,revision:1,position:r.position,practiceActions:enabled?{'4':'missionControl'}:{},
    status:{enable:r.allow?'enabled':'denied',press:'simulated',revoke:'revoked',restore:'restored'}[r.command]}
 })
 await button(page,'按键映射').click()
 await choose(page,'前侧键功能','Mac · 调度中心')
 assert.match(await page.getByRole('dialog').innerText(),/不会.*系统权限/)
 assert.equal(calls.length,1)
 await button(page,'模拟拒绝').click()
 await settle(page)
 assert.match(await page.locator('.keyGroup').innerText(),/拒绝/)
 assert.match(await field(page,'前侧键功能').innerText(),/前进/)
 await choose(page,'前侧键功能','Mac · 调度中心')
 await button(page,'模拟允许').click()
 await settle(page)
 assert.match(await field(page,'前侧键功能').innerText(),/调度中心/)
 await page.setViewportSize({width:850,height:553})
 assert.ok(await field(page,'前侧键功能').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
 assert.ok(await page.locator('.keyGroup').evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top+1))
 await button(page,'模拟按下').click()
 await settle(page)
 assert.match(await page.locator('.keyGroup').innerText(),/模拟触发.*调度中心/)
 await button(page,'撤销模拟授权').click()
 await settle(page)
 assert.equal(await button(page,'模拟按下').count(),0)
 assert.match(await field(page,'前侧键功能').innerText(),/前进/)
 assert.equal(await page.locator('[data-do=apply]:disabled').count(),1)
 assert.deepEqual(calls.map(r=>r.op),['snapshot',...Array(4).fill('practiceAction')])
 assert.deepEqual(calls.map(r=>r.command).slice(1),['enable','enable','press','revoke'])
 assert.ok(calls.slice(1).every(r=>r.revision===1&&r.position===4&&!Object.hasOwn(r,'source')))
})

test('rejecting a switch requires a new explicit choice, and Cmd-R restores regular editing',async t=>{
 const {page,calls}=await setup(t,one,r=>{
  if(r.op==='apply')return {v:1,status:'failed',reason:'rejected',applied:[],pending:['profile'],snapshot:{...one,revision:2}}
  if(r.op==='refresh')return {...one,revision:3}
 })
 await choose(page,'板载配置','配置 2')
 await button(page,'切换配置').click()
 await settle(page)
 assert.match(await page.locator('footer').innerText(),/配置未确认/)
 await page.keyboard.press('Meta+r')
 await settle(page)
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.match(await field(page,'板载配置').innerText(),/配置 1/)
 await page.locator('[data-do=rate][data-v="250"]').click()
 assert.ok(await button(page,'应用').isEnabled())
 assert.equal(calls.filter(r=>r.op==='apply').length,1)
})
test('a stage change during a wired check invalidates the observed bindings',async t=>{
 const candidate={...one,replay:false,inspectionRoute:'buttons'}
 delete candidate.replayGeneration
 delete candidate.buttons
 const reply={...candidate,inspection:'buttons',activeStage:4,capabilities:{editable:[],writable:[]},
  buttons:one.buttons.map(row=>({...row,verified:false}))}
 const {page}=await setup(t,candidate,r=>r.op==='inspect'?reply:undefined)
 await button(page,'按键映射').click()
 await button(page,'读取绑定').click()
 await button(page,'只读核验').click()
 await settle(page)
 assert.match(await page.locator('[data-maprow="4"]').innerText(),/未读取/)
})
