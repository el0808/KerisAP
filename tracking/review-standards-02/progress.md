# 复核过程

静态独立审查。基准 `readonly-0.1.0` 解析为 `23a49db02dea8ef4489ce9b0c8b8ed5ff245d887`。用 `git log readonly-0.1.0..HEAD --oneline` 核对无新增提交，`git diff --merge-base readonly-0.1.0` 启动时有 45 个已跟踪文件内容变化，`git ls-files --others --exclude-standard` 涵盖新增实现、测试和证据。规范来源为 CODING_STANDARDS.md、contracts/README.md、contracts/interactive.md、device/README.md、frontend/README.md 及 frontend/baseline/README.md。按任务限定不接触硬件，不执行助手，不启动 GUI，不提交，不联网。

## 核查范围与结果

- 阅读并对照已跟踪差异和未跟踪实现，覆盖 Rust 请求、预读、计划、逐步读回、保存、隔离回放，Swift 固定助手参数、受信页面、消息解析、进程与窗口生命周期，前端快照、草稿、交互、测试、构建及追踪记录。核对 Squire 的 exchange、锁、DPI 和电源实现。旧版主说明及验收文档由主线另行更新。
- 核对七份 `tracking/main/wired-02/*.jsonl`，每份 6 个事件。记录中的读回与重连值相符，起始与恢复值相符。未见设备序列、路径或会话身份写入记录。读取已保存的记录只能核查文件内容，本次未验证实机。
- 未发现默认 Cargo 功能开放配置写入、回放失败转向真实设备、页面选择助手参数或原始命令的路径。未改动视觉基线文件。未复跑 GUI、硬件、构建或签名验证。
- 复现命令在项目根目录运行。以下 Node 24 脚本将现有项目模块加载进内存，模拟页面控件与宿主回包，不启动浏览器，未接触助手。应用入口的真实 WebKit 行为仍需由主线测试。基于审查启动时工作树，修复后输出应改变。

### 前端内存回放

第 2 档编辑第 1 档时收到实体第 4 档，Escape 与 Enter 后仍显示第 2 档，按右箭头均发送 `"4":3250`。挂起第 3 档草稿后收到缺失活动档，渲染为「当前 1 档 → 3 档」。提交中断线重连显示「连接已断开，请还原或刷新」，没有已发送未确认信息。缺 rates、缺 power、power 为 false、dpi 与 dpiXY 矛盾、缺 dpi、修订 0 六份样本均得到 `editable true applicable true`。期望选中第 4 档，未知档不回填，断线保留风险提示，信息不足时禁用相应操作。

```sh
node --input-type=module <<'JS'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const src=path=>fs.readFileSync('frontend/src/'+path,'utf8')
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64')
const draftURL=url(stripTypeScriptTypes(src('draft.ts')))
const {project}=await import(url(stripTypeScriptTypes(src('snapshot.ts'))))
const {canApply,canEdit,overlay}=await import(draftURL)
const {createEditor}=await import(url(src('editor.js').replace("'./draft'","'"+draftURL+"'")))
const sample=JSON.parse(fs.readFileSync('contracts/snapshot.json','utf8'))
const fields=['rate','dpi','idle','low','activeStage']
const source={...sample,dpiColors:['#FFFFFF','#FFFFFF','#FFFFFF','#FFFFFF'],dpiXY:sample.dpi.map(x=>[x,x]),capabilities:{editable:fields,writable:fields,rates:[125,250,500,1000],power:true}}

const moduleBody=source=>source.replace(/^import .*$/gm,'').replace(/^export /gm,'')
const {feature,pages,keyNames}=await import(url(stripTypeScriptTypes(src('features.ts'))))
const {btn,pair,toggle,group}=await import(url(src('controls.js')))
const {timeouts,warnings,usesColor}=await import(draftURL)
const icon=()=>'',emblem=''
const {performanceView,logDpi}=new Function('feature','btn','toggle','pair','icon',moduleBody(src('performance.js'))+'\nreturn {performanceView,logDpi}')(feature,btn,toggle,pair,icon)
const mountPanel=new Function('createEditor','canEdit','feature','pages','keyNames','performanceView','logDpi','btn','toggle','group','pair','icon','emblem','timeouts','warnings','usesColor',`
const makeViewer=()=>({attach(){},stop(){},queue(){}}),mountPickers=()=>({decorate(){},closePick(){},reposition(){}})
const traffic='',percentage=x=>x+'%',liveFooter=()=>'',readings=()=>'',thumbnail=''
`+moduleBody(src('panel.js'))+'\nreturn mountPanel')(createEditor,canEdit,feature,pages,keyNames,performanceView,logDpi,btn,toggle,group,pair,icon,emblem,timeouts,warnings,usesColor)
globalThis.Image=class{}
globalThis.ResizeObserver=class{observe(){} disconnect(){}}
const element=()=>({handlers:{},addEventListener(key,cb){this.handlers[key]=cb},dataset:{},style:{setProperty(){}},classList:{toggle(){}},appendChild(){},setAttribute(){},removeAttribute(){},focus(){},select(){},remove(){},querySelectorAll(){return []}})
for(const key of ['Escape','Enter','missing']){
 const sent=[]
 const input=element(),card=element(),root=element(),shell=element(),slot=element(),pen=element(),foot=element(),control=element(),range=element(),button=element(),digit=element()
 globalThis.document={...element(),createElement(tag){return tag==='div'?card:element()}}
 root.querySelector=()=>shell
 shell.querySelector=q=>q==='footer'?foot:q.includes('data-do="active"')?button:q.includes('data-field="dpi"')?range:q.includes('meter')?null:control
 foot.querySelector=()=>control
 button.querySelector=()=>digit
 shell.contains=()=>true
 pen.closest=()=>slot
 pen.dataset={do:'edit',v:'0'}
 slot.querySelector=()=>pen
 card.querySelector=()=>input
 range.dataset.field='dpi'
 const panel=mountPanel(root,{demo:false,refresh:()=>{},submit:(op,rev,patch)=>{sent.push([op,rev,patch]);return Promise.resolve({v:1,status:'draft'})}})
 const selected=()=>Number(shell.innerHTML.match(/class="slope active"[^>]*><button [^>]*data-do="active" data-v="(\d)"/)?.[1])+1
 panel.update(project(source))
 if(key==='missing'){
 const active=element()
 active.dataset={do:'active',v:'2'}
 active.matches=()=>false
 root.handlers.click({target:{closest:()=>active}})
 await new Promise(setImmediate)
 panel.update(project({...source,revision:2,activeStage:null,draftConflict:'missingOriginal'}))
 console.log('null active with a pending request: ',shell.innerHTML.match(/当前 .{1,24}配置 ./)?.[0])
 panel.dispose()
 continue
 }
 const initial=selected()
 root.handlers.click({target:{closest:()=>pen}})
 input.value='450'
 input.handlers.input()
 panel.update(project({...source,revision:2,activeStage:4}))
 input.handlers.keydown({key,preventDefault(){}})
 const after=selected()
 root.handlers.keydown({target:range,key:'ArrowRight',preventDefault(){}})
 await new Promise(setImmediate)
 console.log(key,'initial',initial,'after push 4 + finish',after,'draft calls',JSON.stringify(sent))
 panel.dispose()
}
let current=project(source),base=current.settings,settings={...base,rate:500}
console.log('source',current.id,current.profile,current.revision,base.rate)
let finish
const calls=[]
const editor=createEditor({device:()=>current,base:()=>base,settings:()=>settings,reset:()=>{},render:()=>{},feedback:()=>{},
  submit:(op,revision,changes)=>{ calls.push(op);if(op==='draft')return Promise.resolve({v:1,status:'draft'});return new Promise(resolve=>{finish=resolve})}})
function push(next){const before=current;const actual=project(next);const fresh=editor.reconcile(before,actual);current=actual;base=actual.settings;settings=fresh}
editor.stage()
const outstanding=editor.apply()
await new Promise(setImmediate)
console.log('in flight',calls, editor.state().status)
push({v:1,status:'offline',revision:2})
finish({v:1,status:'unconfirmed',reason:'uncertain',applied:[],uncertain:['rate'],pending:[]})
await outstanding
push({...source,revision:3,draftConflict:'disconnected'})
console.log('after unplug and reconnect',editor.state().status, 'calls',calls)
for(const [desc,input,key,value] of [
  ['no rates', {...source,capabilities:{editable:fields,writable:fields}},'rate',500],
  ['no power', {...source,capabilities:{editable:fields,writable:fields}},'idle',5],
  ['power disabled', {...source,capabilities:{editable:fields,writable:fields,power:false}},'idle',5],
  ['contradictory dpi', {...source,dpi:[850,800,1600,3200]},'dpi',{'1':450}],
  ['no dpi', {...source,dpi:undefined},'dpi',{'1':450}],
  ['zero revision', {...source,revision:0},'rate',500]
]){
 const d=project(input)
 console.log(desc,'editable',canEdit(d,key,0),'applicable',canApply(d,{[key]:value}))
}
JS
```

### 证据验证的优化模式复现

实际七项均通过。只在内存将 rate 预期改为错误的 123，普通模式拒绝，优化模式仍输出 PASS。两种编译方式都应拒绝错误预期。脚本只导入校验函数，未调用任何访问设备的入口。

```sh
python3 -B - <<'PY'
import pathlib, runpy
source = pathlib.Path("tests/verify_evidence.py")
data = runpy.run_path(str(source))
for field in data["fields"]():
    data["verify"](field)
for level in (0, 1):
    ns = {"__file__": str(source.resolve()), "__name__": "review"}
    exec(compile(source.read_text(), str(source), "exec", optimize=level), ns)
    module = ns["wired"]
    old = module.TRIALS["rate"]
    module.TRIALS["rate"] = 123
    print("mismatching rate test, optimize", level)
    try:
        ns["verify"]("rate")
    except AssertionError:
        print("rejected")
    finally:
        module.TRIALS["rate"] = old
PY
```
