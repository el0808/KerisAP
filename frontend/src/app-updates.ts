import {nativeHost} from './host'
import {btn} from './controls.js'

const failure='未能检查更新，请稍后重试。'
const version=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
export const updateView='<div class="appUpdate" data-app-update hidden>'+
 '<div class="row"><span>KERIS AP</span><span class="hint" data-version></span>'+
 '<div class="logoActions">'+btn('checkForUpdates',0,'检查更新')+'</div></div>'+
 '<small role="status" aria-live="polite"></small>'+
 '<a hidden class="support" href="https://github.com/el0808/KerisAP/releases/latest">打开下载页</a></div>'

// The installed version comes from AppKit. Device snapshots and firmware
// never participate in application update requests.
export function appUpdates(shell:HTMLElement){
 let installed='',checking=false,note='',available=false
 function sync(){
  const row=shell.querySelector<HTMLElement>('[data-app-update]')
  if(!row)return
  row.hidden=!installed
  row.querySelector('[data-version]')!.textContent=installed
  const button=row.querySelector('button')!
  button.disabled=checking
  button.textContent=checking?'正在检查…':'检查更新'
  row.querySelector('small')!.textContent=note
  row.querySelector('a')!.hidden=!available
 }
 async function check(){
  if(!installed||checking)return
  checking=true
  available=false
  note=''
  sync()
  try{
   const r=await nativeHost()?.postMessage({v:1,op:'checkForUpdates'}) as Record<string,unknown>|undefined
   if(r?.v!==1||r.status!=='appUpdate')throw new Error('Invalid update response')
   switch(r.result){
    case 'current':note='已是最新版本';break
    case 'available':
     available=typeof r.version==='string'&&version.test(r.version)
     note=available?'发现新版本 v'+r.version:failure
     break
    case 'busy':note='正在检查更新，请稍后再试。';break
    case 'limited':note='请求次数已达上限，请稍后重试。';break
    case 'missing':note='尚无公开的正式版本。';break
    default:note=failure
   }
  }catch{
   note=failure
  }finally{
   checking=false
   sync()
  }
 }
 return {
  configure(label:unknown,build:unknown){
   installed=typeof label==='string'&&version.test(label)&&typeof build==='string'&&/^[1-9]\d{0,8}$/.test(build)
    ?'v'+label+' · 构建 '+build:''
  },
  check,sync
 }
}
