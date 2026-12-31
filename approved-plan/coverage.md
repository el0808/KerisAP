# 用户故事与测试覆盖

[返回排期](README.md) · [完整规格](spec.md)

该表说明哪些任务负责实现或验证对应行为。场景编号代表应执行的检查，不代表测试已经通过。

## 用户故事

| 编号 | 故事 | 相关工单 |
|---|---|---|
| 01 | 作为 Mac 用户，我希望只从菜单栏就能看电量和充电状态，以便不打开主窗口也知道何时充电。 | [02](issues/02-menu-host.md)、[05](issues/05-menu-battery.md)、[07](issues/07-live-device.md)、[12](issues/12-local-preferences.md)、[13](issues/13-readonly-acceptance.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |
| 02 | 作为用户，我希望能分别选择登录时启动和低电量通知，以便控制后台行为。 | [12](issues/12-local-preferences.md)、[24](issues/24-mac-actions.md)、[30](issues/30-install-candidate.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |
| 03 | 作为用户，我希望首次启动时只列出识别到的设备，以免把预览用的键盘或鼠标当成已连接设备。 | [02](issues/02-menu-host.md)、[03](issues/03-wired-probe.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md) |
| 04 | 作为用户，我希望左栏的鼠标缩略图始终正上方朝向，以便主模型旋转时仍能快速辨认设备。 | [01](issues/01-visual-baseline.md)、[04](issues/04-five-view-preview.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md)、[29](issues/29-render-lifecycle.md) |
| 05 | 作为用户，我希望知道数据来自有线、专属接收器还是 Omni，以免修改错误的设备。 | [03](issues/03-wired-probe.md)、[05](issues/05-menu-battery.md)、[06](issues/06-recover-session.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| 06 | 作为用户，我希望能分清未连接、已休眠、读取失败和部分读取成功，以便决定是否唤醒或重新连接鼠标。 | [03](issues/03-wired-probe.md)、[06](issues/06-recover-session.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md)、[15](issues/15-guard-draft.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md) |
| 07 | 作为用户，我希望鼠标重连或从睡眠中唤醒后能重新读取数据，以免继续编辑过期值。 | [06](issues/06-recover-session.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md)、[15](issues/15-guard-draft.md)、[26](issues/26-profile-switch.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| 08 | 作为用户，我希望随时能手动刷新，以便核对在鼠标上直接切换的档位和配置。 | [05](issues/05-menu-battery.md)、[06](issues/06-recover-session.md)、[07](issues/07-live-device.md)、[08](issues/08-read-performance.md)、[13](issues/13-readonly-acceptance.md)、[26](issues/26-profile-switch.md)、[27](issues/27-dongle-read.md) |
| 09 | 作为用户，我希望看到固定四档 DPI 和当前生效档，以便准确知道正在用哪一档。 | [08](issues/08-read-performance.md)、[13](issues/13-readonly-acceptance.md)、[14](issues/14-dpi-draft.md)、[17](issues/17-dpi-apply.md)、[31](issues/31-wired-core-check.md) |
| 10 | 作为用户，我希望点击档位卡片选择目标档，点击右上角铅笔才进入原位编辑，以免误改档值。 | [14](issues/14-dpi-draft.md)、[17](issues/17-dpi-apply.md) |
| 11 | 作为用户，我希望输入 DPI 数值或使用滑轨调整时能看到有效范围，以便在应用前改正无效数值。 | [14](issues/14-dpi-draft.md)、[17](issues/17-dpi-apply.md) |
| 12 | 作为用户，我希望编辑非当前档时保留激活档和原档色，以免修改一个值连带改变其他设置。 | [14](issues/14-dpi-draft.md)、[17](issues/17-dpi-apply.md)、[31](issues/31-wired-core-check.md) |
| 13 | 作为用户，我希望调节回报率、直线修正和角度，并看到鼠标实际允许的选项，以免选到无法保存的值。 | [08](issues/08-read-performance.md)、[16](issues/16-rate-apply.md)、[18](issues/18-angle-apply.md)、[31](issues/31-wired-core-check.md) |
| 14 | 作为用户，我希望看到当前板载配置，以免将四档 DPI 和不同配置混为一谈。 | [08](issues/08-read-performance.md)、[13](issues/13-readonly-acceptance.md)、[15](issues/15-guard-draft.md)、[26](issues/26-profile-switch.md)、[32](issues/32-wired-advanced-check.md) |
| 15 | 作为用户，我希望了解防抖和抬升高度的作用以及校准影响，以便在功能可用时作出选择。 | [25](issues/25-sensor-safety.md)、[32](issues/32-wired-advanced-check.md) |
| 16 | 作为用户，我希望点击模型编号、按键列表整行或编号附近的空白区都能选中同一个键，以便准确定位。 | [01](issues/01-visual-baseline.md)、[11](issues/11-physical-selection.md)、[22](issues/22-read-buttons.md) |
| 17 | 作为用户，我希望选择左右键或中键时看到俯视图，选择前后侧键时平滑转到侧面，以便对照实物。 | [01](issues/01-visual-baseline.md)、[11](issues/11-physical-selection.md)、[22](issues/22-read-buttons.md)、[29](issues/29-render-lifecycle.md) |
| 18 | 作为用户，我希望两个侧键分别高亮，后侧键的三角区域跟随后侧键，以免把装饰分割线误当成第三个键。 | [01](issues/01-visual-baseline.md)、[11](issues/11-physical-selection.md)、[22](issues/22-read-buttons.md)、[23](issues/23-map-buttons.md)、[32](issues/32-wired-advanced-check.md) |
| 19 | 作为用户，我希望侧键改绑后仍能按物理位置找到它，以便查看或恢复原来的动作。 | [22](issues/22-read-buttons.md)、[23](issues/23-map-buttons.md)、[24](issues/24-mac-actions.md)、[32](issues/32-wired-advanced-check.md) |
| 20 | 作为用户，我希望知道哪些动作可随鼠标保存、哪些依赖 Mac 应用常驻及系统权限，以便换电脑或退出应用时有预期。 | [23](issues/23-map-buttons.md)、[24](issues/24-mac-actions.md)、[32](issues/32-wired-advanced-check.md)、[36](issues/36-release-gate.md) |
| 21 | 作为用户，我希望调整灯效、颜色和亮度时模型先给出预览，以便决定是否应用到鼠标。 | [10](issues/10-identity-lights.md)、[20](issues/20-logo-apply.md)、[29](issues/29-render-lifecycle.md)、[31](issues/31-wired-core-check.md) |
| 22 | 作为用户，我希望只有受支持的灯区可以编辑，以免将模型上的装饰光误认成独立硬件灯区。 | [04](issues/04-five-view-preview.md)、[10](issues/10-identity-lights.md)、[13](issues/13-readonly-acceptance.md)、[20](issues/20-logo-apply.md)、[31](issues/31-wired-core-check.md) |
| 23 | 作为用户，我希望在电源页透过外壳看到电池，填充随电量变化并带柔和呼吸光，以便快速判断剩余电量。 | [01](issues/01-visual-baseline.md)、[09](issues/09-battery-view.md)、[13](issues/13-readonly-acceptance.md)、[29](issues/29-render-lifecycle.md) |
| 24 | 作为用户，我希望低电量时电池和电量条同步变红，以便更快注意到电量不足。 | [01](issues/01-visual-baseline.md)、[09](issues/09-battery-view.md)、[12](issues/12-local-preferences.md)、[19](issues/19-power-apply.md) |
| 25 | 作为用户，我希望单独修改自动关机时间或预警阈值时保留另一项，以免一次调整覆盖已有偏好。 | [09](issues/09-battery-view.md)、[12](issues/12-local-preferences.md)、[19](issues/19-power-apply.md)、[31](issues/31-wired-core-check.md) |
| 26 | 作为用户，我希望固件页突出主控芯片，分开显示鼠标与接收器的版本，以免下载错误的更新。 | [01](issues/01-visual-baseline.md)、[10](issues/10-identity-lights.md)、[13](issues/13-readonly-acceptance.md)、[29](issues/29-render-lifecycle.md) |
| 27 | 作为用户，我希望软件在无法确认版本时明确告诉我，以免把无法查询理解成已是最新。 | [10](issues/10-identity-lights.md)、[13](issues/13-readonly-acceptance.md)、[36](issues/36-release-gate.md) |
| 28 | 作为用户，我希望跨页保留草稿，并能通过「还原」丢弃修改，以便比较不同设置而不影响硬件。 | [14](issues/14-dpi-draft.md)、[15](issues/15-guard-draft.md)、[16](issues/16-rate-apply.md)、[17](issues/17-dpi-apply.md)、[19](issues/19-power-apply.md)、[20](issues/20-logo-apply.md)、[21](issues/21-partial-save.md)、[26](issues/26-profile-switch.md)、[31](issues/31-wired-core-check.md) |
| 29 | 作为用户，我希望能区分已临时生效、保存已确认、保存未确认和失败，以便决定是否需要复查。 | [15](issues/15-guard-draft.md)、[16](issues/16-rate-apply.md)、[17](issues/17-dpi-apply.md)、[18](issues/18-angle-apply.md)、[19](issues/19-power-apply.md)、[20](issues/20-logo-apply.md)、[21](issues/21-partial-save.md)、[23](issues/23-map-buttons.md)、[25](issues/25-sensor-safety.md)、[31](issues/31-wired-core-check.md)、[32](issues/32-wired-advanced-check.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| 30 | 作为用户，我希望掉线、换设备或切换板载配置后旧草稿不会自动写入，以免误改另一份配置。 | [06](issues/06-recover-session.md)、[15](issues/15-guard-draft.md)、[16](issues/16-rate-apply.md)、[21](issues/21-partial-save.md)、[26](issues/26-profile-switch.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[31](issues/31-wired-core-check.md)、[32](issues/32-wired-advanced-check.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| 31 | 作为用户，我希望关闭主窗口后停止 3D 渲染，重新打开时恢复正确状态，以便兼顾续航和使用便利。 | [02](issues/02-menu-host.md)、[05](issues/05-menu-battery.md)、[12](issues/12-local-preferences.md)、[24](issues/24-mac-actions.md)、[29](issues/29-render-lifecycle.md)、[30](issues/30-install-candidate.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |
| 32 | 作为维护者，我希望增加一个控件、主题或新型号时能独立测试变化，以便保留已验证型号的行为。 | [04](issues/04-five-view-preview.md)、[30](issues/30-install-candidate.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |

## 必测场景

| 编号 | 输入或操作 | 相关工单 |
|---|---|---|
| T01 | 无设备启动，再插入有线 AP，拔线后重插 | [02](issues/02-menu-host.md)、[03](issues/03-wired-probe.md)、[05](issues/05-menu-battery.md)、[07](issues/07-live-device.md)、[13](issues/13-readonly-acceptance.md)、[27](issues/27-dongle-read.md)、[36](issues/36-release-gate.md) |
| T02 | 回放电量正常、固件缺失、某档颜色缺失的快照 | [03](issues/03-wired-probe.md)、[05](issues/05-menu-battery.md)、[07](issues/07-live-device.md)、[08](issues/08-read-performance.md)、[09](issues/09-battery-view.md)、[10](issues/10-identity-lights.md)、[13](issues/13-readonly-acceptance.md)、[22](issues/22-read-buttons.md)、[25](issues/25-sensor-safety.md)、[28](issues/28-omni-read.md)、[36](issues/36-release-gate.md) |
| T03 | 模拟睡眠、超时、延迟回包、错误设备回复和过期事件 | [06](issues/06-recover-session.md)、[07](issues/07-live-device.md)、[08](issues/08-read-performance.md)、[13](issues/13-readonly-acceptance.md)、[15](issues/15-guard-draft.md)、[26](issues/26-profile-switch.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| T04 | 铅笔编辑未激活档，输入边界值、越界值、非 50 倍数，再取消或还原 | [14](issues/14-dpi-draft.md)、[15](issues/15-guard-draft.md)、[17](issues/17-dpi-apply.md)、[31](issues/31-wired-core-check.md)、[36](issues/36-release-gate.md) |
| T05 | 在授权测试设备上更改一项回报率，保存、断电重连、恢复原值 | [16](issues/16-rate-apply.md)、[17](issues/17-dpi-apply.md)、[18](issues/18-angle-apply.md)、[19](issues/19-power-apply.md)、[20](issues/20-logo-apply.md)、[21](issues/21-partial-save.md)、[23](issues/23-map-buttons.md)、[25](issues/25-sensor-safety.md)、[26](issues/26-profile-switch.md)、[31](issues/31-wired-core-check.md)、[32](issues/32-wired-advanced-check.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| T06 | 两项变更中第二项读回不符，再单独模拟保存无回显 | [16](issues/16-rate-apply.md)、[21](issues/21-partial-save.md)、[31](issues/31-wired-core-check.md)、[36](issues/36-release-gate.md) |
| T07 | 点选列表整行、模型标记与编号空白区，来回选择两个侧键，单独改绑和恢复 | [11](issues/11-physical-selection.md)、[13](issues/13-readonly-acceptance.md)、[22](issues/22-read-buttons.md)、[23](issues/23-map-buttons.md)、[24](issues/24-mac-actions.md)、[32](issues/32-wired-advanced-check.md)、[36](issues/36-release-gate.md) |
| T08 | 电量依次回放未知、0%、19%、20%、21%、83%、100%，再修改预警阈值 | [09](issues/09-battery-view.md)、[12](issues/12-local-preferences.md)、[13](issues/13-readonly-acceptance.md)、[19](issues/19-power-apply.md)、[31](issues/31-wired-core-check.md)、[36](issues/36-release-gate.md) |
| T09 | 快速点击五个标签，切换减少动态效果，改变窗口大小后再返回 | [01](issues/01-visual-baseline.md)、[04](issues/04-five-view-preview.md)、[11](issues/11-physical-selection.md)、[13](issues/13-readonly-acceptance.md)、[20](issues/20-logo-apply.md)、[29](issues/29-render-lifecycle.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |
| T10 | 同时插入线缆和接收器，切换配置、换接收器或连接两台同型号鼠标 | [03](issues/03-wired-probe.md)、[06](issues/06-recover-session.md)、[15](issues/15-guard-draft.md)、[21](issues/21-partial-save.md)、[26](issues/26-profile-switch.md)、[27](issues/27-dongle-read.md)、[28](issues/28-omni-read.md)、[32](issues/32-wired-advanced-check.md)、[33](issues/33-dongle-check.md)、[34](issues/34-omni-check.md)、[36](issues/36-release-gate.md) |
| T11 | 仅收到接收器版本或查新服务不可用 | [10](issues/10-identity-lights.md)、[13](issues/13-readonly-acceptance.md)、[36](issues/36-release-gate.md) |
| T12 | 关闭设置窗、仅保留菜单栏、休眠唤醒、完全退出并再次打开 | [02](issues/02-menu-host.md)、[05](issues/05-menu-battery.md)、[12](issues/12-local-preferences.md)、[24](issues/24-mac-actions.md)、[29](issues/29-render-lifecycle.md)、[30](issues/30-install-candidate.md)、[35](issues/35-performance-budget.md)、[36](issues/36-release-gate.md) |
| T13 | 以测试设备配置隐藏电池能力、改变某项可选值，再替换主题 | [04](issues/04-five-view-preview.md)、[36](issues/36-release-gate.md) |

## 实机记录要求

每一行对应一个型号、一种连接、一个功能及一个构建。未测试、未授权、缺设备、失败、通过和不适用分别记录。每一项都附观察结果。

| 构建及固件 | 型号及连接 | 功能 | 原值 | 已读 | 写后匹配 | 保存回显 | 断电保持 | 恢复后复读 | 开放范围与证据 |
|---|---|---|---|---|---|---|---|---|---|
| 待填 | AP · 待填 | 待填 | — | 未测 | 未测 | 未测 | 未测 | 未测 | 待评估 |

首轮只读检查须额外保留设置写入和保存次数为零的传输记录。一次回放通过只说明该输入下的软件行为符合约定。
