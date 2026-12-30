# 规格审查问题

按审查时的代码计 4 项。错误实现 2 项，部分实现 2 项，未发现额外业务范围。行号相对 KerisAP，工单与规格位于工作区 .scratch/keris-ap-macos。

## 错误实现

1. **S01　拒绝被断言为休眠，查询错误原因在界面丢失。** 工单 06:17「给出可操作的离线、疑似休眠、超时或部分成功提示，无法判定时不编造原因。」工单 08:17「独立显示可用数据和原因」。Squire 的 protocol.rs:5–7 将 ff aa 解释为休眠或不支持。device/src/probe.rs:94 生成 asleep/rejected，macos/Sources/Probe.swift:65 与 frontend/src/readings.js:6,23 却显示确定休眠。frontend/src/snapshot.ts:33–35,41–42,52 忽略 reason，且按 rate、dpi.N 查询原因，未处理后端的 settings、dpi_xy。仅电量回包时五组 timeout 变成普通在线及「未读取」。建议保留原因，按字段回退到对应查询组，并区分拒绝、超时与部分成功。
2. **S02　应用回放缺少可见标识。** 工单 04:15「离线预览使用共享快照约定和显式模拟标识。」macos/Sources/Main.swift:12–24 区分 --demo 与 --replay，但 AppDelegate.swift:22,29–31 和 frontend/src/panel.js:131 只给 demo 标识。回放样本在菜单和窗口呈现为有线实测。建议为回放单独标注「回放」，保留原有只读路径。未发现真机失败时自动回退到样本。
 
## 部分实现

3. **S03　能力声明不能改变选项。** 规格第 158 行 T13「无电池时隐藏对应控件，选项来自能力声明。」frontend/src/demo.ts:11 仅支持隐藏电源，snapshot.ts:45–60 忽略能力，performance.js:24 固定四种回报率，panel.js:84,87 固定电源和灯光选项。建议让预览样本声明候选值并验证缩减列表后界面同步。
4. **S04　独立诊断缺少采集时间与修订号。** 工单 03:17「返回版本、实例、连接、采集时间、修订号与按字段标注的电量和充电状态。」bridge/Diagnostic.swift:8–12 原样输出，device/src/probe.rs:100–104 不含这两个字段。回放确认独立诊断缺失，macos/Sources/DeviceMonitor.swift:104–107 仅在发布到页面前赋值，窗口已有排序保护。建议补齐诊断元数据，或明确工单只在宿主层验收这两项。

## 验收待办，不计入上述缺陷

工单 13:15,17「手动切档刷新」「唤醒和重开窗口」「审阅完整传输日志」。已有单次六查询记录与热插拔观察，尚需补齐实机切档、睡眠唤醒和全流程证据。macos/Sources/Probe.swift:106 丢弃子进程标准错误，scripts/check-wired.py:13–25 仅记录独立查询。工单 30 仅核对内部包，未将外发及升级待办计入。
