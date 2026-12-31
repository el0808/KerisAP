import type {Changes,ProfileSwitch} from '../src/draft'
import type {nativeHost} from '../src/host'

type Message=Parameters<NonNullable<ReturnType<typeof nativeHost>>['postMessage']>[0]
type Stage=Extract<Message,{changes:unknown}>['changes']
const switchOnly:ProfileSwitch={profile:{number:2,discardDraft:true}}
const edits={rate:500,dpi:{'1':450}} satisfies Changes

// Compile-only agreement with the native and Rust command parsers.
const valid:Stage[]=[edits,switchOnly,{debounce:20},{button:{position:4,code:484}}]
// @ts-expect-error A confirmed switch is never mixed into a settings edit.
const mixed:Stage={...edits,...switchOnly}
// @ts-expect-error A button is its own saved transaction.
const mixedButton:Stage={rate:500,button:{position:4,code:484}}
// @ts-expect-error Timing cannot be combined with a profile or another field.
const mixedTiming:Stage={debounce:16,angle:2}
// @ts-expect-error Switching always requires explicit confirmation.
const unconfirmed:Stage={profile:{number:2}}
void [valid,mixed,mixedButton,mixedTiming,unconfirmed]
