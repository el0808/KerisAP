const fields={
  profile:'配置',activeStage:'当前档位',dpiColors:'档色',rate:'回报率',snap:'直线修正',
  angle:'角度',debounce:'按键防抖',idle:'自动休眠',low:'低电量预警',light:'Logo 灯效',
  battery:'电量',charging:'充电状态'
}
type Field=keyof typeof fields
type Issues=Partial<Record<Field,string>>
const reasons=new Map([
  ['unknown','未知'],['xy-mismatch','X 和 Y 不一致'],['range','超出范围'],
  ['timeout','读取超时'],['io','通信失败'],['short','数据不完整'],
  ['invalid-reply','回复无效'],['protocol','回复无效'],['rejected','读取被拒绝']
])

// Only local text reaches the templates. Never stringify an arbitrary reply.
export function reasonFor(code:unknown){
  return (typeof code==='string'?reasons.get(code):null)??'未读取'
}
export function missingFields(issues:Record<string,unknown>,values:Record<Field,unknown>){
  const result:Issues={}
  for(const key of Object.keys(fields) as Field[]){
    if(values[key]===null)result[key]=reasonFor(issues[key])
  }
  return result
}
export function fieldHint(settings:{fieldIssues:Issues},keys:readonly Field[]){
  const messages:string[]=[]
  for(const key of keys){
    const reason=settings.fieldIssues[key]
    if(reason)messages.push(fields[key]+reason)
  }
  return messages.join(' · ')
}
