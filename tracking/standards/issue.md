# Standards 审查记录

## 规范违规 2 项

1. **S1 部分读取失败时丢失逐字段原因**。contracts/README.md 第 7 行要求 issues 按字段保留未读原因。device/src/probe.rs 第 116–118 行仅写查询组名，device/src/fields.rs 第 47–58 行遇组错误直接跳过。frontend/src/snapshot.ts 第 13、42、52 行仅查 rate 和 dpi.N。下方回放实际仅有 settings 或 dpi_xy 的 timeout，页面数据均为“未读取”。预期未读字段保留 timeout，回报率和各档提示“读取超时”。建议在 Rust 逐字段传递组失败原因并保留更具体的错误。
2. **S2 休眠和关闭路径漏发修订号与时间**。contracts/README.md 第 3 行要求 Swift 向 Web 发布前提供 revision 和 timestamp。macos/Sources/DeviceMonitor.swift 第 59、64 行直接发送错误或休眠 body，绕过第 105–107 行。macos/Sources/Probe.swift 第 22 行只构造 v 和 status。静态核对路径为进入休眠后请求 refresh，或关闭有挂起请求的窗口。预期这两条回包也能按修订号去重。建议统一封装出口，或在关闭时明确拒绝请求。未做 GUI 复现。

在项目根目录用 Node 24 和现有构建复现 S1，全程只用匿名 fixture。

```sh
node --input-type=module <<'JS'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {project} from './frontend/src/snapshot.ts'
for(const group of ['settings','dpi_xy']){
 const f=JSON.parse(readFileSync('device/tests/fixtures/online.json'))
 f.replies[group]=[]
 const raw=JSON.parse(execFileSync('.build/KerisAP.app/Contents/MacOS/keris-probe',['--replay','/dev/stdin'],{input:JSON.stringify(f),stdio:['pipe','pipe','pipe']}))
 const ui=project(raw).settings
 console.log(group,raw.issues,group==='settings'?ui.rateIssue:ui.stageDetails.map(x=>x.reason))
}
JS
```

## 代码异味 4 项，均为判断建议

- **Repeated Switches**。frontend/src/panel.js 第 77–89 行 `if(s.tab===4)` 等与 readings.js 第 28–38 行 `if(tab===4)` 等重复按数字分派，renderer.js 第 795–817 行依赖 `s.tab===1`。可共用 features.ts 第 2 行的 feature 标识及页面映射。
- **Primitive Obsession**。frontend/src/snapshot.ts 第 24–27、59 行先把模式转成中文，renderer.js 第 705–709、778 行再以 `m.light==='呼吸'` 等文案控制绘制，panel.js 第 176、203 行同样依赖文案。建议保留契约的模式值，仅显示时翻译。
- **Duplicated Code**。frontend/src/panel.js 第 118 行 `s.batteryPct<=20` 与 renderer.js 第 314、516、636、709 行 `level<=.20001`、`level<=.2`、`s.batteryPct<=20` 重复判断。可统一判定显示用的低电量状态，再交给界面和渲染层。
- **Speculative Generality**。frontend/src/panel.js 第 121、145、181 行 `draw(message,k==='tab')` 传入 force，renderer.js 第 809–814 行转给 `move(force)`，第 792–808 行完全未读此参数。建议删除这条无效参数链。
