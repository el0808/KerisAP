import {nativeHost,type PracticeAction,type ActionRequest} from './host'
import {promptChoice} from './confirmation'
import type {Snapshot} from './snapshot'
import type {Binding} from './equipment'
import {btn} from './controls.js'

const labels:Record<PracticeAction,string>={missionControl:'调度中心',showDesktop:'显示桌面',screenshot:'截屏'}
const isAction=(name:unknown):name is PracticeAction=>typeof name==='string'&&Object.hasOwn(labels,name)
const read=(values:unknown)=>{
 const result=new Map<number,PracticeAction>()
 if(values&&typeof values==='object'){
  for(const [position,action] of Object.entries(values)){
   if(/^[1-5]$/.test(position)&&isAction(action))result.set(Number(position),action)
  }
 }
 return result
}

export function practiceActions(root:HTMLElement,current:()=>Snapshot,redraw:()=>void){
 let active=new Map<number,PracticeAction>()
 let busy=false,disposed=false,feedback='',last=0
 function observe(snapshot:Snapshot){
  const changed=feedback!==''||active.size>0
  active=read(snapshot.online?snapshot.practiceActions:null)
  feedback=''
  return changed||active.size>0
 }
 async function invoke(position:number,command:ActionRequest['command'],action?:string){
  const host=nativeHost(),device=current()
  if(!host||busy||!device.online||!device.revision||!device.practiceActions||disposed)return
  const args={v:1 as const,op:'practiceAction' as const,revision:device.revision,position}
  let message:ActionRequest
  if(command==='enable'){
   if(!isAction(action))return
   const response=await promptChoice(root,'模拟启用'+labels[action]+'？',
    'Mac 动作需要应用常驻。这里只模拟授权与按键，不会申请系统权限、执行系统操作或修改板载绑定。','模拟允许','模拟拒绝')
   if(disposed||current()!==device||!['confirm','deny'].includes(response))return
   message={...args,command,action,allow:response==='confirm'}
  }else message={...args,command}
  busy=true
  const prior=active.get(position)
  try{
   const reply=await host.postMessage(message) as Record<string,unknown>
   if(disposed||device!==current())return
   if(reply?.v!==1||reply.position!==position||reply.revision!==device.revision)throw new Error()
   active=read(reply.practiceActions)
   const description:Record<string,string>={
    denied:'已模拟拒绝授权，仍使用板载按键。',revoked:'已撤销模拟授权，仍使用板载按键。',
    simulated:prior?'已模拟触发'+labels[prior]+'。':'',restored:'已恢复板载按键。',
    onboard:'本次使用板载按键。',enabled:'仅在本次离线体验中生效。'
   }
   const status=String(reply.status)
   feedback=Object.hasOwn(description,status)?description[status]:'该按键暂不可用。'
  }catch{
   if(device===current())feedback='动作状态未确认，请按 ⌘R 核对。'
  }finally{
   busy=false
   if(!disposed&&device===current()){last=position;redraw()}
  }
 }
 function view(position:number){
  const action=active.get(position)
  const text=last===position&&feedback?feedback:'Mac 动作仅模拟，需常驻与权限。'
  const controls=action?'<div class="logoActions">'+btn('press',position,'模拟按下',undefined)+
    btn('restore',position,'恢复板载',undefined)+btn('revoke',position,'撤销模拟授权',undefined)+'</div>':''
  return controls+'<small role="status">'+text+'</small>'
 }
 function options(row:Binding){
  if(!row.action||['primary','disabled'].includes(row.action))return []
  return Object.entries(labels).map(([key,label])=>['mac:'+key,'Mac · '+label,key])
 }
 return {observe,invoke,view,options,active:(position:number)=>active.get(position),dispose(){disposed=true}}
}
