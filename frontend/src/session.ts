import {defineStore} from 'pinia'
import {shallowRef} from 'vue'
import {project,type Snapshot} from './snapshot'

interface NativeHost {
  webkit?:{ messageHandlers?:{keris?:{
    postMessage(request:{v:1,op:'snapshot'|'refresh'}): Promise<unknown>
  }}}
}

export const useSession=defineStore('session',()=>{
  const current=shallowRef<Snapshot>({online:false,status:'loading',revision:null,replay:false,reason:''})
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
  async function request(op:'snapshot'|'refresh'){
    if(inFlight)return
    const host=(window as NativeHost).webkit?.messageHandlers?.keris
    if(!host){
      current.value={online:false,status:'unavailable',revision:null,replay:false,reason:''}
      return
    }
    const started=epoch
    inFlight=true
    try {
      const result=await host.postMessage({v:1,op})
      // A duplicate push must not invalidate a newer refresh response.
      // For unstamped failures, keep an intervening host update instead.
      if(connected) receive(result,started!==epoch)
    } catch {
      if(connected&&started===epoch)receive({v:1,status:'error'})
    } finally {inFlight=false}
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
  return {current,connect,refresh:()=>request('refresh')}
})
