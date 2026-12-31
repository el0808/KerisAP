// Regenerate only when the original vector artwork changes. Normal builds
// use the checked-in ICNS without rendering the icon again.
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {startBrowser} from '../frontend/tests/browser.mjs'

process.chdir(fileURLToPath(new URL('../frontend/',import.meta.url)))
const resources=fileURLToPath(new URL('../macos/Resources/',import.meta.url))
const source=await readFile(join(resources,'KerisAP.svg'),'utf8')
const browser=await startBrowser()
const temp=await mkdtemp(join(tmpdir(),'keris-icon-'))
try{
 const set=join(temp,'KerisAP.iconset')
 await mkdir(set)
 const page=await browser.newPage()
 const images=new Map()
 for(const points of [16,32,128,256,512])for(const scale of [1,2]){
  const size=points*scale
  if(!images.has(size)){
   await page.setViewportSize({width:size,height:size})
   await page.setContent('<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>'+source)
   images.set(size,await page.screenshot({omitBackground:true}))
  }
  const name='icon_'+points+'x'+points+(scale===2?'@2x':'')+'.png'
  await writeFile(join(set,name),images.get(size))
 }
 execFileSync('/usr/bin/iconutil',['-c','icns',set,'-o',join(resources,'KerisAP.icns')])
}finally{
 await browser.close()
 await rm(temp,{recursive:true,force:true})
}
