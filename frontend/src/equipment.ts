import {kerisAP,physicalKey} from './features.ts'

// All translated labels stay at the UI boundary. The device layer supplies
// physical slot/source identities, action names and the original numeric code.
const paths={wired:'有线',dongle:'2.4 GHz',omni:'Omni'} as const
export type Connection=keyof typeof paths
export function connectionName(path:Connection){return paths[path]}

export function sourceFor(x:Record<string,unknown>):Connection|null{
 if(x.connection==='wired'){
  if(Object.hasOwn(x,'model')&&x.model!==kerisAP.model)return null
  if(typeof x.id==='string'&&/^(omni|dongle):/.test(x.id))return null
  return Object.hasOwn(x,'receiver')?null:'wired'
 }
 if(Object.hasOwn(x,'receiver')&&x.receiver!==x.connection)return null
 if(x.replay!==true||x.model!==kerisAP.model)return null
 if(x.connection!=='dongle'&&x.connection!=='omni')return null
 return typeof x.id==='string'&&x.id.startsWith(x.connection+':')&&x.id.length>x.connection.length+1?x.connection:null
}

export function receiverName(value:unknown){
 if(value==='dongle'||value==='omni')return paths[value]+' 接收器'
 return value==='multiple'?'多个接收器':''
}

const actions=new Map([
 ['primary','主键点击'],['secondary','辅助点击'],['middle','中键点击'],['forward','前进'],
 ['back','后退'],['dpiCycle','循环 DPI'],['mute','静音'],['disabled','禁用']
])
const outside=(value:unknown,min:number,max:number)=>typeof value!=='number'||!Number.isInteger(value)||value<min||value>max

export type Binding={position:number,slot:number,source:number,code:number,action:string|null,label:string}
export function buttonRows(raw:unknown,verified:boolean) {
 if(!Array.isArray(raw)||raw.length!==kerisAP.buttons.length)return null
 const slots=new Set<number>(),sources=new Set<number>()
 const rows:Binding[]=[]
 for(const item of raw){
  if(!item||item.verified!==verified||outside(item.position,1,5)||outside(item.slot,0,4)
    ||outside(item.source,1,65535)||outside(item.code,0,65535)||rows[item.position-1]
    ||item.slot!==physicalKey(item.position)?.slot||slots.has(item.slot)||sources.has(item.source))return null
  const title=item.action===null?'未知 0x'+item.code.toString(16).toUpperCase().padStart(4,'0'):actions.get(item.action)
  if(!title)return null
  const {position,slot,source,code,action}=item
  rows[position-1]={position,slot,source,code,action,label:title}
  slots.add(item.slot)
  sources.add(item.source)
 }
 return rows
}
export const readButtons=(raw:unknown)=>buttonRows(raw,false)?.map(row=>row.label)??null

export const timeouts=kerisAP.powerIdle
export const warnings=kerisAP.powerLow
export const offeredNumbers=(values:unknown,defaults:number[])=>
 defaults.filter(n=>Array.isArray(values)&&values.includes(n))

export function actionChoices(raw:unknown){
 const entries=raw&&typeof raw==='object'?raw as Record<string,unknown>:{}
 const choices=Array.from(actions,([action,label])=>({action,label,code:entries[action] as number}))
  .filter(item=>!outside(item.code,0,65535))
 if(new Set(choices.map(item=>item.code)).size!==choices.length)return []
 return choices
}

export function canRemap(rows:Binding[]|null,position:number,choices:ReturnType<typeof actionChoices>){
 const current=rows?.[position-1]
 if(!rows||!current||!choices.some(x=>x.action===current.action&&x.code===current.code))return false
 const primary=choices.find(x=>x.action==='primary')
 return !!primary&&rows.some(x=>x.position!==position&&x.code===primary.code&&x.action==='primary')
}
