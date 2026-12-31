# 0.3.0 代码规范审查

审查基于 0.2.2 至 0.3.0 的冻结增量。下列行号指冻结时的项目文件。[复现记录](progress.md)提供离线命令、实际结果及对照。没有接触实机或运行窗口，未更改实现。

## 明确违反约定

### S1 · 高 · 一次性核验在请求发出后才检查用户确认的实例

`CODING_STANDARDS.md:5` 要求“必须保护不确定的实例，处理超时、掉线和晚到的结果”。`macos/Sources/DeviceMonitor.swift:241–256` 校验缓存修订后调用 `probe.inspect(route)`。`macos/Sources/Probe.swift:177–179` 只传入 `["--inspect", route.rawValue]` 和可选回放路径。`device/src/inspection.rs:60–96`、`device/src/receivers/mod.rs:84–109` 会查询助手启动时唯一的同类对象，缺少宿主先前确认的标识。用户确认后、助手首次枚举前若换了同型号实例，且通知尚未到达，`macos/Sources/Inspection.swift:39–45` 虽会拒绝返回值，替换对象已经接收查询，可能被唤醒。没有观察到配置写入。

只替换匿名样本的路径，按键、独立接收器、Omni 都返回 online，分别发出 8、6、8 条报告。保持原实例和配置，仅将活动档 2 改成 3，仍返回五键。`Inspection.swift:39–40` 与 `frontend/src/inspection.ts:32–35` 均未比较这个档位。助手内部的前后复核只能覆盖助手启动之后的变化。

建议宿主自行从基线提取预期匿名实例，助手在打开前核对，按键查询前再核对配置和活动档。保留结果校验。新增“确认后、首次枚举前替换”回放，断言替换对象无打开记录和报告。现有 `device/tests/inspection.py:123–126` 只断言两次标识不同。

### S2 · 中 · 模拟切换配置被拒绝后，按提示刷新仍无法恢复编辑

`CODING_STANDARDS.md:4` 要求“共享请求的变化先更新契约并同步验证”。`contracts/0.3.md:15` 定义单独确认的切换请求。`device/src/profiles/mod.rs:40–53` 在拒绝或读回不符且仍在原配置时返回 `pending=["profile"]`。`macos/Sources/SettingsChanges.swift:113–115`、`macos/Sources/DraftSession.swift:114–145` 把它保留成可恢复草稿。前端 `frontend/src/draft.ts:83–145` 未处理该命令，遇到它返回 null，`frontend/src/editor.js:101–108,215–218` 每次复核都在 `if(!restored)return` 退出。

在配置 1 尝试切至 2，模拟拒绝并保持原配置。纯内存界面诊断中，三次刷新仍显示“切换配置未确认，请刷新核对”。将返回草稿换成空对象或普通回报率草稿即可解锁。助手故障测试见 `device/tests/session.py:200–218`，界面成功路径见 `frontend/tests/practice.test.mjs:52–75`，两者之间缺少失败恢复用例。

建议将需要再次确认的配置命令从普通可重试草稿中排除，继续保留真实的不确定结果。独立复读确认原配置后允许继续编辑。重试必须重新确认，不得自动切换。

### S3 · 中 · 共享消息类型与书面契约未同步

`CODING_STANDARDS.md:4` 要求“共享请求的变化先更新契约并同步验证”。`frontend/src/editor.js:187–203` 实际发送 `{profile:{number,discardDraft:true}}`，与 `contracts/0.3.md:15` 一致。`frontend/src/host.ts:16`、`frontend/src/session.ts:59` 依赖的 `frontend/src/draft.ts:6–17` 却未声明该分支。用同一条消息做内存类型检查得到 TS2353。当前入口是 JavaScript，`frontend/tsconfig.json:4` 中的 `checkJs: false` 使项目现有检查未覆盖这次调用。

另有 `frontend/src/host.ts:9–14`、`macos/Sources/PracticeActions.swift:14–29` 和 `macos/Sources/DeviceMonitor.swift:215–233` 共同使用的 `practiceAction`，增量契约 `contracts/0.3.md:9–16` 未描述请求、回执及会话边界。建议分开定义普通草稿与需要单独确认的命令，在实际发送点使用可检查的请求构造函数。补记模拟动作的允许字段、状态和失效条件。

## 维护性判断

### S4 · 低 · 可能的重复代码（Duplicated Code）

`macos/Sources/PracticeActions.swift:44–53` 先调用 `manager.observe(reading, query: query)`，随后再次调用 `ButtonReading.decode(reading.body["buttons"], verified: true)`。`macos/Sources/LocalActions.swift:57–77` 接受 `(0...4).contains(slot)`，而 `macos/Sources/Inspection.swift:57–73` 要求 `slot == slots[position - 1]`。模拟动作与候选核验各自使用不同强度的结构检查。建议共用一份位置、槽位、来源与代码的解码逻辑，动作服务单独处理可接管的动作和生命周期。未观察到真实输入被接管。

### S5 · 低 · 可能的重复代码（Duplicated Code）

`frontend/src/editor.js:40–44,210–214` 对切换后的推送和回执分别判断 `next.settings.generation===switching.from.settings.generation+1` 与 `now.settings.generation===from.settings.generation+1`。第一处还要求回放及连接方式匹配，第二处未直接检查这两项。建议共用一个“本次切换的目标快照是否匹配”的判断，回执分支额外要求 `status==='switched'`。现有宿主也会检查来源，未证实这处差异能导致错误提交。

本轴共 5 项，明确违规 3 项，维护性判断 2 项。最高等级为高，涉及一次性核验的实例绑定。

## 修复后复核

本节对照主线最新工作树与已有测试日志。原审查 5 项均通过复核，未结项 0。以下行号按复核时的工作树计。

| 项目 | 复核结果 |
|---|---|
| S1 已修复 | `macos/Sources/Inspection.swift:10–20,43–51` 与 `Probe.swift:178–184` 通过标准输入绑定宿主确认的身份。`device/src/inspection/target.rs:10–24,50–80` 仅允许匿名回放省略预期身份。`device/src/inspection.rs:75–85,108–125` 与 `device/src/receivers/mod.rs:98–116` 先比对再打开，按键查询前后复核档位和配置。`frontend/src/inspection.ts:34–37` 拒绝错档结果。三个助手共九组错实例回放均为零打开、零报告，配置或活动档不符均未发按键查询。 |
| S2 已修复 | `macos/Sources/DraftSession.swift:49–67,129–149,174` 将一次性配置命令从可恢复草稿中排除，仍保留不确定结果。`macos/OfflineTests/PracticeContract.swift:5–28` 覆盖拒绝、读回不符和断开。界面回放 `frontend/tests/practice.test.mjs:160–176` 确认主动复核后可编辑，无自动重试。 |
| S3 已修复 | `frontend/src/draft.ts:6–7,20–30` 定义单独的 ProfileSwitch、构造函数和互斥的 Transaction 类型。`host.ts:16`、`session.ts:59` 和 `editor.js:190` 已接入。合法请求通过类型检查。`contracts/0.3.md:18–40` 已补模拟动作、核验和恢复边界，`device/CONTRACT.md:7–19` 已同步助手参数。 |
| S4 已处理 | `macos/Sources/LocalActions.swift:53–70` 与 `Inspection.swift:47,63–79` 共用按键解码和槽位约束。`PracticeActions.swift:43–50` 直接复用已确认的来源。 |
| S5 已处理 | `frontend/src/editor.js:13–17,46,213` 对推送和回执共用 hasSwitched，回执另要求 switched。六组内存诊断中，正确切换可编辑，旧代次、错误实例、未确认警告、来源改变或缺少成功回执均保持锁定。 |

S3 复核期间发现第一版联合类型仍接受混合请求。主线补入互斥类型和 `frontend/tests/contract-types.ts:10–18` 后，独立运行 `./node_modules/.bin/tsc --noEmit` 通过。移除诊断抑制的内存对照中，合法配置切换通过，配置与回报率、按键与回报率、防抖与角度三组混合请求均被拒绝。

复核范围仅限上述五项。见[独立回放与对照](progress.md)。真实设备、权限和系统窗口未执行。
