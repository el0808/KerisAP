import {connectionName} from './equipment'
import {profileSwitch,canApply,compatibleEdits,changes,draftFields,explain,needsReview,overlay,receiptSummary,previewReason,sameOriginal} from './draft'

const messages={
 blocked:'未获写入许可，请刷新',
 partial:'部分临时生效，未保存，请刷新',
 unconfirmed:'保存未确认，请刷新检查',
 failed:'应用失败，请刷新检查'
}
export const sameDevice=(a,b)=>a?.online&&b.online&&a.id===b.id&&a.connection===b.connection&&a.profile===b.profile&&a.replay===b.replay
const fields=names=>Array.isArray(names)?names.filter(key=>typeof key==='string'):[]

function hasSwitched(from,number,now){
 return now.online&&now.replay&&now.replay===from.replay&&now.id===from.id&&now.connection===from.connection&&
  now.profile===number&&now.revision>from.revision&&now.settings.generation===from.settings.generation+1&&
  !now.draftConflict&&!now.temporary.length&&!now.uncertain.length&&!now.saveUnconfirmed&&!Object.keys(now.draft).length
}

// The host owns the accepted draft. Local edits never issue an apply, even
// when the page is reloaded or an asynchronous snapshot contains a draft.
export function createEditor({submit,device,settings,base,reset,render,feedback}){
 let busy=false,conflict='',notice='',generation=0,serial=Promise.resolve(true)
 let disposed=false,switching=null
 let sending=false,reviewRequired=false,afterDiscard=''
 const delta=()=>changes(base(),settings())
 function state(edit,lighting){
  const current=device()
  const pending=delta()
  if(edit&&!edit.invalid&&edit.value!==edit.start){
   const edited={...settings(),dpi:settings().dpi.slice()}
   edited.dpi[edit.index]=edit.value
   Object.assign(pending,changes(base(),edited))
  }
  const writable=canApply(current,pending)
  const preview=Object.keys(pending).length?!writable:!current.capabilities.writable.length
  const {reason,detail}=previewReason(current,pending,lighting)
  const status=!current.capabilities.editable.length?connectionName(current.connection)+' · 只读':preview?'本地预览':''
  return {
   busy,
   status:busy?'正在应用…':conflict||notice||detail||status,
   reason:conflict||reason,
   conflict:!!conflict, apply:!conflict&&!busy&&writable
  }
 }
 function reconcile(previous,next,edit){
  if(switching&&hasSwitched(switching.from,switching.number,next)){
   return next.settings
  }
  const same=sameDevice(previous,next)
  const existing=previous?.online&&base()?delta():{}
  const pending=Object.keys(existing).length>0
  if(!next.online||!same){
   if(sending){
    conflict='可能已发送，结果未确认，请刷新核对'
    reviewRequired=true
   }
   switching=null
   generation++
   busy=false
   sending=false
   notice=''
   if(!reviewRequired)conflict=''
  }
  if(next.draftConflict==='previousTarget'){
   conflict='上次设备或配置的结果待核对，请切回后刷新'
   afterDiscard=''
   reviewRequired=true
  }else if(next.saveUnconfirmed){
   afterDiscard=''
   conflict=messages.unconfirmed
   reviewRequired=true
  }else if(next.temporary.length){
   conflict=receiptSummary(next.temporary,next.uncertain,next.online?draftFields(next.draft):[])
   afterDiscard=receiptSummary(next.temporary,next.uncertain,[])
   reviewRequired=true
  }else if(next.uncertain.length||next.draftConflict==='uncertain'&&reviewRequired){
   // Repeated telemetry must not replace a detailed partial receipt with
   // the shorter warning that accompanies the same outstanding fields.
   if(!reviewRequired||!same||JSON.stringify(previous.uncertain)!==JSON.stringify(next.uncertain)){
    conflict=needsReview(next.uncertain)
   }
   reviewRequired=true
  }
  if(!next.online)return null
  if(next.persistenceWarning){
   notice=next.persistenceWarning==='unverified'?'无法确认上次保存，以当前值为准':'与上次保存不同，以当前值为准'
  }
  if(reviewRequired)return overlay(next,next.draft)||next.settings
  if(next.draftConflict)conflict=explain(next.draftConflict)
  if(!same&&pending)conflict=explain(previous.id===next.id?'changedProfile':'changedDevice')
  if(same&&(pending||edit)&&!busy){
   if(!sameOriginal(base(),next.settings,existing,edit?.index))conflict=explain('changedValue')
   if(!conflict){
    const updated=overlay(next,existing)
    if(updated){
     // Automatic modes omit color from the host draft. Retain the user's
     // swatch locally across unrelated readings on this device and profile.
     if(existing.light&&['battery','color-cycle'].includes(updated.light))updated.color=settings().color
     return updated
    }
    conflict=explain('capability')
   }
   return compatibleEdits(next,base(),existing)
  }
  const restored=overlay(next,next.draft)
  if(!restored)conflict=explain('invalid')
  return restored||next.settings
 }
 function review(next){
  if(disposed||busy||!reviewRequired||!next?.online||next!==device()||
    next.temporary.length||next.uncertain.length||next.saveUnconfirmed||
    ['previousTarget','uncertain'].includes(next.draftConflict))return
  // Use only the host's validated remainder. Never reconstruct a retry
  // from the old submission, even if a receipt lists more pending fields.
  const restored=overlay(next,next.draft)
  if(!restored)return
  reset(restored)
  reviewRequired=false
  afterDiscard=''
  conflict=next.draftConflict?explain(next.draftConflict):''
  serial=Promise.resolve(true)
  render()
 }
 function stage(clear=false){
  const current=device()
  if(disposed||busy||!current?.online||conflict&&!clear)return
  const patch=clear?{}:delta()
  if(clear)conflict=reviewRequired?afterDiscard||conflict:''
  notice=''
  const epoch=++generation
  const revision=current.revision
  serial=serial.then(async()=>{
   if(disposed||!sameDevice(current,device()))return false
   const reply=await submit('draft',revision,patch)
   if(disposed||epoch!==generation)return false
   if(reply.status!=='draft'){
    conflict=explain(reply.reason)
    feedback()
    return false
   }
   return true
  })
 }
 async function apply(){
  const current=device(),epoch=generation
  const patch=delta()
  if(disposed||busy||conflict||!canApply(current,patch))return
  busy=true
  feedback()
  const accepted=await serial
  if(disposed||epoch!==generation)return
  if(!accepted||current.revision!==device().revision||!sameDevice(current,device())){
   busy=false
   conflict=conflict||explain('staleRevision')
   feedback()
   return
  }
  sending=true
  const result=await submit('apply',current.revision,patch)
  if(disposed||epoch!==generation)return
  busy=false
  sending=false
  if(!sameDevice(current,device()))return
  const now=device()
  const status=result.status
  const uncertain=fields(result.uncertain)
  if(!uncertain.length&&(status==='saved'||status==='unchanged')){
   // Only a fresh, matching snapshot may replace the confirmed baseline.
   const desired=overlay(now,patch)
   if(now.revision>current.revision&&desired&&!Object.keys(changes(now.settings,desired)).length){
    reset(now.settings)
    notice=''
   }else{reviewRequired=true;conflict='读回未确认，请刷新'}
  }else{
   reviewRequired=true
   const fresh=now.revision>current.revision
   reset(fresh&&overlay(now,now.draft)||now.settings)
   const applied=fields(result.applied),pending=fields(result.pending)
   if(status==='failed'&&result.reason==='launch')conflict='通信程序未启动，设置未发送，请刷新'
   else if(status==='unconfirmed'&&now.saveUnconfirmed)conflict=messages.unconfirmed
   else if(uncertain.length||status==='partial'&&(applied.length||pending.length)){
    conflict=receiptSummary(applied,uncertain,pending)
    afterDiscard=receiptSummary(applied,uncertain,[])
   }
   else conflict=status==='conflict'?explain(result.reason):messages[status]||messages.failed
  }
  render()
 }
 async function switchProfile(number){
  const from=device(),epoch=generation
  if(disposed||busy||conflict||!from.online||!from.settings.generation||from.profile===number||
     !from.capabilities.profiles.includes(number)||!from.capabilities.writable.includes('profile'))return
  busy=true
  feedback()
  const patch=profileSwitch(number)
  const ready=await serial
  if(disposed||epoch!==generation)return
  const draft=ready&&device()===from?await submit('draft',from.revision,patch):null
  if(disposed||epoch!==generation)return
  if(draft?.status!=='draft'||device()!==from){
   busy=false
   conflict=explain(draft?.reason??'staleRevision')
   render()
   return
  }
  // The explicit confirmation discarded the old local edits. Never infer a
  // successful switch from a profile-change push without the matching receipt.
  reset(from.settings)
  switching={from,number}
  sending=true
  const reply=await submit('apply',from.revision,patch)
  if(disposed||epoch!==generation)return
  const now=device()
  switching=null
  sending=false
  busy=false
  notice=''
  if(reply.status==='switched'&&hasSwitched(from,number,now)){
   reset(now.settings)
   serial=Promise.resolve(true)
  }else{
   reviewRequired=true
   conflict='切换配置未确认，请刷新核对'
  }
  render()
 }
 return {state,stage,reconcile,review,apply,switchProfile,
  get busy(){return busy},
  get locked(){return busy||!!conflict},
  get mayKeepInput(){return !busy&&!reviewRequired},
  get offlineWarning(){return reviewRequired?conflict:''},
  dispose(){disposed=true;generation++}
 }
}
