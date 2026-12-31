# 行为维修进展

已读项目约定、规格、工单、[0.2.2 审查](../audit-022/report.md)与[原始回放](../main/audit-022/README.md)。审查基准为 `readonly-0.1.0`（23a49db）至工作树，本次增量另对照交付的 0.2.2 源码 ZIP。独立测试目录为 `.build/behavior-03`。未触碰真实设备和已交付包，未启动用户应用。

## 先失败，后修复

1. 工单 15、21。原始回放中，新 USB 实例在刷新两次和关窗重开后仍不能编辑。新增 [SessionRecoveryContract](../../macos/OfflineTests/SessionRecoveryContract.swift) 首次返回 `unsupported request`。实现[新会话契约](contract.md)后，普通刷新仍保留旧风险。用户确认会触发一次新的读取，读到刚变化的 125 Hz 后可暂存 250 Hz。总共只有中断前的一次提交。原实例、错误确认、新旧目标不符、档位变化、重复请求、关窗和超时均已回放。
2. 工单 06。原始回放在六个缩短周期内没有新读取。[ReadRecoveryContract](../../macos/OfflineTests/ReadRecoveryContract.swift) 首次因等不到第四次读取失败。实现后，临时超时可自动恢复。持续超时只会新增三次只读请求。按 40 毫秒的测试时基分别检查间隔至少为 30、100、300 毫秒，另确认 500 毫秒内无第四次重试。恢复后再次超时仍有预算，关窗切换为电量读取，睡眠、断开和退出均撤销重试。
3. 工单 08。先复现缺档色时铅笔消失、无提示，角度和直线修正只显示占位。新增[部分读数用例](../../frontend/tests/field-issues.test.mjs)和[新会话投影用例](../../frontend/tests/recovery-projection.test.mjs)。补齐字段投影与提示后，异常只影响相应控件。850 和 1120 像素宽的窗口中档色说明位于卡片和标尺之间。编辑第一档时收到第三档颜色和传感器缺失的推送，输入焦点和未完成的数字均保留，无多余消息。

## 离线验证

| 范围 | 结果 |
| --- | --- |
| 宿主增量完成时的完整契约 | 交互 51 项、只读 31 项通过。使用已有探针的回放模式 |
| 主线加入核验逻辑后 | 专项 8 项通过。只读重新运行通过 32 项，包含时间下界断言 |
| 前端 | TypeScript 无报错。field-issues、recovery-projection、live、editing-sync、capabilities、guard、demo、baseline 共 37 项通过 |
| 已批准的视图 | 复用 demo 比对脚本，按原容差和演示标记排除区，五个页面及两个侧键视图的差异像素数均为 0 |

在工程根目录可运行 `./macos/test-offline.sh --readonly ../device/target/capabilities-03/debug/keris-probe`。交互构建去掉 `--readonly`。两者都从 NativeContract 调用新增用例，交互测试需要已生成的回放探针。前端采用独立输出目录构建，使用项目专用 `chrome-headless-shell`。通过 `node --test --test-concurrency=1` 串行运行上表对应的 `*.test.mjs`。

## 复核与交接

代码自审核对了消息字段严格解析、重复调用、生命周期取消、被动推送不解锁、旧草稿不迁移、合法读数优先、模板不回显原始设备错误。规格自审覆盖 T02、T03、T06、T10 的上述回放子场景。已向主线反馈新会话的活动档复验及旧页脚测试断言。主线接管 DeviceMonitor 和页面入口，统一完成开发后的双向代码审查与整体验证。详见[限制](issue.md)。
