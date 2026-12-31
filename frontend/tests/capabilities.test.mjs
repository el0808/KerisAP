import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {startBrowser,open,settle} from './browser.mjs'
import {project} from '../src/snapshot.ts'

const fixture=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
let browser
before(async()=>{browser=await startBrowser()})
after(async()=>{await browser.close()})

test('online and offline projections retain replay provenance and failure reason',()=>{
 for(const source of [fixture,{v:1,status:'offline'},{v:1,status:'error'}]){
  const value=project({...source,replay:true,reason:'timeout'})
  assert.equal(value.replay,true)
  assert.equal(value.reason,'timeout')
 }
 assert.equal(project(fixture).settings.light,'static')
})

test('demo polling options come from the capability list without native calls',async()=>{
 const {page,calls,errors}=await open(browser,'?demo=1&rates=125,500',fixture)
 await page.locator('[data-do=tab][data-v="0"]').click()
 assert.deepEqual(await page.locator('.seg .digit').allInnerTexts(),['125','500'])
 await page.locator('[data-do=rate][data-v="125"]').click()
 assert.equal(await page.locator('.seg .active .digit').innerText(),'125')
 assert.deepEqual(calls,[])
 assert.deepEqual(errors,[])
 await page.close()
})

test('live capabilities override query options and update on push without writes',async()=>{
 const {page,calls,errors}=await open(browser,'?rates=125,500',{...fixture,capabilities:{rates:[250,1000]}})
 await page.locator('.choice').waitFor({timeout:10000})
 assert.deepEqual(await page.locator('.seg .digit').allInnerTexts(),['250','1000'])
 await page.evaluate(value=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:value})),{...fixture,revision:2,rate:500,capabilities:{rates:[500,500,'1000',-1,6400]}})
 await settle(page)
 assert.deepEqual(await page.locator('.seg .digit').allInnerTexts(),['500'])
 assert.equal(await page.locator('.seg .active .digit').innerText(),'500')
 assert.equal(await page.locator('[data-do=rate]:enabled').count(),0)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
 await page.close()
})

test('an explicit power capability removal hides the battery and leaves the removed tab',async()=>{
 const {page,calls,errors}=await open(browser,'',fixture)
 await page.locator('[data-do=tab][data-v="3"]').click()
 const reading={...fixture,revision:2,capabilities:{power:false}}
 await page.evaluate(value=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:value})),reading)
 await settle(page)
 assert.equal(await page.locator('[data-do=tab][data-v="3"]').count(),0)
 assert.equal(await page.locator('[data-pct]').count(),0)
 assert.doesNotMatch(await page.locator('main').innerText(),/充电中/)
 assert.equal(await page.locator('.values .digit').count(),4)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
 await page.close()
})

test('a design preset changes type, tile angle, spacing and timing without any extra device access',async t=>{
 const sample={...fixture,capabilities:{rates:[250,500]}}
 const styles=[]
 for(const query of ['?demo=1','?demo=1&theme=ice','?theme=ice']){
  const {page,calls,errors}=await open(browser,query,sample)
  t.after(()=>page.close())
  await page.locator('[data-do=tab][data-v="0"]').click()
  styles.push(await page.locator('.shell').evaluate(node=>[
    getComputedStyle(node).fontFamily,
    getComputedStyle(node.querySelector('.slope')).transform,
    getComputedStyle(node.querySelector('.forms')).marginLeft,
    getComputedStyle(node).getPropertyValue('--page-duration')
  ]))
  assert.deepEqual(calls,query.includes('demo=1')?[]:[{v:1,op:'snapshot'}])
  assert.deepEqual(errors,[])
 }
 assert.deepEqual(styles[2],styles[0])
 assert.ok(styles[1].every((v,i)=>v&&v!==styles[0][i]),JSON.stringify(styles))
})
test('a missing paired power choice disables both controls and keeps the observed values visible',async t=>{
 const reading={...fixture,capabilities:{editable:['idle','low'],writable:['idle','low'],power:true,
    powerIdle:[1,3,5],powerLow:[20,30]}}
 const {page,calls,errors}=await open(browser,'',reading)
 t.after(()=>page.close())
 await page.locator('[data-do=tab][data-v="3"]').click()
 assert.equal(await page.getByRole('combobox').count(),0)
 assert.match(await page.locator('main').innerText(),/3 分钟[\s\S]*10%/)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
})
