import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
import {resolve,basename} from 'node:path'
export const viewport = {width:1120,height:728}
export async function startBrowser(){
 const executablePath=resolve(process.env.KERIS_HEADLESS_SHELL || '../../../work/keris-dev/ui/chrome-headless-shell-mac-arm64/chrome-headless-shell')
 if (basename(executablePath)!=='chrome-headless-shell'||!existsSync(executablePath))
  throw new Error('Set KERIS_HEADLESS_SHELL to a standalone Playwright chrome-headless-shell')
 return chromium.launch({executablePath,headless:true,args:['--enable-unsafe-swiftshader']})
}
export const settle=page=>page.evaluate(async()=>{
 await document.fonts.ready
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
})
export async function visitAll(page,visit) {
 for (const [index,name] of ['performance','keys','lighting','power','firmware','front','back'].entries()){
  if(index<=5)await page.locator('[data-do="tab"][data-v="'+(index<5?index:1)+'"]').click()
  if(index>=5)await page.locator('.mapPick[data-v="'+(index===5?4:5)+'"]').click()
  await page.mouse.move(0,0)
  await settle(page)
  await visit(name,page.locator(index<5?'.shell':'.stage'))
 }
}

import {pathToFileURL} from 'node:url'
export const app=pathToFileURL('dist/index.html').href
export async function open(browser,query='',native=null, motion='reduce'){
 const page=await browser.newPage({viewport,reducedMotion:motion})
 page.setDefaultTimeout(3500)
 const errors=[],calls=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request '+r.url())})
 await page.exposeFunction('request',async data=>{calls.push(data);return typeof native==='function'?native(data):native})
 if(native) await page.addInitScript(()=>{
  window.webkit={messageHandlers:{keris:{postMessage:window.request}}}
 })
 await page.goto(app+query)
 await settle(page)
 return {page,errors,calls}
}
