# 有线交互 v1 · 0.2 增量

旧版缺型号时仍可显示读数，只能查看。明确为其他型号或有线 ID 带无线前缀时拒绝显示。完整 online 快照的 capabilities 增加 editable、writable 两个字符串数组。字段键仅为 rate、activeStage、dpi、snap、angle、idle、low、light。editable 仅允许本机草稿，writable 为其中经验证可提交的子集。lightModes 为可预览模式的 ID 数组。回放标记、修订与来源由宿主指定。原值、能力、基线有缺失或冲突时禁用对应操作，不把缺失当 0。回放与真实权限隔离。仅性能等现有项目显示可编辑状态，不增加常驻摘要。

WK 的 snapshot、refresh、keris:snapshot 保持原样。新增消息如下，字段精确白名单，不允许额外字段、任意命令、路径、浮点非整值和隐式类型转换。

```json
{"v":1,"op":"draft","revision":8,"changes":{"rate":500,"activeStage":3,"dpi":{"2":850},"snap":true,"angle":-1,"idle":5,"low":20,"light":{"mode":"static","brightness":50,"color":"#ffaa22"}}}
{"v":1,"op":"apply","revision":8,"changes":{"rate":500}}
```

changes 是当前全部差异，数字为整数，档号从 1 开始，dpi 是仅含被编辑档的对象。light 必须有 mode、brightness，仅颜色适用模式 static、breathing、react 带 color。草稿可用空对象清除。原生侧只在内存保留，绑定设备、连接、配置和确认值。草稿确认回包为 {v:1,status:"draft"}，拒绝时 status 为 conflict 或 invalid，可有 reason。前端按顺序发送，应用前等待草稿确认。仅显式点击应用才提交，重复或过期请求不能重放。新快照用 draft 可选对象携带已校验的 changes，draftConflict 可选字符串说明冲突。无草稿时应立即同步实体档位，有草稿时重读不覆盖编辑，对冲突明确提示还原或刷新。切档与编辑分离。

应用回包和辅助进程返回相同结构。v 为 1，status 为 saved / unchanged / blocked / conflict / partial / unconfirmed / failed。reason 为可选稳定原因码，applied、pending 均为字段名数组，逐档项使用 dpi.1 等。snapshot 为可选重读快照，宿主统一戳记后转发。只有 saved 表示写入读回且保存获确认。partial 为部分临时生效，unconfirmed 表示未确认保存。未执行或经读回仍与目标不符的修改，在相关原值可核对时可留作草稿，禁止自动重放。发生冲突、拒绝、超时、意外掉线时必须显示实际风险和复查入口。原值重读用于决定各项当前实际状态。

正式宿主固定启动同包 keris-probe --apply，UTF-8 标准输入仅一个 JSON 对象，最大 16 KiB。回放宿主仅用 --apply --replay <原启动时的回放文件>。不允许回退真实设备。请求仅含 v、baseline（宿主保存的原完整设备快照，可含宿主 metadata）及 changes。Rust 入口 keris_probe::apply(request: &str, replay: Option<&str>) -> String，返回单行 JSON。默认只读构建无写权限。Cargo feature interactive 用于验证过的正式通路，validation 仅在单独的验收构建中额外开启，不能由页面或环境变量切换。主 Agent 维护 device/src/verified.rs 的 pub fn writable() -> &'static [&'static str]，仅含通过 31 的键。验收构建仅允许单项，排除从 off 恢复不明的灯效。模拟传输在隔离模式开放可验证的操作。所有路径再核验唯一有线 AP、实例、板载配置、原值与对应设备能力。

draftConflict 与 conflict.reason 的原因码为 disconnected、ambiguous、changedDevice、changedProfile、staleRevision、changedValue、missingOriginal、capability、busy、uncertain。invalid.reason 为 invalid。未知原因按失败处理。

#21 的应用回包可有 uncertain 数组。已发送但无法确认回读的项目单列，不放入「未执行」且不会单独重试。重连后同实例同配置且字段偏离刚保存值时，快照可带 persistenceWarning，界面用新读数并提示核对。更换实例不能证明持久化失败。

实体 DPI 使用独立只读 keris-probe --stage-stream。仅原生在可见窗口内对已连接的 AP 启动，一个 ASCII 问号请求一条 profile 读数，返回两个字节的配置号和档号，双零表示不确定，仅作为重读信号。助手不接受配置数据。隐藏、睡眠、断开、写入或退出时停止。命令行测试经 --stage-stream --replay 文件路径替换 HID，回放失败不能回退实机。

同实例同配置偏差的 persistenceWarning 值为 true。更换实例或配置时使用字符串 unverified，仅说明持久化无法确认。

## 本机偏好

进入偏好设置时发送 `{"v":1,"op":"preferences"}`，仅在用户主动切换时发送 `{"v":1,"op":"setPreference","key":"login","enabled":true}`。键只允许 login 或 notifications，enabled 是布尔值。两种消息都返回 `{"v":1,"status":"preferences","login":false,"notifications":false}`，reason 可为 requiresApproval、denied、unavailable、failed 或 busy。系统登录项待批准时 `login: true` 仍允许用户撤销，并另附 `loginPending: true`。切换通知或显示通知授权结果时，登录项待批准提示继续保留。独立于设备连接和修订号，不能请求设备草稿或保存。回放中仅修改当前进程内存，普通演示不接消息桥。

## 失败和重开窗口

| 结果 | 对应快照和交互 |
|---|---|
| 辅助程序未启动 | `failed` 且 reason 为 `launch`，全部字段为 pending，没有 uncertain。运行后中断则保留不确定性 |
| 部分生效 | 已读回且未保存的字段名放入快照 `temporary` 数组，未能确认的放入 `uncertain`。下一次开窗仍可看到两组提示。未执行的差异通过 `draft` 单独呈现 |
| 保存未确认 | 无保存回显时不宣称保存成功。若回读确认仍为原值，快照带 `saveUnconfirmed: true`，对应项不同时列为 uncertain。先显示实际值，主动复核后才恢复仍有效的草稿 |
| 主动复核 | 同实例、同来源、同配置，相关字段有效的显式刷新才解除本次风险。普通推送、开窗、读失败、换设备均不会自动解除。只有用户可主动丢弃草稿。丢弃草稿不向设备发送恢复命令，也不解除未复核的回执。更换设备或板载配置后仅显示 `draftConflict: "previousTarget"`，不把旧设备的回执列作当前设备结果。休眠和预警部分生效后，只有确认过的另一项与本次目标一致时保留待重试的电源草稿 |

宿主保留风险状态并生成以上元数据。特别地，单独的 `draftConflict: "uncertain"` 不能证明一次编辑已经发到硬件。编辑铅笔中收到读数时，未编辑控件需要同步更新，当前输入与焦点原样保留。

## 写入前的配置检查

所有写入都要求活动档位已知。本地预览不受此限制。一次有线申请先完整读六组设置，在同一会话上紧邻每条修改和保存命令前再读一次当前配置与活动档。单项成功时探测日志为 6 次读取、一次配置检查、一次修改、6 次读取、一次配置检查、一次保存。早期七轮 USB 实测保留当时的 14 行原始顺序，不能作为新版 16 行路径也已实机复测的证据。协议没有提供跨实体切换的原子锁。

## 0.2.2 的原位编辑焦点

受信页面的主框架在 WebKit 独立脚本环境中处理铅笔及 DPI 数字框的点击。仅当编辑框已获得页面焦点且宿主窗口仍可见、未最小化时，宿主才响应 `kerisEditor` 的 `dpi` 请求，让本窗口接收键盘输入。此请求与页面的设备操作分开，不携带键值，不监听其他应用。快照推送、设备更新和编辑框选区变化均不能触发此请求。关窗移除处理器。
