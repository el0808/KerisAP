import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
import {project} from '../src/snapshot.ts'

const base=JSON.parse(readFileSync(new URL('../../contracts/snapshot.json',import.meta.url),'utf8'))
const permissions=['activeStage','dpi','angle','snap','rate']
const device={
 ...base,dpiXY:base.dpi.map(n=>[n,n]),dpiColors:['#aa0011','#00aa88','#003399','#cc00ff'],
 capabilities:{rates:[125,250,500,1000],editable:permissions,writable:permissions}
}
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})

async function begin(t,delta={}){
 const {page,calls,errors}=await open(browser,'',{...device,...delta})
 t.after(async()=>{await page.close();assert.deepEqual(errors,[])})
 await page.locator('.values').waitFor({timeout:10000})
 let revision=1
 const push=async change=>{
  await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail})),
    {...device,...change,revision:++revision})
  await settle(page)
 }
 return {page,calls,push}
}

test('missing colors keep the four values and explain why editing is unavailable without disturbing other rows',async t=>{
 const {page,calls,push}=await begin(t,{dpiColors:null,issues:{dpiColors:'timeout'}})
 assert.deepEqual(await page.locator('.values .digit').allTextContents(),['400','800','1600','3200'])
 assert.equal(await page.locator('.pencil').count(),0)
 assert.ok(await page.getByRole('button',{name:'增大角度'}).isEnabled())
 const hint=page.getByText(/档色读取超时/)
 assert.ok(await hint.isVisible())
 assert.match(await page.locator('.values .slope').first().getAttribute('title'),/档色读取超时/)
 for(const viewport of [{width:1120,height:728},{width:850,height:553}]){
  await page.setViewportSize(viewport)
  await settle(page)
  const tiles=await page.locator('.values').boundingBox()
  const text=await hint.boundingBox()
  const tick=await page.locator('.scaleLine .current').boundingBox()
  assert.ok(text.y>=tiles.y+tiles.height && text.y+text.height<=tick.y)
 }
 await push({})
 assert.equal(await hint.count(),0)
 assert.equal(await page.locator('.pencil').count(),4)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('a pushed per-slot color and sensor failure explain only missing fields while typing another stage',async t=>{
 const {page,calls,push}=await begin(t)
 await page.getByRole('button',{name:'编辑第 1 档 DPI'}).click()
 const field=page.getByRole('spinbutton')
 await field.fill('45')
 await push({dpiColors:['#aa0011','#00aa88',null,'#cc00ff'],snap:null,angle:null,
  issues:{snap:'short',angle:'io',rate:'timeout'}})
 assert.match(await page.locator('.forms').innerText(),/第 3 档.*档色未读取/)
 assert.match(await page.locator('.snap').innerText(),/数据不完整/)
 assert.match(await page.locator('.angle').innerText(),/通信失败/)
 assert.equal(await page.getByLabel('当前角度').innerText(),'—°')
 assert.doesNotMatch(await page.locator('.rateTitle').innerText(),/超时/)
 assert.equal(await page.locator('.pencil').count(),3)
 assert.equal(await page.getByRole('button',{name:'编辑第 3 档 DPI'}).count(),0)
 await push({})
 assert.doesNotMatch(await page.locator('.forms').innerText(),/档色未读取|数据不完整|通信失败/)
 assert.equal(await field.inputValue(),'45')
 assert.ok(await field.evaluate(input=>input.matches(':focus')))
 await field.press('Escape')
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('unreadable slots, active stage and profile each show a separate reason without inventing a DPI',async t=>{
 const {page,calls}=await begin(t,{
  profile:null,activeStage:null,dpi:[400,null,null,3200],dpiXY:[[400,400],[500,800],null,[3200,3200]],
  issues:{'dpi.2':'xy-mismatch','dpi.3':'range',activeStage:'timeout',profile:'io'}
 })
 await page.setViewportSize({width:850,height:553})
 await settle(page)
 assert.match(await page.locator('.forms').innerText(),/当前档位读取超时.*配置通信失败/)
 const cards=page.locator('.values .slope')
 assert.match(await cards.nth(1).innerText(),/X 和 Y 不一致/)
 assert.match(await cards.nth(2).innerText(),/超出范围/)
 assert.deepEqual(await cards.locator('.digit').allTextContents(),['400','500 × 800','—','3200'])
 assert.equal(await page.locator('.scaleLine .current').count(),0)
 assert.equal(await page.locator('.values .pencil').count(),0)
 assert.ok(await cards.evaluateAll(tiles=>tiles.every(tile=>tile.scrollHeight<=tile.clientHeight+1)))
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
})

test('field reasons are local, scoped to missing data, and never echo device messages',async()=>{
 const {fieldHint}=await import('../src/field-issues.ts')
 const input={...device,idle:null,low:null,light:null,debounce:null,
  issues:{idle:'timeout',low:'io',light:'<img src=bad>',debounce:['timeout'],snap:'short'}}
 const m=project(input).settings
 assert.match(fieldHint(m,['idle','low']),/休眠.*超时.*预警.*通信失败/)
 assert.equal(fieldHint(m,['snap']),'')
 assert.match(fieldHint(m,['light','debounce']),/未读取/)
 assert.doesNotMatch(fieldHint(m,['light','debounce']),/img|<|超时/)
 assert.equal(fieldHint(project(device).settings,['idle','low','angle','snap','light']),'')
})
