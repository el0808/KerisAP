// Compare the stage in actual WebKit captures. A selected tab can change
// while an occluded page has produced no new frames at all.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PNG} from 'pngjs'
const load = name => PNG.sync.read(readFileSync(join(process.argv[2],name+'.png')))
function difference(a,b){
  assert.equal(a.width,b.width)
  assert.equal(a.height,b.height)
  let different=0, total=0
  for(let y=0;y<a.height;y+=2)for(let x=Math.ceil(a.width*.10);x<a.width*.56;x+=2){
    const i=(y*a.width+x)*4
    if(Math.abs(a.data[i]-b.data[i])+Math.abs(a.data[i+1]-b.data[i+1])+Math.abs(a.data[i+2]-b.data[i+2])>60) different++
    total++
  }
  return different/total
}
const start=load('performance')
for(const name of ['buttons','side-4','side-5','lights','power','firmware']){
  const delta=difference(start,load(name))
  assert.ok(delta>.04, name+' did not move away from the performance view')
}
assert.ok(difference(load('side-4'),load('side-5'))>.0005,'Side key highlight did not move')
assert.ok(difference(load('power'),load('firmware'))>.003,'Battery and chip look identical')
console.log('PASS native model views and highlights')
