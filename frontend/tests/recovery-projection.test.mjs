import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {project} from '../src/snapshot.ts'

const wired=JSON.parse(readFileSync(new URL('../../contracts/snapshot.json',import.meta.url),'utf8'))
test('only an explicit host offer for a valid replacement AP can start a new session',()=>{
 const sample={...wired,canStartNewSession:true,draftConflict:'previousTarget'}
 assert.equal(project(sample).canStartNewSession,true)
 for(const change of [
  {canStartNewSession:1},{canStartNewSession:null},{draftConflict:'uncertain'},
  {status:'offline'},{status:'ambiguous'},{profile:0},{activeStage:null},
  {model:undefined},{revision:null},{id:'omni:other',connection:'omni',replay:true}
 ])assert.equal(project({...sample,...change}).canStartNewSession,false,JSON.stringify(change))
})
