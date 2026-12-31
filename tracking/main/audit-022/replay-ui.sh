#!/bin/bash
# Read-only review of v0.2.2. Isolated fixtures, no physical device.
cd "$(dirname "$0")/../../.." || exit 1
set -eu
cd frontend
node --input-type=module - <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {open,startBrowser,settle} from './tests/browser.mjs'
const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const editable=['dpi','rate','activeStage','idle','low','angle','snap','light']
const fixture={...base,
 dpiXY:base.dpi.map(x=>[x,x]),
 dpiColors:['#ff0000','#c100ff','#003dff','#31ff00'],
 capabilities:{editable,writable:editable.filter(x=>x!=='light'),rates:[125,250,500,1000],power:true,
 lightModes:['static','off','breathing','react','color-cycle','battery']}}
const browser=await startBrowser()
try {
 const {page,calls,errors}=await open(browser,'',r=>{
    if(r.op==='apply')return {v:1,status:'saved',applied:['rate'],pending:[],snapshot:{...fixture,rate:500,revision:2}}
    if(r.op==='draft')return {v:1,status:'draft'}
    return fixture
 })
 const status=()=>page.locator('footer .status').innerText()
 const apply=page.getByRole('button',{name:'应用'})
 await page.locator('[data-do="rate"][data-v="500"]').click()
 await apply.click()
 await settle(page)
 console.log('after rate save:',await status(), 'applyEnabled:',await apply.isEnabled())
 await page.getByRole('button',{name:'编辑第 1 档 DPI'}).click()
 await page.getByRole('spinbutton').fill('450')
 await settle(page)
 console.log('new valid 450 in editor:',await status(), 'applyEnabled:',await apply.isEnabled(), 'sent',JSON.stringify(calls.filter(c=>c.op==='apply').map(x=>x.changes)))
 await page.getByRole('spinbutton').press('Enter')
 await settle(page)
 console.log('after Enter:',await status(), 'draft:',JSON.stringify(calls.at(-1).changes))
 await page.getByRole('button',{name:'还原'}).click()
 await page.locator('[data-do=tab][data-v="1"]').click()
 await settle(page)
 console.log('real mode key page:', await page.locator('.mapPick').count(),'buttons,',await page.locator('[data-field^=b]').count(),'action selectors, hints:',JSON.stringify(await page.locator('.keyGroup .row .hint').allTextContents()))
 await page.locator('[data-do=tab][data-v="3"]').click()
 await settle(page)
 console.log('fixed power choices:',JSON.stringify(await page.locator('select').evaluateAll(els=>els.map(el=>[el.getAttribute('aria-label'),Array.from(el.options,o=>o.value)]))))
 await page.locator('[data-do=tab][data-v="0"]').click()
 await page.evaluate(s=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:s})),{...fixture,rate:500,snap:null,angle:null,issues:{angle:'invalid-reply',snap:'timeout'},revision:3})
 await settle(page)
 console.log('missing sensor on performance:', (await page.locator('.forms').innerText()).split('直线修正').at(-1).trim().replaceAll('\n','/'))
 console.log('missing fields footer:',await status())
 await page.evaluate(s=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:s})),{...fixture,rate:500,dpiColors:[null,null,null,null],issues:{dpiColors:'timeout'},revision:4,capabilities:{...fixture.capabilities,writable:fixture.capabilities.writable.filter(k=>k!=='dpi')}})
 await settle(page)
 console.log('missing colors: pens',await page.locator('[data-do=edit]').count(),'title',await page.locator('.values .slope').first().getAttribute('title'),'is the reason visible?',/档色|缺失|超时|未读取|暂不可编辑/.test(await page.locator('.forms').innerText()),'footer:',await status())
 await page.evaluate(s=>window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:s})),{...fixture,rate:500,revision:5})
 await settle(page)
 await page.locator('[data-do=tab][data-v="1"]').click()
 await settle(page)
 const box=await page.locator('[data-maprow="4"]').boundingBox()
 await page.mouse.click(box.x+box.width-5,box.y+box.height/2)
 console.log('click far right of front row:',await page.locator('.mapPick[data-v="4"]').getAttribute('aria-pressed'))
 await page.locator('[data-do=tab][data-v="4"]').click()
 await settle(page)
 console.log('firmware check control count:',await page.locator('[data-do=checkFW]').count(),'official link count:',await page.locator('.forms a.support').count())
 assert.deepEqual(errors,[])
 await page.close()
} finally {await browser.close()}
JS
