import {lightOptions} from './snapshot'
import {icon,icons} from './artwork.js'
export function mountPickers({root,shell,on,finishDpi}) {
// Only the active surface owns the live canvas and one temporary options overlay.
let livePick=null
const pickArt={
 light:[
 '<circle cx="12" cy="12" r="8.1"/><path d="m6.2 6.2 11.6 11.6"/>',
 '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.2 2.2m11.6 11.6L20 20M4 20l2.2-2.2M17.8 6.2 20 4"/>',
 '<path d="M2 12h3c3 0 3-8 6-8s2 16 5 16c2.8 0 2-8 5-8h1"/>',
 '<path d="M4.6 9.2A7.8 7.8 0 0 1 18 6.8L20 9m0-5v5h-5M19.4 14.8A7.8 7.8 0 0 1 6 17.2L4 15m0 5v-5h5"/><circle cx="12" cy="12" r="2"/>',
 '<path d="M13.2 2 4.5 14H11l-1 8 9.5-13H13z"/>',
 '<rect x="2" y="6.7" width="17.5" height="10.6" rx="1.7"/><path d="M22 10v4M6 10v4m3-4v4m3-4v4"/>'
 ],
 keys:[
 '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M5 11h14M12 2v9"/><path fill="currentColor" d="M7 9q0-4 3-4v4z"/>',
 '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M5 11h14M12 2v9"/><path fill="currentColor" d="M17 9q0-4-3-4v4z"/>',
 '<rect x="5" y="2" width="14" height="20" rx="7"/><rect x="10.4" y="5.5" width="3.2" height="6" rx="1.6"/>',
 '<path d="M21 12H3m7-7-7 7 7 7"/>','<path d="M3 12h18m-7-7 7 7-7 7"/>',
 icons.meter,
 '<path d="M2 4h9v7H2zM14 4h8v7h-8zM2 14h6v6H2zM11 14h11v6H11z"/>',
 '<path d="M3 4h18v13H3zm5 16h8m-4-3v3"/>',
 '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M7 9h10v6H7z"/>',
 '<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5"/>',
 '<circle cx="12" cy="12" r="8.1"/><path d="m6.2 6.2 11.6 11.6"/>'
 ]
}
function pickGlyph(k,i,v,size,glyph){
 let body=''
 if(k==='light')body=pickArt.light[lightOptions.findIndex(([id])=>id===v)]
 else if(k==='low'){
  body='<rect x="2" y="6.7" width="17.5" height="10.6" rx="1.7"/><path d="M22 10v4"/><rect fill="currentColor" stroke="none" x="4.6" y="9" width="'+(13*Number(v)/100)+'" height="6" rx=".4"/>'
 }else if(k==='idle'){
  const t=Number(v)*Math.PI/6
  body=Number(v)?'<circle cx="12" cy="12" r="8.8"/><path d="M12 6v6L'+(12+4.7*Math.sin(t)).toFixed(2)+' '+(12-4.7*Math.cos(t)).toFixed(2)+'"/>':pickArt.light[0]
 }else if(k==='profile')body='<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>'
 else if(k==='debounce')body=icons.meter
 else if(glyph)body=pickArt.keys[{primary:0,secondary:1,middle:2,back:3,forward:4,dpiCycle:5,mute:9,disabled:10,missionControl:6,showDesktop:7,screenshot:8}[glyph]]??icons.meter
 else body=pickArt.keys[i]
 return '<svg class="pickGlyph" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true">'+body+'</svg>'
}
function picker(field){
 const trigger=document.createElement('button'),k=field.dataset.field
 field.hidden=true
 trigger.type='button'
 trigger.className='pickTrigger'
 trigger.dataset.picker=k
 trigger.setAttribute('role','combobox')
 trigger.setAttribute('aria-haspopup','listbox')
 trigger.setAttribute('aria-expanded','false')
 trigger.setAttribute('aria-label',field.getAttribute('aria-label'))
 trigger.innerHTML='<span class="pickValue"></span><span class="pickArrow" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="chev" d="m3.2 5.6 4.8 5 4.8-5"/></svg></span>'
 field.after(trigger)
 syncPick(field)
}
function syncPick(field){
 const opt=field.options[field.selectedIndex],trigger=field.nextElementSibling
 if(!opt||!trigger)return
 const v=trigger.querySelector('.pickValue')
 v.textContent=opt.textContent
 trigger.classList.toggle('macBinding',opt.value.startsWith('mac:'))

}
function closePick(){
 if(!livePick)return
 const {button,box}=livePick
 livePick=null
 button.setAttribute('aria-expanded','false')
 button.removeAttribute('aria-activedescendant')
 button.removeAttribute('aria-controls')
 box.remove()
}
function paintPick(i,scroll=true){
 if(!livePick)return
 const {button,box,items}=livePick
 i=Math.min(items.length-1,Math.max(0,i))
 livePick.index=i
 items.forEach((opt,n)=>opt.classList.toggle('isAim',n===i))
 button.setAttribute('aria-activedescendant',items[i].id)
 if(!scroll)return
 const opt=items[i],a=opt.offsetTop,b=a+opt.offsetHeight,pad=5
 if(a<box.scrollTop+pad)box.scrollTop=a-pad
 else if(b>box.scrollTop+box.clientHeight-pad)box.scrollTop=b-box.clientHeight+pad
}
function placePick(){
 if(!livePick)return
 const {button,box,index}=livePick
 const rect=shell.getBoundingClientRect(),anchor=button.getBoundingClientRect()
 const spaceUp=anchor.top-rect.top-17,spaceDown=rect.bottom-anchor.bottom-17
 const right=anchor.right-rect.left-shell.clientLeft
 box.style.maxWidth=(shell.clientWidth-20)+'px'
 box.style.maxHeight='none'
 const height=box.offsetHeight,above=height>spaceDown&&spaceUp>spaceDown
 box.dataset.above=String(above)
 box.style.maxHeight=Math.floor(above?spaceUp:spaceDown)+'px'
 box.style.left=Math.round(Math.max(9,right-box.offsetWidth))+'px'
 box.style.top=Math.round((above?anchor.top-box.offsetHeight-6:anchor.bottom+6)-rect.top-shell.clientTop)+'px'
 paintPick(index)
}
function openPick(button){
 finishDpi(true)
 closePick()
 const field=button.previousElementSibling,k=field.dataset.field
 const box=document.createElement('div'),cols=1
 box.id='svap-list-'+k
 box.className='pickBox'
 box.dataset.kind=k
 box.setAttribute('role','listbox')
 box.setAttribute('aria-label',field.getAttribute('aria-label'))
 box.style.setProperty('--n',cols)
 const items=Array.from(field.options,(opt,i)=>{
  const node=document.createElement('div')
  node.className='pickOption cursor-interaction'
  node.id=box.id+'-'+i
  node.dataset.index=i
  node.setAttribute('role','option')
  node.setAttribute('aria-selected',String(opt.selected))
  if((k[0]==='b'&&(i===3||i===6||i===10))||(k==='idle'&&opt.value==='0'))node.classList.add('separate')
  node.innerHTML=pickGlyph(k,i,opt.value,16,opt.dataset.glyph)+'<span class="pickName"></span><span class="pickTick">'+icon('check',15)+'</span>'
  node.querySelector('.pickName').textContent=opt.textContent
  box.appendChild(node)
  return node
 })
 shell.appendChild(box)
 button.setAttribute('aria-expanded','true')
 button.setAttribute('aria-controls',box.id)
 livePick={button,box,field,items,index:Math.max(0,field.selectedIndex),cols}
 placePick()
}
function commitPick(i){
 const {field,button}=livePick,k=field.dataset.field
 closePick()
 if(i!==field.selectedIndex){
  field.selectedIndex=i
  field.dispatchEvent(new Event('change',{bubbles:true}))
 }
 const trigger=button.isConnected?button:shell.querySelector('[data-picker="'+k+'"]')
 trigger?.focus({preventScroll:true})
}
on(root,'pointerdown',e=>{
 const inPanel=e.target.closest('.shell')
 if(!inPanel||!livePick)return
 if(livePick.box.contains(e.target)){
  if(e.pointerType==='mouse'&&e.target.closest('.pickOption'))e.preventDefault()
 }else if(!livePick.button.contains(e.target))closePick()
})
on(root,'pointermove',e=>{
 if(!livePick||e.pointerType==='touch')return
 const opt=e.target.closest('.pickOption')
 if(opt&&Number(opt.dataset.index)!==livePick.index)paintPick(+opt.dataset.index,false)
})
on(root,'click',e=>{
 const button=e.target.closest('[data-picker]'),option=e.target.closest('.pickOption')
 if(button){
  button.focus({preventScroll:true})
  if(livePick?.button===button)closePick()
  else openPick(button)
 }else if(livePick&&option)commitPick(+option.dataset.index)
})
on(root,'focusin',e=>{
 if(livePick&&e.target!==livePick.button&&shell.contains(e.target))closePick()
})
on(document,'pointerdown',e=>{
 if(livePick&&!root.contains(e.target))closePick()
},true)
on(document,'keydown',e=>{
 if(e.key==='Escape'&&livePick){e.preventDefault();closePick();return}
 const b=e.target.closest?.('[data-picker]')
 if(!b)return
 const key=e.key
 if(key==='Tab'){closePick();return}
 const matchNumber=/^[0-9]$/.test(key)
 if(![' ','Enter','ArrowDown','ArrowUp','Home','End','ArrowLeft','ArrowRight'].includes(key)&&!matchNumber)return
 if(e.metaKey||e.ctrlKey)return
 const opened=livePick?.button===b
 e.preventDefault()
 if(!opened){
  openPick(b)
  if(!['Home','End'].includes(key)&&!matchNumber)return
 }
 const {index,items,cols,field}=livePick
 if(key===' '||key==='Enter'){if(!e.repeat)commitPick(index);return}
 if(matchNumber){
  const hit=Array.from(field.options).findIndex(o=>o.textContent.startsWith(key))
  if(hit>=0)paintPick(hit)
  return
 }
 const step={ArrowDown:cols,ArrowUp:-cols,ArrowLeft:-1,ArrowRight:1}
 paintPick(key==='Home'?0:key==='End'?items.length-1:index+step[key])
})
function decorate(panel){
 panel.querySelectorAll('select:not([hidden])').forEach(picker)
 panel.querySelectorAll('button,input').forEach(x=>x.classList.add('cursor-interaction'))
}
return {decorate, closePick, syncPick, reposition(){if(livePick)placePick()}}
}
