import {nativeHost,type PreferenceKey,type PreferenceRequest} from './host'
import {appUpdates,updateView} from './app-updates'
import {group,toggle} from './controls.js'

const hints={
 requiresApproval:'请在「系统设置 → 通用 → 登录项与扩展」中允许 KERIS AP 启动。',
 denied:'请在「系统设置 → 通知」中允许 KERIS AP 发送通知，然后再次开启。',
 unavailable:'暂时无法读取本机设置，请重新打开偏好设置。',
 failed:'本次更改未完成，请检查系统设置后重试。',
 busy:'本机设置正在更新，请稍后重试。'
}
type Preferences=Record<PreferenceKey,boolean>&{loginPending?:boolean}
type Reply=Preferences&{v:1,status:'preferences',reason?:keyof typeof hints,appVersion?:string,appBuild?:string}
function valid(reply:unknown):reply is Reply{
 const x=reply as Partial<Reply>|null
 return x?.v===1&&x.status==='preferences'&&typeof x.login==='boolean'&&typeof x.notifications==='boolean'
  &&(x.loginPending===undefined||x.loginPending===false||x.loginPending===true&&x.login)
  &&(x.reason===undefined||typeof x.reason==='string'&&Object.hasOwn(hints,x.reason))
}

// Keep the preferences transaction independent of the device and its revision.
// Native replies are authoritative even when macOS rejects a switch change.
export function localPreferences(shell:HTMLElement){
 const updates=appUpdates(shell)
 let values:Preferences|undefined
 let busy=false,closed=false,notice='',replay=false
 function sync(){
  const pane=shell.querySelector<HTMLElement>('[data-preferences]')
  if(!pane||closed)return
  updates.sync()
  pane.setAttribute('aria-busy',String(busy))
  for(const key of ['login','notifications'] as const){
   const input=pane.querySelector<HTMLInputElement>('[data-field="'+key+'"]')!
   const label=input.closest('label')!.querySelector<HTMLElement>('.stateLabel')!
   input.disabled=busy||!values
   input.checked=values?.[key]===true
   label.textContent=!values?'—':key==='login'&&values.loginPending?'待批准':input.checked?'开':'关'
  }
  const message=pane.querySelector<HTMLElement>('[role=status]')!
  message.dataset.warning=String(!!notice)
  message.textContent=busy?(values?'正在更新…':'正在读取…'):notice||
   (replay?'回放中的选择不会更改系统设置。':'低电量通知使用鼠标的预警阈值，充电时不提醒。')
 }
 async function request(body:PreferenceRequest){
  if(closed||busy)return
  busy=true
  sync()
  try{
   const reply=await nativeHost()?.postMessage(body)
   if(!valid(reply))throw new Error('Invalid preference reply')
   if(body.op==='preferences')updates.configure(reply.appVersion,reply.appBuild)
   const loginPending=reply.loginPending||reply.reason==='requiresApproval'
   values={...reply,loginPending}
   notice=[
    loginPending?hints.requiresApproval:'',
    reply.reason&&reply.reason!=='requiresApproval'?hints[reply.reason]:''
   ].filter(Boolean).join(' ')
  }catch{
   values=undefined
   notice=hints.unavailable
  }finally{
   busy=false
   sync()
  }
 }
 return {
  checkForUpdates(){void updates.check()},
  load(){void request({v:1,op:'preferences'})},
  toggle(key:string,enabled:boolean){
   if((key==='login'||key==='notifications')&&values&&!busy)
    void request({v:1,op:'setPreference',key,enabled})
  },
  view(isReplay:boolean){
   replay=isReplay
   return '<div class="appPrefs"><div data-preferences><h1>偏好设置</h1>'+
    group(toggle('登录时启动 KERIS AP','login',false)+toggle('显示低电量通知','notifications',false))+
    '<small role="status" aria-live="polite"></small></div>'+updateView+'</div>'
  },
  sync,
  dispose(){closed=true}
 }
}
