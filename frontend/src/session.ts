import {defineStore} from 'pinia'
import {nextTick,shallowRef} from 'vue'
import type {Transaction} from './draft'
import {project,type Snapshot} from './snapshot'

import {nativeHost} from './host'
type ChangeReply={v:1,status:string,reason?:string,snapshot?:unknown,applied?:string[],pending?:string[],uncertain?:string[]}

export const useSession=defineStore('session',()=>{
  const empty=(status:string):Snapshot=>({online:false,status,inspectionRoute:null,receiverId:null,revision:null,replay:false,receiver:'',reason:'',draftConflict:'',canStartNewSession:false,uncertain:[],temporary:[],saveUnconfirmed:false})
  const current=shallowRef<Snapshot>(empty('loading'))
  let revision=-1
  let inFlight=false
  let epoch=0
  let connected=false
  function receive(value:unknown,afterPush=false){
    const next=project(value)
    if(afterPush&&(next.revision===null||current.value.revision===null))return
    if(next.revision!==null){
      if(next.revision<=revision)return
      revision=next.revision
    }
    current.value=next
  }
  async function request(op:'snapshot'|'refresh'|'startNewSession',expected?:Snapshot){
    if(inFlight)return
    const host=nativeHost()
    if(!host){
      current.value=empty('unavailable')
      return
    }
    const original=current.value
    if(op==='startNewSession'&&(!original.online||!original.canStartNewSession||expected!==original))return
    const started=epoch
    const before=revision
    inFlight=true
    try {
      const result=await host.postMessage(op==='startNewSession'
        ?{v:1,op,revision:before,confirm:true}
        :{v:1,op})
      // A duplicate push must not invalidate a newer refresh response.
      // For unstamped failures, keep an intervening host update instead.
      if(!connected)return
      receive(result,started!==epoch)
      // The host may already have pushed the same reading. Only the explicit
      // refresh response can acknowledge a warning, never a background push.
      if(op!=='snapshot'&&revision>before&&project(result).revision===revision){
        await nextTick()
        const latest=current.value
        if(op==='startNewSession'&&(!original.online||!latest.online||latest.id!==original.id||
          latest.connection!==original.connection||latest.replay!==original.replay||latest.profile!==original.profile||
          latest.settings.active==null||latest.settings.active!==original.settings.active||Object.keys(latest.draft).length))return
        if(connected&&latest.revision===revision)return latest
      }
    } catch {
      if(connected&&started===epoch)receive({v:1,status:'error'})
    } finally {inFlight=false}
  }
  async function submit(op:'draft'|'apply',revision:number,changes:Transaction):Promise<ChangeReply>{
    const host=nativeHost()
    const device=current.value
    if(!connected||!host||!device.online||device.revision!==revision){
      return {v:1,status:'conflict',reason:'staleRevision'}
    }
    try{
      const reply=await host.postMessage({v:1,op,revision,changes}) as ChangeReply
      if(reply?.v!==1||typeof reply.status!=='string')throw new Error('Invalid reply')
      if(connected&&op==='apply'&&reply.snapshot){
        receive(reply.snapshot)
        await nextTick()
      }
      return reply
    }catch{
      return {v:1,status:op==='apply'?'unconfirmed':'conflict',reason:'uncertain'}
    }
  }
  function connect(){
    connected=true
    const pushed=(event:Event)=>{
      epoch++
      receive((event as CustomEvent).detail)
    }
    window.addEventListener('keris:snapshot',pushed)
    void request('snapshot')
    return ()=>{connected=false;epoch++; window.removeEventListener('keris:snapshot',pushed)}
  }
  return {current,connect,submit,refresh:()=>request('refresh'),startNewSession:(s:Snapshot)=>request('startNewSession',s)}
})
