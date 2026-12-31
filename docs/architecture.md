# 从一张 DPI 卡片追踪到一次 USB 提交

日常运行只有一个菜单栏应用。设置窗口加载本地网页，设备助手由宿主按需启动。两个进程都随应用打包。运行时不依赖网络服务、Node 或 Rust 工具链。

## 读取路径

| 层 | 入口 | 负责的状态 |
|---|---|---|
| 生命周期 | [AppDelegate.swift](../macos/Sources/AppDelegate.swift)、[DeviceEvents.swift](../macos/Sources/DeviceEvents.swift) | 菜单、普通设置窗、独立体验窗、USB 通知和睡眠事件。每个窗口独立持有页面与会话 |
| 会话 | [DeviceMonitor.swift](../macos/Sources/DeviceMonitor.swift)、[StageChanges.swift](../macos/Sources/StageChanges.swift) | 当前实例、连接、可见性、排队读写和修订号。窗口不可见时停用实体档位跟随 |
| 助手 | [Probe.swift](../macos/Sources/Probe.swift)、[Diagnostic.swift](../bridge/Diagnostic.swift)、[UniFFI 接口](../bridge/src/lib.rs) | 固定操作、超时和进程隔离。档位提示只传两个字节，页面不能指定原始 HID 命令 |
| 设备 | [probe.rs](../device/src/probe.rs)、[wire.rs](../device/src/wire.rs)、[fields.rs](../device/src/fields.rs) | 用 Squire 的设备登记与协议组件识别唯一目标，解析原始读数、缺失原因和能力 |
| 界面 | [session.ts](../frontend/src/session.ts)、[snapshot.ts](../frontend/src/snapshot.ts)、[panel.js](../frontend/src/panel.js) | 接收版本化快照，拒绝迟到数据，显示当前值与本地草稿。模型资源放在 Vue 深层响应式跟踪之外 |

只驻留菜单时查询电量。打开设置后读取完整配置。可见窗口内独立观察配置号和活动档的变化。提示变化会触发完整重读，不能单凭提示替换设备状态。当用户连续按键时，界面可能略过中间档。提交时暂停档位查询，结束后再跟随设备。

## 编辑和保存

举例，设备正在使用第 2 档 800 DPI。用户只把第 1 档从 400 改成 450。

1. [performance.js](../frontend/src/performance.js) 的铅笔维护输入框，回车确认本次输入。此时 [draft.ts](../frontend/src/draft.ts) 只产生 `{"dpi":{"1":450}}`。若用户点击卡片切换到第 1 档，差异中还会有 `activeStage: 1`。UI 索引从 0 开始，设备档号从 1 开始。
2. [editor.js](../frontend/src/editor.js) 先发 `draft`。宿主的 [DraftSession](../macos/Sources/DraftSession.swift) 记录基线。收到实体切档时，未改动的选中卡片继续跟随设备，编辑中的数字和焦点在该档仍有效时保留。关窗不会自动提交。
3. 点「应用」才发 `apply`。宿主核对版本、当前草稿和 [SettingsChanges](../macos/Sources/SettingsChanges.swift) 约束。设备端独立检查目标、配置、XY、档色及已经过实机验证的可写范围。缺少活动档会阻止所有真实写入。
4. [plan.rs](../device/src/apply/plan.rs) 生成只含差异及必要伴随值的操作。[transaction.rs](../device/src/apply/transaction.rs) 在同一个已锁定的句柄上执行，紧邻修改和保存前核对当前配置与档位，读回满足要求后只尝试一次保存。收到拒绝或丢失响应时不会自动重试。
5. [ApplyReceipt](../macos/Sources/ApplyReceipt.swift) 区分已保存、部分生效、未确认、未执行和失败。[PersistenceCheck](../macos/Sources/PersistenceCheck.swift) 在重新连接时核对先前确认的修改。如果另一项已生效，「还原」只丢弃本地编辑。重新取得同一设备和配置的有效读数后，才解除对应的风险提示。

复查此路径可从 [有线回放](../device/tests/apply.py)、[跨窗和部分生效](../macos/OfflineTests/ReviewContract.swift)、[界面操作](../frontend/tests/drafts.test.mjs) 和 [原生整窗](../tests/ApplicationSmoke.swift) 入手。字段约定见[交互契约](../contracts/interactive.md)。

## 0.3 会话边界

[SettingsWindow](../macos/Sources/SettingsWindow.swift) 管理一份页面和对应的监视器。普通窗口使用菜单所属的监视器，关闭时保留会话。体验窗口另建 [PracticeSession](../macos/Sources/PracticeSession.swift)，没有访问真实硬件的后备路径。普通模式只有菜单栏时，不创建第二个窗口或 WebView。

[Inspection](../macos/Sources/Inspection.swift) 从已有快照生成一份最小的预期身份，助手在打开设备前核验。专项读取只向发起的窗口返回结果，后台查询不获得额外读写能力。失败或换实例时清掉旧观测。接收器插拔会合并触发接收器在场重读，不会打断有线提交。

[DraftSession](../macos/Sources/DraftSession.swift) 处理跨窗口草稿、未确认回执与显式复核。只要上次操作仍有风险，普通推送不能解锁。新的 USB 会话需要单独确认并重新读取。一次性切换配置从可重试草稿中排除。

## 扩展时从哪里入手

- **只改界面或镜头。** 在 [features.ts](../frontend/src/features.ts) 登记型号、按键锚点、镜头和页面，由 [page-views.js](../frontend/src/page-views.js) 绑定页面内容。复用现有下拉菜单。[appearance.ts](../frontend/src/appearance.ts) 只管理主题。模型在 [renderer.js](../frontend/src/renderer.js) 处理绘制、暂停和资源释放，不能直接访问设备。修改表面模型时从 [构建期模型](../frontend/model) 重新生成，不手工编辑打包文件。
- **增加可读字段。** 从匿名回复缺失、拒绝和正常样本开始，约定单位及空值语义，再沿读取路径传到页面。未知值使用「未读取」或原因提示，真实模式不能补演示值。检查只读宿主与新助手组合。
- **增加可写字段。** 区分可预览与已验证可写。注册变更、比较依赖、构包和读回规则，回放恢复、切配置、断线和失败回执。实机逐项重连与恢复后，再按连接方式更新放行清单。当前 [verified.rs](../device/src/verified.rs) 只覆盖有线月刃 AP。
- **增加另一型号或接收器。** 单独确认设备身份、路由、配对、动作和灯区。现有有线检查分布在三个边界，不能只添加一个 USB ID。侧键的物理位置、来源码和目标动作独立，避免将第 4、5 项与对应槽位混淆。
- **增加本机偏好。** 使用 [LocalPreferences.swift](../macos/Sources/LocalPreferences.swift) 处理授权、有效状态和持久化，[preferences.ts](../frontend/src/preferences.ts) 展示结果。离线回放使用内存偏好。通知授权结果不得覆盖登录项待批准状态。

每一类修改都可以从[开发约定](../CODING_STANDARDS.md)和[测试命令](../README.md)找到相应的回归入口。
