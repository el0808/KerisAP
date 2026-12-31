import {dropdown} from './controls.js'
import {changes,overlay,canEdit} from './draft'
import {confirmChange} from './confirmation'

// A binding, a profile switch and a sensor timing edit have independent
// readback requirements. Keep mixed transactions out of the draft queue.
export function allowsEdit(snapshot,current,field,index){
 if(!canEdit(snapshot,field,index))return false
 if(!snapshot.settings.generation||field==='profile')return true
 const pending=changes(snapshot.settings,current)
 if(pending.button)return field==='button'&&index===pending.button.position
 if(pending.debounce!==undefined)return field==='debounce'
 return !['button','debounce'].includes(field)||Object.keys(pending).length===0
}

export function performanceExtras(snapshot,current,can){
 if(!snapshot.settings.generation)return {}
 const {profiles,debounceValues}=snapshot.capabilities
 const config=can('profile')?dropdown('板载配置','profile',profiles.map(n=>[n,'配置 '+n]),snapshot.profile):''
 const timing=can('debounce')
  ?dropdown('按键防抖','debounce',debounceValues.map(n=>[n,n+' ms']),current.debounce)
  :'<span class="hint">'+(current.debounce==null?'未读取':current.debounce+' ms')+'</span>'
 const debounce=canEdit(snapshot,'debounce')
  ?'<div class="row debounce"><span>按键防抖</span>'+timing+'</div>':''
 return {config,debounce}
}

export function bindingField(snapshot,current,name,position,can,mac){
 const row=current.buttons[position-1]
 if(!can('button',position))return '<span class="hint">'+row.label+'</span>'
 const active=mac?.active(position)
 const options=snapshot.capabilities.buttonActions.filter(x=>!active||x.code===row.code)
   .map(x=>[x.code,active?'恢复板载 · '+x.label:x.label,x.action])
 if(mac)options.push(...mac.options(row))
 return dropdown(name+'功能','b'+position,options,active?'mac:'+active:row.code)
}

export async function confirmProfile(root,number,current,getTarget,editor){
 if(!canEdit(current,'profile')||!current.capabilities.profiles.includes(number)||current.profile===number)return
 const ok=await confirmChange(root,'切换到板载配置 '+number+'？',
  '将丢弃配置 '+current.profile+' 的未应用草稿，重新读取性能、按键、灯光和电源。只影响本次离线体验。','切换配置')
 if(ok&&current===getTarget()&&!editor.locked)await editor.switchProfile(number)
}

export function individualEdit(snapshot,field,number,can){
 const position=/^b[1-5]$/.test(field)?Number(field[1]):null
 if(position&&!can('button',position)||!position&&!can('debounce'))return null
 const patch=position?{button:{position,code:number}}:{debounce:number}
 return overlay(snapshot,patch)
}
