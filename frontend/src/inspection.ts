import {kerisAP} from './features'
import {confirmChange} from './confirmation'
import {readButtons} from './equipment'
import {nativeHost} from './host'
import {firmwareVersion,logoReading,type Snapshot} from './snapshot'

export type Route='buttons'|'dongle'|'omni'
type Reading={logo?:ReturnType<typeof logoReading>,battery?:number|null,bindings?:string[],info?:[string,string][],message?:string,busy?:boolean}
const errors=new Map([
  ['timeout','读取超时，请唤醒鼠标后重试。'],['unpaired','接收器没有配对月刃 AP。'],
  ['pair-conflict','配对信息有冲突，请只保留一个接收器。'],['multiple','检测到多个设备，请只保留一个。'],
  ['rejected','设备没有响应，请确认鼠标已唤醒。'],['busy','设备忙，请稍后再试。'],
  ['disconnected','设备已断开。'],['device-changed','连接已变化，请重新核验。'],
  ['staleRevision','设备状态已更新，请重新核验。'],['open','无法打开设备接口。'],
  ['pair-list','无法读取配对信息。'],['missingOriginal','当前配置不完整，请按 ⌘R 后再试。'],
  ['wrong-route','连接方式不匹配，请核对当前设备。'],['invalid-reply','设备回复不完整，请重试。'],
  ['io','设备通信中断，请重新连接。'],['receiver-only','仅检测到接收器，请唤醒鼠标。']
])
const failed:Reading={message:'核验未通过，请检查连接后重试。'}
const within=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi
const noRights=(v:unknown)=>Array.isArray(v)&&!v.length
const firmware=(v:unknown)=>firmwareVersion(v)??'未读取'

// A one-shot read has its own display lifetime. It can neither seed a draft
// nor become the active device, even if the reply looks like a full snapshot.
function projectObservation(raw:unknown,target:Snapshot,route:Route):Reading{
  if(!raw||typeof raw!=='object')return failed
  const x=raw as Record<string,unknown>
  if(x.v!==1)return failed
  if(x.status!=='online')return {message:errors.get(String(x.reason))??failed.message}
  const caps=x.capabilities as Record<string,unknown>|undefined
  if(x.inspection!==route||x.revision!==target.revision||x.replay!==target.replay||
    x.model!==kerisAP.model||!noRights(caps?.editable)||!noRights(caps?.writable))return failed
  if(route==='buttons'){
    if(!target.online||x.id!==target.id||x.connection!=='wired'||x.profile!==target.profile||
      target.settings.active==null||x.activeStage!==target.settings.active+1||x.receiver!=null)return failed
    const bindings=readButtons(x.buttons)
    return bindings?{bindings}:failed
  }
  if(target.online||x.receiver!==route||x.connection!==route||!target.receiverId||x.receiverId!==target.receiverId||
    typeof x.id!=='string'||!x.id.startsWith(route+':usb:'))return failed
  const index=within(x.activeStage,1,4)?x.activeStage-1:-1
  const dpi=Array.isArray(x.dpi)&&x.dpi.length===4?x.dpi[index]:null
  return {logo:logoReading(x.light),battery:within(x.battery,0,100)?x.battery:null,info:[
    ['电量',within(x.battery,0,100)?x.battery+'%':'未读取'],
    ['当前档位',within(dpi,100,36000)&&dpi%50===0?'第 '+(index+1)+' 档 · '+dpi+' DPI':'未读取'],
    ['回报率',typeof x.rate==='number'&&kerisAP.rates.includes(x.rate)?x.rate+' Hz':'未读取'],
    ['板载配置',within(x.profile,1,5)?String(x.profile):'未读取'],
    ['鼠标固件',firmware(x.firmware)],['接收器固件',firmware(x.receiverFirmware)]
  ]}
}

export function inspections(root:HTMLElement,current:()=>Snapshot,render:()=>void){
  let result:Reading|null=null
  let request=0
  async function read(){
    const target=current(),route=target.inspectionRoute,host=nativeHost()
    if(!route||!host||!target.revision||result?.busy)return
    const id=++request
    const accepted=await confirmChange(root,route==='buttons'?'读取五个按键的绑定？':'通过接收器检测鼠标？',
      route==='buttons'?'这次只读取当前配置，物理位置仍需逐键确认。不会改变按键或写入设置。':
      '只通过当前接收器读取一次，可能唤醒鼠标。不会保存设置或切换连接。','只读核验')
    if(!accepted||id!==request||target!==current())return
    result={busy:true}
    render()
    try{
      const value=await host.postMessage({v:1,op:'inspect',route,revision:target.revision,confirm:true})
      if(id!==request||target!==current())return
      result=projectObservation(value,target,route)
    }catch{
      if(id!==request||target!==current())return
      result=failed
    }
    render()
  }
  return {read,get value(){return result},clear(){request++;result=null}}
}
