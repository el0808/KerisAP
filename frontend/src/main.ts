import {createApp,h,onMounted,onUnmounted,ref,watch} from 'vue'
import {createPinia} from 'pinia'
import {useSession} from './session'
import {demonstration} from './demo'
import {mountPanel} from './panel.js'
import './design.css'
import './app.css'
import './studio.css'
import './quick.css'
import './preferences.css'

const app=createApp({
  setup(){
    const root=ref<HTMLElement>()
    const session=useSession()
    const query=new URLSearchParams(location.search)
    const demo=query.get('demo')==='1'
    let cleanup:()=>void
    onMounted(()=>{
      // Keep the large geometry buffers outside Vue's reactive graph.
      const panel=mountPanel(root.value,{demo,refresh:session.refresh,submit:session.submit,startNewSession:session.startNewSession})
      if(demo){
        panel.update(demonstration(query))
        cleanup=panel.dispose
      } else {
        const stop=watch(()=>session.current,panel.update,{immediate:true})
        const disconnect=session.connect()
        cleanup=()=>{disconnect();stop();panel.dispose()}
      }
    })
    onUnmounted(()=>cleanup?.())
    return ()=>h('div',{id:'svapcaps',ref:root},[
      h('div',{class:'apDevice15'},[
        h('div',{class:'shell','aria-label':'KERIS AP 设备面板'})
      ])
    ])
  }
})
app.use(createPinia())
app.mount('#app')
window.addEventListener('pagehide',event=>{if(!event.persisted)app.unmount()})
