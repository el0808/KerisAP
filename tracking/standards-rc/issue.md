# 规范复审发现

以下只列在复审工作树中仍存在的问题，保留原编号，已关闭项不再展开。行号相对 `outputs/KerisAP`，情景来自静态推演，未执行测试或接触实机。

## 成文约定违反

### RC02 中　跨窗后界面没有显示宿主保留的部分生效提示

`contracts/interactive.md` 第 14、30 行要求呈现部分临时生效风险，和未执行草稿分别记录。`macos/Sources/DraftSession.swift` 第 44、105–112 行已在宿主阻止重新提交，并通过 `temporary` 发布临时生效字段。`frontend/src/snapshot.ts` 第 42–46 行只取出 `uncertain`。`frontend/src/editor.js` 第 55–62、88–90 行未检查 `temporary`。

按 `macos/OfflineTests/ReviewContract.swift` 第 50–83 行关闭再打开，回报率临时变为 500 Hz，第 1 档读回仍为 400，450 留作草稿。新窗口只展示草稿，允许按「应用」，宿主会拒绝。应在前端投影中保留临时生效字段，显示状态并待主动复核后再开放应用，同时补齐共享契约。

### RC03 中　辅助程序未启动也会显示「已发送」

`contracts/interactive.md` 第 14、20 行要求区分已发送未读回和未执行项。`macos/Sources/Probe.swift` 第 147–150、158、166–176 行将请求超过 16 KiB、设置管道失败和 `process.run()` 抛错全部转为 `completion(nil)`。`macos/Sources/ApplyReceipt.swift` 第 28–34 行将空回包解释为全部字段未确认。`frontend/src/draft.ts` 第 165–175 行会显示「已发送未确认」。

只需让读取成功后准备启动的辅助进程抛错，即能得到与运行中断相同的未确认风险。可以为确定未启动返回失败及待处理字段，对真正运行中断保留未知风险。

### RC04 中　输入 DPI 时其余性能控件停留在旧值

`CODING_STANDARDS.md` 第 4–5 行要求 UI 显示快照与草稿，未知值要独立呈现。`contracts/interactive.md` 第 3、12 行要求能力缺失时禁用控件，重读保留正在编辑的内容。`frontend/src/panel.js` 第 369–401 行在 `if(values)reset(values)` 后只执行 `syncStage()`、电量和页脚同步。`frontend/src/performance.js` 第 48–60、109–129 行更新选中态、编辑档数字及滑杆，未同步其他字段。

角度为 0° 时编辑第 1 档，收到同一实例、配置的角度 +15° 和其他档位新读数，Esc 或 Enter 后仍显示 0°。接着点击一次加号，`panel.js` 第 267 行从新模型取值，实际生成 +16° 草稿。此时其余已不可编辑档的铅笔也可能仍在。应在保留当前输入和焦点时更新其他控件，或在结束编辑时补足重绘。原先实体切档后高亮错档的缺陷已修复。

### RC05 中　有线快照上的错误型号仍可获得前端编辑许可

`contracts/interactive.md` 第 3、16 行要求基线冲突禁用对应操作，并核对 AP 身份。`frontend/src/equipment.ts` 第 7–12 行的 `if(x.connection==='wired')return Object.hasOwn(x,'receiver')?null:'wired'` 在校验型号前返回。`frontend/src/snapshot.ts` 第 53–69 行凭连接和声明分配可编辑与可写集合。

将 `frontend/tests/guard.test.mjs` 的完整样本改为 `model:"other"` 或移除型号，回报率 500 仍通过 `canEdit` 与 `canApply`。应要求明确匹配 AP 型号才能提供交互，兼容的旧版读数保持只读。`macos/Sources/SettingsChanges.swift` 第 146–147 行和 `device/src/apply/guard.rs` 第 9–16 行仍会拒绝，未发现真实越权写入。

### RC11 中　保存无回显且实际读回原值时，同一字段兼作待处理和读值未知

`contracts/interactive.md` 第 14、20、30 行要求以重读结果区分待处理、读值未知及保存未确认。`device/tests/apply.py` 第 551–559 行提供真实的回放条件。写入 500 Hz 后未收到保存回显，最新读数已恢复到 1000，回执为 `status=unconfirmed, applied=[], pending=["rate"]`。`macos/Sources/DraftSession.swift` 第 13–19、71–89 行的 `names.isEmpty ? submitted.names : names` 把回报率又计入 `uncertain`，并保留同名草稿。

重开窗口时 `frontend/src/editor.js` 第 55–71 行以 500 的草稿覆盖 1000 的读数，提示回报率已发送未确认，界面无法区分最新实值与保存回显状态。应分开保留保存结果与字段读值，仅为确实缺少读值的项目设置 `uncertain`，避免未核字段和已读回的待处理草稿重叠。

## 可靠性判断

### RC07 中　系统偏好请求跨窗完成后新窗口可能一直显示旧值

`macos/Sources/LocalPreferences.swift` 第 79–106 行在旧窗口请求未完成时，对新窗口的 `preferences` 直接 `reply(response("busy"))`，完成结果只返给原请求。`frontend/src/preferences.ts` 第 29–38、40–55 行把忙碌回包当成有效值，在 `finally` 将开关重新启用。若等待登录注册或通知授权时关窗重开，新窗口读取早于旧操作回包，则外观可能保持关闭，实际已开启。用户需要离开并重进偏好页才得到新状态。可把只读请求附到正在执行的操作，完成后返回最新值，或在收到 busy 后提供明确的重读入口。协议允许返回 busy，故列作可靠性判断。

### RC08 中　默认打包入口与仓库说明的权限边界不同

`scripts/build.sh` 第 8–11、19、33 行把空参数和 `--interactive` 都映射到交互构建。仓库顶层 `README.md` 第 1–5、15–20 行仍把同一条无参数命令描述为只读应用，`frontend/README.md` 的验证范围仍称版本不修改系统偏好。按原说明只想获得只读包的使用者会得到带正式写入口的包。应明确列出两个构建命令与版本边界，或保留无参数入口只读。Cargo 默认特性及显式 `--readonly` 仍限制设备写入，故列作说明与入口一致性判断。

## 代码气味建议

- **RC09 可能的 Duplicated Code**。`device/src/apply/plan.rs` 第 50–65 行的 `"activeStage", "rate", "angle", "snap", "debounce", "dpiXY", "dpiColors", "idle", "low", "light"` 和 `device/src/buttons/mapping.rs` 第 71–86 行的 `"activeStage", "dpiXY", "dpiColors", "rate", "snap", "angle", "debounce", "idle", "low", "light"` 都逐键核对旁路字段。可共用一份应保持不变的设置清单，目标和配置仍按路径独立检查。
- **RC10 可能的 Speculative Generality**。`frontend/src/geometry.js` 第 503–505、1197–1207 行保留 `assembly(shell,fine=true,section='full')` 与 `partsFor(mode,parts)`。改动后唯一调用方 `frontend/src/renderer.js` 第 117–124 行只传 `false,'outside'` 和 `false,'inside'`，仓库前端已无完整装配或 partsFor 消费者。可将原设计稿的完整装配与印刷细节保存在独立预览入口，运行模块只暴露当前有用的两种视图。

本轮未关闭 9 项，其中成文约定违反 5 项、可靠性判断 2 项、代码气味建议 2 项。最高为中。
