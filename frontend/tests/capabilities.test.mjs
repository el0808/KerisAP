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
 assert.equal(await page.locator('.values .digit').count(),4)
 assert.deepEqual(calls,[{v:1,op:'snapshot'}])
 assert.deepEqual(errors,[])
 await page.close()
})
