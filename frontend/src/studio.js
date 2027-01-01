import {feature,pages,activePage,visiblePages} from './features'
import {btn,group,toggle} from './controls.js'
import {icon} from './artwork.js'

export const room='<div class="studio" aria-hidden="true"><div class="studioLight"><div class="pool"></div></div></div>'
export const foldButton='<button type="button" class="foldPanel" data-do="fold" aria-controls="keris-options"><svg viewBox="0 0 16 24" aria-hidden="true"><path d="M4 4 12 12 4 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'

export const hotDeck='<div class="hotDeck">'+pages.map(({index,title})=>
 '<div class="hot" data-spot="'+index+'"><svg aria-hidden="true"><path class="lead"/><circle r="2.7"/></svg>'+
 btn('spot',index,title,undefined,'disabled aria-label="'+title+'快捷设置"')+'</div>'
).join('')+'</div>'

function quickPerformance(m,rates,can){
 function chips(key,values,field){
  const disabled=can(field)?'':'disabled'
  return '<div class="rateChips">'+values.map((x,i)=>{
   const value=key==='active'?i:x
   const label=x??m.stageDetails[i]?.pair?.join(' × ')??'—'
   const name=key==='active'?'第 '+(i+1)+' 档，'+label+' DPI':label+' Hz'
   return btn(key,value,label,m[key]===value,disabled+' aria-label="'+name+'"')
  }).join('')+'</div>'
 }
 const snap=m.snap==null?'<div class="row"><span>直线修正</span><span class="hint">未读取</span></div>':toggle('直线修正','snap',m.snap)
 return group('<h2>DPI 灵敏度</h2>'+chips('active',m.dpi,'activeStage'))+
  group('<h2>回报率 Hz</h2>'+chips('rate',rates,'rate'))+snap
}

// Quick settings share the active tab's controls, draft and submit permissions.
export function quickCard({s,m,rates,can,forms,footer}){
 const page=activePage(s.quick)
 const body=s.quick===feature.performance?quickPerformance(m,rates,can):forms()
 return '<section class="quickBox" aria-label="'+page.title+'快捷设置"><header>'+page.label+
  btn('dismiss',0,icon('close',17),undefined,'aria-label="关闭快捷设置"')+'</header>'+
  '<div class="quickBody" data-page="'+s.quick+'">'+body+'</div><footer>'+footer+'</footer></section>'
}

// Camera and navigation state are local to one settings window. They never enter a device draft.
export function createStudio({s,shell,device,viewer,draw,finishDpi,closePick,on}){
 let prior=null,returnTab=null
 function reset(){
  prior=returnTab=null
  Object.assign(s,{collapsed:false,orbit:null,quick:-1})
 }
 reset()
 const overview=()=>s.collapsed&&!s.prefs&&s.quick<0
 const canSpot=id=>device()?.online&&visiblePages(device().capabilities).some(p=>p.index===id)
 function size(){
  const panel=shell.querySelector('main')
  if(panel)shell.style.setProperty('--panelWidth',panel.getBoundingClientRect().width+'px')
 }
 function sync(){
  size()
  shell.classList.toggle('editingSpot',s.quick>=0)
  shell.classList.toggle('focusModel',s.collapsed)
  const panel=shell.querySelector('main')
  if(!panel)return
  panel.inert=s.collapsed
  panel.setAttribute('aria-hidden',String(s.collapsed))
  const button=shell.querySelector('.foldPanel')
  button?.setAttribute('aria-expanded',String(!s.collapsed))
  button?.setAttribute('aria-label',s.collapsed?'展开设置栏':'收起设置栏')
 }
 function preferences(open){
  if(s.prefs===open||!finishDpi(true))return false
  if(open){
   if(device().online){
    s.orbit=viewer().angles()
    prior={orbit:s.orbit,collapsed:s.collapsed,quick:s.quick}
   }
   s.collapsed=false
   s.quick=-1
  }else{
   if(prior&&device().online)Object.assign(s,prior)
   prior=null
  }
  s.prefs=open
  draw()
  return true
 }
 function animateQuick(enter){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const opts={duration:340,easing:'cubic-bezier(.35,0,.22,1)'}
  if(shell.clientWidth>940){
   const positions=[{translate:'0px 0px'},{translate:-shell.parentElement.clientWidth*.086+'px 0px'}]
   for(const el of shell.querySelectorAll('.studioLight,.art'))el.animate(enter?positions:positions.slice().reverse(),opts)
  }
  shell.querySelector(enter?'.quickBox':'.hotDeck')?.animate([{opacity:0},{opacity:1}],opts)
 }
 function showQuick(id){
  if(!overview()||!canSpot(id))return
  const keyboard=shell.matches(':focus-within')
  s.orbit=viewer().angles()
  returnTab=s.tab
  s.quick=s.tab=id
  if(id===feature.buttons)s.mapKey=4
  draw()
  animateQuick(true)
  if(keyboard)shell.querySelector('[data-do=dismiss]')?.focus({preventScroll:true})
 }
 function hideQuick(){
  if(s.quick<0)return
  const keyboard=shell.matches(':focus-within'),last=s.quick
  s.orbit=viewer().angles()
  s.quick=-1
  s.tab=canSpot(returnTab)?returnTab:feature.performance
  returnTab=null
  draw()
  animateQuick(false)
  if(keyboard)shell.querySelector('[data-do=spot][data-v="'+last+'"]:enabled')?.focus({preventScroll:true})
 }
 function fold(){
  if(s.prefs||!device().online||!finishDpi(true))return
  closePick()
  s.collapsed=!s.collapsed
  if(s.quick>=0){
   s.quick=-1
   returnTab=null
   draw()
   return
  }
  sync()
  viewer().panelChanged()
 }
 on(shell,'transitionend',e=>{
  if(e.propertyName==='margin-right'&&e.target.matches('.stage'))viewer()?.queue()
 })
 // A device receipt can replace the focused button. Listen on the window's
 // document, after the picker has had a chance to consume Escape.
 on(document,'keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||!s.collapsed||shell.parentElement.querySelector('dialog[open]'))return
  e.preventDefault()
  if(s.quick>=0)return hideQuick()
  fold()
  shell.querySelector('.foldPanel')?.focus({preventScroll:true})
 })
 return {overview,canSpot,showQuick,hideQuick,reset,preferences,fold,size,sync}
}
