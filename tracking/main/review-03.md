# KERIS AP 0.3.0 独立复审

本次按原项目约定分成规范和规格两项独立审查。行为偏差与受限功能各由一位开发者负责，主线负责界面、宿主联调和复现修正。两名审查者各自从新上下文工作。下列发现针对首轮候选，结论以各小节的复核状态为准。两个方向独立计数，同一问题可能同时出现。

审查从已确认的空白起点 `79582da` 检查 Git 变更和未跟踪文件。针对 0.2.2 以后未提交的部分，另用 0.2.2 源码归档与本轮首个集成版本冻结比对。初审所在行号随修复有所移动。核验均以匿名输入和隔离测试完成。

## Standards

[独立审查记录](../review03-standards/progress.md) · [本轴完整报告](../review03-standards/issue.md)

审查基于 0.2.2 至 0.3.0 的冻结增量。下列行号指冻结时的项目文件。[复现记录](../review03-standards/progress.md)提供离线命令、实际结果及对照。没有接触实机或运行窗口，未更改实现。

### 明确违反约定

#### S1 · 高 · 一次性核验在请求发出后才检查用户确认的实例

`CODING_STANDARDS.md:5` 要求“必须保护不确定的实例，处理超时、掉线和晚到的结果”。`macos/Sources/DeviceMonitor.swift:241–256` 校验缓存修订后调用 `probe.inspect(route)`。`macos/Sources/Probe.swift:177–179` 只传入 `["--inspect", route.rawValue]` 和可选回放路径。`device/src/inspection.rs:60–96`、`device/src/receivers/mod.rs:84–109` 会查询助手启动时唯一的同类对象，缺少宿主先前确认的标识。用户确认后、助手首次枚举前若换了同型号实例，且通知尚未到达，`macos/Sources/Inspection.swift:39–45` 虽会拒绝返回值，替换对象已经接收查询，可能被唤醒。没有观察到配置写入。

只替换匿名样本的路径，按键、独立接收器、Omni 都返回 online，分别发出 8、6、8 条报告。保持原实例和配置，仅将活动档 2 改成 3，仍返回五键。`Inspection.swift:39–40` 与 `frontend/src/inspection.ts:32–35` 均未比较这个档位。助手内部的前后复核只能覆盖助手启动之后的变化。

建议宿主自行从基线提取预期匿名实例，助手在打开前核对，按键查询前再核对配置和活动档。保留结果校验。新增“确认后、首次枚举前替换”回放，断言替换对象无打开记录和报告。现有 `device/tests/inspection.py:123–126` 只断言两次标识不同。

#### S2 · 中 · 模拟切换配置被拒绝后，按提示刷新仍无法恢复编辑

`CODING_STANDARDS.md:4` 要求“共享请求的变化先更新契约并同步验证”。`contracts/0.3.md:15` 定义单独确认的切换请求。`device/src/profiles/mod.rs:40–53` 在拒绝或读回不符且仍在原配置时返回 `pending=["profile"]`。`macos/Sources/SettingsChanges.swift:113–115`、`macos/Sources/DraftSession.swift:114–145` 把它保留成可恢复草稿。前端 `frontend/src/draft.ts:83–145` 未处理该命令，遇到它返回 null，`frontend/src/editor.js:101–108,215–218` 每次复核都在 `if(!restored)return` 退出。

在配置 1 尝试切至 2，模拟拒绝并保持原配置。纯内存界面诊断中，三次刷新仍显示“切换配置未确认，请刷新核对”。将返回草稿换成空对象或普通回报率草稿即可解锁。助手故障测试见 `device/tests/session.py:200–218`，界面成功路径见 `frontend/tests/practice.test.mjs:52–75`，两者之间缺少失败恢复用例。

建议将需要再次确认的配置命令从普通可重试草稿中排除，继续保留真实的不确定结果。独立复读确认原配置后允许继续编辑。重试必须重新确认，不得自动切换。

#### S3 · 中 · 共享消息类型与书面契约未同步

`CODING_STANDARDS.md:4` 要求“共享请求的变化先更新契约并同步验证”。`frontend/src/editor.js:187–203` 实际发送 `{profile:{number,discardDraft:true}}`，与 `contracts/0.3.md:15` 一致。`frontend/src/host.ts:16`、`frontend/src/session.ts:59` 依赖的 `frontend/src/draft.ts:6–17` 却未声明该分支。用同一条消息做内存类型检查得到 TS2353。当前入口是 JavaScript，`frontend/tsconfig.json:4` 中的 `checkJs: false` 使项目现有检查未覆盖这次调用。

另有 `frontend/src/host.ts:9–14`、`macos/Sources/PracticeActions.swift:14–29` 和 `macos/Sources/DeviceMonitor.swift:215–233` 共同使用的 `practiceAction`，增量契约 `contracts/0.3.md:9–16` 未描述请求、回执及会话边界。建议分开定义普通草稿与需要单独确认的命令，在实际发送点使用可检查的请求构造函数。补记模拟动作的允许字段、状态和失效条件。

### 维护性判断

#### S4 · 低 · 可能的重复代码（Duplicated Code）

`macos/Sources/PracticeActions.swift:44–53` 先调用 `manager.observe(reading, query: query)`，随后再次调用 `ButtonReading.decode(reading.body["buttons"], verified: true)`。`macos/Sources/LocalActions.swift:57–77` 接受 `(0...4).contains(slot)`，而 `macos/Sources/Inspection.swift:57–73` 要求 `slot == slots[position - 1]`。模拟动作与候选核验各自使用不同强度的结构检查。建议共用一份位置、槽位、来源与代码的解码逻辑，动作服务单独处理可接管的动作和生命周期。未观察到真实输入被接管。

#### S5 · 低 · 可能的重复代码（Duplicated Code）

`frontend/src/editor.js:40–44,210–214` 对切换后的推送和回执分别判断 `next.settings.generation===switching.from.settings.generation+1` 与 `now.settings.generation===from.settings.generation+1`。第一处还要求回放及连接方式匹配，第二处未直接检查这两项。建议共用一个“本次切换的目标快照是否匹配”的判断，回执分支额外要求 `status==='switched'`。现有宿主也会检查来源，未证实这处差异能导致错误提交。

本轴共 5 项，明确违规 3 项，维护性判断 2 项。最高等级为高，涉及一次性核验的实例绑定。

### 修复后复核

本节对照主线最新工作树与已有测试日志。原审查 5 项均通过复核，未结项 0。以下行号按复核时的工作树计。

| 项目 | 复核结果 |
|---|---|
| S1 已修复 | `macos/Sources/Inspection.swift:10–20,43–51` 与 `Probe.swift:178–184` 通过标准输入绑定宿主确认的身份。`device/src/inspection/target.rs:10–24,50–80` 仅允许匿名回放省略预期身份。`device/src/inspection.rs:75–85,108–125` 与 `device/src/receivers/mod.rs:98–116` 先比对再打开，按键查询前后复核档位和配置。`frontend/src/inspection.ts:34–37` 拒绝错档结果。三个助手共九组错实例回放均为零打开、零报告，配置或活动档不符均未发按键查询。 |
| S2 已修复 | `macos/Sources/DraftSession.swift:49–67,129–149,174` 将一次性配置命令从可恢复草稿中排除，仍保留不确定结果。`macos/OfflineTests/PracticeContract.swift:5–28` 覆盖拒绝、读回不符和断开。界面回放 `frontend/tests/practice.test.mjs:160–176` 确认主动复核后可编辑，无自动重试。 |
| S3 已修复 | `frontend/src/draft.ts:6–7,20–30` 定义单独的 ProfileSwitch、构造函数和互斥的 Transaction 类型。`host.ts:16`、`session.ts:59` 和 `editor.js:190` 已接入。合法请求通过类型检查。`contracts/0.3.md:18–40` 已补模拟动作、核验和恢复边界，`device/CONTRACT.md:7–19` 已同步助手参数。 |
| S4 已处理 | `macos/Sources/LocalActions.swift:53–70` 与 `Inspection.swift:47,63–79` 共用按键解码和槽位约束。`PracticeActions.swift:43–50` 直接复用已确认的来源。 |
| S5 已处理 | `frontend/src/editor.js:13–17,46,213` 对推送和回执共用 hasSwitched，回执另要求 switched。六组内存诊断中，正确切换可编辑，旧代次、错误实例、未确认警告、来源改变或缺少成功回执均保持锁定。 |

S3 复核期间发现第一版联合类型仍接受混合请求。主线补入互斥类型和 `frontend/tests/contract-types.ts:10–18` 后，独立运行 `./node_modules/.bin/tsc --noEmit` 通过。移除诊断抑制的内存对照中，合法配置切换通过，配置与回报率、按键与回报率、防抖与角度三组混合请求均被拒绝。

复核范围仅限上述五项。见[独立回放与对照](../review03-standards/progress.md)。真实设备、权限和系统窗口未执行。

## Spec

[独立审查记录](../review03-spec/progress.md) · [本轴完整报告](../review03-spec/issue.md)

初审共 **7 项**，最高为 **高**。实现错误 5 项，缺失或部分实现 2 项，需求外行为 0 项。复核时 7 项均已处理，本轴未留下待修复项。严重度按初审时的用户影响记录。文中先列初审路径，再列修复复核，避免将已经处理的问题算成当前版本遗留。

基准为 79582da8d60a7d25c5f3214b0e0ce765a20bdc78，结合 0.2.2 源码归档与 0.3 首轮候选差异。源码位置相对 KerisAP，初审行号对应 .build/v03/review/current。以下产品规格和工单引自 ../Keris-AP-任务包。只做静态检查、匿名离线回放与已有日志核对，未操作实机。

### 实现错误

#### S01　高　只读核验在查询后才识别同类设备已被替换

规格第 90 行「型号 ID 不能代替物理设备身份」，工单 27 第 16 行「失效旧快照和待提交操作」，设备助手契约初版第 13 行「仅在用户明确选择核验且当前来源一致时」。

`macos/Sources/Probe.swift:177–179` 只传核验种类，`device/src/inspection.rs:60–93` 和 `device/src/receivers/mod.rs:84–105` 重新选择当时唯一同类目标，`macos/Sources/Inspection.swift:38–45` 在结果返回时才核对原实例。若用户确认 A 后、插拔事件送达前目标已换成 B，助手会向 B 发出查询。将三份核验样本中的唯一路径换成 sim-replacement，五键、专属接收器、Omni 分别记录了 8、6、8 个查询。宿主会丢弃不符结果，仍可能唤醒未经本次确认的鼠标。未观察到设置写入。

复核通过。宿主从原快照提取来源，经 `--expected` 传入助手，打开句柄前核对实例，读取五键前后核对板载配置和活动档。已独立核对交互及只读 Rust 助手和 Swift/UniFFI 助手，三条路径身份不符均返回 device-changed，打开句柄和发包均为零。单改配置或活动档时不发送五键查询。

#### S02　中　被拒绝的切换指令残留在普通草稿中

工单 26 第 16–17 行「切换时警示旧草稿作废」「模拟实体切换、拒绝与恢复原配置」，0.3 契约第 15 行「按钮和切配置均与普通设置互斥」。

在离线体验由配置 1 切到 2，模拟 reject 或 mismatch。`device/src/profiles/mod.rs:43–53` 返回 pending 中的 profile，`macos/Sources/DraftSession.swift:114–145` 将切换指令重新挂为草稿。`frontend/src/draft.ts:83–145` 不接受这类普通草稿，导致 `frontend/src/editor.js:101–114,215–217` 反复提示「切换配置未确认，请刷新核对」。内存回放确认刷新仍锁定，必须先清空草稿再刷新。未发生自动切换。

复核通过。宿主将一次性切换排除在重试草稿和界面草稿之外，仍保留不确定结果。模拟拒绝后，主动复核能恢复编辑，再次切换需要重新确认。原生、界面两组回归通过。

#### S03　中　中断后已有离线提示，第一次主动复核读回原设备仍不能解锁

工单 06 第 17 行「唤醒后一次有效读取即可恢复」，交互契约第 37 行「同实例、同来源、同配置，相关字段有效的显式刷新才解除本次风险」。

`macos/Sources/DeviceMonitor.swift:126–135` 用上次快照的在线状态决定是否开始主动复核。以模拟切配置中断为例，若窗口最后收到的是离线回执，即使用户按 ⌘R 已读回原实例及原配置，该次读数也不会进入 `DraftSession.check` 的复核分支。此情形与 S02 有别，错误发生时无需存在任何待办草稿。

复核通过。保留「当前窗口已有快照」的约束，实际目标由本次重读核对。首次开窗、自动推送和换到其他实例后刷新仍保留原风险。已核对模拟断开后的复核及重开窗口保留警告的原生回归。

#### S04　中　改绑一个板载键会清除另一键的模拟 Mac 动作

工单 23 第 15 行「其他四键保持原状」，规格第 152 行 T07「未修改的侧键保持原值」。

在离线体验为前侧键启用 Mac 动作，再单独改变后侧键的板载动作。`macos/Sources/PracticeActions.swift:44–53` 将新读数交给 `macos/Sources/LocalActions.swift:47–52`。任一来源记录变化都会清空所有本机绑定。前侧键板载值未变，但已启用的 Mac 动作消失。该旧组件首次接入本轮面向用户的流程后可以触发此问题。

复核通过。新实现逐个核对实例、配置、来源、位置、槽位和原动作。仅丢弃自身已改变或无法再确认的绑定。已核对原生相邻按键回归及断线、换设备、撤权和退出保护。

#### S05　低　电源候选列表不完整时，界面允许提交，助手拒绝

规格第 91 行「硬件能力由后端统一提供」，第 158 行 T13「选项来自能力声明」，工单 19 第 16 行「任一项缺失或过期时禁止覆盖」。

在 power.json 正常回放快照中分别删掉 powerIdle 或 powerLow，保留原值和写权限。`frontend/src/equipment.ts:54–55` 和 `frontend/src/snapshot.ts:87–98` 会补入默认选项，`macos/Sources/SettingsChanges.swift:180–185` 跳过缺失的数组。两个样本的前端均允许改为 5 分钟，但 `device/src/apply/plan.rs:293–297` 都返回 blocked / capability。正常助手会提供两个数组，风险限于缺漏或旧版快照，未见误写。

复核通过。原值保留显示，缺任一候选列表时同时禁用两项修改。独立重验两个缺漏样本各改一个时间及阈值，共四次均禁止提交，主线的原生与页面回归也通过。

### 缺失或部分实现

#### S06　低　抬升高度仅有校准风险，缺少功能说明

规格第 52 行 U15「了解防抖和抬升高度的作用以及校准影响」。`frontend/src/readings.js:71` 只说明调整可能重置校准，用户仍无法判断该设置影响什么。

复核通过。偏好页已解释鼠标离开表面达到一定高度后停止追踪，保留校准风险及禁用说明。

#### S07　低　部分已知核验失败原因只显示通用提示

规格第 19 行「连接不明或读取失败时，保留用户判断所需的信息」，设备助手契约初版第 17 行「按 status 和 reason 展示」。

`frontend/src/inspection.ts:9–17,28` 将缺少原配置、路由不符、无效回复、通信中断及仅检测到接收器一并显示为「核验未通过，请检查连接后重试」。例如读五键前缺少配置或活动档时，用户无法知道应当先刷新当前状态。应将已知原因映射为本地提示，未知原因使用通用文本，继续清空旧结果。

复核通过。五个已知原因现有独立提示。未知原因保留通用说明，界面不回显任意字符串，失败后仍显示按键未读取。已核对主线核验提示回归。

### 需求外行为与准入边界

没有发现新增的需求外业务功能。五页正常底栏已移除「已保存」和刷新按钮，菜单及 ⌘R 保留主动复核。新会话确认后重读，旧草稿不跨目标重放。模拟数据和本机偏好隔离，正式写入仍限七类有线设置。Logo 关闭态只预览，实体改绑、Mac 动作权限、板载配置、校准、无线写入及固件操作仍受限。实机逐项核验、性能及公开发布条件另按工单执行，未把这些待验项重复计为本轮缺陷。

规范初审 5 项，最高为高，涉及核验前的实例绑定，复核未结 0 项。规格初审 7 项，最高为高，涉及替换设备误查询，复核未结 0 项。
