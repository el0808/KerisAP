import {activePage,keyNames} from './features'
import {bindingField,performanceExtras} from './practice.js'
import {dropdown,btn,group,pair,toggle} from './controls.js'
import {readings,inspectionAction} from './readings.js'
import {timeouts,warnings,usesColor} from './draft'
import {lightOptions} from './snapshot'
import {icon} from './artwork.js'

function select(label,k,opts,m){
 return '<div class="row"><span>'+label+'</span>'+dropdown(label,k,opts,m[k])+'</div>'
}
function slider(k,v,label,min,max,step,lo,hi){
return `<input type="range" aria-label="${label}" data-field="${k}" class="slider" min="${min}" max="${max}" step="${step}" value="${v}" style="--pct:${100*(v-min)/(max-min)}%"><div class="limits"><span>${lo}</span><span>${hi}</span></div>`
}
const simpleRange=(k,label,v)=>pair(label,'<output class="hint" data-output="'+k+'">'+v+'%</output>')+slider(k,v,label,0,100,1,'0%','100%')

function buttons({snapshot,m,observation,actions,selected,demo,can}){
 const binding=observation?.bindings??snapshot.bindings
 const read=!demo&&snapshot.inspectionRoute==='buttons'?inspectionAction('读取绑定',observation):''
 const practice=!demo&&m.buttons
 const controls=actions?'<div data-mac-actions>'+actions.view(selected)+'</div>':''
 const description=demo?'':practice?'<small class="bindingHint">离线体验 · 一次调整一个按键，至少保留一个主键点击。</small>'+controls:read+'<small class="bindingHint">'+
  (observation?.bindings?'已读取当前配置，物理对应关系尚未验证。':snapshot.bindings?'回放中的按键对应关系尚未验证。':'可点选按键查看位置，板载绑定尚未验证。')+
  '<br>调度中心、显示桌面和截屏需要应用常驻和系统权限，暂未开放。</small>'
 const opt=['主键点击','辅助点击','中键点击','后退','前进','循环 DPI','调度中心','显示桌面','截屏','静音','禁用']
 const row=(name,index)=>{
  const position=index+1
  const current=selected===position
  const locate=btn('locate',position,'<span class="mapIndex">'+position+'</span><span>'+name+'</span>',current,'class="mapPick" aria-label="定位'+name+'"')
  let field='<span class="hint">'+(binding?.[index]??'未读取')+'</span>'
  if(practice)field=bindingField(snapshot,m,name,position,can,actions)
  if(demo)field=dropdown(name+'功能','b'+position,opt,m['b'+position])
  return '<div data-maprow="'+position+'" class="row '+(current?'keyActive':'')+'">'+locate+field+'</div>'
 }
 return '<div class="group keyGroup"><h2 style="margin-bottom:10px">自定义按键</h2>'+keyNames.map(row).join('')+description+'</div>'
}

function firmware({demo,s,checking,snapshot}){
 if(!demo)return readings(s.tab,snapshot)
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

function previewActions({demo,can,snapshot}){
 if(demo||!can('light'))return ''
 const sample=snapshot.settings.light==='off'&&snapshot.capabilities.lightModes.includes('static')
 const onlyPreview=sample||!snapshot.capabilities.writable.includes('light')
 const start=sample?btn('previewLogo',0,'点亮预览',undefined,'title="在模型上预览红色常亮，亮度 100%"'):''
 const end=onlyPreview?btn('undoLogo',0,'结束预览'):''
 return '<div class="logoActions" data-logo-preview>'+start+end+'<small data-trigger-note>点击模型预览触发效果</small></div>'
}


function power({snapshot,demo,can,m,s}){
  const idle=can('idle')?select('自动休眠','idle',(demo?timeouts:snapshot.capabilities.powerIdle).map(x=>[x,x?x+' 分钟':'从不']),m):null
  const low=can('low')?select('低电量提醒','low',(demo?warnings:snapshot.capabilities.powerLow).map(x=>[x,x+'%']),m):null
  if(!demo)return readings(s.tab,snapshot,{idle,low})
  const preview=pair('剩余电量','<output data-pct class="num">'+s.batteryPct+'%</output>')+
   slider('batteryPct',s.batteryPct,'模拟剩余电量',0,100,1,'0%','100%')+'<small>拖动滑块模拟电量变化</small>'
  return group(preview)+group('<h2 style="margin-bottom:12px">节能设置</h2>'+idle+low+toggle('显示低电量通知','alert',s.alert))
}

export function logoPalette(m,tints,demo){
  const colors=['红色','橙色','黄色','绿色','蓝色','紫色','白色','冰蓝']
  return tints.map((c,i)=>{
   const active=demo?m.hue===i:m.color?.toLowerCase()===c
   const disabled=!demo&&!usesColor(m.light)?'disabled ':''
   return btn('hue',i,active?icon('check',14):'',active,disabled+'style="background:'+c+'" aria-label="'+colors[i]+'"')
  }).join('')
}

function lighting(view){
  const {snapshot,demo,can,m,s,tints}=view
  if(!can('light'))return readings(s.tab,snapshot)
  const modes=lightOptions.filter(([id])=>demo||snapshot.capabilities.lightModes.includes(id))
  const palette=logoPalette(m,tints,demo)
  const title=demo?'灯光效果':'Logo 灯光效果'
  return group('<h2 style="margin-bottom:12px">'+title+'</h2>'+select('灯光模式','light',modes,m))+
   group(simpleRange('intensity','亮度',m.intensity)+'<div class="div" style="padding-top:15px"><h2>灯光颜色</h2><div class="palette">'+palette+'</div></div>'+previewActions(view))
}

function performance({snapshot,demo,can,m,perf}){
 const extra=demo?{}:performanceExtras(snapshot,m,can)
 return perf(m,snapshot.profile,snapshot.capabilities.rates,extra)
}

// Rendering an available page has no access to the native message bridge.
const views={performance,buttons,lighting,power,firmware}
export function pageView(context){
 return views[activePage(context.s.tab).view](context)
}
