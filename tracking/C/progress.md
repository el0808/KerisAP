# C · 设备通信进度

- 2026-12-31　启动 03。按规格第 5 节，通过诊断进程可见输出验证快照和错误，并在 HID 传输边界回放。实机链路、实际报告长度与 macOS 权限需由主 Agent 另验。
- 03 红灯　缺少 CLI 时离线测试失败。引入 Squire core、共享 hidapi 和设备锁后，离线通过。扩展歧义与无关集合回放先有 7 个失败，补全按 USB 总线、VID/PID、接口及整条路径的厂商集合筛选后通过。
- 03 红灯　电量快查、真实 0% 和空值三组未支持，随后通过。回放可检查每次打开的路径及每份发出的完整报告，重复集合只打开一次。无实机操作。
- 06 红灯　观察到非零报告 ID 可被误认、短回复提前终止、拒绝状态一律变超时，另有拔线、换机、多机时保留旧读数。限制零 ID、完整命令回显和字段长度，保留 Squire 的八次读上限与临时拒绝处理，每次交换再限 800ms。释放句柄后复核同一路径，否则丢弃结果。七组测试通过，旧请求跨进程乱序由原生宿主验收。
- 03 联调　已将 CLI 逻辑拆分为 keris_probe::run 供主 Agent 的 UniFFI 绑定复用。KERIS_TRACE=1 可记录本次只读命令名称、长度和是否获准，真实设备无原始报文输出。
- 08 红灯　快照原先仅有电量。接入六条 Squire 只读请求后，正常样本符合共享契约。再测得上游将不等 XY 显示为 X、无效 DPI 变成 3276800、未知回报率映射为 16000、从不关机被解析为空。逐项保留原始字段并按 AP 能力校验。speed 为原始读数。
- 03/06 补测　模拟旧队列无法排空时曾返回在线，改为必须先观测到空队列才允许发送请求。新增拒绝打开、64 字节回退和非法参数测试。
- 主 Agent 实机联调反馈　Swift / UniFFI 六个读取全部成功，100% 未充电、配置 1、第二档 800、1000 Hz、12 ms、0°、关闭修正、3 分钟、预警 10%、灯光关闭，两份固件版本未知。C 仅执行离线测试。
- Standards 自审　原始 squire-core/src 与 devices.json 分别 diff、cmp 一致。只读策略在应用级查询和实际发包边界均校验，日志不含实机原始数据。rustfmt --check 通过，独立构建锁定依赖，保留上游源文件与许可声明。
- Spec 自审　device/test.sh 的 15 组行为测试通过，Release CLI 同组复测通过。覆盖 T01–T03 和 T10 的设备部分。真实两台同型设备、睡眠与重连场景仅模拟，跨进程和界面验收见主 Agent 记录。

## 第二轮 · 有线设置

- 2026-12-31　回看规格第 4、5 节、工单 14–21、31、只读契约及两份上游。测试沿用既定诊断 CLI 与 HID 边界回放，只断言外部结果和真实将发出的整包。前端选择与实际档位分离，实体切换以 12 00 的重读结果为准。
- 15　定位复用接口。Squire 的 Change 支持依据读取结果保留档色和比较写后结果，Sessions::exchange 仍经过命令白名单。其单项 write_verified 可能跨路由打开和逐项保存，因此此次应使用锁定的唯一有线会话，先核对所有基线与能力，再逐项读回，全部相符才发送一次保存。
- 15　同形回放 `./test.sh Probe.test_never_accept_a_different_profile_subcommand` 最初将 12 00 01 当成当前配置 1。按 AP 配置回复第三字节为 00 的约束拒绝错误子命令，原只读回放及新增回放 18 组通过。另测数组冒充 JSON 命名对象、未知写入字段及失效基线，记录了 serde 的数组问题并已修复。
- 16　A 确认 14、B 确认 15 后，`./test-interactive.sh Apply.test_rate_saved_only_after_independent_readback` 先收到 blocked，接入 Squire Change、单次写和独立读回后取得 saved。再模拟拒绝、读回不符、保存无回显与设备更换，补足失败快照、临时生效及未确认语义。起初回报率选项被撤销时仍可保存，现需基线和新快照都包含目标选项。8 组交互回放、18 组只读回放通过，validation 构建 cargo check 成功。仅主 Agent 操作实机。
- 17　`Apply.test_selecting_stage_is_one_independent_command` 和 `Apply.test_editing_dpi_keeps_color_active_slot_and_other_slots` 均从 blocked 转为 saved。四档独立验证最小值 100、最大值 36000、保留当前档色、改值不切档和单独切档。缺失原活动档时曾发出修改，现连同 XY 异常、缺原色及换配置一起拦截。
- 18　经 `Apply.test_independent_sensor_updates_preserve_other_values` 覆盖开关、−20、−1、0、20 和越界。上游将异常修正字节 2 解析为 false，`Apply.test_invalid_sensor_reply_is_not_counted_as_temporary_success` 原先误报 partial，增加严格投影比对后变为已发未确认，禁止保存。
- 19　`Apply.test_power_packages_both_values_in_one_write` 从 blocked 到 saved，包含从不与五档阈值。撤销电源能力和同包只成功一项的场景原先会报告错误结果，均保留回归测试。另一项的原值缺省时不能按默认值补齐。
- 20　`Apply.test_logo_one_zone_checked_modes_and_brightness` 从 blocked 到 saved。仅验证了五种单区模式的合成输入和亮度 0–100。关闭、未知模式、错误灯区、唤醒后颜色不符及拒绝回显均不保存。实机原值关闭时仍仅可预览。
- 21　`Apply.test_preflight_mixed_submit_and_interrupted_save` 最初在第二项中断时丢了第一项的读回证据。现在将已读回、已发未确认和其余草稿分开返回。新读数可推翻先前判断，保存无回显再独立复读，不补写。明确拒绝后迟到的回显不触发保存。五项混合成功样本仅发出五次修改和一次保存，跳过未变值。
- 31　向主 Agent 交付 `KERIS_TRACE=1` 审计和只供隔离验收的 validation 特性。提供 rate、stage、power、mixed、unconfirmed 五组可独立使用的桥接回放。C 没有访问真实设备。设备实测、断电复核和恢复结论仅以主线记录为准。

### Standards 自审

从 `readonly-0.1.0`（23a49db）检查已跟踪差异与未跟踪文件，不改 vendor 或 Cargo.lock。发现单项准备与失败结果逻辑过长，已将请求、授权、计划、事务、传输、结果分离。修改复用 Squire 的 Change、设备登记、命令白名单和会话协议。只有通过两层检查的私有 Packet 能进入写边界。默认构建拒绝 `--apply --replay`，无通用发包入口。完成 `git diff --check` 和本人修改 Rust 文件的 `rustfmt --check`。

### Spec 自审

`./test.sh` 的 18 组只读回放、`./test-interactive.sh` 和 `python3 tests/apply.py target/release/keris-probe` 的 27 组交互回放通过。另以 `cargo check --locked --features validation` 核对隔离验收目标。这里只证明设备边界和诊断可见行为，UI、系统保护、跨进程超时和实机结果分别由 A、B、主 Agent 验收。两条独立审查线由主 Agent 在全体交付后集中协调。
