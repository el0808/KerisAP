import {feature} from './features'
import {btn, pair, toggle} from './controls.js'
import {icon} from './artwork.js'
import {fieldHint} from './field-issues'
import './field-issues.css'
export const logDpi=n=>Math.log(n/100)/Math.log(360)
export function performanceView({demo,s,get,shell,on,updateFoot,can,confirmed,stage}) {
const place=n=>'style="--x:'+(100*logDpi(n))+'%"'
function stageState(m,index){
 const active=m.active===index
 const current=!demo&&confirmed()?.active===index
 const detail=m.stageDetails[index]
 const title=[m.dpi[index]==null?detail.reason:'',!detail.color?fieldHint(m,['dpiColors']):'',
  current&&!active?'设备当前档':''].filter(Boolean).join(' · ')
 return {active,current,title}
}
function colorHint(m){
 const issue=fieldHint(m,['dpiColors'])
 if(!issue||demo)return ''
 const missing=m.stageDetails.flatMap((d,i)=>d.color?[]:[i+1])
 const scope=missing.length<4?'第 '+missing.join('、')+' 档的':''
 return scope+issue+'，暂不能编辑 DPI'
}
function perf(m,profile,rateOptions,extra={}){
 const n=m.dpi[m.active]
 const actual=confirmed()?.active
 const pending=!demo && actual!==m.active
 const chosen=m.dpi.map((x,i)=>{
  const {active,current,title}=stageState(m,i)
  const pen=can('dpi',i)?btn('edit',i,icon('pen',13),undefined,'class="pencil" aria-label="编辑第 '+(i+1)+' 档 DPI"'):''
  const {pair:xy,color,reason}=m.stageDetails[i]
  const value=x??(xy?xy.join(' × '):'—')
  const marker=color?'<i data-dpi-color style="background:'+color+'"></i>':''
  const digit=x==null&&xy?'digit axes':'digit'
  const issue=x==null?'<small class="stageIssue">'+reason+'</small>':''
  const label='<span class="'+digit+'">'+value+'</span><small>'+marker+'第 '+(i+1)+' 档</small>'+issue
  const tooltip=title?' title="'+title+'"':''
  const markerAttr=current?'aria-current="true" ':''
  const disabled=can('activeStage')?'':'disabled '
  const description=title?' aria-description="'+title+'"':''
  return '<div class="slope '+(active?'active':'')+'"'+tooltip+'>'+btn('active',i,label,active,markerAttr+disabled+'class="'+(x>=10000?'long':'')+'" aria-label="第 '+(i+1)+' 档，'+(value==='—'?reason:value)+' DPI"'+description)+pen+'</div>'
 }).join('')
 const majors=[100,500,1000,5000,10000,36000]
 let ticks=[100,200,300,400,500,600,700,800,900,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,15000,20000,25000,30000,35000,36000]
 const track='<div class="scaleLine" aria-hidden="true">'+ticks.map(d=>'<i '+place(d)+' class="'+(majors.includes(d)?'big':'')+'"></i>').join('')+m.dpi.map((x,j)=>x==null?'':'<b data-stage="'+j+'" '+place(x)+' class="'+(j===m.active?'current':'')+'"></b>').join('')+'</div>'
 const labels=majors.map(d=>'<span aria-hidden="true" data-width="'+(d===5000?'5k':d===10000?'10k':'')+'" class="tickText '+(d===100?'start':d===36000?'end':d===5000||d===500?'minorLabel':'')+'" '+place(d)+'>'+d.toLocaleString('en-US')+'</span>').join('')
 const slide='<div class="ruler">'+track+labels+(can('dpi',m.active)?'<input aria-label="当前档 DPI"  type="range" data-field="dpi" min="0" max="10000" step="1" value="'+Math.round(10000*logDpi(n))+'" aria-valuetext="'+n+' DPI">':'')+'</div>'
 const rates=rateOptions.map(h=>'<div class="slope '+(m.rate===h?'active':'')+'">'+btn('rate',h,'<span class="digit">'+h+'</span><small>'+(1000/h)+' ms</small>',m.rate===h,(can('rate')?'':'disabled ')+'aria-label="'+h+' Hz，'+(1000/h)+' ms"')+'</div>').join('')
 const spin=(i)=>btn('angle',i,icon(i===1?'plus':'minus',16),undefined,'aria-label="'+(i===1?'增大':'减小')+'角度" '+(!can('angle')||m.angle===i*20?'disabled':''))
 const hint=reason=>reason?'<span class="hint">'+reason+'</span>':''
 const angle='<div class="row angle"><span>角度调整</span>'+hint(m.fieldIssues.angle)+'<div class="step">'+spin(-1)+'<output aria-label="当前角度">'+(m.angle>0?'+':'')+(m.angle??'—')+'°</output>'+spin(1)+'</div></div>'
 const target=actual==null?fieldHint(m,['activeStage'])+' · ':pending?'当前 '+(actual+1)+' 档 → '+(m.active+1)+' 档 · ':''
 const config=demo?'':extra.config?'<div class="configPicker">'+hint(target)+extra.config+'</div>':hint(target+(profile==null?fieldHint(m,['profile']):'配置 '+profile))
 const colors='<small class="dpiIssue" role="status">'+colorHint(m)+'</small>'
 const snap=m.snap==null?'<div class="row snap"><span>直线修正</span>'+hint(m.fieldIssues.snap)+'</div>':toggle('直线修正','snap',m.snap)
 return pair('DPI 灵敏度',config)+'<div class="values tiles">'+chosen+'</div>'+colors+slide+
  '<div class="pair rateTitle"><h2>回报率 Hz</h2>'+hint(m.fieldIssues.rate)+'</div><div class="tiles seg">'+rates+'</div>'+snap+angle+(extra.debounce??'')
}

let dpiEditor=null
// Project the same controls as a full draw, but never detach the live input
// or its slider. Detaching a focused input can trigger a blur and a draft.
function syncStage(html){
 const form=shell.querySelector('.forms.isPerf')
 const next=document.createElement('template')
 next.innerHTML=html
 const {slot,index,value,field}=dpiEditor
 const replace=(current,fresh)=>{
  if(!current.isEqualNode(fresh))current.replaceWith(fresh)
 }
 for(const selector of ['.pair:first-child','.dpiIssue','.rateTitle','.seg','.snap','.angle','.scaleLine']){
  replace(form.querySelector(selector),next.content.querySelector(selector))
 }
 const range=form.querySelector('[data-field="dpi"]')
 const nextRange=next.content.querySelector('[data-field="dpi"]')
 if(range&&!nextRange){
  if(range===document.activeElement)field.focus({preventScroll:true})
  range.remove()
 }else if(nextRange&&!range)form.querySelector('.ruler').append(nextRange)
 const tiles=form.querySelectorAll('.values .slope')
 next.content.querySelectorAll('.values .slope').forEach((fresh,i)=>{
  if(tiles[i]!==slot)return replace(tiles[i],fresh)
  slot.className=fresh.className
  if(fresh.title)slot.title=fresh.title
  else slot.removeAttribute('title')
  const button=fresh.querySelector('[data-do=active]')
  button.hidden=true
  replace(slot.querySelector('[data-do=active]'),button)
 })
 syncSlider(index,value)
}
// Only used for a confirmed stage transition with no local edits.
function syncSelection(){
 const {active,dpi}=get()
 for(const button of shell.querySelectorAll('[data-do="active"]')){
  const selected=Number(button.dataset.v)===active
  button.setAttribute('aria-pressed',String(selected))
  const tile=button.closest('.slope')
  if(!tile)continue
  tile.classList.toggle('active',selected)
  if(selected)button.setAttribute('aria-current','true')
  else button.removeAttribute('aria-current')
 }
 syncSlider(active,dpi[active])
}
function syncSlider(index,value) {
 const range=shell.querySelector('[data-field="dpi"]')
 if(range&&value!=null){
  range.value=String(Math.round(10000*logDpi(value)))
  range.setAttribute('aria-valuetext',value+' DPI')
  range.setAttribute('aria-label',dpiEditor?'第 '+(index+1)+' 档 DPI':'当前档 DPI')
 }
 shell.querySelectorAll('.scaleLine b').forEach(tick=>{
  const match=value!=null&&Number(tick.dataset.stage)===index
  tick.classList.toggle('current',match)
  if(match)tick.style.setProperty('--x',logDpi(value)*100+'%')
 })
}
function commitValue(index,value){
 get().dpi[index]=value
 const button=shell.querySelector('[data-do="active"][data-v="'+index+'"]')
 button.classList.toggle('long',value>=10000)
 button.querySelector('.digit').textContent=value
 button.setAttribute('aria-label','第 '+(index+1)+' 档，'+value+' DPI')
 syncSlider(index,value)
}
function updateDpi(value){
 if(dpiEditor){
  dpiEditor.field.value=String(value)
  previewDpi()
 }else{
  const index=get().active
  if(!can('dpi',index))return
  commitValue(index,value)
  updateFoot()
 }
}
function previewDpi(){
 if(!dpiEditor)return
 const {field,index}=dpiEditor
 const raw=field.value
 const value=Number(raw)
 const valid=/^\d{3,5}$/.test(raw)&&value>=100&&value<=36000&&value%50===0
 field.dataset.digits=String(Math.min(5,raw.length))
 field.setAttribute('aria-invalid',String(!valid))
 dpiEditor.invalid=!valid
 if(valid){
  field.setAttribute('aria-valuenow',String(value))
  dpiEditor.value=value
  syncSlider(index,value)
 }else field.removeAttribute('aria-valuenow')
 updateFoot()
}
function finishDpi(save,refocus=false){
 if(!dpiEditor)return true
 if(save && dpiEditor.invalid){
  dpiEditor.field.focus({preventScroll:true})
  updateFoot()
  return false
 }
 const {slot,card,index,start,value}=dpiEditor
 dpiEditor=null
 card.remove()
 for(const button of slot.querySelectorAll('button'))button.hidden=false
 slot.removeAttribute('data-editing')
 if(shell.contains(slot)){
  commitValue(index,save?value:start)
  const m=get()
  // An unreadable current stage has no tick. Clear the preview marker too.
  if(index!==m.active)syncSlider(m.active,m.dpi[m.active])
  if(save&&value!==start)stage()
  if(refocus)slot.querySelector('.pencil').focus({preventScroll:true})
  updateFoot()
 }
 return true
}
function editDpi(pencil){
 if(dpiEditor||s.prefs||s.tab!==feature.performance)return
 const slot=pencil.closest('.values .slope')
 const index=Number(pencil.dataset.v)
 if(!slot||!can('dpi',index))return
 const start=get().dpi[index]
 const card=document.createElement('div')
 card.className='dpiEdit edit-inline'
 card.innerHTML='<label class="tileInk"><input class="dpiTyped" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" role="spinbutton" aria-label="第 '+(index+1)+' 档 DPI 数值" aria-valuemin="100" aria-valuemax="36000" aria-valuenow="'+start+'" data-digits="'+String(start).length+'" value="'+start+'"><span class="dpiUnit" aria-hidden="true">DPI</span></label>'
 slot.dataset.editing='inline'
 for(const button of slot.querySelectorAll('button'))button.hidden=true
 slot.appendChild(card)
 const field=card.querySelector('input')
 dpiEditor={card,field,slot,start,value:start,index,invalid:false}
 field.addEventListener('input',previewDpi)
 field.addEventListener('keydown',ev=>{
  if(ev.isComposing||!dpiEditor)return
  if(ev.key==='Escape'||ev.key==='Enter'){
   ev.preventDefault()
   finishDpi(ev.key==='Enter',true)
  }else if(ev.key==='ArrowUp'||ev.key==='ArrowDown'){
   ev.preventDefault()
   updateDpi(Math.min(36000,Math.max(100,dpiEditor.value+(ev.key==='ArrowUp'?50:-50))))
   field.select()
  }
 })
 field.addEventListener('blur',ev=>{
  if(dpiEditor?.field!==field || ev.relatedTarget?.matches('[data-field="dpi"]'))return
  if(!dpiEditor.invalid)finishDpi(true)
 })
 field.focus({preventScroll:true})
 field.select()
 syncSlider(index,start)
 updateFoot()
}
on(document,'pointerdown',ev=>{
 if(!dpiEditor||dpiEditor.slot.contains(ev.target))return
 if(ev.target.closest?.('[data-field="dpi"]'))return
 if(!finishDpi(!ev.target.closest?.('[data-do="undo"]')))ev.preventDefault()
},true)
return {perf, editDpi, updateDpi, finishDpi, syncStage, syncSelection, editing:()=>dpiEditor}
}
