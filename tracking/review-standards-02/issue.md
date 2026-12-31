# 复核发现

记录时以当前文件行号和代码片段为准，硬性违反和可选判断分别列出。

## 成文约定违反 5 项

1. **S01 高 · 输入 DPI 时实体切档使选中卡片和下一次滑杆操作错档**。contracts/interactive.md 第 12 行要求实体档位同步、切档与编辑分开，frontend/README.md 第 22 行要求选中卡片跟随设备。frontend/src/panel.js 第 330–341 行 `if(values)reset(values)` 后直接返回，frontend/src/performance.js 第 87–107 行 `syncSlider(m.active,m.dpi[m.active])` 只更新滑杆和数字。第 2 档时输入第 1 档，推送第 4 档，Enter 或 Escape 后仍高亮第 2 档。右箭头实际将第 4 档变为 3250 的草稿。应同步更新当前卡片、选中状态、辅助标记和滑杆，并保留用户正在输入的数字。
2. **S02 高 · 提交中断线后丢失已发未确认风险**。contracts/interactive.md 第 14、20 行与 frontend/README.md 第 26 行要求意外掉线显示实际风险，已发送未读回的项目须提示复核。macos/Sources/DeviceMonitor.swift 第 61–74、172–174 行先推送离线，后返回 uncertain。macos/Sources/DraftSession.swift 第 21–28、39–43 行先清除 changes，后续 `guard changes != nil else { return }` 无法将断线草稿冲突升级为未确认。frontend/src/editor.js 第 40–46、100–101 行在离线时 `generation++`，随后 `if(disposed||epoch!==generation)return` 丢弃提交结果。模拟重连只收到「连接已断开，请还原或刷新」。建议将风险记录与可提交草稿分离，旧回包不得替换新设备读数，也不得自动重试。
3. **S03 中 · 能力与原值不完整时页面仍允许操作**。contracts/interactive.md 第 3 行和 frontend/README.md 第 22–24 行要求缺少或冲突的原值、能力和基线禁用对应操作。frontend/src/snapshot.ts 第 31–35、55–76 行沿用只读显示回退 `apRates.slice()`、`power:declared.power!==false`，且优先采用 XY 忽略标量矛盾。frontend/src/draft.ts 第 30–46、137–140 行将显示值直接用于交互许可，修订号仅查空值。六种输入均可通过 canEdit 和 canApply，具体见 progress.md。Swift 的 SettingsChanges 在原值和能力不一致时仍会拦截，未观察到真实越权写入。应单独保留明确声明的操作能力和有效原值。frontend/tests/drafts.test.mjs 第 135、210 行和 frontend/tests/controls.test.mjs 第 10 行的成功样本也须补全 rates、power 或同步的 dpi 与 dpiXY。
4. **S04 中 · 未知活动档显示成第 1 档**。CODING_STANDARDS.md 第 5 行要求未知、零和不可用分开，contracts/interactive.md 第 3 行禁止将缺失当作零。frontend/src/performance.js 第 9–10、32 行 `'当前 '+(actual+1)+' 档'` 在冲突时可能对 null 加 1。第 2 档选择第 3 档后收到 `activeStage:null` 和 `draftConflict:"missingOriginal"`，实际显示「当前 1 档 → 3 档」。应显示未知或省略当前档。
5. **S05 中 · 设备错误码泄漏到草稿冲突字段**。contracts/interactive.md 第 18 行限定 draftConflict 和 conflict.reason 的原因码。macos/Sources/DraftSession.swift 第 26–28、39–49 行无快照时 `invalidate(receipt.reason ?? "uncertain")`，随后直接发布 conflict。device/src/apply/transaction.rs 第 37、47 行的 open 或预读失败以及 device/src/apply/mod.rs 第 87、108、112 行的 transport 等原因会通过 device/src/apply/outcome.rs 第 6–13 行进入此路径。静态核对表明 timeout、open、io 或 transport 都可能成为列表外的 draftConflict。建议保留 apply 的具体错误，在草稿边界收敛为约定的 uncertain 等原因。

## 可靠性判断 2 项

6. **S06 中 · 档位助手结束后监听不会自行恢复**。CODING_STANDARDS.md 第 5 行要求处理超时与晚到结果，contracts/interactive.md 第 22 行约定窗口内只读监听。macos/Sources/StageChanges.swift 第 40–45、71–91 行遇启动失败、进程退出、EOF、短读或 3 秒超时，会直接返回或 `self.stop()`。macos/Sources/AppDelegate.swift 第 19–22 行仍返回关闭闭包，macos/Sources/DeviceMonitor.swift 第 219 行 `guard stopStage == nil else { return }` 阻止之后在线快照重建订阅。只剩常规刷新，直到可见性等条件再次改变。建议在当前代次结束时清除无效订阅，下一次可靠在线快照恢复。静态发现，未运行助手。
7. **S07 中 · 优化模式会跳过构建时验收证据核验**。CODING_STANDARDS.md 第 3、4 行要求验证入口行为及同步校验，contracts/interactive.md 第 16 行要求正式可写清单仅含已验收键。scripts/build.sh 第 19–26 行调用 Python，tests/verify_evidence.py 第 16–27、33 行依赖 `assert action["trace"]==wired.audit(field)` 等断言，tests/stage_stream.py 第 36–45 行还把 `sample(proc)` 放入断言。Python 启用优化后不会执行这些表达式。内存负例错误预期仍打印 PASS。当前七份原始记录均通过正常校验，问题只影响构建检查可信度，未发现它会修改已编译的白名单。建议使用显式失败退出或拒绝优化模式。

## 启发式建议 4 项

8. **可能的 Duplicated Code**。frontend/src/editor.js 第 9 行 `a.id===b.id&&a.profile===b.profile&&a.replay===b.replay` 在 frontend/src/panel.js 第 314、331 行分别展开，后者省略 replay。可共用一个会话身份判断。
9. **可能的 Duplicated Code**。scripts/test-stage.sh 第 8–10 行、scripts/test-monitor.sh 第 6–8 行、scripts/test-window.sh 第 7–9 行和 macos/test-offline.sh 第 13–15 行分别执行 `for src in macos/Sources/*.swift` 或相同枚举并排除 Main.swift。可复用源码枚举，保留各入口的编译开关。
10. **可能的 Primitive Obsession**。macos/Sources/ApplyReceipt.swift 第 4–5 行 `let status: String`、`let reason: String?` 与 macos/Sources/DraftSession.swift 第 7 行 `private(set) var conflict: String?` 允许不同原因集合直接混用。可在内部为草稿冲突定义有限枚举，边界继续使用契约字符串。
11. **可能的 Speculative Generality**。frontend/src/editor.js 第 30 行 `unavailable:busy||!!conflict, busy` 的 unavailable 没有消费者，模块第 125 行又提供 `get locked(){return busy||!!conflict}`。可去掉未使用的返回成员。

共 11 项，成文约定违反 5 项、可靠性判断 2 项、启发式建议 4 项。以 S01、S02 的误操作和风险反馈为优先。复现与未测范围见 [progress.md](progress.md)。此处记录初审，修复与复验由主线记录。
