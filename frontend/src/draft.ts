import {canRemap,timeouts,warnings} from './equipment.ts'
import type {Snapshot} from './snapshot'

export type Device=Extract<Snapshot,{online:true}>
export type Settings=Device['settings']
export type ProfileSwitch={profile:{number:number,discardDraft:true}}
export const profileSwitch=(number:number):ProfileSwitch=>({profile:{number,discardDraft:true}})
export type Changes={
  button?:{position:number,code:number}
  debounce?:number
  rate?:number
  activeStage?:number
  dpi?:Record<string,number>
  snap?:boolean
  angle?:number
  idle?:number
  low?:number
  light?:{mode:string;brightness:number;color?:string}
}
// Changes is an editable value bag. Only a valid combination crosses the bridge.
type Groups={
  ordinary:Omit<Changes,'button'|'debounce'>
  button:Required<Pick<Changes,'button'>>
  debounce:Required<Pick<Changes,'debounce'>>
  profile:ProfileSwitch
}
type PatchKey=keyof Changes|'profile'
export type Transaction={
  [K in keyof Groups]:Groups[K]&Partial<Record<Exclude<PatchKey,keyof Groups[K]>,never>>
}[keyof Groups]

const numeric=(x:unknown,low:number,high:number):x is number=>
  typeof x==='number'&&Number.isInteger(x)&&x>=low&&x<=high

export {timeouts,warnings}
export const usesColor=(mode:string|null)=>mode==='static'||mode==='breathing'||mode==='react'
function logo(m:Settings){
  if(!m.light||m.intensity==null)return null
  if(usesColor(m.light)&&m.color==null)return null
  const light:NonNullable<Changes['light']>={mode:m.light,brightness:m.intensity}
  if(usesColor(m.light)&&m.color)light.color=m.color
  return light
}

// Only the host can grant these capabilities. Never infer a missing original.
export function canEdit(snapshot:Snapshot,field:string,index?:number){
  if(!snapshot.online || snapshot.profile==null || !snapshot.revision)return false
  const m=snapshot.settings
  if(!snapshot.capabilities.editable.includes(field))return false
  switch(field){
    case 'button':return index!==undefined&&canRemap(m.buttons,index,snapshot.capabilities.buttonActions)
    case 'debounce':return m.debounce!=null&&snapshot.capabilities.debounceValues.includes(m.debounce)
    case 'profile':return !!m.generation&&m.active!=null&&snapshot.capabilities.profiles.includes(snapshot.profile)
    case 'rate':return m.rate!=null
    case 'angle':return m.angle!=null
    case 'snap':return m.snap!=null
    case 'idle':
    case 'low':return m.idle!=null && timeouts.includes(m.idle) && m.low!=null && warnings.includes(m.low) &&
      snapshot.capabilities.powerIdle.includes(m.idle)&&snapshot.capabilities.powerLow.includes(m.low)
    case 'light':return !!m.light && snapshot.capabilities.lightModes.includes(m.light) && logo(m)!=null
    case 'activeStage':return m.active!=null
    case 'dpi': {
      if(index==null||m.active==null||m.dpi[index]==null)return false
      const detail=m.stageDetails[index]
      return !!detail?.color && !!detail.pair && detail.scalar===detail.pair[0] && detail.scalar===detail.pair[1]
    }
    default:return false
  }
}

export function changes(base:Settings,current:Settings):Changes{
  const result:Changes={}
  if(current.rate!=null&&current.rate!==base.rate)result.rate=current.rate
  if(current.snap!=null&&current.snap!==base.snap)result.snap=current.snap
  if(base.buttons&&current.buttons){
    const entry=current.buttons.find((row,i)=>row.code!==base.buttons?.[i]?.code)
    if(entry)result.button={position:entry.position,code:entry.code}
  }
  for(const field of ['angle','idle','low','debounce'] as const){
    const n=current[field]
    if(n!=null&&n!==base[field])result[field]=n
  }
  const light=logo(current)
  if(light&&JSON.stringify(light)!==JSON.stringify(logo(base)))result.light=light
  if(current.active!=null&&current.active!==base.active)result.activeStage=current.active+1
  current.dpi.forEach((value,index)=>{
    if(value!=null&&value!==base.dpi[index]){
      result.dpi??={}
      result.dpi[String(index+1)]=value
    }
  })
  return result
}

// Reapply only explicit user edits on top of fresh, unrelated readings.
// No command is sent by this function, including after a reconnect.
export function overlay(device:Device, patch:Record<string,unknown>):Settings|null {
  if(('button' in patch||'debounce' in patch)&&Object.keys(patch).length!==1)return null
  const result={...device.settings,dpi:device.settings.dpi.slice()}
  for(const [key,value] of Object.entries(patch)){
    switch(key){
      case 'button': {
        if(!value||typeof value!=='object'||Object.keys(value).length!==2)return null
        const {position,code}=value as Record<string,unknown>
        if(!numeric(position,1,5)||!canEdit(device,key,position)||!result.buttons)return null
        const choice=device.capabilities.buttonActions.find(x=>x.code===code)
        if(!choice)return null
        result.buttons=result.buttons.map(row=>row.position===position?{...row,...choice}:row)
        break
      }
      case 'debounce':
        if(!canEdit(device,key)||typeof value!=='number'||!device.capabilities.debounceValues.includes(value))return null
        result.debounce=value
        break
      case 'angle':
        if(!canEdit(device,key)||!numeric(value,-20,20))return null
        result.angle=value
        break
      case 'snap':
        if(!canEdit(device,key)||typeof value!=='boolean')return null
        result.snap=value
        break
      case 'idle':
      case 'low':
        if(!canEdit(device,key)||typeof value!=='number'||!(key==='idle'?device.capabilities.powerIdle:device.capabilities.powerLow).includes(value))return null
        result[key]=value
        break
      case 'light': {
        if(!canEdit(device,key)||!value||typeof value!=='object')return null
        const {mode,brightness,color}=value as Record<string,unknown>
        if(typeof mode!=='string'||!device.capabilities.lightModes.includes(mode)||!numeric(brightness,0,100))return null
        if(usesColor(mode)){
          if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))return null
          result.color=color
        }else if(color!=null)return null
        result.light=mode
        result.intensity=brightness
        break
      }
      case 'rate':
        if(!canEdit(device,key)||typeof value!=='number'||!device.capabilities.rates.includes(value))return null
        result.rate=value
        break
      case 'activeStage':
        if(!canEdit(device,key)||!numeric(value,1,4))return null
        result.active=value-1
        break
      case 'dpi':
        if(!value||typeof value!=='object'||Array.isArray(value))return null
        for(const [stage,dpi] of Object.entries(value)){
          const index=Number(stage)-1
          if(!/^[1-4]$/.test(stage)||!canEdit(device,key,index)||!numeric(dpi,100,36000)||dpi%50!==0)return null
          result.dpi[index]=dpi
        }
        break
      default:return null
    }
  }
  return result
}

export function sameOriginal(base:Settings,actual:Settings,patch:Changes,editing?:number){
  if(base.generation!==actual.generation||patch.button&&JSON.stringify(base.buttons)!==JSON.stringify(actual.buttons))return false
  for(const key of ['rate','angle','snap','debounce'] as const){
    if(patch[key]!==undefined&&base[key]!==actual[key])return false
  }
  if((patch.idle!==undefined||patch.low!==undefined)&&(base.idle!==actual.idle||base.low!==actual.low))return false
  if(patch.light&&JSON.stringify(logo(base))!==JSON.stringify(logo(actual)))return false
  if(patch.activeStage!==undefined&&base.active!==actual.active)return false
  return base.dpi.every((value,index)=>{
    if(index!==editing&&!patch.dpi?.[index+1])return true
    return value===actual.dpi[index]&&base.stageDetails[index].color===actual.stageDetails[index].color
  })
}

// A conflict locks the entire submission. Only display local edits for
// fields whose individual baselines are still usable.
export function compatibleEdits(device:Device,base:Settings,patch:Changes):Settings{
  const accepted:Changes={}
  for(const field of draftFields(patch)){
    const item=field.startsWith('buttons.')?{button:patch.button}:field.startsWith('dpi.')?{dpi:{[field.slice(4)]:patch.dpi![field.slice(4)]}}:
      {[field]:patch[field as keyof Changes]}
    if(!sameOriginal(base,device.settings,item)||!overlay(device,item))continue
    if(item.dpi)accepted.dpi={...accepted.dpi,...item.dpi}
    else Object.assign(accepted,item)
  }
  return overlay(device,accepted)??device.settings
}

export function canApply(device:Device,patch:Changes){
  if(device.settings.active==null)return false
  if(patch.light && (patch.light.mode==='off'||device.settings.light==='off'))return false
  const keys=Object.keys(patch)
  return keys.length>0&&keys.every(key=>device.capabilities.writable.includes(key))&&!!overlay(device,patch)
}

export function previewReason(device:Device,patch:Changes,lighting:boolean):{reason:string,detail?:string}{
  const keys=Object.keys(patch)
  if(patch.light||(lighting&&!keys.length)){
    if(device.settings.light==='off')return {
      reason:'Logo 当前已关闭，无法还原关闭状态，仅限本地预览',
      detail:'关闭状态无法还原，仅本地预览'
    }
    if(patch.light?.mode==='off')return {reason:'关闭灯光尚未通过实机验证，仅限本地预览'}
  }
  if(!device.capabilities.editable.length)return {reason:'当前设备仅支持读取'}
  if(device.settings.active==null)return {reason:'当前档位未读取，请刷新',detail:'当前档位未读取，仅本地预览'}
  if(!device.capabilities.writable.length||keys.some(key=>!device.capabilities.writable.includes(key)))
    return {reason:'此项尚未通过实机验证，仅限本地预览'}
  return {reason:''}
}

const controls=new Map([
 ['rate','回报率'],['dpi','DPI'],['activeStage','档位'],['angle','角度'],['snap','直线修正'],
 ['button','按键'],['profile','板载配置'],['debounce','按键防抖'],['light','Logo'],['idle','休眠'],['low','低电提醒']
])
function names(fields:string[]){
  return fields.map(field=>controls.get(field)??(/^buttons\.[1-5]$/.test(field)?'按键 '+field.slice(-1):/^dpi\.[1-4]$/.test(field)?'DPI '+field.slice(4):'设置')).join('、')
}
export function draftFields(patch:Record<string,unknown>){
  return Object.keys(patch).flatMap(key=>{
    const slots=patch[key]
    if(key==='button'&&slots&&typeof slots==='object'&&'position' in slots&&numeric(slots.position,1,5))return ['buttons.'+slots.position]
    if(key==='dpi'&&slots&&typeof slots==='object'){
      return Object.keys(slots).filter(s=>/^[1-4]$/.test(s)).map(s=>'dpi.'+s)
    }
    return controls.has(key)?[key]:[]
  })
}

export function needsReview(fields:string[]){
  return names(fields)+'已发送，结果未确认，请刷新核对'
}
export function receiptSummary(applied:string[],uncertain:string[],pending:string[]){
  const confirmed=applied.filter(name=>!uncertain.includes(name))
  const waiting=pending.filter(name=>!uncertain.includes(name)&&!confirmed.includes(name))
  return [
    confirmed.length?names(confirmed)+'临时生效':'',
    uncertain.length?names(uncertain)+'已发送未确认':'',
    waiting.length?names(waiting)+'待处理':'',
    '请刷新复核'
  ].filter(Boolean).join(' · ')
}

const errors=new Map([
  ['disconnected','连接已断开'],['ambiguous','设备不明确'],['changedDevice','设备已变化'],
  ['changedProfile','配置已变化'],['changedValue','设备值已变化'],['missingOriginal','原值不完整'],
  ['staleRevision','快照已过期'],['busy','设备忙'],['capability','能力已变化'],
  ['invalid','无效草稿'],['uncertain','状态未确认'],['timeout','读取超时']
])
export const explain=(reason:string)=>(errors.get(reason)??'草稿冲突')+'，请还原或刷新'
