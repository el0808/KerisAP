// Run after the normal build. These are review captures, never replacements
// for the seven independently approved images in frontend/baseline.
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {app, startBrowser, viewport} from './browser.mjs'

const output=fileURLToPath(new URL('../../.build/render-frames/',import.meta.url))
await mkdir(output,{recursive:true})
const browser=await startBrowser()
try{
 const page=await browser.newPage({viewport,reducedMotion:'no-preference'})
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 await page.clock.install({time:new Date('2026-01-01T00:00:00Z')})
 await page.goto(app+'?demo=1')
 await page.evaluate(()=>document.fonts.ready)
 await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
 const clip=await page.locator('.stage').boundingBox()
 for(const [name,selector,duration] of [
  ['lighting','[data-do=tab][data-v="2"]',1040],
  ['keys','[data-do=tab][data-v="1"]',1040],
  ['side','.mapPick[data-v="5"]',820],
  ['performance','[data-do=tab][data-v="0"]',1040],
  ['power','[data-do=tab][data-v="3"]',780],
  ['firmware','[data-do=tab][data-v="4"]',780]
 ]){
  await page.locator(selector).dispatchEvent('click')
  const capture=phase=>page.screenshot({clip,path:output+name+'-'+phase+'.png',animations:'disabled'})
  await page.clock.fastForward(duration/2)
  const moving=await capture('moving')
  await page.clock.fastForward(duration/2+40)
  const still=await capture('still')
  assert.ok(!moving.equals(still),name+' did not settle at a distinct pose')
 }
 assert.deepEqual(errors,[])
 console.log('Saved six motion and still pairs in '+output)
}finally{await browser.close()}
