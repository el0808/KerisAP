import {feature} from './features'
import {btn, pair, toggle} from './controls.js'
import {icon} from './artwork.js'
export const logDpi=n=>Math.log(n/100)/Math.log(360)
export function performanceView({demo,s,get,shell,on,updateFoot}) {
const place=n=>'style="--x:'+(100*logDpi(n))+'%"'
function perf(m,profile,rateOptions){
 const n=m.dpi[m.active]
 const chosen=m.dpi.map((x,i)=>{
  const active=m.active===i
  const pen=demo&&active?btn('edit',i,icon('pen',13),undefined,'class="pencil" aria-label="编辑第 '+(i+1)+' 档 DPI"'):''
  const {pair:xy,color,reason}=m.stageDetails[i]
  const value=x??(xy?xy.join(' × '):'—')
  const marker=color?'<i data-dpi-color style="background:'+color+'"></i>':''
  const digit=x==null&&xy?'digit axes':'digit'
  const label='<span class="'+digit+'">'+value+'</span><small>'+marker+'第 '+(i+1)+' 档</small>'
  const title=x==null?' title="'+reason+'"':''
  return '<div class="slope '+(active?'active':'')+'"'+title+'>'+btn('active',i,label,active,'class="'+(x>=10000?'long':'')+'" aria-label="第 '+(i+1)+' 档，'+(value==='—'?reason:value)+' DPI"')+pen+'</div>'
 }).join('')
 const majors=[100,500,1000,5000,10000,36000]
 let ticks=[100,200,300,400,500,600,700,800,900,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,15000,20000,25000,30000,35000,36000]
 const track='<div class="scaleLine" aria-hidden="true">'+ticks.map(d=>'<i '+place(d)+' class="'+(majors.includes(d)?'big':'')+'"></i>').join('')+m.dpi.map((x,j)=>x==null?'':'<b '+place(x)+' class="'+(j===m.active?'current':'')+'"></b>').join('')+'</div>'
 const labels=majors.map(d=>'<span aria-hidden="true" data-width="'+(d===5000?'5k':d===10000?'10k':'')+'" class="tickText '+(d===100?'start':d===36000?'end':d===5000||d===500?'minorLabel':'')+'" '+place(d)+'>'+d.toLocaleString('en-US')+'</span>').join('')
 const slide='<div class="ruler">'+track+labels+(demo?'<input aria-label="当前档 DPI" type="range" data-field="dpi" min="0" max="10000" step="1" value="'+Math.round(10000*logDpi(n))+'" aria-valuetext="'+n+' DPI">':'')+'</div>'
 const rates=rateOptions.map(h=>'<div class="slope '+(m.rate===h?'active':'')+'">'+btn('rate',h,'<span class="digit">'+h+'</span><small>'+(1000/h)+' ms</small>',m.rate===h,'aria-label="'+h+' Hz，'+(1000/h)+' ms"')+'</div>').join('')
 const spin=(i)=>btn('angle',i,icon(i===1?'plus':'minus',16),undefined,'aria-label="'+(i===1?'增大':'减小')+'角度" '+(m.angle===i*20?'disabled':''))
 const angle='<div class="row angle"><span>角度调整</span><div class="step">'+spin(-1)+'<output aria-label="当前角度">'+(m.angle>0?'+':'')+(m.angle??'—')+'°</output>'+spin(1)+'</div></div>'
 const config=demo?'':'<span class="hint">配置 '+(profile??'—')+'</span>'
 const rateIssue=m.rate==null?'<span class="hint">'+m.rateIssue+'</span>':''
 return pair('DPI 灵敏度',config)+'<div class="values tiles">'+chosen+'</div>'+slide+'<div class="pair rateTitle"><h2>回报率 Hz</h2>'+rateIssue+'</div><div class="tiles seg">'+rates+'</div>'+(m.snap==null?'<div class="row snap"><span>直线修正</span><span class="hint">未读取</span></div>':toggle('直线修正','snap',m.snap))+angle
}
function updateDpi(n,preview=false){
 const m=get()
 if(!preview)m.dpi[m.active]=n
 const button=shell.querySelector('.values .active button[data-do="active"]')
 button.classList.toggle('long',n>=10000)
 button.querySelector('.digit').textContent=n
 button.setAttribute('aria-label','第 '+(m.active+1)+' 档，'+n+' DPI')
 const rng=shell.querySelector('[data-field="dpi"]')
 rng.setAttribute('aria-valuetext',n+' DPI')
 if(rng!==document.activeElement||preview)rng.value=Math.round(10000*logDpi(n))
 shell.querySelector('.scaleLine b.current').style.setProperty('--x',logDpi(n)*100+'%')
 updateFoot()
}
let dpiEditor=null
const roundedDpi=n=>Math.min(36000,Math.max(100,Math.round(n/50)*50))
function previewDpi(){
 const ed=dpiEditor
 if(!ed)return
 const field=ed.field,raw=field.value.replace(/[^0-9]/g,'').slice(0,5)
 if(field.value!==raw)field.value=raw
 ed.value=raw?roundedDpi(Number(raw)):ed.start
 field.dataset.digits=String(raw.length)
 field.setAttribute('aria-valuenow',String(ed.value))
 updateDpi(ed.value,true)
}
function finishDpi(save,refocus=false){
 if(!dpiEditor)return
 const {slot,card,start,value}=dpiEditor
 dpiEditor=null
 card.remove()
 for(const button of slot.querySelectorAll('button'))button.hidden=false
 slot.removeAttribute('data-editing')
 if(s.tab!==feature.performance||s.prefs||!shell.contains(slot))return
 updateDpi(save?value:start)

 if(refocus)slot.querySelector('.pencil').focus({preventScroll:true})
}
function editDpi(pencil){
 if(dpiEditor||s.prefs||s.tab!==feature.performance)return
 const slot=pencil.closest('.values .active')
 if(!slot)return
 const m=get(),index=m.active,start=m.dpi[index]
 const card=document.createElement('div')
 card.className='dpiEdit edit-inline'
 card.innerHTML='<label class="tileInk"><input class="dpiTyped" type="text" inputmode="numeric" maxlength="5" autocomplete="off" spellcheck="false" role="spinbutton" aria-label="第 '+(index+1)+' 档 DPI 数值" aria-valuemin="100" aria-valuemax="36000" aria-valuenow="'+start+'" data-digits="'+String(start).length+'" value="'+start+'"><span class="dpiUnit" aria-hidden="true">DPI</span></label>'
 slot.dataset.editing='inline'
 for(const button of slot.querySelectorAll('button'))button.hidden=true
 slot.appendChild(card)
 const field=card.querySelector('input')
 dpiEditor={card,field,slot,start,value:start}
 field.addEventListener('input',previewDpi)
 field.addEventListener('keydown',ev=>{
  if(ev.isComposing||!dpiEditor)return
  if(ev.key==='Escape'||ev.key==='Enter'){
   ev.preventDefault()
   finishDpi(ev.key==='Enter',true)
  }else if(ev.key==='ArrowUp'||ev.key==='ArrowDown'){
   ev.preventDefault()
   field.value=String(roundedDpi(dpiEditor.value+(ev.key==='ArrowUp'?50:-50)))
   previewDpi()
   field.select()
  }
 })
 field.addEventListener('blur',()=>{
  if(dpiEditor?.field===field)finishDpi(true)
 })
 field.focus({preventScroll:true})
 field.select()
}
on(document,'pointerdown',ev=>{
 if(dpiEditor&&!dpiEditor.slot.contains(ev.target))finishDpi(!ev.target.closest?.('[data-do="undo"]'))
},true)
return {perf, editDpi, updateDpi, finishDpi, editing:()=>dpiEditor}
}
