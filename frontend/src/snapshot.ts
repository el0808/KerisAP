import {kerisAP} from './features.ts'
import type {Route} from './inspection'
import {readButtons,sourceFor,receiverName,offeredNumbers,timeouts,warnings,actionChoices,buttonRows} from './equipment.ts'
import {missingFields,reasonFor} from './field-issues.ts'

// Strictly project the host contract into displayable values. Never merge a
// partial reading with a prior device or with the demonstration fixture.
type Fields=Record<string,unknown>
const object=(x:unknown):Fields=>x && typeof x==='object' ? x as Fields : {}
const number=(x:unknown,min:number,max:number)=> typeof x==='number' && Number.isInteger(x) && x>=min && x<=max?x:null
const bool=(x:unknown)=>typeof x==='boolean'?x:null
export const firmwareVersion=(x:unknown)=>typeof x==='string' && /^[a-z0-9._+-]{1,40}$/i.test(x) ? x : null
const rgb=(x:unknown)=>typeof x==='string' && /^#[0-9a-f]{6}$/i.test(x) ? x : null
const four=(x:unknown):unknown[]=>Array.isArray(x) && x.length===4?x:[]
function dpiNumber(value:unknown){
 const n=number(value,100,36000)
 return n!==null && n%50===0 ? n : null
}
function axes(value:unknown) {
 if(!Array.isArray(value)||value.length!==2)return null
 const x=dpiNumber(value[0]), y=dpiNumber(value[1])
 return x!==null&&y!==null?[x,y]:null
}
const modes=new Map([
 ['static','常亮'],['breathing','呼吸'],['color-cycle','色彩循环'],
 ['react','触发'],['battery','电量指示'],['off','关闭']
])
export function logoReading(raw:unknown){
 const value=object(raw)
 const mode=typeof value.mode==='string'&&modes.has(value.mode)?value.mode:'unknown'
 return {light:value.mode==null?null:mode,intensity:number(value.brightness,0,100),color:rgb(value.color)}
}
export const lightLabel=(mode:string|null)=>mode==null?'未读取':modes.get(mode)??'未知模式'
export const lightOptions=['off','static','breathing','color-cycle','react','battery'].map(id=>[id,lightLabel(id)])

// Older v1 reports omit capabilities. Keep the AP choices but never assume a
// reading, and respect an explicit empty list when supplied by the host.
const apRates=kerisAP.rates
export function pollingRates(input:unknown) {
  return Array.isArray(input)?apRates.filter(hz=>input.includes(hz)):apRates.slice()
}
const fieldList=(value:unknown)=>Array.isArray(value)?value.filter((name):name is string=>typeof name==='string'):[]
export function project(value:unknown) {
  const x=object(value)
  const revision=number(x.revision,0,Number.MAX_SAFE_INTEGER)
  const receiverId=typeof x.receiverId==='string'&&/^receiver:usb:[a-f0-9]{16}$/.test(x.receiverId)?x.receiverId:null
  let inspectionRoute:Route|null=null
  if(x.v===1&&revision&&x.inspection==null){
    if(x.status==='online'&&x.inspectionRoute==='buttons'&&x.connection==='wired'&&x.model===kerisAP.model&&
      x.replayGeneration==null&&number(x.profile,1,5)&&number(x.activeStage,1,4)&&sourceFor(x))inspectionRoute='buttons'
    if(x.status==='offline'&&x.reason==='receiver-only'&&receiverId&&x.receiver===x.inspectionRoute&&
      (x.receiver==='dongle'||x.receiver==='omni'))inspectionRoute=x.receiver
  }
  const metadata={
    inspectionRoute,receiverId,
    revision,replay:x.replay===true,receiver:receiverName(x.receiver),reason:typeof x.reason==='string'?x.reason:'',
    draftConflict:typeof x.draftConflict==='string'?x.draftConflict:'',
    uncertain:fieldList(x.uncertain),temporary:fieldList(x.temporary),saveUnconfirmed:x.saveUnconfirmed===true
  }
  const fail=(status:string)=>({online:false as const,status,...metadata,canStartNewSession:false})
  if(x.v!==1||x.inspection!=null) return fail('error')
  if(x.status!=='online'){
    const status=String(x.status)
    return fail(['offline','ambiguous','asleep','error'].includes(status)?status:'error')
  }
  const connection=sourceFor(x)
  if(typeof x.id!=='string'||!x.id.trim()||connection===null)return fail('error')
  const logo=logoReading(x.light)
  const issues=object(x.issues)
  const dpi=four(x.dpi), pairs=four(x.dpiXY), colors=four(x.dpiColors)
  const stageDetails=Array.from({length:4},(_,i)=>({
     pair:axes(pairs[i]),scalar:dpiNumber(dpi[i]),color:rgb(colors[i]),reason:reasonFor(issues['dpi.'+(i+1)])
  }))
  const active=number(x.activeStage,1,4)
  const profile=number(x.profile,1,5)
  const canStartNewSession=x.canStartNewSession===true&&metadata.draftConflict==='previousTarget'&&
    connection==='wired'&&x.model===kerisAP.model&&!!revision&&profile!=null&&active!=null
  const declared=object(x.capabilities)
  const generation=metadata.replay&&connection==='wired'&&x.model===kerisAP.model
    ?number(x.replayGeneration,1,Number.MAX_SAFE_INTEGER):null
  const sensor=object(declared.sensor)
  const buttons=generation?buttonRows(x.buttons,true):null
  const buttonActions=buttons?actionChoices(declared.buttonActions):[]
  const profiles=generation&&Array.isArray(declared.profiles)?offeredNumbers(declared.profiles,[1,2,3,4,5]):[]
  const debounceValues=generation&&sensor.debounce==='verified'&&Array.isArray(sensor.debounceValues)
    ?offeredNumbers(sensor.debounceValues,Array.from({length:21},(_,i)=>i+12)):[]
  const powerIdle=offeredNumbers(declared.powerIdle,timeouts)
  const powerLow=offeredNumbers(declared.powerLow,warnings)
  // Defaults used for legacy menu rendering never confer edit permissions.
  const editable=connection==='wired' && x.model===kerisAP.model && revision && Array.isArray(declared.editable)?declared.editable.filter((key):key is string=>{
    if(key==='button'||key==='debounce'||key==='profile'){
      if(!generation||!Array.isArray(declared.writable)||!declared.writable.includes(key))return false
      if(key==='button')return buttonActions.length>1
      if(key==='profile')return !!buttons&&profiles.length>1&&profile!=null&&profiles.includes(profile)
      return typeof x.debounce==='number'&&debounceValues.includes(x.debounce)
    }
    if(key==='rate')return Array.isArray(declared.rates)
    if(key==='idle'||key==='low')return declared.power===true
    return typeof key==='string'
  }):[]
  const writable=Array.isArray(declared.writable)?editable.filter(key=>(declared.writable as unknown[]).includes(key)):[]
  const lightModes=Array.isArray(declared.lightModes)?declared.lightModes.filter((id):id is string=>typeof id==='string'&&modes.has(id)):[]
  const debounceSupported=sensor.debounce!=='unsupported'
  const rates=pollingRates(declared.rates)
  const battery=number(x.battery,0,100), charging=bool(x.charging)
  const readings={
    rate:typeof x.rate==='number'&&rates.includes(x.rate)?x.rate:null, snap:bool(x.snap),angle:number(x.angle,-20,20),
    debounce:debounceSupported?number(x.debounce,12,32):null,idle:number(x.idle,0,255),low:number(x.low,0,100),
    light:logo.light
  }
  // A legacy read-only report may never have offered stage colors.
  const expectsColors=x.dpiColors!==undefined||issues.dpiColors!==undefined||editable.includes('dpi')
  const fieldIssues=missingFields(issues,{
    ...readings,battery,charging,profile,activeStage:active,
    debounce:debounceSupported?readings.debounce:undefined,
    dpiColors:expectsColors&&stageDetails.some(stage=>!stage.color)?null:colors
  })
  return {
    online:true as const, status:'online', ...metadata, id:x.id, connection, draft:connection==='wired'?object(x.draft):{},
    bindings:connection==='wired'&&x.replay===true?readButtons(x.buttons):null,
    practiceActions:generation&&buttons&&x.practiceActions&&typeof x.practiceActions==='object'
      ?object(x.practiceActions):null,
    persistenceWarning:x.persistenceWarning===true||x.persistenceWarning==='unverified'?x.persistenceWarning:false,
    capabilities:{rates,editable,writable,lightModes,debounceSupported,power:declared.power!==false,
      powerIdle,powerLow,buttonActions,profiles,debounceValues},
    battery, charging, profile,canStartNewSession,
    firmware:firmwareVersion(x.firmware),receiverFirmware:firmwareVersion(x.receiverFirmware),
    settings:{
      active:active===null?null:active-1,
      stageDetails,fieldIssues,buttons,generation,
      dpi:stageDetails.map(({pair,scalar})=>{
        if(pairs.length===4)return pair && pair[0]===pair[1]?pair[0]:null
        return scalar
      }),
      ...readings,intensity:logo.intensity,color:logo.color
    }
  }
}
export type Snapshot=ReturnType<typeof project>
