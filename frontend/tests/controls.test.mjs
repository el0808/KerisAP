import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})
const data=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const editable=['snap','angle','idle','low','light']
const capabilities={rates:[125,250,500,1000],power:true,powerIdle:[1,2,3,5,10,0],powerLow:[10,20,30,40,50],editable,writable:editable,lightModes:['static','breathing','react','battery','color-cycle','off']}
const base={...data,capabilities}
const tab=(page,i)=>page.locator('[data-do=tab][data-v="'+i+'"]').click()
const apply=page=>page.getByRole('button',{name:'应用'})
const undo=page=>page.getByRole('button',{name:'还原'})
const pick=async(page,key,name)=>{
 await page.locator('[data-picker="'+key+'"]').click()
 await page.getByRole('option',{name,exact:true}).click()
 await settle(page)
}
async function setup(fixture,response){
 const test=await open(browser,'',request=>{
  if(request.op==='draft')return {v:1,status:'draft'}
  if(request.op==='apply')return response
  return fixture
 })
 await test.page.locator('.choice').waitFor({timeout:10000})
 return test
}

test('angle and snap are independent, bounded and never change the rate',async()=>{
 const fixture={...base,angle:-19}
 const {page,calls,errors}=await setup(fixture,{v:1,status:'saved',snapshot:{...fixture,revision:2,angle:-20,snap:true}})
 const down=page.getByLabel('减小角度')
 assert.ok(await down.isEnabled())
 await down.click()
 assert.ok(await down.isDisabled())
 await settle(page)
 assert.deepEqual(calls.at(-1).changes,{angle:-20})
 await page.getByRole('switch').check()
 await settle(page)
 assert.deepEqual(calls.at(-1).changes,{angle:-20,snap:true})
 await apply(page).click()
 await settle(page)
 assert.deepEqual(calls.filter(x=>x.op==='apply'),[{v:1,op:'apply',revision:1,changes:{angle:-20,snap:true}}])
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 assert.deepEqual(errors,[])
 await page.close()
})

test('power menu preserves never and warning threshold without affecting low charge display',async()=>{
 const fixture={...base,battery:20}
 const {page,calls,errors}=await setup(fixture,{v:1,status:'saved',snapshot:{...fixture,revision:2,idle:0,low:40}})
 await tab(page,3)
 assert.equal(await page.locator('[data-picker=idle]').count(),1)
 await pick(page,'idle','从不')
 assert.deepEqual(calls.at(-1).changes,{idle:0})
 await pick(page,'low','40%')
 assert.deepEqual(calls.at(-1).changes,{idle:0,low:40})
 assert.equal(await page.locator('output[data-pct]').evaluate(el=>getComputedStyle(el).color),'rgb(255, 53, 77)')
 assert.equal(await page.getByRole('switch').count(),0)
 await apply(page).click()
 await settle(page)
 assert.equal(await page.locator('footer .status').innerText(),'')
 assert.ok(await apply(page).isDisabled()&&await undo(page).isDisabled())
 assert.deepEqual(errors,[])
 await page.close()
})

test('Logo color is relevant only in color modes, zero brightness keeps mode, off stays preview only',async()=>{
 const {page,calls,errors}=await setup(base,{v:1,status:'unconfirmed',snapshot:{...base,revision:2}})
 await tab(page,2)
 assert.equal(await page.locator('[data-picker=light]').count(),1)
 await page.getByRole('button',{name:'绿色'}).click()
 await page.locator('[data-field=intensity]').fill('0')
 await settle(page)
 assert.deepEqual(calls.at(-1).changes,{light:{mode:'static',brightness:0,color:'#60dfa0'}})
 await pick(page,'light','色彩循环')
 assert.deepEqual(calls.at(-1).changes,{light:{mode:'color-cycle',brightness:0}})
 assert.equal(await page.getByRole('button',{name:'绿色',disabled:false}).count(),0)
 await pick(page,'light','关闭')
 assert.ok(await apply(page).isDisabled())
 assert.match(await page.locator('footer').innerText(),/预览/)
 await undo(page).click()
 await pick(page,'light','呼吸')
 await apply(page).click()
 await settle(page)
 assert.match(await page.locator('footer').innerText(),/保存未确认/)
 assert.equal(calls.filter(c=>c.op==='apply').length,1)
 assert.deepEqual(errors,[])
 await page.close()
})

test('missing power partner and unknown modes never silently enable controls',async()=>{
 const {page,calls}=await setup({...base,idle:null,light:{mode:'unknown',brightness:25}})
 await tab(page,3)
 assert.equal(await page.locator('[data-picker]').count(),0)
 await tab(page,2)
 assert.equal(await page.locator('[data-picker]').count(),0)
 assert.match(await page.locator('main').innerText(),/未知模式/)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 await page.close()
})

test('a newer unchanged sensor reading preserves open menus and keyboard focus',async()=>{
 const {page,errors}=await setup(base)
 await tab(page,3)
 const picker=page.locator('[data-picker=idle]')
 await picker.click()
 await page.evaluate(snapshot=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:snapshot})),{...base,revision:2,battery:19})
 await settle(page)
 assert.equal(await page.locator('[role=listbox]').count(),1)
 assert.equal(await page.locator('output[data-pct]').innerText(),'19%')
 assert.equal(await page.locator('meter').getAttribute('value'),'19')
 await page.keyboard.press('Escape')
 await tab(page,2)
 const slider=page.locator('[data-field=intensity]')
 await slider.focus()
 await page.evaluate(snapshot=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:snapshot})),{...base,revision:3})
 await settle(page)
 assert.equal(await slider.evaluate(el=>document.activeElement===el),true)
 assert.deepEqual(errors,[])
 await page.close()
})

test('a presently off Logo cannot be restored and stays explicitly preview only',async()=>{
 const {page,calls,errors}=await setup({...base,light:{mode:'off',color:'#ff1236',brightness:45}})
 await tab(page,2)
 assert.match(await page.locator('footer').innerText(),/无法还原/)
 await pick(page,'light','常亮')
 assert.ok(await apply(page).isDisabled())
 assert.match(await apply(page).getAttribute('title')||'',/关闭.*无法还原/)
 assert.doesNotMatch(await page.locator('footer').innerText(),/已保存/)
 assert.deepEqual(calls.map(x=>x.op),['snapshot','draft'])
 assert.deepEqual(errors,[])
 await page.close()
})

const darkAP=(writable=[])=>({...base,light:{mode:'off',brightness:0,color:'#000000'},capabilities:{...capabilities,writable}})
async function openDarkLogo(t,writable){
 const unit=darkAP(writable)
 const test=await setup(unit)
 t.after(()=>test.page.close())
 await tab(test.page,2)
 return {...test,unit}
}

test('one-click Logo preview from hardware off can be removed without losing other drafts',async t=>{
 const {page,calls,errors}=await setup(darkAP(['snap']))
 t.after(()=>page.close())
 await page.locator('[data-field=snap]').click()
 await tab(page,2)
 const preview=page.getByRole('button',{name:'点亮预览'})
 assert.equal(await preview.count(),1)
 await preview.click()
 await settle(page)
 assert.equal(await page.locator('[data-field=intensity]').inputValue(),'100')
 assert.equal(await page.locator('[data-field=light]').inputValue(),'static')
 assert.deepEqual(calls.at(-1).changes,{snap:true,light:{mode:'static',brightness:100,color:'#ff1236'}})
 assert.equal(await apply(page).isDisabled(),true)
 await pick(page,'light','触发')
 assert.match(await page.locator('main').innerText(),/点击模型/)
 await page.getByRole('button',{name:'结束预览'}).click()
 await settle(page)
 assert.equal(await page.locator('[data-field=intensity]').inputValue(),'0')
 assert.equal(await page.locator('[data-field=light]').inputValue(),'off')
 assert.deepEqual(calls.at(-1).changes,{snap:true})
 assert.equal(await apply(page).isEnabled(),true)
 assert.equal(calls.some(c=>c.op==='apply'),false)
 assert.deepEqual(errors,[])
})

test('enabling from an unlit AP initializes red at full brightness and keeps real off values recoverable',async t=>{
 const {page,calls,errors}=await openDarkLogo(t,['snap'])
 const strength=page.locator('[data-field=intensity]')
 const red=page.getByRole('button',{name:'红色'})
 for(const [name,mode] of [['常亮','static'],['呼吸','breathing'],['触发','react'],['色彩循环','color-cycle'],['电量指示','battery']]){
  await pick(page,'light',name)
  assert.equal(await strength.inputValue(),'100')
  assert.equal(await page.locator('[data-output=intensity]').innerText(),'100%')
  const colored=['static','breathing','react'].includes(mode)
  if(colored)assert.equal(await red.getAttribute('aria-pressed'),'true')
  assert.deepEqual(calls.at(-1).changes.light,{mode,brightness:100,...(colored?{color:'#ff1236'}:{})})
  assert.ok(await apply(page).isDisabled())
  await pick(page,'light','关闭')
  assert.equal(await strength.inputValue(),'0')
  assert.ok(await undo(page).isDisabled())
  assert.ok(await page.getByRole('button',{name:'点亮预览'}).isVisible())
 }
 await pick(page,'light','常亮')
 await page.getByRole('button',{name:'绿色'}).click()
 await strength.fill('35')
 await pick(page,'light','呼吸')
 assert.deepEqual(calls.at(-1).changes.light,{mode:'breathing',brightness:35,color:'#60dfa0'})
 await tab(page,3)
 await tab(page,2)
 assert.equal(await strength.inputValue(),'35')
 await page.getByRole('button',{name:'结束预览'}).click()
 await settle(page)
 assert.equal(await strength.inputValue(),'0')
 assert.equal(await page.locator('[data-field=light]').inputValue(),'off')
 assert.equal(calls.some(r=>r.op==='apply'),false)
 assert.deepEqual(errors,[])
})

test('dragging brightness while an off Logo is previewable uses red and respects the chosen level',async t=>{
 const {page,calls,errors}=await openDarkLogo(t)
 const slider=page.locator('[data-field=intensity]')
 await slider.fill('65')
 await settle(page)
 assert.equal(await slider.inputValue(),'65')
 assert.equal(await page.locator('[data-field=light]').inputValue(),'static')
 assert.equal(await page.getByRole('button',{name:'红色'}).getAttribute('aria-pressed'),'true')
 assert.deepEqual(calls.at(-1).changes.light,{mode:'static',color:'#ff1236',brightness:65})
 assert.ok(await apply(page).isDisabled())
 assert.deepEqual(errors,[])
})

for(const [name,mode] of [['色彩循环','color-cycle'],['电量指示','battery']]){
 test('a battery update during '+mode+' preserves the local Logo color only for later previews',async t=>{
  const {page,calls,errors,unit}=await openDarkLogo(t)
  let revision=unit.revision
  for(const custom of [false,true]){
   const brightness=custom?35:100
   if(custom){
    await pick(page,'light','常亮')
    await page.getByRole('button',{name:'绿色'}).click()
    await page.locator('[data-field=intensity]').fill('35')
   }
   await pick(page,'light',name)
   const draft=calls.at(-1).changes
   assert.deepEqual(draft,{light:{mode,brightness}})
   await page.evaluate(snapshot=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:snapshot})),
    {...unit,revision:++revision,battery:custom?84:19,draft})
   await settle(page)
   await pick(page,'light',custom?'呼吸':'常亮')
   assert.deepEqual(calls.at(-1).changes.light,{mode:custom?'breathing':'static',brightness,color:custom?'#60dfa0':'#ff1236'})
   await page.getByRole('button',{name:'结束预览'}).click()
   await settle(page)
   assert.equal(await page.locator('[data-field=light]').inputValue(),'off')
   assert.ok(await undo(page).isDisabled())
  }
  assert.equal(calls.some(c=>c.op==='apply'),false)
  assert.deepEqual(errors,[])
 })
}
