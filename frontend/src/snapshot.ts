// Strictly project the host contract into displayable values. Never merge a
// partial reading with a prior device or with the demonstration fixture.
type Fields=Record<string,unknown>
const object=(x:unknown):Fields=>x && typeof x==='object' ? x as Fields : {}
const number=(x:unknown,min:number,max:number)=> typeof x==='number' && Number.isInteger(x) && x>=min && x<=max?x:null
const bool=(x:unknown)=>typeof x==='boolean'?x:null
const version=(x:unknown)=>typeof x==='string' && /^[a-z0-9._+-]{1,40}$/i.test(x) ? x : null
const rgb=(x:unknown)=>typeof x==='string' && /^#[0-9a-f]{6}$/i.test(x) ? x : null
const reasons=new Map([
  ['unknown','未知'],['xy-mismatch','X 和 Y 不一致'],['range','超出范围'],
  ['timeout','读取超时'],['io','通信失败'],['short','数据不完整']
])
const reasonsFor=(x:unknown,key:string)=>reasons.get(String(object(x)[key]))??'未读取'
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
export const lightLabel=(mode:string|null)=>mode==null?'未读取':modes.get(mode)??'未知模式'
export const lightOptions=['off','static','breathing','color-cycle','react','battery'].map(id=>[id,lightLabel(id)])

// Older v1 reports omit capabilities. Keep the AP choices but never assume a
// reading, and respect an explicit empty list when supplied by the host.
const apRates=[125,250,500,1000]
export function pollingRates(input:unknown) {
  return Array.isArray(input)?apRates.filter(hz=>input.includes(hz)):apRates.slice()
}
export function project(value:unknown) {
  const x=object(value)
  const revision=number(x.revision,0,Number.MAX_SAFE_INTEGER)
  const metadata={revision,replay:x.replay===true,reason:typeof x.reason==='string'?x.reason:''}
  const fail=(status:string)=>({online:false as const,status,...metadata})
  if(x.v!==1) return fail('error')
  if(x.status!=='online'){
    const status=String(x.status)
    return fail(['offline','ambiguous','asleep','error'].includes(status)?status:'error')
  }
  if(typeof x.id!=='string'||!x.id.trim()||x.connection!=='wired') return fail('error')
  const light=object(x.light)
  const color=rgb(light.color)
  const dpi=four(x.dpi), pairs=four(x.dpiXY), colors=four(x.dpiColors)
  const stageDetails=Array.from({length:4},(_,i)=>({
     pair:axes(pairs[i]),color:rgb(colors[i]),reason:reasonsFor(x.issues,'dpi.'+(i+1))
  }))
  const active=number(x.activeStage,1,4)
  const declared=object(x.capabilities)
  const rates=pollingRates(declared.rates)
  const mode=typeof light.mode==='string' && modes.has(light.mode)?light.mode:'unknown'
  return {
    online:true as const, status:'online', ...metadata, id:x.id, capabilities:{rates,power:declared.power!==false},
    battery:number(x.battery,0,100), charging:bool(x.charging), profile:number(x.profile,1,5),
    firmware:version(x.firmware),receiverFirmware:version(x.receiverFirmware),
    settings:{
      active:active===null?null:active-1,
      stageDetails,
      rateIssue:reasonsFor(x.issues,'rate'),
      dpi:stageDetails.map(({pair},i)=>{
        if(pairs.length===4)return pair && pair[0]===pair[1]?pair[0]:null
        return dpiNumber(dpi[i])
      }),
      rate:typeof x.rate==='number'&&rates.includes(x.rate)?x.rate:null, snap:bool(x.snap),angle:number(x.angle,-20,20),
      debounce:number(x.debounce,12,32),idle:number(x.idle,0,255),low:number(x.low,0,100),
      light:light.mode==null?null:mode, intensity:number(light.brightness,0,100),color
    }
  }
}
export type Snapshot=ReturnType<typeof project>
