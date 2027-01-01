import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PNG} from 'pngjs'
test('the approved reference contains all five distinct views and both thumb buttons',()=>{
 const names=['performance','keys','lighting','power','firmware','front','back']
 const hashes=new Set()
 for (const name of names){
  const data=readFileSync('baseline/studio/'+name+'.png')
  const png=PNG.sync.read(data)
  assert.ok(png.width>300 && png.height>200)
  hashes.add(data.toString('base64'))
 }
 assert.equal(hashes.size,7)
})
