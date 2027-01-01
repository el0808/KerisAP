import {createStudio,room,foldButton,hotDeck,quickCard} from './studio.js'
import {createEditor,sameDevice} from './editor'
import {practiceActions} from './mac-actions'
import {inspections} from './inspection'
import {confirmChange} from './confirmation'
import {connectionName} from './equipment'
import {localPreferences} from './preferences'
import {canEdit,changes,usesColor,sameOriginal} from './draft'
import {pageView,logoPalette} from './page-views.js'
import thumbnail from './keris-top.webp'
import {feature,visiblePages,keyNames,kerisAP} from './features'
import {applyTheme} from './appearance'
import {icon,emblem} from './artwork.js'
import {makeViewer} from './renderer.js'
import {mountPickers} from './pickers.js'
import {performanceView,logDpi} from './performance.js'
import {allowsEdit,confirmProfile,individualEdit} from './practice.js'
import {btn,toggle,group} from './controls.js'

import {percentage, traffic, liveFooter, emptyPage, readings} from './readings.js'
// Static top view never follows the 3D camera.
function createThumbnail(){
 const image=new Image()
 image.alt=''
 image.src=thumbnail
 return image
}

export function mountPanel(root, {demo,refresh,submit,startNewSession}) {
let snapshot,viewer,checkingTimeout,thumbnailSurface
const shell=root.querySelector('.shell')
const local=demo?null:localPreferences(shell)
const lifetime=new AbortController()
const on=(target,event,handler,capture=false)=>target.addEventListener(event,handler,{capture,signal:lifetime.signal})
const {decorate,closePick,syncPick,reposition}=mountPickers({root,shell,on,finishDpi:(...args)=>finishDpi(...args)})
const tints=['#ff1236','#ffad47','#fedb5b','#60dfa0','#5bafff','#c494ff','#f2f3fc','#00dffb']
const deviceName=kerisAP.name
const devicePlate='<span class="label">'+deviceName+'</span>'
const clone=x=>JSON.parse(JSON.stringify(x))
const s={batteryPct:null,tab:demo?feature.buttons:feature.performance,mapKey:1,checked:[false],details:[false],prefs:false,drafts:[],saved:[],login:false,alert:demo}
shell.dataset.readonly=String(!demo)
let design=applyTheme(shell,'standard')
const get=()=>s.drafts[0]??inspection?.value?.logo
const changed=()=>JSON.stringify(get())!==JSON.stringify(s.saved[0])
const reset=values=>{s.saved=[snapshot.settings];s.drafts=[clone(values)]}
const editor=demo?null:createEditor({
 submit,device:()=>snapshot,settings:get,base:()=>s.saved[0],reset,render:draw,feedback:updateFoot
})
const mac=demo?null:practiceActions(shell.parentElement,()=>snapshot,draw)
const inspection=demo?null:inspections(shell.parentElement,()=>snapshot,draw)
const can=(key,index)=>demo||!editor.locked&&allowsEdit(snapshot,get(),key,index)
const stage=()=>editor?.stage()
const confirmed=()=>snapshot?.settings

const {perf,editDpi,updateDpi,finishDpi,editing,syncStage,syncSelection}=performanceView({demo,s,get,shell,on,updateFoot,can,confirmed,stage})
const studio=createStudio({s,shell,device:()=>snapshot,viewer:()=>viewer,draw,finishDpi,closePick,on})
const checking=[false]
function restoreLogo(){
 const settings=get(),original=confirmed()
 for(const key of ['light','color','intensity'])settings[key]=original[key]
}
function setLogoMode(mode){
 const settings=get()
 // The off report has no usable color or brightness. Leave live values and
 // deliberate zero levels alone when switching between active modes.
 if(mode==='off'&&confirmed().light==='off')return restoreLogo()
 if(settings.light==='off'&&mode!=='off'){
  settings.intensity=100
  if(demo)settings.hue=0
  else settings.color=tints[0]
 }
 settings.light=mode
}
function syncPreview(){
 const actions=shell.querySelector('[data-logo-preview]')
 if(!actions)return
 const pending=changes(confirmed(),get()).light
 const start=actions.querySelector('[data-do=previewLogo]')
 const end=actions.querySelector('[data-do=undoLogo]')
 if(start)start.hidden=!!pending
 if(end)end.hidden=!pending
 actions.querySelector('[data-trigger-note]').hidden=get().light!=='react'
}
function forms(){
 const actions=!demo&&snapshot.practiceActions&&!changed()&&!editor.locked?mac:null
 return pageView({demo,s,m:get(),snapshot,can,perf,checking,tints,selected:s.mapKey,observation:inspection?.value,actions})
}
function markers(){
 return s.tab===feature.buttons?keyNames.map((n,i)=>btn('locate',i+1,(i+1)+'<span class="markLeader" aria-hidden="true"></span>',s.mapKey===i+1,'data-mark="'+(i+1)+'" aria-label="高亮'+n+'"')).join(''):''
}
function art(){
 return '<div class="renderSlot">'+markers()+'</div>'+hotDeck
}
function updateModel(){viewer.move()}
function footer(message){
 if(!demo)return liveFooter(snapshot)
 if(s.tab===feature.firmware){
 const busy=checking[0]
 return '<div class="status">模拟检查固件</div><div class="actions fwActions">'+btn('checkFW',0,busy?'检查中…':s.checked[0]?'重新检查':'检查更新',undefined,'class="apply" '+(busy?'disabled':''))+'</div>'
 }
 const dirty=changed()
 const status=message||''
 return '<div class="status" role="status">'+status+'</div><div class="actions">'+btn('undo',0,'还原',undefined,dirty?'':'disabled')+btn('apply',0,'应用',undefined,'class="apply" '+(dirty?'':'disabled'))+'</div>'
}
function updateFoot(message){
 if(!demo&&s.tab===feature.lighting)syncPreview()
 const footer=shell.querySelector('footer')
 if(!footer||demo&&s.tab===feature.firmware)return
 const status=footer.querySelector('.status')
 const edit=editing()
 const dirty=changed()||Boolean(edit&&edit.start!==edit.value)
 const invalid=Boolean(edit?.invalid)
 const view=editor?.state(edit,s.tab===feature.lighting)
 status.textContent=invalid?'请输入 100–36,000，步进 50':message||view?.status||''
 status.dataset.error=String(invalid||!!view?.conflict)
 footer.querySelector('[data-do=undo]').disabled=!!view?.busy||!dirty&&!edit&&!view?.conflict
 const apply=footer.querySelector('[data-do=apply]')
 apply.disabled=invalid||!dirty||!demo&&!view?.apply
 const reason=invalid?status.textContent:view?.reason
 if(apply.disabled&&reason){
  apply.title=reason
  apply.setAttribute('aria-description',reason)
 }else{
  apply.removeAttribute('title')
  apply.removeAttribute('aria-description')
 }

}
function updateSource(){
 const label=shell.querySelector('.sourceLabel')
 if(label)label.textContent=[connectionName(snapshot.connection),snapshot.capabilities.power&&snapshot.charging?'充电中':''].filter(Boolean).join(' · ')
}
function syncBattery(){
 updateSource()
 shell.dataset.unknown=String(s.batteryPct==null)
 // The display threshold is independent of the device warning preference.
 s.lowCharge=s.batteryPct!=null&&s.batteryPct<=kerisAP.lowBattery
 shell.dataset.low=String(s.lowCharge)
 root.querySelectorAll('[data-pct]').forEach(n=>n.textContent=percentage(s.batteryPct))
 const meter=shell.querySelector('.batteryTrack meter')
 if(meter&&s.batteryPct!=null){
  meter.value=s.batteryPct
  meter.nextElementSibling.style.width=s.batteryPct+'%'
 }
}
function chargeLabel(){
 return snapshot.capabilities?.power===false?'':'<span class="pct" data-pct>'+percentage(s.batteryPct)+'</span>'
}
function deviceTabs(){
 return visiblePages(snapshot.capabilities)
  .map(({label,title,index})=>btn('tab',index,title,s.tab===index,'aria-label="'+label+'"')).join('')
}
function syncSnap(){
 const snap=shell.querySelector('[data-field="snap"]')
 if(snap)snap.disabled=!can('snap')
}
function modelStage(show=true){
 const model=show?`<svg class="eye" viewBox="0 0 128 69" fill="currentColor" aria-hidden="true"><path d="${emblem}"/></svg>
 <div class="art">${art()}</div>`:''
 return room+'<div class="stage"'+(show?' aria-label="'+deviceName+'"':'')+'>'+model+'</div>'
}
function attachViewer(){
 viewer??=makeViewer({s,get,shell,design,tints,on,overview:studio.overview,canSpot:studio.canSpot,showQuick:studio.showQuick,hideQuick:studio.hideQuick})
 viewer.attach()
}
function panelBody(message){
 const prefs=!demo?(s.prefs?local.view(snapshot.replay)+readings(-1,snapshot):''):'<div class="appPrefs"><h1>偏好设置</h1>'+group(toggle('登录时启动 Squire','login',s.login)+toggle('显示低电量通知','alert',s.alert))+'<small>预览中的选择不会更改系统设置。</small></div>'
 const quick=s.quick>=0
 return `<div class="forms ${s.tab===feature.performance&&!s.prefs?'isPerf':s.prefs&&!demo?'localPrefs':''}">${quick?'':s.prefs?prefs:forms()}</div>${s.prefs||quick?'':'<footer>'+footer(message)+'</footer>'}`
}
function showTab(message){
 closePick()
 const slot=shell.querySelector('.renderSlot')
 slot.querySelectorAll('[data-mark]').forEach(mark=>mark.remove())
 slot.insertAdjacentHTML('beforeend',markers())
 const main=shell.querySelector('main')
 for(const tab of main.querySelectorAll('[data-do=tab]')){
  tab.setAttribute('aria-pressed',String(Number(tab.dataset.v)===s.tab))
 }
 main.querySelector('.forms').remove()
 main.querySelector('footer').remove()
 main.insertAdjacentHTML('beforeend',panelBody(message))
 syncPanel(message)
}
function draw(message){
 closePick()
 const prefsButton=btn('prefs',0,icon('tune',18)+'偏好设置',s.prefs,'class="prefs"')
 const backButton=btn('back',0,icon('back')+'返回设备')
 if(!snapshot.online){
  const display=inspection.value?.logo&&!s.prefs
  shell.innerHTML=emptyPage(snapshot,editor.offlineWarning,prefsButton,inspection.value,modelStage(!!display))
  studio.sync()
  if(display){
   s.batteryPct=inspection.value.battery
   syncBattery()
   attachViewer()
  }else viewer?.stop()
  if(s.prefs){
   shell.querySelector('main').innerHTML='<nav>'+backButton+'</nav><div class="forms localPrefs">'+local.view(snapshot.replay)+'</div>'
   local.sync()
  }
  return
 }
 const items=btn('dev',0,'<span class="thumb"><span data-mouse-thumbnail></span></span>'+devicePlate+chargeLabel(),!s.prefs,'class="choice"')
 const source=demo?'':'<small class="sourceLabel"></small>'
 const quick=s.quick>=0
 const nav=quick?'':s.prefs?backButton:deviceTabs()
 const quickPanel=quick?quickCard({s,m:get(),rates:snapshot.capabilities.rates,can,forms,footer:footer(message)}):''
 const sample=!demo&&snapshot.settings.generation?'离线体验':'回放'
 const layout=`<aside aria-label="我的设备">${traffic}${items}${source}${demo?'<small class="sample">演示</small>':snapshot.replay?'<small class="sample">'+sample+'</small>':''}
 ${prefsButton}</aside>
 ${modelStage()}
 ${s.prefs?'':foldButton}
 <main id="keris-options"><nav aria-label="设备设置">${nav}</nav>
 ${panelBody(message)}</main>
 ${quickPanel}`
 shell.innerHTML=layout
 studio.sync()
 thumbnailSurface??=createThumbnail()
 shell.querySelector('[data-mouse-thumbnail]').appendChild(thumbnailSurface)
 syncPanel(message)
}
function syncPanel(message){
 if(!demo){
  if(s.prefs)local.sync()
  syncSnap()
  updateFoot(message)
 }
 decorate(shell)
 syncBattery()
 attachViewer()
}
on(root,'click',ev=>{
 const el=ev.target.closest('button[data-do]')
 if(!el||el.disabled)return
 const k=el.dataset.do,v=Number(el.dataset.v),m=get()
 if(['press','restore','revoke'].includes(k)){
  if(!demo&&snapshot.practiceActions&&!editor.locked&&!changed()&&v===s.mapKey)void mac.invoke(v,k)
  return
 }
 if(k==='inspect'){
  if(!demo&&!editor.busy)void inspection.read()
  return
 }
 if(k==='newSession'){
  if(demo||!snapshot.canStartNewSession||editor.busy)return
  const target=snapshot
  void confirmChange(shell.parentElement,'开始新的设备会话？','上次操作的结果未确认。继续将丢弃旧草稿并重新读取当前设备，不会重试、撤销或确认旧设备的修改。','开始新会话').then(async yes=>{
   if(!yes||target!==snapshot||lifetime.signal.aborted)return
   editor.review(await startNewSession(target))
  })
  return
 }
 if(!demo&&s.prefs&&k==='checkForUpdates')return local.checkForUpdates()
 if(k==='spot'){studio.showQuick(v);return}
 if(k==='dismiss'){studio.hideQuick();return}
 if(k==='fold'){studio.fold();return}
 if(k==='prefs'||k==='back'||k==='dev'){
  if(studio.preferences(k==='prefs')&&s.prefs)local?.load()
  return
 }
 if(!demo&&(!snapshot.online||!['locate','tab','active','edit','rate','apply','undo','angle','hue','previewLogo','undoLogo'].includes(k)))return
 if(k==='previewLogo'||k==='undoLogo'){
  if(demo||s.tab!==feature.lighting||!can('light')||el.hidden)return
  const original=confirmed()
  if(k==='previewLogo'){
   if(original.light!=='off'||!snapshot.capabilities.lightModes.includes('static'))return
   setLogoMode('static')
  }else restoreLogo()
  stage()
  draw()
  return
 }
 if(k==='angle'&&(!can('angle')||![-1,1].includes(v)))return
 if(k==='hue'&&(!can('light')||!tints[v]||!demo&&!usesColor(m.light)))return
 if(k==='rate'&&(!can('rate')||!snapshot.capabilities.rates.includes(v)||v===m.rate))return
 if(k==='active'&&(!can('activeStage')||!Number.isInteger(v)||v<0||v>3))return
 let message
 if(k==='locate'){chooseKey(v);return}
 if(k==='edit'){editDpi(el);return}
 if(k==='active'&&m.active===v)return
 if(editing()&&!finishDpi(k!=='undo'))return
 if(k==='apply'&&!demo){editor.apply();return}
 if(k==='angle')m.angle=Math.max(-20,Math.min(m.angle+v,20))
 if(k==='details')s.details[0]=!s.details[0]
 if(k==='checkFW'){
  const idx=0
  if(checking[idx])return
  checking[idx]=true
  checkingTimeout=setTimeout(()=>{
   checking[idx]=false
   s.checked[idx]=true
   if(!s.prefs&&s.tab===feature.firmware)draw()

  },800)
 }
 if(k==='tab'&&studio.canSpot(v)){s.tab=v;s.orbit=null}
 if(k==='rate'||k==='active'||k==='hue'&&demo)m[k]=v
 if(k==='hue'&&!demo)m.color=tints[v]
 if(k==='hue'&&m.light==='off')m.light='static'

 if(['active','rate','angle','hue'].includes(k))stage()
 if(k==='undo'){
  if(!demo){s.saved[0]=snapshot.settings;editor.stage(true)}
  s.drafts[0]=clone(s.saved[0])
  message=demo?'已还原预览':editor.offlineWarning||'已还原草稿'
 }
 if(k==='apply'){s.saved[0]=clone(m);message='已应用到预览'}
 const focus=el.matches(':focus-visible')
 if(k==='tab'&&!s.prefs&&s.quick<0)showTab(message)
 else draw(message)

 if(focus)shell.querySelector('button[data-do="'+k+'"][data-v="'+v+'"]')?.focus({preventScroll:true})
})
on(root,'input',ev=>{
 if(!demo&&!(ev.target.dataset.field==='dpi'||ev.target.dataset.field==='intensity'&&can('light')))return
 const el=ev.target,k=el.dataset.field,m=get()
 if(el.type!=='range')return
 el.style.setProperty('--pct',100*(el.valueAsNumber-Number(el.min))/(Number(el.max)-Number(el.min))+'%')
 if(k==='batteryPct'){
  s.batteryPct=el.valueAsNumber
  syncBattery()

  viewer.queue()
  return
 }
 if(k==='dpi'){
  updateDpi(Math.round(2*Math.pow(360,el.valueAsNumber/10000))*50)
  return
 }
 if(k==='intensity'){
  if(m.light==='off'&&el.valueAsNumber>0&&(demo||snapshot.capabilities.lightModes.includes('static'))){
   setLogoMode('static')
   const field=shell.querySelector('[data-field="light"]')
   field.value=m.light
   syncPick(field)
   // Do not replace the slider mid-drag.
   shell.querySelector('.palette').innerHTML=logoPalette(m,tints,demo)
  }
  m.intensity=el.valueAsNumber
  shell.querySelector('[data-output="intensity"]').textContent=m.intensity+'%'
  updateModel()
 }
 updateFoot()
})
on(root,'change',ev=>{
 const el=ev.target,k=el.dataset.field,m=get()
 if(!demo){
  if(s.prefs){
   if(el.type==='checkbox')local.toggle(k,el.checked)
   return
  }
  if(el.type==='range'){
   if(k==='dpi'&&!editing()||k==='intensity'&&can('light'))stage()
   updateFoot()
   return
  }
  if(k==='profile'){
   const next=Number(el.value)
   el.value=String(snapshot.profile)
   syncPick(el)
   if(can('profile'))void confirmProfile(shell.parentElement,next,snapshot,()=>snapshot,editor)
   return
  }
  if(k==='debounce'||/^b[1-5]$/.test(k)){
   if(k!=='debounce'&&snapshot.practiceActions&&!changed()){
    const position=Number(k[1]),action=el.value.startsWith('mac:')?el.value.slice(4):null
    const active=mac.active(position)
    if((active||action)&&can('button',position)){
     el.value=active?'mac:'+active:String(m.buttons[position-1].code)
     syncPick(el)
     void mac.invoke(position,action?'enable':'restore',action)
     return
    }
   }
   const edited=individualEdit(snapshot,k,Number(el.value),can)
   if(edited){
    if(k!=='debounce')s.mapKey=Number(k[1])
    reset(edited)
    stage()
   }
   draw()
   return
  }
  if(!['light','low','idle','snap'].includes(k)||!can(k))return
 }
 if(!k)return
 if(el.type==='range')return
 if(k==='light'){
  if(!demo&&!snapshot.capabilities.lightModes.includes(el.value))return
  setLogoMode(el.value)
  stage()
  draw()
  return
 }
 if(el.type==='checkbox')el.closest('label').querySelector('.stateLabel').textContent=el.checked?'开':'关'
 if(k==='login'||k==='alert'){s[k]=el.checked;return}
 m[k]=el.type==='checkbox'?el.checked:typeof m[k]==='number'?Number(el.value):el.value
 if(el.tagName==='SELECT')syncPick(el)
 if(!demo)stage()
 updateFoot()
})
if(!demo){
 const review=ev=>{
  ev?.preventDefault()
  if(editor.busy||shell.parentElement.querySelector('dialog[open]'))return
  void refresh().then(next=>editor.review(next))
 }
 on(window,'keris:refresh',review)
 on(window,'keydown',ev=>{
  if(!ev.metaKey||ev.altKey||ev.ctrlKey||ev.shiftKey||ev.key.toLowerCase()!=='r')return
  ev.preventDefault()
  if(!ev.repeat)review()
 },true)
}
on(root,'keydown',ev=>{
 if(ev.key==='Escape'&&editing()){ev.preventDefault();finishDpi(false,true);return}
 if(ev.target.dataset.field==='dpi'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key)){
  ev.preventDefault()
  const m=get(),direction=['ArrowRight','ArrowUp'].includes(ev.key)?1:-1
  const n=Math.max(100,Math.min(36000,(editing()?.value??m.dpi[m.active])+50*direction))
  updateDpi(n)
  ev.target.value=Math.round(logDpi(n)*10000)
  if(!editing())stage()

 }
})
function chooseKey(position){
 viewer.choose(position)
 const actions=shell.querySelector('[data-mac-actions]')
 if(actions)actions.innerHTML=mac.view(s.mapKey)
}
on(root,'focusin',ev=>{
 const row=ev.target.closest('[data-maprow]')
 if(row)chooseKey(Number(row.dataset.maprow))

})

function update(next){
 const previous=snapshot
 const hadActions=mac?.observe(next)
 const hadInspection=!!inspection?.value
 inspection?.clear()
 const values=demo?next.settings:editor.reconcile(previous,next,editing())
 // Reconcile drafts first. Only reuse the controls on the same device
 // with the same permissions, fields and available actions.
 const compatible=!demo&&!hadActions&&!hadInspection&&!editor.locked&&previous?.inspectionRoute===next.inspectionRoute&&sameDevice(previous,next)&&
  (previous.battery==null)===(next.battery==null)&&
  JSON.stringify(previous.bindings)===JSON.stringify(next.bindings)&&
  previous.firmware===next.firmware&&previous.receiverFirmware===next.receiverFirmware&&
  JSON.stringify(previous.capabilities)===JSON.stringify(next.capabilities)
 const incoming=compatible&&JSON.stringify(next.settings)
 const stable=compatible&&JSON.stringify(previous.settings)===incoming&&
  JSON.stringify(get())===JSON.stringify(values)
 const stageOnly=compatible&&!stable&&!editing()&&!changed()&&
  previous.settings.active!=null&&next.settings.active!=null&&previous.settings.active!==next.settings.active&&
  canEdit(previous,'dpi',previous.settings.active)===canEdit(next,'dpi',next.settings.active)&&
  JSON.stringify({...previous.settings,active:next.settings.active})===incoming&&
  JSON.stringify(values)===incoming
 if(stable||stageOnly){
  snapshot=next
  if(stageOnly){
   reset(values)
   syncSelection()
  }
  if(previous.battery!==next.battery){
   s.batteryPct=next.battery
   syncBattery()
   if(s.tab===feature.power||get().light==='battery')viewer.queue()
  }
  if(previous.charging!==next.charging)updateSource()
  if(previous.persistenceWarning!==next.persistenceWarning)updateFoot()
  return
 }
 const preserve=editing()&&sameDevice(previous,next)&&
  canEdit(next,'dpi',editing().index)&&editor?.mayKeepInput&&
  sameOriginal(previous.settings,next.settings,{},editing().index)
 if(!preserve)finishDpi(false)
 snapshot=next
 if(!sameDevice(previous,next))studio.reset()
 if(preserve){
  const old=get()
  if(values)reset(values)
  syncStage(forms())
  decorate(shell.querySelector('.forms'))
  syncSnap()
  s.batteryPct=next.battery
  if(previous.capabilities.power!==next.capabilities.power){
   shell.querySelector('nav').innerHTML=deviceTabs()
   const item=shell.querySelector('.choice')
   item.querySelector('[data-pct]')?.remove()
   item.insertAdjacentHTML('beforeend',chargeLabel())
  }
  syncBattery()
  const m=get()
  if(old.light!==m.light||old.intensity!==m.intensity||old.color!==m.color||
   m.light==='battery'&&previous.battery!==next.battery)viewer.queue()
  updateFoot()
  return
 }
 closePick()
 if(!snapshot.online){
  viewer?.stop()
  s.drafts=[]
  s.saved=[]
  s.batteryPct=null
  s.mapKey=1
  s.tab=feature.performance
  draw()
  return
 }
 if(!studio.canSpot(s.tab)){studio.reset();s.tab=feature.performance}
 if(previous?.online&&previous.id!==snapshot.id){s.mapKey=1;s.prefs=false;s.tab=feature.performance}
 s.batteryPct=snapshot.battery
 if(values)reset(values)
 if(demo)design=applyTheme(shell,snapshot.theme)
 draw()
}
const resize=new ResizeObserver(()=>{studio.size();viewer?.queue();reposition()})
resize.observe(shell)
return {update, dispose(){
 viewer?.dispose()
 inspection?.clear()
 mac?.dispose()
 local?.dispose()
 editor?.dispose()
 lifetime.abort()
 resize.disconnect()
 closePick()
 clearTimeout(checkingTimeout)
}}
}
