// Draw the Finder background at 1x and 2x. The two draggable icons and
// their labels belong to Finder and are never baked into this artwork.
import {readFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {startBrowser} from '../frontend/tests/browser.mjs'

const output=resolve(process.argv[2])
process.chdir(fileURLToPath(new URL('../frontend/',import.meta.url)))
const css=await readFile('src/design.css','utf8')
const typeface=css.split('\n').find(line=>line.startsWith('@font-face{font-family:"ROG Fonts"'))
const icon=await readFile('../macos/Resources/KerisAP.svg','utf8')
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
${typeface}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,"PingFang SC",sans-serif;background:linear-gradient(122deg,#fff 4%,#f4f5f7 48%,#e4e6ea);color:#181920;height:416px;overflow:hidden}
header{height:104px;display:flex;align-items:center;padding:0 30px;gap:12px;background:linear-gradient(112deg,#353740,#121216 73%);isolation:isolate;position:relative;overflow:hidden}
header::after{content:'';position:absolute;width:118px;right:49px;top:-1px;height:108px;transform:skewX(-21deg);background:linear-gradient(125deg,#ff2442,#d7002a);box-shadow:12px 0 #151519,22px 0 #ed1038;z-index:-1}
header svg{width:79px;height:79px}
h1{font:27px "ROG Fonts",sans-serif;color:white;margin:0;line-height:1.25}
small{display:block;margin-top:4px;color:#c4c5cf;letter-spacing:1.4px;font:600 11px/1.4 -apple-system,sans-serif}
main{height:222px;display:grid;place-items:center}
footer{border-top:1px solid #1b1c261a;margin:0 46px;text-align:center;padding-top:18px;font-size:16px;font-weight:600;letter-spacing:.4px}
footer span{display:block;font-size:13px;font-weight:400;letter-spacing:.2px;margin-top:6px;color:#555967}
</style><header>${icon}<section><h1>KERIS AP</h1><small>macOS &nbsp; / &nbsp; Apple Silicon</small></section></header>
<main><svg width="96" height="48" viewBox="0 0 96 48" fill="#ed0030"><path opacity=".22" d="M3 4h14l16 20-16 20H3l16-20z"/><path opacity=".54" d="M30 4h14l16 20-16 20H30l16-20z"/><path d="M57 4h14l16 20-16 20H57l16-20z"/></svg></main>
<footer>将 KERIS AP 拖入「应用程序」<span>Drag KERIS AP to Applications</span></footer></html>`
const browser=await startBrowser()
try{
 for(const deviceScaleFactor of [1,2]){
  const page=await browser.newPage({viewport:{width:664,height:416},deviceScaleFactor})
  await page.setContent(html)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(output,deviceScaleFactor===1?'Install.png':'Install@2x.png')})
  await page.close()
 }
}finally{await browser.close()}
