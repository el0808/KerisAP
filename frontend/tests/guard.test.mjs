import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {project} from '../src/snapshot.ts'
import {canApply,canEdit} from '../src/draft.ts'

const base=JSON.parse(readFileSync('../contracts/snapshot.json','utf8'))
const keys=['rate','dpi','activeStage','idle','low']
const capabilities={editable:keys,writable:keys,rates:[125,250,500,1000],power:true,powerIdle:[1,2,3,5,10,0],powerLow:[10,20,30,40,50]}
const fixture={...base,dpiXY:base.dpi.map(x=>[x,x]),dpiColors:Array(4).fill('#123456'),capabilities}
for(const [i,[key,patch,invalid]] of [
 ['rate',{rate:500},{capabilities:{...capabilities,rates:undefined}}],
 ['idle',{idle:5},{capabilities:{...capabilities,power:undefined}}],
 ['low',{low:20},{capabilities:{...capabilities,power:false}}],
 ['dpi',{dpi:{1:450}},{dpi:[800,...base.dpi.slice(1)]}],
 ['dpi',{dpi:{1:450}},{dpi:undefined}],
 ['activeStage',{activeStage:3},{revision:0}]
].entries()){
 test('incomplete or inconsistent original blocks both editing and applying '+key+' #'+i,()=>{
  const valid=project(fixture),unsafe=project({...fixture,...invalid})
  assert.equal(canEdit(valid,key,0),true)
  assert.equal(canApply(valid,patch),true)
  assert.equal(canEdit(unsafe,key,0),false)
  assert.equal(canApply(unsafe,patch),false)
  assert.equal(unsafe.settings.rate,1000)
  assert.equal(unsafe.settings.idle,3)
  assert.equal(unsafe.settings.dpi[0],400)
 })
}

for(const missing of ['powerIdle','powerLow']){
 test('both power changes require both option lists, missing '+missing,()=>{
  const short={...capabilities,powerIdle:[1,3,5],powerLow:[10,20]}
  delete short[missing]
  const device=project({...fixture,capabilities:short})
  assert.equal(device.settings.idle,3)
  assert.equal(device.settings.low,10)
  for(const key of ['idle','low']){
   assert.equal(canEdit(device,key),false)
   assert.equal(canApply(device,{[key]:key==='low'?20:5}),false)
  }
 })
}
