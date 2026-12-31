import type {Transaction} from './draft'
import type {Route} from './inspection'

export type PreferenceKey='login'|'notifications'
export type PreferenceRequest=
  | {v:1,op:'preferences'}
  | {v:1,op:'setPreference',key:PreferenceKey,enabled:boolean}

export type PracticeAction='missionControl'|'showDesktop'|'screenshot'
export type ActionRequest={v:1,op:'practiceAction',revision:number,position:number}&(
  {command:'enable',action:PracticeAction,allow:boolean}|{command:'press'|'restore'|'revoke'}
)
type Request=
  | ActionRequest
  | {v:1,op:'snapshot'|'refresh'}
  | {v:1,op:'draft'|'apply',revision:number,changes:Transaction}
  | {v:1,op:'inspect',revision:number,route:Route,confirm:true}
  | {v:1,op:'startNewSession',revision:number,confirm:true}
  | PreferenceRequest
  | {v:1,op:'checkForUpdates'}
interface NativeHost {
  webkit?:{messageHandlers?:{keris?:{postMessage(request:Request):Promise<unknown>}}}
}

export const nativeHost=()=>(window as NativeHost).webkit?.messageHandlers?.keris
