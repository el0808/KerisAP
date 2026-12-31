import {fieldHint} from './field-issues'
import {btn,pair,group} from './controls.js'
import {feature} from './features'
import {lightLabel} from './snapshot'
import {icon} from './artwork.js'
import {connectionName} from './equipment'

const stateText={
 loading:'正在连接', offline:'未连接设备', unavailable:'无法连接应用',
 asleep:'设备休眠中', ambiguous:'检测到多个设备，无法确定目标',error:'读取失败'
}
const show=(x,suffix='')=>x==null?'未读取':x+suffix
const row=(name,value)=>'<div class="row"><span>'+name+'</span><span class="hint">'+value+'</span></div>'
export const percentage=x=>x==null?'—':x+'%'
export const traffic='<div class="traffic" aria-hidden="true"><i></i><i></i><i></i></div>'
export function liveFooter(snapshot) {
 const actions=btn('undo',0,'还原',undefined,'disabled')+btn('apply',0,'应用',undefined,'class="apply" disabled')
 const reset=snapshot.canStartNewSession?btn('newSession',0,'新会话'):''
 return '<div class="outcome"><span class="status" role="status"></span>'+reset+'</div><div class="actions">'+actions+'</div>'
}

const readErrors=new Map([
 ['timeout','读取超时'],['rejected','设备未响应，可能休眠或不支持此查询'],
 ['open','无法打开设备接口'],['invalid-reply','设备回复不完整'],['io','设备通信中断'],
 ['receiver-only','仅检测到接收器'],['device-changed','设备已更换'],
 ['pair-list','无法读取配对表'],['unpaired','未找到配对的月刃 AP'],['pair-conflict','配对记录冲突']
])
const help=(settings,keys)=>{
 const text=fieldHint(settings,keys)
 return text?'<small class="fieldAssist">'+text+' · 按 ⌘R 重试</small>':''
}
export function inspectionAction(label,result){
 const status=result?.message?'<small role="alert">'+result.message+'</small>':''
 return '<div class="logoActions">'+btn('inspect',0,result?.busy?'正在读取…':label,undefined,result?.busy?'disabled':'')+status+'</div>'
}
export function emptyPage(snapshot,warning,prefs,result,stage){
 const check=snapshot.inspectionRoute?inspectionAction('检测鼠标',result):''
 const info=result?.info?group('<h2>KERIS AP · 只读</h2>'+result.info.map(([label,value])=>row(label,value)).join('')):''
 const title=info?snapshot.receiver+' · 已读取':snapshot.receiver&&snapshot.reason==='receiver-only'
  ?'仅检测到'+snapshot.receiver
  :[snapshot.receiver,readErrors.get(snapshot.reason)??stateText[snapshot.status]].filter(Boolean).join(' · ')
 const mark=snapshot.replay?'<small class="sample">回放</small>':''
 const hint=info?'仅显示本次读取结果。更改设置请使用 USB 数据线。':snapshot.inspectionRoute?'接收器已连接，鼠标状态待核验。':snapshot.receiver?'未确认鼠标状态，暂不可修改。请用 USB 线连接月刃 AP。':
  snapshot.status==='ambiguous'?'请只连接一只有线月刃 AP，然后刷新。':
  snapshot.reason==='rejected'||snapshot.status==='asleep'?'请先唤醒鼠标，然后刷新。':'请使用 USB 线连接月刃 AP，然后刷新。'

 const risk=warning?'<small role="alert">'+warning+'</small>':''
 return '<aside aria-label="我的设备">'+traffic+mark+prefs+'</aside>'+stage+'<main><nav></nav><div class="forms"><div class="appPrefs"><h1 role="status">'+title+'</h1>'+risk+'<small>'+hint+'</small>'+check+info+'<small>按 ⌘R 重新读取，或从菜单栏选择「刷新设备」。</small></div></div></main>'
}

export function readings(tab,snapshot,powerFields) {
 const m=snapshot.settings
 if(tab===feature.lighting){
   const color=m.color?'<i class="swatch" style="background:'+m.color+'"></i>'+m.color:'未读取'
   return group('<h2>Logo 灯光效果</h2>'+row('灯光模式','<span data-mode>'+lightLabel(m.light)+'</span>'))+group(row('亮度',show(m.intensity,'%'))+row('灯光颜色',color)+help(m,['light']))
 }
 if(tab===feature.power){
   const x=snapshot.battery
   const meter=x==null?'':'<div class="batteryTrack"><meter min="0" max="100" value="'+x+'" aria-label="电量"></meter><i style="width:'+x+'%"></i></div>'
   return group(pair('剩余电量','<output data-pct class="num">'+percentage(x)+'</output>')+meter)+
      group('<h2>节能设置</h2>'+(powerFields?.idle??row('自动休眠',m.idle===0?'从不':show(m.idle,' 分钟')))+(powerFields?.low??row('低电量提醒',show(m.low,'%')))+help(m,['idle','low','battery','charging']))
 }
 if(tab===feature.firmware){
   return group('<div class="fwTitle"><span class="chipIcon">'+icon('board',23)+'</span><h2>鼠标固件</h2></div>'+row('当前版本',show(snapshot.firmware)))+
       group('<div class="fwSecondary">'+icon('dongle',22)+'<h2>2.4 GHz 接收器固件</h2></div>'+row('当前版本',show(snapshot.receiverFirmware)))+
      group(row('发布版本','暂未核验')+'<a class="support" href="https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/">ASUS 官方支持 '+icon('arrow',13)+'</a>')
 }
 return '<div class="appPrefs"><h1>设备信息</h1>'+
   group(row('连接方式',connectionName(snapshot.connection))+row('当前板载配置',show(snapshot.profile))+row('按键防抖',snapshot.capabilities.debounceSupported?show(m.debounce,' ms'):'不支持')+help(m,['profile','debounce']))+
   '<small>防抖可减少误双击。时间过长可能漏掉快速连点，数值不代表固定点击延迟。</small>'+
   '<small>抬升高度决定鼠标离开表面多高时停止追踪。调整可能重置传感器校准，暂不开放。</small></div>'
}
