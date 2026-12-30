import {lightOptions} from './snapshot'
import thumbnail from './keris-top.png'
import {feature,pages,keyNames} from './features'
import {icon,emblem} from './artwork.js'
import {makeViewer} from './renderer.js'
import {mountPickers} from './pickers.js'
import {performanceView,logDpi} from './performance.js'
import {btn, toggle, group, pair} from './controls.js'

import {percentage, traffic, liveFooter, emptyPage, readings} from './readings.js'
// Put the captured top view on a static surface once. Drawing it at native
// resolution preserves the original scaling filter without rebuilding geometry.
function createThumbnail(){
 const surface=document.createElement('canvas')
 surface.setAttribute('aria-hidden','true')
 const png=new Image()
 png.onload=()=>{
  surface.width=png.naturalWidth
  surface.height=png.naturalHeight
  surface.getContext('2d').drawImage(png,0,0)
 }
 png.src=thumbnail
 return surface
}

export function mountPanel(root, {demo,refresh}) {
let snapshot,viewer,checkingTimeout,thumbnailSurface
const shell=root.querySelector('.shell')
const lifetime=new AbortController()
const on=(target,event,handler,capture=false)=>target.addEventListener(event,handler,{capture,signal:lifetime.signal})
const {decorate,closePick,syncPick,reposition}=mountPickers({root,shell,on,finishDpi:(...args)=>finishDpi(...args)})
const tints=['#ff1236','#ffad47','#fedb5b','#60dfa0','#5bafff','#c494ff','#f2f3fc','#00dffb']
const deviceName='KERIS AP'
const devicePlate='<span class="label">'+deviceName+'</span>'
const clone=x=>JSON.parse(JSON.stringify(x))
const s={batteryPct:null,tab:demo?feature.buttons:feature.performance,mapKey:1,checked:[false],details:[false],prefs:false,drafts:[],saved:[],login:false,alert:demo}
shell.dataset.readonly=String(!demo)
const design={accent:'#eb0031',texture:true,size:100}
function appearance(){
 shell.style.setProperty('--scarlet',design.accent)
 shell.style.setProperty('--scaleAP',design.size/100)
 shell.style.setProperty('--noise',design.texture?.235:0)

}
const get=()=>s.drafts[0]
const changed=()=>JSON.stringify(get())!==JSON.stringify(s.saved[0])

const {perf,editDpi,updateDpi,finishDpi,editing}=performanceView({demo,s,get,shell,on,updateFoot})
function select(label,k,opts){
 return `<div class="row"><span>${label}</span><select aria-label="${label}" data-field="${k}">${opts.map(o=>{const [v,n]=Array.isArray(o)?o:[o,o];return '<option value="'+v+'" '+(get()[k]===v?'selected':'')+'>'+n+'</option>'}).join('')}</select></div>`
}
function slider(k,v,label,min,max,step,lo,hi){
return `<input type="range" aria-label="${label}" data-field="${k}" class="slider" min="${min}" max="${max}" step="${step}" value="${v}" style="--pct:${100*(v-min)/(max-min)}%" ${k==='dpi'?'aria-valuetext="'+get().dpi[get().active]+' DPI"':''}><div class="limits"><span>${lo}</span><span>${hi}</span></div>`
}
const simpleRange=(k,label,v)=>pair(label,'<output class="hint" data-output="'+k+'">'+v+'%</output>')+slider(k,v,label,0,100,1,'0%','100%')
function mapEditor(){
 const opt=['主键点击','辅助点击','中键点击','后退','前进','循环 DPI','调度中心','显示桌面','截屏','静音','禁用']
 return '<div class="group keyGroup"><h2 style="margin-bottom:10px">自定义按键</h2>'+keyNames.map((n,i)=>{
  const idx=i+1
  return '<div data-maprow="'+idx+'" class="row '+(idx===s.mapKey?'keyActive':'')+'">'+btn('locate',idx,'<span class="mapIndex">'+idx+'</span><span>'+n+'</span>',s.mapKey===idx,'class="mapPick" aria-label="定位'+n+'"')+(!demo?'<span class="hint">未读取</span>':'<select data-field="b'+idx+'" aria-label="'+n+'功能">'+opt.map(v=>'<option '+(v===get()['b'+idx]?'selected':'')+'>'+v+'</option>').join('')+'</select>')+'</div>'
 }).join('')+'</div>'
}
const checking=[false]
function firmware(){
 const checked=s.checked[0],open=s.details[0],busy=checking[0]
 const model='鼠标',version='1.02.03',next='1.02.04'
 const state=busy?'正在检查更新…':!checked?'尚未检查更新':'有可用更新'
 const ver=busy?'检查中…':checked?'v'+next:'待检查'
 const status='<span class="fwStatus" role="status">'+(checked&&!busy?icon('firmware',15):'')+state+'</span>'
 const details=btn('details',0,icon('arrow',13)+(open?'收起版本详情':'查看版本详情'),undefined,'aria-expanded="'+open+'" aria-controls="ap-release"')
 const copy=checked?'v1.02.04 · 优化休眠唤醒后的重连速度，改善切换 DPI 档位时的灯光反馈。':'v1.02.03 · 改善滚轮响应和休眠时的电量管理。'
 const primary='<div class="fwTitle"><span class="chipIcon">'+icon('board',23)+'</span><div><h2>'+model+'固件</h2><small>'+status+'</small></div><span class="hint">示例数据</span></div>'+
 '<div class="fwTable"><div class="pair"><span class="hint">当前版本</span><b>v'+version+'</b></div><div class="pair"><span class="hint">最新版本</span><b>'+ver+'</b></div></div>'+
 '<div class="fwDetail">'+details+'<small id="ap-release" '+(open?'':'hidden style="display:none"')+'>'+copy+'</small></div>'
 const secondary='<div class="fwSecondary">'+icon('dongle',22)+'<div><h2>2.4 GHz 接收器固件</h2><small>'+'未连接，插入接收器后可单独检查。'+'</small></div></div>'
 return group(primary)+group(secondary)
}
function forms(){
 if(!demo&&![feature.performance,feature.buttons].includes(s.tab))return readings(s.tab,snapshot)
 if(s.tab===feature.firmware)return firmware()
 const m=get()
 if(s.tab===feature.power){
 const powerPreview=pair('剩余电量','<output data-pct class="num">'+s.batteryPct+'%</output>')+slider('batteryPct',s.batteryPct,'模拟剩余电量',0,100,1,'0%','100%')+'<small>拖动滑块模拟电量变化</small>'
 return group(powerPreview)+
 group('<h2 style="margin-bottom:12px">节能设置</h2>'+select('自动休眠','idle',[1,2,3,5,10,0].map(x=>[x,x?x+' 分钟':'从不']))+select('低电量提醒','low',[10,20,30,40,50].map(x=>[x,x+'%']))+toggle('显示低电量通知','alert',s.alert))
 }
 if(s.tab===feature.lighting){
 return group('<h2 style="margin-bottom:12px">灯光效果</h2>'+select('灯光模式','light',lightOptions))+group(simpleRange('intensity','亮度',m.intensity)+'<div class="div" style="padding-top:15px"><h2>灯光颜色</h2><div class="palette">'+tints.map((c,i)=>btn('hue',i,m.hue===i?icon('check',14):'',m.hue===i,'style="background:'+c+'" aria-label="'+['红色','橙色','黄色','绿色','蓝色','紫色','白色','冰蓝'][i]+'"')).join('')+'</div></div>')
 }
 return s.tab===feature.performance?perf(m,snapshot.profile,snapshot.capabilities.rates):mapEditor()
}
function art(){
 const pins=s.tab===feature.buttons?keyNames.map((n,i)=>btn('locate',i+1,(i+1)+'<span class="markLeader" aria-hidden="true"></span>',s.mapKey===i+1,'data-mark="'+(i+1)+'" aria-label="高亮'+n+'"')).join(''):''
 return '<div class="renderSlot">'+pins+'</div>'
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
 const f=shell.querySelector('footer')
 if(!f)return
 const status=f.querySelector('.status')
 if(s.tab!==feature.firmware&&status){
  const dirty=changed()||Boolean(editing()&&editing().value!==editing().start)
  status.textContent=message||''
  f.querySelectorAll('button').forEach(b=>b.disabled=!dirty)
 }
}
function syncBattery(){
 shell.dataset.unknown=String(s.batteryPct==null)
 // The display threshold is independent of the device warning preference.
 s.lowCharge=s.batteryPct!=null&&s.batteryPct<=20
 shell.dataset.low=String(s.lowCharge)
 root.querySelectorAll('[data-pct]').forEach(n=>n.textContent=percentage(s.batteryPct))
}
function draw(message){

 closePick()
 const hasPower=snapshot.capabilities?.power!==false
 const charge=hasPower?'<span class="pct" data-pct>'+percentage(s.batteryPct)+'</span>':''
 const items=btn('dev',0,'<span class="thumb"><span data-mouse-thumbnail></span></span>'+devicePlate+charge,!s.prefs,'class="choice"')
 const prefs=!demo?readings(-1,snapshot):'<div class="appPrefs"><h1>偏好设置</h1>'+group(toggle('登录时启动 Squire','login',s.login)+toggle('显示低电量通知','alert',s.alert))+'<small>预览中的选择不会更改系统设置。</small></div>'
 const nav=s.prefs?btn('back',0,icon('back')+'返回设备'):pages
  .filter(page=>!page.capability||snapshot.capabilities?.[page.capability]!==false)
  .map(({label,title,index})=>btn('tab',index,title,s.tab===index,'aria-label="'+label+'"')).join('')
 const layout=`<aside aria-label="我的设备">${traffic}${items}${demo?'<small class="sample">演示</small>':snapshot.replay?'<small class="sample">回放</small>':''}
 ${btn('prefs',0,icon('tune',18)+(demo?'偏好设置':'设备信息'),s.prefs,'class="prefs"')}</aside>
 <div class="stage" aria-label="${deviceName}"><div class="racing"></div>
 <svg class="eye" viewBox="0 0 128 69" fill="currentColor" aria-hidden="true"><path d="${emblem}"/></svg>
 <div class="art">${art()}</div></div>
 <main><nav aria-label="设备设置">${nav}</nav>
 <div class="forms ${s.tab===feature.performance&&!s.prefs?'isPerf':''}">${s.prefs?prefs:forms()}</div>
 ${s.prefs?'':'<footer>'+footer(message)+'</footer>'}</main>`
 shell.innerHTML=layout
 if(!demo)shell.querySelectorAll('.forms input, .forms button:not(.mapPick)').forEach(element=>element.disabled=true)
 decorate(shell)
 syncBattery()
 thumbnailSurface??=createThumbnail()
 shell.querySelector('[data-mouse-thumbnail]').appendChild(thumbnailSurface)
 viewer.attach()
}
on(root,'click',ev=>{
 const el=ev.target.closest('button[data-do]')
 if(!el||el.disabled)return
 const k=el.dataset.do,v=Number(el.dataset.v),m=get()
 if(k==='refresh'){refresh();return}
 if(!demo&&(!snapshot.online||!['locate','tab','dev','prefs','back'].includes(k)))return
 let message
 if(k==='locate'){viewer.choose(v);return}
 if(k==='edit'){editDpi(el);return}
 if(k==='active'&&m.active===v)return
 if(editing())finishDpi(k!=='undo')
 if(k==='angle')m.angle=Math.max(-20,Math.min(m.angle+v,20))
 if(k==='dev'){if(s.tab!==feature.firmware)s.tab=feature.performance;s.prefs=false}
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
 if(k==='tab')s.tab=v
 if(k==='prefs')s.prefs=!s.prefs
 if(k==='back')s.prefs=false
 if(k==='rate'||k==='active'||k==='hue')m[k]=v
 if(k==='hue'&&m.light==='off')m.light='static'

 if(k==='undo'){s.drafts[0]=clone(s.saved[0]);message='已还原预览'}
 if(k==='apply'){s.saved[0]=clone(m);message='已应用到预览'}
 const focus=el.matches(':focus-visible')
 draw(message)

 if(focus)shell.querySelector('button[data-do="'+k+'"][data-v="'+v+'"]')?.focus({preventScroll:true})
})
on(root,'input',ev=>{
 if(!demo)return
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
 }else{
 const out=shell.querySelector('[data-output="'+k+'"]')
  m[k]=el.valueAsNumber;out.textContent=m[k]+'%'
 if(k==='intensity'){if(m.light==='off'&&m[k]>0){m.light='static';const field=shell.querySelector('[data-field="light"]');field.value='static';syncPick(field)}updateModel()}
 }
 updateFoot()
})
on(root,'change',ev=>{
 if(!demo)return
 const el=ev.target,k=el.dataset.field,m=get()
 if(!k)return
 if(el.type==='range')return
 if(el.type==='checkbox')el.closest('label').querySelector('.stateLabel').textContent=el.checked?'开':'关'
 if(k==='login'||k==='alert'){s[k]=el.checked;return}
 m[k]=el.type==='checkbox'?el.checked:typeof m[k]==='number'?Number(el.value):el.value
 if(el.tagName==='SELECT')syncPick(el)
 if(k==='light')updateModel()
 updateFoot();
})
on(root,'keydown',ev=>{
 if(!demo)return
 if(ev.target.dataset.field==='dpi'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key)){
  ev.preventDefault()
  const m=get(),direction=['ArrowRight','ArrowUp'].includes(ev.key)?1:-1
  const n=Math.max(100,Math.min(36000,m.dpi[m.active]+50*direction))
  updateDpi(n)
  ev.target.value=Math.round(logDpi(n)*10000)

 }
})
on(root,'focusin',ev=>{
 const row=ev.target.closest('[data-maprow]')
 if(row)viewer.choose(Number(row.dataset.maprow))

})

function update(next){
 const previous=snapshot
 snapshot=next
 closePick()
 if(!snapshot.online){
  viewer?.stop()
  s.drafts=[]
  s.saved=[]
  s.batteryPct=null
  s.prefs=false
  s.mapKey=1
  s.tab=feature.performance
  shell.innerHTML=emptyPage(snapshot)
  return
 }
 if(s.tab===feature.power && !snapshot.capabilities.power)s.tab=feature.performance
 if(previous?.online&&previous.id!==snapshot.id){s.mapKey=1;s.prefs=false;s.tab=feature.performance}
 s.batteryPct=snapshot.battery
 s.drafts=[snapshot.settings]
 if(demo){
  s.saved=clone(s.drafts)
  design.accent=snapshot.accent
  appearance()
 }
 viewer??=makeViewer({s,get,shell,design,tints,on})
 draw()
}
appearance()
const resize=new ResizeObserver(()=>{viewer?.queue();reposition()})
resize.observe(shell)
return {update, dispose(){
 viewer?.stop()
 lifetime.abort()
 resize.disconnect()
 closePick()
 clearTimeout(checkingTimeout)
}}
}
