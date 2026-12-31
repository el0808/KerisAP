# 审查记录

已读项目约定、主线任务、两组进展和 code-review、TDD、diagnosing-bugs 指南。原始基准 `79582da8d60a7d25c5f3214b0e0ce765a20bdc78` 至 HEAD 只有 `23a49db`。已核对 `git diff --merge-base 79582da --stat` 与 `git ls-files --others --exclude-standard`。0.2.2 无独立提交，本轮按 `.build/v03/review/changed.txt`、`increment.patch` 和 `git diff --no-index --stat -- prior current` 审查固定增量。共 127 个文件，5,670 行新增，540 行删除。

范围包括 Swift 宿主、诊断桥、Rust 传输与回放、界面、离线测试和构建脚本。未修改实现、测试、用户文件或构建产物，未运行任何实机、权限、系统应用、浏览器或联网操作。沿用已有匿名诊断和前端回放边界。以下命令各自在工程根目录启动，输出为冻结增量的缺陷证据。仅作审查，修复前需要主线在实际应用和助手接口补回归。

## 1. 核验目标

使用已有的 capabilities-03 开发探针，所有调用显式指定回放，输入只经内存。仅在普通快照后替换模拟路径。应用请求参数取自 `Probe.inspect`。预期宿主确认的查询只发给原实例，替换对象收到零条查询。实际三种路径分别打开 1 个模拟句柄，发出 8、6、8 条报告，返回 online。相同输入去掉路径替换后，三种实例均不变。宿主对实例变化的事后拒绝由静态代码核对，此实验未启动宿主。

```sh
cd device && python3 -B - <<'PY'
import json, pathlib, subprocess
def read(sample, *args):
    p = subprocess.run(["target/capabilities-03/debug/keris-probe",*args,"--replay","/dev/stdin"], check=True,input=json.dumps(sample),text=True,capture_output=True)
    return json.loads(p.stdout),json.loads(p.stderr.splitlines()[-1])
bad=[]
for route in ('buttons','dongle','omni'):
    sample = json.loads(pathlib.Path(f'tests/fixtures/inspect-{route}.json').read_text())
    key='id' if route=='buttons' else 'receiverId'
    before,_=read(sample)
    sample['devices'][0]['path']='sim-replacement'
    after,trace=read(sample,'--inspect',route)
    switched=before[key]!=after.get(key)
    print(route,'instance changed?',switched,'status',after['status'],'handles',len(trace['opened']),'reports',len(trace['reports']))
    if switched and trace['reports']: bad.append(route)
assert not bad, bad
PY
```

同实例控制变量检查。仅替换 profile 回复的活动档。预期受先前快照约束的核验作废。实际 id 和配置相同，活动档从 2 变 3，返回 5 个绑定。Swift 与 UI 均未再比较活动档。助手对其内部两次读取间切档的既有保护仍有效。

```sh
cd device && python3 -B - <<'PY'
import json, pathlib, subprocess
s = json.loads(pathlib.Path('tests/fixtures/inspect-buttons.json').read_text())
def read(*args):
    p=subprocess.run(["target/capabilities-03/debug/keris-probe",*args,"--replay","/dev/stdin"],check=True,input=json.dumps(s),text=True,capture_output=True)
    return json.loads(p.stdout),json.loads(p.stderr.splitlines()[-1])
before,_=read()
f=s['replies']['profile'][0].split()
f[11]='03'
s['replies']['profile']=[' '.join(f)]
after,trace=read('--inspect','buttons')
print('same id?',before['id']==after['id'],'same profile?',before['profile']==after['profile'],'stages',before['activeStage'],after['activeStage'],'reported bindings',len(after.get('buttons',[])))
assert before['activeStage']==after.get('activeStage') or 'buttons' not in after
PY
```

## 2. 失败的模拟配置切换

以下为纯内存前端诊断，输入形状按 `device/src/profiles/mod.rs` 和 `macos/Sources/DraftSession.swift` 的拒绝分支建立。未启动窗口或写入样本。预期独立重读确认原配置后可以继续编辑，重试切换时重新确认。实际三次刷新都显示“切换配置未确认，请刷新核对”，最后 locked 为 true。只将 `draft:patch` 换成 `draft:n===2?patch:{}` 或 `draft:n===2?patch:{rate:500}`，第 3 版即恢复。回执类型和递增修订号相同。

```sh
cd .build/v03/review/current && node --input-type=module <<'JS'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
registerHooks({resolve(s,c,next){return next(['./draft','./equipment'].includes(s)?s+'.ts':s,c)}})
const {createEditor}=await import('./frontend/src/editor.js')
const {project}=await import('./frontend/src/snapshot.ts')
const sample=JSON.parse(readFileSync('./contracts/practice-1.json'))
let current=project(sample), saved=current.settings, local=structuredClone(saved)
const patch={profile:{number:2,discardDraft:true}}
const push=n=>{
 const previous=current
 const next=project({...sample,revision:n,draft:patch})
 local=editor.reconcile(previous,next,null)
 current=next
 saved=next.settings
}
const editor=createEditor({device:()=>current,settings:()=>local,base:()=>saved,
 reset:v=>{local=v;saved=current.settings},render:()=>{},feedback:()=>{},submit:async op=>{
 if(op==='draft')return {v:1,status:'draft'}
 push(2)
 return {v:1,status:'failed',reason:'rejected',applied:[],pending:['profile']}
}})
await editor.switchProfile(2)
console.log('after failure',editor.state().status)
for (let n=3;n<=5;n++){push(n); editor.review(current); console.log('refresh',n,editor.state().status)}
assert.equal(editor.locked,false)
JS
```

## 3. 共享消息

TypeScript 只在内存中核对契约所示的请求。预期类型接受该请求。实际返回 TS2353，提示 “'profile' does not exist in type 'Changes'”。`rg -n 'practiceAction' .build/v03/review/current/{contracts,device/CONTRACT.md,tracking/behavior-03/contract.md}` 在冻结时未找到该操作的书面约定。实际前端和 Swift 内部均有处理。

```sh
cd frontend && node --input-type=module <<'JS'
import ts from 'typescript'
import {resolve} from 'node:path'
const name=resolve('../.build/v03/review/current/frontend/src/__review03.ts')
const opts=ts.convertCompilerOptionsFromJson(ts.readConfigFile('tsconfig.json',ts.sys.readFile).config.compilerOptions,process.cwd()).options
const host=ts.createCompilerHost(opts)
const old=host.getSourceFile.bind(host)
host.getSourceFile=(path,...rest)=>path===name?ts.createSourceFile(name,`import {nativeHost} from './host.ts'
nativeHost()?.postMessage({v:1,op:"apply",revision:1,changes:{profile:{number:2,discardDraft:true}}})`,ts.ScriptTarget.Latest,true):old(path,...rest)
const app=ts.createProgram([name],opts,host)
const errors=app.getSemanticDiagnostics(app.getSourceFile(name))
for(const error of errors)console.log(error.code,ts.flattenDiagnosticMessageText(error.messageText,' '))
process.exitCode=errors.length?1:0
JS
```

## 交接

第一、二项已向主线即时说明。另列两项维护性判断，具体位置及建议见 [问题记录](issue.md)。真实设备生命周期、系统睡眠、窗口和权限验证均留待主线安排。

## 修复后复核

直接比较主线工作树与冻结副本，核对 Swift 消息收发、Rust 入口和设备选择、前端、两份契约及新增回放。对照主线 `.build/v03/bound-red.log`、`bound-first.log` 的失败，最终 `bound-swift.log` 有 60 项 PASS，`inspection-messages-green.log` 有 28 项通过、0 项失败。日志由主线生成。本轮独立执行了以下内存诊断，未启动浏览器、系统应用或实际 HID。

### S1 身份与选择器校验

分别以 Rust 交互、Rust 只读、Swift 助手调用三种显式回放。9 组正常身份均返回 online。9 组变更身份均为 device-changed，打开与报告列表均为空。另 6 组有线配置或档位不符时均未查询按键。主线 `device/tests/inspection.py` 另覆盖回放对象路径更换和 malformed 输入。下列检查反向固定样本，仅改变宿主传入的预期标识，避免写入任何文件。

```sh
python3 -B - <<'PY'
import json,subprocess
def read(*args,expected=None):
    cmd = [binary,*args,"--replay",f'device/tests/fixtures/inspect-{route}.json']
    out = subprocess.run(cmd, input=json.dumps(expected) if expected else "", text=True,capture_output=True,check=True,timeout=8)
    return json.loads(out.stdout),json.loads(out.stderr.splitlines()[-1])
for binary in ('device/target/capabilities-03/debug/keris-probe','device/target/capabilities-03-read/debug/keris-probe','bridge/target/capabilities-03/keris-probe'):
    for route in ('buttons','dongle','omni'):
        hint,_=read()
        keys=['v','id','profile','activeStage'] if route=='buttons' else ['v','receiverId']
        base={k:hint[k] for k in keys}
        def inspect(fields):return read('--inspect',route,'--expected',expected=fields)
        ok,trace=inspect(base)
        assert ok['status']=='online' and ok['replay']==True
        modified={**base,keys[1]:base[keys[1]][:-16]+'0'*16}
        bad,trace=inspect(modified)
        assert bad['reason']=='device-changed' and trace==dict(opened=[],reports=[])
        if route=='buttons':
            for delta in (dict(profile=2),dict(activeStage=3)):
                bad,trace=inspect({**base,**delta})
                assert bad['reason']=='device-changed' and 'buttons' not in bad
                assert not any(bytes.fromhex(b)[1:4]==bytes([18,5,0]) for b in trace['reports'])
        print(binary,route,'ok')
PY
```

### S2、S3、S5 前端检查

复用上方“失败的模拟配置切换”脚本，删除冻结目录的 `cd`，把 `revision:n,draft:patch` 改为 `revision:n`，对应主线 `PracticeContract.swift:5–28` 已确认的无草稿响应。首次重读即清除提示，第三至第五版均可编辑。复用“共享消息”脚本，将内存文件名改成 `resolve('src/__review03.ts')`，原合法请求的类型诊断由 TS2353 降为 0。同期试验混合发送 rate 和 profile 时也得到 0 个诊断，已告知主线这项静态限制。主机仍拦截该组合。

额外检查相同回执下的来源、目标、代次、警告和确认状态。匹配目标且收到 switched 时解锁。其余五种情况均保持锁定。

```sh
node --input-type=module <<'JS'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
registerHooks({resolve(s,c,next){return next(['./draft','./equipment'].includes(s)?s+'.ts':s,c)}})
const {createEditor}=await import('./frontend/src/editor.js')
const {project}=await import('./frontend/src/snapshot.ts')
const [first,second]=[1,2].map(n=>JSON.parse(readFileSync('contracts/practice-'+n+'.json')))
for(const [name,delta] of Object.entries({ok:{},stale:{replayGeneration:1},wrongID:{id:'usb:other'},warning:{saveUnconfirmed:true},live:{replay:false},noAck:{}})){
 let current=project(first),saved=current.settings,local=structuredClone(saved)
 const editor=createEditor({device:()=>current,settings:()=>local,base:()=>saved,
 reset:v=>{local=v;saved=current.settings},render:()=>{},feedback:()=>{},submit:async (op,revision,patch)=>{
  assert.deepEqual(patch,{profile:{number:2,discardDraft:true}})
  if(op==='draft')return {v:1,status:'draft'}
  const next=project({...second,...delta})
  local=editor.reconcile(current,next,null)
  current=next
  saved=next.settings
  return {v:1,status:name==='noAck'?'failed':'switched',applied:['profile'],pending:[]}
 }})
 await editor.switchProfile(2)
 console.log(name,'locked',editor.locked)
 assert.equal(editor.locked,name!=='ok')
}
JS
```

S4 按现行 `ButtonReading.decode`、`LocalActions.confirmedSources` 与 `PracticeActions.execute` 核对解码及绑定归属。主线离线记录中无关按键保持、撤权、重连及退出均通过。

### S3 互斥类型补验

主线补充 `Transaction` 后，`.build/v03/types-red.log` 中原先三处 TS2578 已消失。独立在 `frontend` 下运行 `./node_modules/.bin/tsc --noEmit` 退出 0。再直接向宿主类型分别提交合法切换与三类混合请求，得到 `diagnostic lines [ 5, 6, 7 ]`，只有混合请求产生诊断。此项额外边界已经验证通过。

```sh
cd frontend && node --input-type=module <<'JS'
import ts from 'typescript'
import {resolve} from 'node:path'
const name=resolve('src/__review03.ts')
const opts=ts.convertCompilerOptionsFromJson(ts.readConfigFile('tsconfig.json',ts.sys.readFile).config.compilerOptions,process.cwd()).options
const host=ts.createCompilerHost(opts)
const old=host.getSourceFile.bind(host)
host.getSourceFile=(path,...rest)=>path===name?ts.createSourceFile(name,`import {nativeHost} from './host.ts'
const send=(changes:Parameters<NonNullable<ReturnType<typeof nativeHost>>['postMessage']>[0])=>nativeHost()?.postMessage(changes)
const choice={profile:{number:2,discardDraft:true}} as const
send({v:1,op:"apply",revision:1,changes:choice})
send({v:1,op:"apply",revision:1,changes:{...choice,rate:500}})
send({v:1,op:"apply",revision:1,changes:{button:{position:4,code:484},rate:500}})
send({v:1,op:"apply",revision:1,changes:{debounce:16,angle:2}})`,ts.ScriptTarget.Latest,true):old(path,...rest)
const app=ts.createProgram([name],opts,host)
const errors=app.getSemanticDiagnostics(app.getSourceFile(name))
const lines=errors.map(e=>e.file.getLineAndCharacterOfPosition(e.start).line+1)
console.log('diagnostic lines',lines)
if(JSON.stringify(lines)!=='[5,6,7]')throw new Error('unexpected type verdict')
JS
```
