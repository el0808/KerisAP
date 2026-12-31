# 0.3.0 离线验证记录

提交给本机用户的是交互包。以下记录来自同一项目的隔离测试，包含匿名输入。已省略构建目录和临时用户名路径。各套件有重复场景，数量不能相加为不同的功能数。

| 文件 | 复查入口 |
|---|---|
| [reader.txt](reader.txt) | `./scripts/build.sh --readonly` |
| [app.txt](app.txt) | `./scripts/build.sh --interactive` |
| [frontend.txt](frontend.txt) | `npm --prefix frontend test` |
| [host.txt](host.txt) | 按[根目录说明](../../../README.md)分别执行交互与只读宿主、档位流、监视器、BundleTests 和两个性能报告工具的单测 |
| [windows.txt](windows.txt) | `./macos/test.sh`、`./macos/Tests/StartupTests.sh`、`./scripts/test-window.sh` 的离线体验、只读核验、编辑、焦点和默认回放模式 |

焦点测试使用独立临时进程与原生文本输入客户端，不发送全局键盘事件。启动测试在临时路径下有一次系统沙盒扩展警告。测试向独立助手请求电量，已收到约定的证明文件并通过。未设置任何系统例外。另有校验放在 [设备组记录](../../capabilities-03/progress.md)、[行为组记录](../../behavior-03/progress.md) 和 [独立复审](../review-03.md)。

## 审查项与回归入口

本轮 [0.2.2 差距表](../../audit-022/report.md) 以工单为单位记录，下面将共同根因合在同一行。后续复查仍保留[规范与规格](../review-03.md)两个独立方向。

| 工单 | 可观察结果 | 对应回归 |
|---|---|---|
| 06、08 | 超时最多三次有限退避。档色、角度、直线修正及其他缺失字段单独说明。已断开或休眠不连续唤醒 | [宿主读取恢复](../../../macos/OfflineTests/ReadRecoveryContract.swift)、[字段说明](../../../frontend/tests/field-issues.test.mjs)、[其他页面](../../../frontend/tests/device-info.test.mjs) |
| 14、16 | 无常驻保存成功提示、无页脚刷新按钮。菜单及 ⌘R 仍可主动复核 | [工作流](../../../frontend/tests/workflow.test.mjs)、[菜单](../../../macos/Tests/MenuTests.swift) |
| 15、21 | 中断风险按原会话保存。用户确认后清空旧草稿并重新核对新目标。普通推送、取消或同意期间目标变化都不能替用户确认 | [跨会话](../../../macos/OfflineTests/SessionRecoveryContract.swift)、[确认失效](../../../frontend/tests/workflow.test.mjs) |
| 19、20 | 休眠与预警共同校验。当前 Logo 关闭时仅做预览，不会丢掉其他设置 | [能力守卫](../../../frontend/tests/guard.test.mjs)、[交互操作](../../../frontend/tests/controls.test.mjs)、[回执](../../../macos/OfflineTests/ReviewContract.swift) |
| 22、27、28 | 真实入口按确认查询，先按连接区分实例。换成同型号 B 时不能对 B 打开句柄。核验不授予编辑权 | [设备身份与包](../../../device/tests/inspection.py)、[原生消息](../../../macos/OfflineTests/InspectionContract.swift)、[三路窗口](../../../tests/PracticeSmoke.swift) |
| 23、25、26 | 体验窗通过独立副本读回按键、防抖和五份配置，拒绝切配置不遗留可重试指令 | [临时副本](../../../device/tests/session.py)、[原生编辑](../../../macos/OfflineTests/PracticeContract.swift)、[页面与控制](../../../frontend/tests/practice.test.mjs) |
| 24 | 模拟动作只绑定已确认来源。拒绝、撤销及恢复不改板载值，未变的其他按键仍保留覆盖 | [来源与生命周期](../../../macos/OfflineTests/ActionContract.swift)、[体验动作](../../../macos/OfflineTests/PracticeActionsContract.swift) |
| 29、35 | 静置暂停绘制、隐藏时暂停呼吸、关窗释放资源，实际采样和设备待验项分列 | [渲染生命周期](../../../frontend/tests/render-lifecycle.test.mjs)、[测量](../../../docs/performance-030.md) |
| 横向约束 | 客户端与宿主都拒绝混合提交；主题参数与协议独立 | [请求类型](../../../frontend/tests/contract-types.ts)、[能力与主题](../../../frontend/tests/capabilities.test.mjs)、[启动边界](../../../macos/OfflineTests/LaunchContract.swift) |
