import {project,pollingRates} from './snapshot'

// Only constructed for an explicitly requested preview, never on bridge failure.
export function demonstration(query:URLSearchParams){
 const rates=pollingRates(query.get('rates')?.split(',').map(Number))
 const snapshot=project({
   capabilities:{rates},
   v:1,id:'demo',status:'online',connection:'wired',battery:83,
   activeStage:1,dpi:[400,800,1600,3200],rate:rates.at(-1),snap:false,angle:0,idle:3,low:10,
   light:{mode:'static',brightness:95}
 })
 if(!snapshot.online)throw new Error('Invalid preview fixture')
 return {...snapshot,capabilities:{...snapshot.capabilities,power:query.get('power')!=='0'},
   accent:query.get('theme')==='ice'?'#008bbd':'#eb0031',settings:{...snapshot.settings,hue:7,
    b1:'主键点击',b2:'辅助点击',b3:'中键点击',b4:'前进',b5:'后退'}}
}
