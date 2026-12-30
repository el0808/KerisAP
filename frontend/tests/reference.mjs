// Run only when deliberately reviewing a new, separately approved reference.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {startBrowser,viewport,visitAll} from './browser.mjs'
const source=readFileSync(process.argv[2],'utf8')
const browser=await startBrowser()
try {
 const page=await browser.newPage({viewport,reducedMotion:'reduce'})
 page.on('pageerror',error=>{throw error})
 await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="margin:0">'+source+'</body></html>')
 console.log('SHA256',createHash('sha256').update(source).digest('hex'),browser.version())
 if(process.argv[3]==='--thumbnail'){
   const png=await page.locator('.thumb canvas').evaluate(node=>node.toDataURL())
   writeFileSync('src/keris-top.png',Buffer.from(png.split(',')[1],'base64'))
 }else await visitAll(page,async(name,area)=>{
  await area.screenshot({path:(process.argv[3]||'baseline')+'/'+name+'.png'})
  console.log(name,await area.boundingBox())
 })
} finally {await browser.close()}
