# 进度

已读规格、工单 27 与 28、主线任务、工程规范、交互契约和本地 Squire 设备注册信息。07 的有线读取已完成。审查起点 readonly-0.1.0 有效。后续受限于缺少实物复核，正式版保留无线读写禁用。

## 开发与复验

- 27 的首个失败是两个 USB PID 都得到 receiver=None。保持已有 USB PID 集合，有线优先，未命中可用有线接口时仅用枚举结果提示接收器在场。显式回放另用 receiverReplies 提供匿名应答，避免把有线样本套到接收器上。抽出共用的 vendor 路径筛选与 decode，保留原有线查询边界。Squire 负责注册表、命令、组帧与字段解析。
- 27 新增回放最初仍读为 offline，接通后 1A68 接口 0 的 65/64 字节分支、菜单读数及独立接收器版本可复核。随后发现同型号双接收器会取第一项、10 字节短回应会被接受、ff aa 被并入普通错误。新增失败用例后分别对唯一性、读取后的接口重查、完整包及休眠提示做限制。
- 28 的 1A68、1A6A 配对样本起初都没有来源。接入 Squire 的 pair_list 与 parse_pair_list 后，11 个异常配对子例暴露了通用解析器不验证数量和终止槽等问题。现在 01 和 03 的 64 字节报告分开校验，配对数量、重复 PID、报告号、AP 候选与尾部一致才查鼠标。无歧义的键盘和一只 AP 同时配对可工作。同一路径重配的 6 个子例从意外返回旧读数改为 device-changed。模拟 12 00 0f 事件出现在正常档位回复之前时，先验证选择字节再确认回包，避免漏掉后来的有效档位。
- 来源负例在保持 receiver 标志却伪装有线并复制有线身份和能力时，原交互回放的 3 个场景会返回 saved。主线修正 apply/guard.rs，逐项复跑 3 个设备来源 × 4 种基线 × 2 个目标样本，全部在打开任何设备前拒绝，0 条传输。
- 只读、交互各通过 probe 20、buttons 5、receivers 11 组。另通过交互 apply 27 组与 receivers_apply 1 组，后者含上述 24 个子例。合计运行 100 个测试，含两个构建共有的用例。ruff 和 git diff --check 通过。rustfmt 从项目工具链匹配 Rust 动态库后正常运行。

## 可复现步骤

在 device 目录使用本地 Rust 工具链和已缓存的离线依赖。测试入口只调用 --replay 或 --apply --replay，不调用实机模式。

```sh
cargo build --offline --locked --target-dir target/receivers
cargo build --offline --locked --features interactive --target-dir target/receivers-interactive
for variant in receivers receivers-interactive
do
    python3 tests/probe.py "target/$variant/debug/keris-probe"
    python3 tests/buttons.py "target/$variant/debug/keris-probe"
    python3 tests/receivers.py "target/$variant/debug/keris-probe"
done
python3 tests/apply.py target/receivers-interactive/debug/keris-probe
python3 tests/receivers_apply.py target/receivers-interactive/debug/keris-probe
```

## Standards

以 readonly-0.1.0 为起点，自查新增文件及共享入口。完整 USB 传输仍限定有线。显式回放路径才可构造接收器查询，调用者必须提供 Replay 类型，无法传入实机。原有线与无线的实例、字段、接收器版本各有来源。未修改 vendored 源码。无真实身份数据、网络操作或系统设置更改。曾存在的跨来源漏判已修。

## Spec

对照工单 27、28 的设备层回放条件，覆盖专属接收器、Omni、安全并存与配对检查。回放的可用字段不开放任何可编辑或可写项。系统层失效旧草稿、菜单显示与设备卡交由主线联调。真实握手、断电与权限条件依赖 33、34 单独验证。结论限于自查，主线独立审查另记。
