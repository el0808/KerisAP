import {btn,pair,group} from './controls.js'
import {feature} from './features'
import {lightLabel} from './snapshot'
import {icon} from './artwork.js'

const stateText={
 loading:'正在连接', offline:'未连接设备', unavailable:'无法连接应用',
 asleep:'设备休眠中', ambiguous:'检测到多个设备，无法确定目标',error:'读取失败'
}
const show=(x,suffix='')=>x==null?'未读取':x+suffix
const row=(name,value)=>'<div class="row"><span>'+name+'</span><span class="hint">'+value+'</span></div>'
export const percentage=x=>x==null?'—':x+'%'
export const traffic='<div class="traffic" aria-hidden="true"><i></i><i></i><i></i></div>'
export function liveFooter(snapshot) {
 if(!snapshot.online){
   return '<div class="status" role="status">只读</div><div class="actions">'+btn('refresh',0,'刷新',undefined,'class="apply"')+'</div>'
 }
 const status=['有线','只读',snapshot.capabilities.power&&snapshot.charging?'充电中':''].filter(Boolean).join(' · ')
 const refresh=btn('refresh',0,icon('refresh',15),undefined,'aria-label="刷新" title="刷新"')
 const actions=btn('undo',0,'还原',undefined,'disabled')+btn('apply',0,'应用',undefined,'class="apply" disabled')
 return '<div class="readOnly"><span class="status" role="status">'+status+'</span>'+refresh+'</div><div class="actions">'+actions+'</div>'
}

const readErrors=new Map([
 ['timeout','读取超时'],['rejected','设备未响应，可能休眠或不支持此查询'],
 ['open','无法打开设备接口'],['invalid-reply','设备回复不完整'],['io','设备通信中断'],
 ['receiver-only','仅检测到接收器'],['device-changed','设备已更换']
])
export function emptyPage(snapshot){
 const title=readErrors.get(snapshot.reason)??stateText[snapshot.status]
 const mark=snapshot.replay?'<small class="sample">回放</small>':''
 const hint=snapshot.status==='ambiguous'?'请只连接一只有线月刃 AP，然后刷新。':
  snapshot.reason==='rejected'||snapshot.status==='asleep'?'请先唤醒鼠标，然后刷新。':'请使用 USB 线连接月刃 AP，然后刷新。'

 return '<aside aria-label="我的设备">'+traffic+mark+'</aside><div class="stage"><div class="racing"></div></div><main><nav></nav><div class="forms"><div class="appPrefs"><h1 role="status">'+title+'</h1><small>'+hint+'</small></div></div><footer>'+liveFooter(snapshot)+'</footer></main>'
}

export function readings(tab,snapshot) {
 const m=snapshot.settings
 if(tab===feature.lighting){
   const color=m.color?'<i class="swatch" style="background:'+m.color+'"></i>'+m.color:'未读取'
   return group('<h2>Logo 灯光效果</h2>'+row('灯光模式','<span data-mode>'+lightLabel(m.light)+'</span>'))+group(row('亮度',show(m.intensity,'%'))+row('灯光颜色',color))
 }
 if(tab===feature.power){
   const x=snapshot.battery
   const meter=x==null?'':'<div class="batteryTrack"><meter min="0" max="100" value="'+x+'" aria-label="电量"></meter><i style="width:'+x+'%"></i></div>'
   return group(pair('剩余电量','<output data-pct class="num">'+percentage(x)+'</output>')+meter)+
      group('<h2>节能设置</h2>'+row('自动休眠',m.idle===0?'从不':show(m.idle,' 分钟'))+row('低电量提醒',show(m.low,'%')))
 }
 if(tab===feature.firmware){
   return group('<div class="fwTitle"><span class="chipIcon">'+icon('board',23)+'</span><h2>鼠标固件</h2></div>'+row('当前版本',show(snapshot.firmware)))+
       group('<div class="fwSecondary">'+icon('dongle',22)+'<h2>2.4 GHz 接收器固件</h2></div>'+row('当前版本',show(snapshot.receiverFirmware)))+
      group(row('发布版本','暂未核验')+'<a class="support" href="https://www.asus.com/supportonly/rog%20keris%20wireless%20aimpoint/helpdesk_download/">ASUS 官方支持 '+icon('arrow',13)+'</a>')
 }
 return '<div class="appPrefs"><h1>设备信息</h1>'+group(row('连接方式','有线')+row('当前配置',show(snapshot.profile))+row('按键防抖',show(m.debounce,' ms')))+'</div>'
}
