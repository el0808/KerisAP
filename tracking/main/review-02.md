# 0.2.1 有线交互测试版代码审查

审查基准为只读标签 `readonly-0.1.0`（23a49db）。三轮都由独立审查者对照开发约定和产品规格，包含工作树中的新增文件。下文保留每轮的原始判定与当时的行号，后附主线处置和验证入口。各轮独立计数，同一问题可能在多轮或两个方向出现。历史问题数不能用作当前缺陷数。验收范围见[有线验证](../../docs/acceptance-021.md)。

## Standards

### 初审 · [个人报告](../review-standards-02/issue.md)

#### 复核发现

记录时以当前文件行号和代码片段为准，硬性违反和可选判断分别列出。

##### 成文约定违反 5 项

1. **S01 高 · 输入 DPI 时实体切档使选中卡片和下一次滑杆操作错档**。contracts/interactive.md 第 12 行要求实体档位同步、切档与编辑分开，frontend/README.md 第 22 行要求选中卡片跟随设备。frontend/src/panel.js 第 330–341 行 `if(values)reset(values)` 后直接返回，frontend/src/performance.js 第 87–107 行 `syncSlider(m.active,m.dpi[m.active])` 只更新滑杆和数字。第 2 档时输入第 1 档，推送第 4 档，Enter 或 Escape 后仍高亮第 2 档。右箭头实际将第 4 档变为 3250 的草稿。应同步更新当前卡片、选中状态、辅助标记和滑杆，并保留用户正在输入的数字。
2. **S02 高 · 提交中断线后丢失已发未确认风险**。contracts/interactive.md 第 14、20 行与 frontend/README.md 第 26 行要求意外掉线显示实际风险，已发送未读回的项目须提示复核。macos/Sources/DeviceMonitor.swift 第 61–74、172–174 行先推送离线，后返回 uncertain。macos/Sources/DraftSession.swift 第 21–28、39–43 行先清除 changes，后续 `guard changes != nil else { return }` 无法将断线草稿冲突升级为未确认。frontend/src/editor.js 第 40–46、100–101 行在离线时 `generation++`，随后 `if(disposed||epoch!==generation)return` 丢弃提交结果。模拟重连只收到「连接已断开，请还原或刷新」。建议将风险记录与可提交草稿分离，旧回包不得替换新设备读数，也不得自动重试。
3. **S03 中 · 能力与原值不完整时页面仍允许操作**。contracts/interactive.md 第 3 行和 frontend/README.md 第 22–24 行要求缺少或冲突的原值、能力和基线禁用对应操作。frontend/src/snapshot.ts 第 31–35、55–76 行沿用只读显示回退 `apRates.slice()`、`power:declared.power!==false`，且优先采用 XY 忽略标量矛盾。frontend/src/draft.ts 第 30–46、137–140 行将显示值直接用于交互许可，修订号仅查空值。六种输入均可通过 canEdit 和 canApply，具体见 progress.md。Swift 的 SettingsChanges 在原值和能力不一致时仍会拦截，未观察到真实越权写入。应单独保留明确声明的操作能力和有效原值。frontend/tests/drafts.test.mjs 第 135、210 行和 frontend/tests/controls.test.mjs 第 10 行的成功样本也须补全 rates、power 或同步的 dpi 与 dpiXY。
4. **S04 中 · 未知活动档显示成第 1 档**。CODING_STANDARDS.md 第 5 行要求未知、零和不可用分开，contracts/interactive.md 第 3 行禁止将缺失当作零。frontend/src/performance.js 第 9–10、32 行 `'当前 '+(actual+1)+' 档'` 在冲突时可能对 null 加 1。第 2 档选择第 3 档后收到 `activeStage:null` 和 `draftConflict:"missingOriginal"`，实际显示「当前 1 档 → 3 档」。应显示未知或省略当前档。
5. **S05 中 · 设备错误码泄漏到草稿冲突字段**。contracts/interactive.md 第 18 行限定 draftConflict 和 conflict.reason 的原因码。macos/Sources/DraftSession.swift 第 26–28、39–49 行无快照时 `invalidate(receipt.reason ?? "uncertain")`，随后直接发布 conflict。device/src/apply/transaction.rs 第 37、47 行的 open 或预读失败以及 device/src/apply/mod.rs 第 87、108、112 行的 transport 等原因会通过 device/src/apply/outcome.rs 第 6–13 行进入此路径。静态核对表明 timeout、open、io 或 transport 都可能成为列表外的 draftConflict。建议保留 apply 的具体错误，在草稿边界收敛为约定的 uncertain 等原因。

##### 可靠性判断 2 项

6. **S06 中 · 档位助手结束后监听不会自行恢复**。CODING_STANDARDS.md 第 5 行要求处理超时与晚到结果，contracts/interactive.md 第 22 行约定窗口内只读监听。macos/Sources/StageChanges.swift 第 40–45、71–91 行遇启动失败、进程退出、EOF、短读或 3 秒超时，会直接返回或 `self.stop()`。macos/Sources/AppDelegate.swift 第 19–22 行仍返回关闭闭包，macos/Sources/DeviceMonitor.swift 第 219 行 `guard stopStage == nil else { return }` 阻止之后在线快照重建订阅。只剩常规刷新，直到可见性等条件再次改变。建议在当前代次结束时清除无效订阅，下一次可靠在线快照恢复。静态发现，未运行助手。
7. **S07 中 · 优化模式会跳过构建时验收证据核验**。CODING_STANDARDS.md 第 3、4 行要求验证入口行为及同步校验，contracts/interactive.md 第 16 行要求正式可写清单仅含已验收键。scripts/build.sh 第 19–26 行调用 Python，tests/verify_evidence.py 第 16–27、33 行依赖 `assert action["trace"]==wired.audit(field)` 等断言，tests/stage_stream.py 第 36–45 行还把 `sample(proc)` 放入断言。Python 启用优化后不会执行这些表达式。内存负例错误预期仍打印 PASS。当前七份原始记录均通过正常校验，问题只影响构建检查可信度，未发现它会修改已编译的白名单。建议使用显式失败退出或拒绝优化模式。

##### 启发式建议 4 项

8. **可能的 Duplicated Code**。frontend/src/editor.js 第 9 行 `a.id===b.id&&a.profile===b.profile&&a.replay===b.replay` 在 frontend/src/panel.js 第 314、331 行分别展开，后者省略 replay。可共用一个会话身份判断。
9. **可能的 Duplicated Code**。scripts/test-stage.sh 第 8–10 行、scripts/test-monitor.sh 第 6–8 行、scripts/test-window.sh 第 7–9 行和 macos/test-offline.sh 第 13–15 行分别执行 `for src in macos/Sources/*.swift` 或相同枚举并排除 Main.swift。可复用源码枚举，保留各入口的编译开关。
10. **可能的 Primitive Obsession**。macos/Sources/ApplyReceipt.swift 第 4–5 行 `let status: String`、`let reason: String?` 与 macos/Sources/DraftSession.swift 第 7 行 `private(set) var conflict: String?` 允许不同原因集合直接混用。可在内部为草稿冲突定义有限枚举，边界继续使用契约字符串。
11. **可能的 Speculative Generality**。frontend/src/editor.js 第 30 行 `unavailable:busy||!!conflict, busy` 的 unavailable 没有消费者，模块第 125 行又提供 `get locked(){return busy||!!conflict}`。可去掉未使用的返回成员。

共 11 项，成文约定违反 5 项、可靠性判断 2 项、启发式建议 4 项。以 S01、S02 的误操作和风险反馈为优先。复现与未测范围见 [progress.md](progress.md)。此处记录初审，修复与复验由主线记录。

### 候选版复审 · [个人报告](../standards-rc/issue.md)

#### 规范复审发现

以下只列在复审工作树中仍存在的问题，保留原编号，已关闭项不再展开。行号相对 `outputs/KerisAP`，情景来自静态推演，未执行测试或接触实机。

##### 成文约定违反

###### RC02 中　跨窗后界面没有显示宿主保留的部分生效提示

`contracts/interactive.md` 第 14、30 行要求呈现部分临时生效风险，和未执行草稿分别记录。`macos/Sources/DraftSession.swift` 第 44、105–112 行已在宿主阻止重新提交，并通过 `temporary` 发布临时生效字段。`frontend/src/snapshot.ts` 第 42–46 行只取出 `uncertain`。`frontend/src/editor.js` 第 55–62、88–90 行未检查 `temporary`。

按 `macos/OfflineTests/ReviewContract.swift` 第 50–83 行关闭再打开，回报率临时变为 500 Hz，第 1 档读回仍为 400，450 留作草稿。新窗口只展示草稿，允许按「应用」，宿主会拒绝。应在前端投影中保留临时生效字段，显示状态并待主动复核后再开放应用，同时补齐共享契约。

###### RC03 中　辅助程序未启动也会显示「已发送」

`contracts/interactive.md` 第 14、20 行要求区分已发送未读回和未执行项。`macos/Sources/Probe.swift` 第 147–150、158、166–176 行将请求超过 16 KiB、设置管道失败和 `process.run()` 抛错全部转为 `completion(nil)`。`macos/Sources/ApplyReceipt.swift` 第 28–34 行将空回包解释为全部字段未确认。`frontend/src/draft.ts` 第 165–175 行会显示「已发送未确认」。

只需让读取成功后准备启动的辅助进程抛错，即能得到与运行中断相同的未确认风险。可以为确定未启动返回失败及待处理字段，对真正运行中断保留未知风险。

###### RC04 中　输入 DPI 时其余性能控件停留在旧值

`CODING_STANDARDS.md` 第 4–5 行要求 UI 显示快照与草稿，未知值要独立呈现。`contracts/interactive.md` 第 3、12 行要求能力缺失时禁用控件，重读保留正在编辑的内容。`frontend/src/panel.js` 第 369–401 行在 `if(values)reset(values)` 后只执行 `syncStage()`、电量和页脚同步。`frontend/src/performance.js` 第 48–60、109–129 行更新选中态、编辑档数字及滑杆，未同步其他字段。

角度为 0° 时编辑第 1 档，收到同一实例、配置的角度 +15° 和其他档位新读数，Esc 或 Enter 后仍显示 0°。接着点击一次加号，`panel.js` 第 267 行从新模型取值，实际生成 +16° 草稿。此时其余已不可编辑档的铅笔也可能仍在。应在保留当前输入和焦点时更新其他控件，或在结束编辑时补足重绘。原先实体切档后高亮错档的缺陷已修复。

###### RC05 中　有线快照上的错误型号仍可获得前端编辑许可

`contracts/interactive.md` 第 3、16 行要求基线冲突禁用对应操作，并核对 AP 身份。`frontend/src/equipment.ts` 第 7–12 行的 `if(x.connection==='wired')return Object.hasOwn(x,'receiver')?null:'wired'` 在校验型号前返回。`frontend/src/snapshot.ts` 第 53–69 行凭连接和声明分配可编辑与可写集合。

将 `frontend/tests/guard.test.mjs` 的完整样本改为 `model:"other"` 或移除型号，回报率 500 仍通过 `canEdit` 与 `canApply`。应要求明确匹配 AP 型号才能提供交互，兼容的旧版读数保持只读。`macos/Sources/SettingsChanges.swift` 第 146–147 行和 `device/src/apply/guard.rs` 第 9–16 行仍会拒绝，未发现真实越权写入。

###### RC11 中　保存无回显且实际读回原值时，同一字段兼作待处理和读值未知

`contracts/interactive.md` 第 14、20、30 行要求以重读结果区分待处理、读值未知及保存未确认。`device/tests/apply.py` 第 551–559 行提供真实的回放条件。写入 500 Hz 后未收到保存回显，最新读数已恢复到 1000，回执为 `status=unconfirmed, applied=[], pending=["rate"]`。`macos/Sources/DraftSession.swift` 第 13–19、71–89 行的 `names.isEmpty ? submitted.names : names` 把回报率又计入 `uncertain`，并保留同名草稿。

重开窗口时 `frontend/src/editor.js` 第 55–71 行以 500 的草稿覆盖 1000 的读数，提示回报率已发送未确认，界面无法区分最新实值与保存回显状态。应分开保留保存结果与字段读值，仅为确实缺少读值的项目设置 `uncertain`，避免未核字段和已读回的待处理草稿重叠。

##### 可靠性判断

###### RC07 中　系统偏好请求跨窗完成后新窗口可能一直显示旧值

`macos/Sources/LocalPreferences.swift` 第 79–106 行在旧窗口请求未完成时，对新窗口的 `preferences` 直接 `reply(response("busy"))`，完成结果只返给原请求。`frontend/src/preferences.ts` 第 29–38、40–55 行把忙碌回包当成有效值，在 `finally` 将开关重新启用。若等待登录注册或通知授权时关窗重开，新窗口读取早于旧操作回包，则外观可能保持关闭，实际已开启。用户需要离开并重进偏好页才得到新状态。可把只读请求附到正在执行的操作，完成后返回最新值，或在收到 busy 后提供明确的重读入口。协议允许返回 busy，故列作可靠性判断。

###### RC08 中　默认打包入口与仓库说明的权限边界不同

`scripts/build.sh` 第 8–11、19、33 行把空参数和 `--interactive` 都映射到交互构建。仓库顶层 `README.md` 第 1–5、15–20 行仍把同一条无参数命令描述为只读应用，`frontend/README.md` 的验证范围仍称版本不修改系统偏好。按原说明只想获得只读包的使用者会得到带正式写入口的包。应明确列出两个构建命令与版本边界，或保留无参数入口只读。Cargo 默认特性及显式 `--readonly` 仍限制设备写入，故列作说明与入口一致性判断。

##### 代码气味建议

- **RC09 可能的 Duplicated Code**。`device/src/apply/plan.rs` 第 50–65 行的 `"activeStage", "rate", "angle", "snap", "debounce", "dpiXY", "dpiColors", "idle", "low", "light"` 和 `device/src/buttons/mapping.rs` 第 71–86 行的 `"activeStage", "dpiXY", "dpiColors", "rate", "snap", "angle", "debounce", "idle", "low", "light"` 都逐键核对旁路字段。可共用一份应保持不变的设置清单，目标和配置仍按路径独立检查。
- **RC10 可能的 Speculative Generality**。`frontend/src/geometry.js` 第 503–505、1197–1207 行保留 `assembly(shell,fine=true,section='full')` 与 `partsFor(mode,parts)`。改动后唯一调用方 `frontend/src/renderer.js` 第 117–124 行只传 `false,'outside'` 和 `false,'inside'`，仓库前端已无完整装配或 partsFor 消费者。可将原设计稿的完整装配与印刷细节保存在独立预览入口，运行模块只暴露当前有用的两种视图。

本轮未关闭 9 项，其中成文约定违反 5 项、可靠性判断 2 项、代码气味建议 2 项。最高为中。

### 打包前复核 · [个人报告](../release-std/issue.md)

#### 0.2.1 发布前标准审查

对照 `readonly-0.1.0`（23a49db）检查交互版增量及新文件。以下为静态追踪结果。复现路径用于添加离线回归，未操作设备、浏览器或系统偏好。未发现允许额外硬件写入的 P0 / P1 问题。

##### 明确的项目约定冲突

###### S1 · P2 · 丢失当前档位仍提示可应用

`contracts/interactive.md` 第 3 行规定有缺失或冲突的基线应禁用对应操作。第 43 行要求每条修改与保存前核对当前配置和档位。

- `device/src/apply/mod.rs` 第 45–49、59–77 行只统一检查 `!snapshot["profile"].is_null()`，档位缺失时回报率等仍在 writable。实际 `device/src/apply/transaction.rs` 第 49 行对所有操作都执行 `guard::comparison(baseline, &fresh, "activeStage")?`。
- `frontend/src/draft.ts` 第 30–42、137–141 行和 `macos/Sources/SettingsChanges.swift` 第 191–194 行只有 DPI 操作需要有效档位。
- 以 `device/tests/apply.py` 的 `mutate(data, "profile", {11: 0})` 生成档号未知、配置 1、回报率 1000 的快照。选 500 Hz 时应用仍可点，设备层一定以 missingOriginal 拒绝。现有 `test_guard_wire_identity_and_baseline` 只验证最后一段拦截。
- 预期无有效当前档时禁止提交，读数及本地预览可用。补充从能力到提交按钮的同一快照回归，验证无 apply 消息和无配置写入。

###### S2 · P2 · 某项原值冲突会冻结其他控件并丢失正在输入的 DPI

`contracts/interactive.md` 第 39 行要求编辑期间同步未修改控件并保留输入与焦点。第 12 行要求保留编辑并明确告知冲突。

- `frontend/src/editor.js` 第 78–89 行在一个待改字段冲突时返回 `null`。此时 `frontend/src/panel.js` 第 398–405、435 行的 `!editor?.locked` 不成立，执行 `finishDpi(false)`，随后跳过 `if(values)reset(values)`。
- 初始 1000 Hz，点选 500，打开第 1 档铅笔输入 450 但先不提交。推送同设备、同配置、更高修订号，带 rate=250、angle=8、activeStage=3、draftConflict=changedValue，第 1 档原值仍为 400。按当前分支，输入框消失，角度与选中档仍停在旧值。
- 预期继续锁住提交，但未编辑的角度和当前档应更新。被编辑档位本身仍有效时保留输入框与焦点。可在 `frontend/tests/editing-sync.test.mjs` 用上述推送覆盖。

###### S3 · P2 · 还原草稿同时清除硬件风险，测试与交互契约冲突

`contracts/interactive.md` 第 35–37 行规定仅同实例同来源同配置的有效显式刷新解除本次风险。根 README 的还原只丢弃草稿，设备临时生效值仍需刷新复核。

- `frontend/src/panel.js` 第 162、296–299 行在有冲突时允许点击还原并显示「已还原」。`frontend/src/editor.js` 第 107–112 行执行 `if(clear){conflict='';reviewRequired=false}`。随后 `macos/Sources/DraftSession.swift` 第 58–62 行用 `self = DraftSession()` 清空全部状态。硬件没有收到恢复命令。
- `macos/OfflineTests/RecoveryContract.swift` 第 53–57 行明确断言空草稿清掉 uncertain，和上述契约不一致。部分生效后用户点「还原」即可看见成功提示，重开也没有风险提示。
- 预期主动丢弃仅释放草稿，保留 temporary、uncertain、saveUnconfirmed 及提交锁直到有效复核。若产品选择允许显式忽略风险，应明确提示设备值未恢复，并同步更新契约。现有测试需要跟随最终语义。

##### 判断性建议

###### S4 · P3 · 动态画面中途隐藏会长期保留中间纹理

`frontend/src/renderer.js` 第 329、384 行每次渲染先取消释放计时，仅 `!motion&&!animatesLogo(get())&&pulseStart===null` 时再安排。第 851–857 行的 stop 停帧后没有安排释放。转场中或动态灯效播放时隐藏窗口或断开设备，可能直到下一次静止绘制或关窗才释放深度缓冲和中间纹理。属于空闲内存优化机会，未观察到持续增长的证据。可让停止绘制也启动同一个延时释放流程。建议给 `frontend/tests/render-lifecycle.test.mjs` 增加真实动态偏好下隐藏后快进 15 秒的句柄计数和恢复帧检查。

###### S5 · P3 · Primitive Obsession，渲染层角色依赖多个裸序号

`frontend/src/renderer.js` 第 246、321、330–335、357、365–366 行由 `['body','board','pack','optic','details','charge']` 决定顺序，分配、附件与 mipmap 又各自依赖 `i===3||i===4`、`ensureLayer(4)`、`i===0?layers[4]:i===2?layers[5]:null`。扩充透视层时漏同步一处即可给错误纹理生成 mipmap 或挂错电量蒙版。可用同一份命名常量或只读表表达层角色、蒙版和采样方式，保持每帧无新增对象分配。当前顺序一致。

##### 其余结论与范围

未发现本次改动放宽正式可写字段、允许回放回退真机、修改真实按键或固件、绕过偏好主动授权、将预览图当成设备实际值的路径。上一轮提出的设置组共用清单、预览与运行装配分离已在工作树中落实。外壳打包、头部脚本 CSP、WebGL 失效回退及非缓存关窗清理有对应代码或回归。跨实体切换无法靠协议实现原子锁。最新写前检查顺序、实机通知授权、WKWebView 长时间内存以及图像一致性仍需独立运行证据。

### 主线处理与证据

- 初审 S01–S05 涉及编辑时同步、掉线、中途能力变化、未知档和错误归类。加入编辑同步、能力和回执用例。S06、S07 分别由档位助手退避重启与禁用优化模式跳过验收解决。复用同一设备判断及 Swift 宿主源码清单，移除无调用的返回字段。错误分类在协议边界校验。内部仍用字符串承载部分原因，尚未整体改为枚举。
- 复审 RC02–RC05 和 RC11 以跨窗暂存、明确未启动、焦点保持、型号隔离、已知原值和未确认保存分开处理。RC07 让新窗口等候已有偏好授权操作完成，RC08 同步文档中的默认构建说明。RC09、RC10 分别共用设置组和拆分模型生成代码。单独见[事务校验](../transaction-guard/progress.md)、[编辑同步](../edit-sync/progress.md)、[网格与材质](../mesh-perf/progress.md)。
- 终审 S1–S3 在现有可执行边界均有失败复现。活动档缺失时 Rust 不声明可写，原生端拒绝提交，界面仍可预览回报率。其他字段发生冲突时同步当前读数，保留可用的 DPI 输入与选区。丢弃草稿后硬件风险保留，直到对原设备和配置做有效的主动复核。应用按钮在此期间禁用。前端回归另发现档位丢失时仅显示配置号，已改为明示当前档位未读取。
- 终审 S4 隐藏动态灯效时快进 15 秒，旧实现仍持有中间帧纹理。共用静止回收逻辑后，停止绘制、释放、恢复及关窗销毁通过。S5 以同一组纹理名、蒙版和缩放采样关系驱动着色器与绑定。
- 复查入口为 `frontend/tests/drafts.test.mjs`、`editing-sync.test.mjs`、`render-lifecycle.test.mjs`、`macos/OfflineTests/ReviewContract.swift` 和 `device/tests/apply.py`。保留匿名回放和实物验收的界限。

## Spec

### 初审 · [个人报告](../review-spec-02/issue.md)

#### 0.2 有线版规格审查发现

基准为 readonly-0.1.0（23a49db）。按首次审查的工作树统计 8 项，其中实现错误 6 项、部分实现 2 项，未发现范围扩展。S01 的主要切档问题在审查期间已有修复。代码行号相对 KerisAP，规格与工单位于工作区 .scratch/keris-ap-macos。以下均为静态审查，实机结论只引用已有记录。

##### 实现错误

###### S01　高　铅笔编辑时切档，提示和滑轨指向不同档

规格第 46 行「我希望看到固定四档 DPI 和当前生效档」及第 49 行「编辑非当前档时保留激活档和原档色」。

初查 frontend/src/panel.js 第 330–340 行接到新档位时保留输入，只更新数据、电量和页脚。初查 frontend/src/performance.js 第 60–68、87–107 行在 Enter 或 Esc 后按新 active 移动滑轨，卡片却仍高亮旧档。第 2 档激活时编辑第 1 档，实体切到 4，退出输入后再按滑轨方向键，会改动第 4 档，用户仍看到第 2 档被选中。后续相同读数走 stable 分支，不能纠正。需同步当前档、高亮、焦点和滑轨归属。

复核时已见 panel.js 第 337 行调用 performance.js 第 47–59 行的 syncStage，并增加 Enter 和 Esc 两个用例，覆盖上述切档路径。更新不涉及其他档的数字、颜色及回报率，若编辑期间其他字段也改变，仍需同步未编辑字段或退出编辑后重新绘制。

###### S02　高　混合失败后的草稿无法通过刷新恢复

规格第 127 行「已临时生效的项目单独显示，未执行项目保留草稿」，工单 21 第 16 行「第二项不符时立即停止且不保存，重读第一项并显示可能临时生效，未执行项保留草稿」。

frontend/src/editor.js 第 36–64、66–71、114–125 行把 partial、blocked 和 unconfirmed 均转为持续锁定。回报率已生效而 DPI 失败、其余项未执行时，仅显示「部分临时生效」，未标明哪项。点击刷新即使宿主已确认身份、基线和剩余草稿，同设备路径仍保留 conflict，并返回 null。frontend/src/panel.js 第 232–235 行唯一明确解锁动作「还原」还会丢弃整个草稿。macos/Sources/DraftSession.swift 第 25–37 行遇到无快照或某一个待办字段不再匹配时也会一并删除其余项目。例如设备层在 device/tests/apply.py 第 436–472 行能区分已执行、未确认、未执行三组，宿主却会在缺少快照时丢掉最后一组。应为每项给出结果，隔离未确认项，仅在主动刷新核对通过后恢复安全的未执行项，并仍要求再次明确点击「应用」。

###### S03　高　新读数与最近保存结果冲突时仍显示已保存

工单 16 第 17 行「消息与最新确认值一致，只有匹配且保存获确认才提示已保存」，规格第 72 行「区分已临时生效、保存已确认、保存未确认和失败」。

frontend/src/editor.js 第 36–49、107–113 行的 notice 在同一实例和配置的新快照下持续保留。保存 500 Hz 后刷新读到 1000 Hz，或保存第 3 档后通过实体按钮切至第 2 档，界面会把新值与之前的「已保存」并列。device/README.md 第 42 行说明文件回放下一次独立读取回到初始值，可直接用此路径核验。保存提示应绑定已确认的字段及值。后续读数不相符时撤销先前提示，普通切档也不应断言持久化失败。

###### S04　中　档位观察进程退出后无法靠刷新重新跟随

规格第 148 行 T03「鼠标再次响应后可恢复。没有反复唤醒、持续重试或自动补写」，交互契约第 12 行「无草稿时应立即同步实体档位」。

macos/Sources/StageChanges.swift 第 40–45、70–79、91 行在启动失败、子进程终止、读到短帧或超时时退出或 stop。macos/Sources/DeviceMonitor.swift 第 209–227 行仍持有非空 stopStage，后续成功手动刷新也无法重新订阅。窗口持续可见且 USB 未重新枚举时，只剩普通低频刷新。可在异常结束时按代通知宿主，并在下次在线快照或有界退避后恢复。需检查关闭、遮挡、睡眠和写入中不会重启。

###### S05　高　写入中物理拔线或睡眠使未确认回执从界面消失

交互契约第 14 行「发生冲突、拒绝、超时、意外掉线时必须显示实际风险和复查入口」，第 20 行「已发送但无法确认回读的项目单列」，工单 21 第 16 行「另测中途掉线和保存无确认」。

macos/Sources/DeviceMonitor.swift 第 59–77、170–178 行先推送 offline 或 asleep，随后回调才把本次提交标为 unconfirmed。frontend/src/editor.js 第 40–46、100–102 行已提高 generation，旧回调被忽略。macos/Sources/DraftSession.swift 第 21–28、39–44 行在第一次离线推送中已清空 changes，后续 invalidate 不再记录写入风险。重开或重连后用户只能看到普通失联提示。macos/OfflineTests/ApplyContract.swift 第 152–167 行验证旧回调内容，未核对重连后用户可见提示。需将本次提交的待复核字段独立暂存，保留新设备实际读数并说明哪些旧操作无法确认，无自动重发。

###### S06　中　未知活动档被显示成第 1 档

规格第 19 行「禁止猜测当前值或写入目标」，工单 15 第 16 行「分别阻止不安全提交，保留可理解的冲突说明」。

先选第 3 档为目标，随后同一实例和配置的活动档返回 0 或 5。frontend/src/snapshot.ts 第 54、69 行将活动档投影成 null。frontend/src/editor.js 第 52–60 行保留原目标并阻止提交，但 frontend/src/performance.js 初查第 9–10、32 行，复核第 15–16、38 行，直接用 actual + 1 拼接「当前 1 档 → 3 档」。应将缺失值明确标为未读取，同时保留禁用状态。

##### 缺失或部分实现

###### S07　中　分两次保存后重连仅核对最后一次差异

规格第 128 行「保存得到确认后更新基线」「重连后发现值不一致时，以新读数为准，提示持久化异常」，工单 21 第 17 行「重连后设备值和已确认基线不一致时展示恢复建议」。

macos/Sources/PersistenceCheck.swift 第 15–18、23–31 行以本次 changes 整体替换之前的记录。先保存 500 Hz，再单独保存第 1 档 450 DPI，两次读回均匹配。重连时若仍是同一实例同一配置，DPI 保持而回报率回退至 1000，程序只核对 DPI，漏掉已保存回报率的偏差。可按实例、配置、字段与档号合并仍符合最后确认快照的保存记录。重新枚举导致实例变化时继续使用 unverified，避免将另一台鼠标判为保存失败。

###### S08　中　Logo 触发预览与睡眠恢复验收不完整

工单 20 第 3 行「预览颜色、亮度和模式」，第 15 行「常亮、呼吸、色彩循环、触发及电量指示按能力呈现」，第 17 行「回放保存成功、色值不匹配、睡眠唤醒状态不同三种结果」。

frontend/src/panel.js 第 98–109、282–286 行开放触发模式，但 frontend/src/renderer.js 第 705–711、778–781 行对 react 和 static 采用完全相同的显示路径，无触发反馈。device/tests/apply.py 第 422–433 行的 sleep 仅模拟 ff aa 拒绝，未模拟唤醒后模式或亮度变化。可增加一次本地触发反馈或明确说明仅展示触发时的静态效果，并用隔离回放验证唤醒后以新读数为准。当前正式构建拒绝实机灯效写入，符合关灯无法恢复时的限制。

##### 范围核对

未发现额外业务功能、按键改绑、固件写入、无线写入或从回放自动退回实机。未把后续工单、实机未授权项目和阶段五性能预算作为本轮缺陷。

### 候选版复审 · [个人报告](../spec-rc/issue.md)

#### 0.2.1 候选版规格复审

本轮静态审查记录 9 项，高 3 项、中 6 项。按类别分为实现错误 8 项、部分实现 1 项，未发现范围扩展。行号按首次读取候选工作树时记录。下列复现条件可用于隔离测试，未在本轮启动应用或实机。

##### 实现错误

###### RC01　高　配置读数过早，实际改参和保存前没有再次确认配置

规格第 125 行「提交前核对实例、连接、配置、基线和每一项能力」。#26 第 17 行「模拟实体切换、拒绝与恢复原配置，禁止跨配置保存」。

`device/src/probe.rs` 第 160–191 行和 `device/src/wire.rs` 第 23–44 行先读电源和配置，再依次查询传感器、XY、档色及 Logo。`device/src/apply/transaction.rs` 第 65–91、120–123 行在读完后拿前面采到的配置号比对，发修改及保存前的 `check()` 只核对 USB 路径。若收到配置 1 的回复后实体切到配置 2，且两份配置的相关原值恰好相同，预检仍可通过。下一次发现配置变动时，修改可能已发往配置 2。同样的窗口存在于最后一次读回和保存之间。现有 `device/tests/apply.py` 第 452–472 行能模拟发出后换配置，覆盖不到一轮采样内部的切换。

建议在同一句柄上临近每次修改和保存时再核对配置，前后不一致或无法核对即停。用分次返回不同配置号的模拟传输验证无后续改参和保存。保留真实协议无法原子锁定物理切换的限制。

###### RC02　高　编辑某档 DPI 时其他控件可继续显示旧值

规格第 46 行「我希望看到固定四档 DPI 和当前生效档」。#14 第 16 行「数值与滑轨同步」。#16 第 17 行「消息与最新确认值一致」。

`frontend/src/panel.js` 第 369–401 行在保留铅笔输入时更新内存，随后只同步档位标记、电量和页脚。`frontend/src/performance.js` 第 48–60、109–129 行在 Enter 或 Esc 后仍未刷新其他档的数字、颜色和其他控件。输入第 1 档时，若新快照将第 4 档从 3200 改为 1000 并激活它，退出输入后第 4 档卡片仍为 3200，滑轨已读 1000，按右键产生 1050 的草稿。角度从 0° 变到 10° 时，同样会出现看着 0° 点加号，结果是 11°。再次收到相同快照时还可能走 `stable` 分支。

保留输入和焦点时同步所有未编辑读数，或在退出编辑后重绘其余控件。已有 `frontend/tests/drafts.test.mjs` 第 358–391 行只在其他值不变时检查实体切档。

###### RC03　高　提交中关窗会漏掉部分生效结果

规格第 127 行「已临时生效的项目单独显示，未执行项目保留草稿」。#21 第 16 行「重读第一项并显示可能临时生效，未执行项保留草稿」。

`macos/Sources/DeviceMonitor.swift` 第 90–97、185–199 行会让已开始的提交继续执行，关窗后的回执不会推给新窗口。`macos/Sources/DraftSession.swift` 第 50–63、73–78 行只保留未确认字段和待处理草稿，普通 `partial` 回执的 `applied` 丢失。若先改回报率为 500，后改 DPI 失败，且用户在回执前关窗，新窗口即使读到 500 和待处理的 DPI，也没有「回报率临时生效，未保存」提示。`frontend/src/editor.js` 第 153–163 行只有收到本次提交回调的旧页面能生成该明细。

建议在原生会话内独立保存临时生效项目和原提交身份。重开按新读数核对，分开提示临时生效、发送未确认和保留草稿。不要把旧快照直接推给新窗口，不能自动再次提交。

###### RC04　中　手动复查未读到相应字段也能清除未确认提示

交互契约第 14 行「原值重读用于决定各项当前实际状态」，第 30 行「普通推送不得将风险提示当成已处理」。

`macos/Sources/DeviceMonitor.swift` 第 99–106 行启动复查后，`macos/Sources/DraftSession.swift` 第 13–15、29–34 行只检查下一份快照是否为在线有线 AP，随即清空全部 `uncertain`。例如回报率写入结果未确认，刷新时电量成功但回报率仍为空，提示仍会消失。若刷新直接失败，`reviewing` 仍为真，重连后的普通在线推送也可能清掉风险记录，重开窗口后更无法查看。当前逻辑也没有验证复查目标的实例和配置。

建议把复查绑定到本次显式请求，失败即结束这次复查意图。逐字段判断是否取得可核对的读数，换设备或配置时保留原操作未核实说明。

###### RC05　中　连续保存时旧值可覆盖最后确认的实际基线

规格第 128 行「保存得到确认后更新基线」。#21 第 17 行「重连后设备值和已确认基线不一致时展示恢复建议，以新值为准」。

`macos/Sources/PersistenceCheck.swift` 第 15–25、30–38 行合并前次保存的所有字段，没有先与本次保存成功的快照对照。先保存活动档 3，再实体切到 2，随后仅保存回报率 500。本次保存已经确认活动档为 2，但记录里仍是 3。同实例、同配置休眠唤醒后实读 2 和 500，即使与最后的保存快照一致，仍会报「与上次保存不同」。

保留仍匹配最新确认快照的旧项。对于已知发生其他变更的项目，按最新确认值更新或停止沿用旧值。保留现有多次保存后较早项目真实回退的测试。

###### RC06　中　接收器回放把拒绝等同于确定休眠

规格第 40 行「我希望能分清未连接、已休眠、读取失败和部分读取成功」。只读契约 `contracts/README.md` 第 9 行「rejected 仅说明收到拒绝，状态为 error，不能据此确定正在休眠。只有收到系统睡眠事件才发确定的 asleep」。

`device/src/receivers/mod.rs` 第 79–86 行把 `rejected` 映射为 `asleep`，`device/tests/receivers.py` 第 91–107、213–234 行也固定了这一预期。仅返回 `ff aa` 的专属接收器，或仅返回 `03 ff aa` 的 Omni，在 `macos/Sources/Probe.swift` 第 92–106 行会得到肯定的休眠标题，而主窗口只说可能休眠或不支持。影响限于隔离回放。

建议保持 `error/rejected`，保留接收器来源和后续有效应答可以纠正临时拒绝的处理。确定休眠另用系统睡眠事件测试。

###### RC07　中　无关可选字段从未知变为已知会阻断正常保存

规格第 91 行「传感器、灯光或固件中的一个字段失败，不阻断其余有效数据」。第 147 行 T02「只禁用依赖缺失数据的写入」。

`device/src/apply/plan.rs` 第 50–66 行对所有项目统一比较完整投影值，`device/src/apply/transaction.rs` 第 103–117 行只要任一不等就终止。例如仅改回报率，预检时 Logo 查询超时，写后回报率及关联字段均匹配，Logo 也恢复可读，此时 `null` 与对象不等，正常操作反而成为临时生效。若 Logo 两次均超时则可保存。

应区分本项及必需关联字段、确知发生变化的其他字段和原来未读到的独立字段。保留 XY 与档色、完整电源同包及传感器关联保护。可用 `rate.json` 在写后恢复 Logo 应答来覆盖该分支。

###### RC08　中　切换一个本机偏好可能把另一个偏好也写回

#12 第 15 行「登录时启动和低电量通知分别保存为本机偏好，重新打开和升级后可读」。交互契约第 28 行「仅在用户主动切换时发送」。

`macos/Sources/LocalPreferences.swift` 第 87–105、116–124 行在读取偏好时把系统拒绝通知写入内存里的通知开关，未同步到持久化副本。用户随后只切换登录启动，`macos/Sources/SystemPreferences.swift` 第 18–28 行将整份内存状态与旧副本比较，连带把通知偏好也持久化为关闭。系统登录项被外部关闭时，反向操作也存在同样问题。

建议把用户选择与系统可用状态分开，持久化时只修改用户主动切换的键。可用既有隔离偏好后端模拟通知权限撤销，检查随后切换登录项只写一个键。

##### 部分实现

###### RC09　中　有线快照的来源冲突在展示前未完全拦截

规格第 37 行「首次启动时只列出识别到的设备」，第 39 行「知道数据来自有线、专属接收器还是 Omni」，第 148 行 T03「模拟睡眠、超时、延迟回包、错误设备回复和过期事件」。

`macos/Sources/Probe.swift` 第 57–80 行及 `frontend/src/equipment.ts` 第 7–13 行对无线来源检查型号和实例前缀，但只要声明了有线且缺少 `receiver`，显式的其他型号或 `omni:`、`dongle:` 实例仍能成为有线在线卡片。`frontend/src/snapshot.ts` 第 53–69 行还能保留它携带的编辑能力。现有 `macos/OfflineTests/ApplyContract.swift` 第 41–48 行仅验证其他型号草稿会被拒绝。该问题影响错误快照的展示与交互，原生草稿校验和 Rust 实例复核仍可拦截不安全的真实提交。

建议在接收快照时拒绝明示其他型号、或连接与已知实例来源矛盾的组合。旧版契约允许缺省部分元数据，可保留兼容只读显示。

##### 范围和验收限制

未发现新增真实按键、板载配置、防抖、抬升高度、无线、固件或 Logo 写入通路。正式可写键为 `rate`、`dpi`、`activeStage`、`snap`、`angle`、`idle`、`low`。Logo 原值为 off，仅在本地预览。七份有线记录可用来核对 USB 重连及恢复，其中 DPI 实物改值样本是第 1 档，四档逐一编辑属于传输回放。USB 重新枚举不证明整机完全断电。上述证据界限、真实系统偏好授权、无线和进阶项目的实物验证不计为本轮缺陷。#30 与 #35 由主线另验。

### 打包前复核 · [个人报告](../release-spec/issue.md)

#### 0.2.1 规格复核发现

基于 `readonly-0.1.0` 到工作树的差异及新增文件。下列行为由静态路径和已有用例推演，未运行设备、回放、应用、浏览器或系统偏好。行号按本次复核时的版本记录。新增用例和最终验收由主线跟进。

##### 实现存在偏差

###### RS01　中　同包电源设置只生效一项时，另一项的草稿会消失

规格第 127 行「已临时生效的项目单独显示，未执行项目保留草稿」，第 117 行「两项同包，必须先读全并保留未改项」。交互契约也将读回不符、相关原值可核对的修改列为可保留的草稿。

`device/tests/apply.py:758–766` 已有回放。把 3 分钟、10% 改为 5 分钟、20%，读回 5 分钟、10%，回执为已生效 idle 和待处理 low。`macos/Sources/DraftSession.swift:75–83` 逐项用旧基线筛选，`SettingsChanges.swift:166–174` 同时比较两项。已确认的 5 分钟与旧基线 3 分钟不同，导致 low 草稿也被删，留下 changedValue。此时 `frontend/src/editor.js:162–168` 仍引用回执提示预警待处理。刷新后的草稿实际不再包含 20%。

建议将宿主用例扩展到两个方向。仅当关联项已确认且读数匹配本次目标时，用该目标更新待处理项的比较基线。外部变化、缺字段和换设备仍须拦截。

###### RS02　中　失败后读回有机会把另一配置的数据归到原配置

规格第 127 行「任一步失败立即停止，重读可以确认的字段」，T03 第 148 行「不把旧包显示为新结果」。

`device/src/wire.rs:23–44` 先查配置，再读传感器、DPI 与灯光。`device/src/apply/transaction.rs:114–125` 在回显异常、读回不符或关联值不符时直接返回 observed，绕过本轮末尾的配置复查。第 141–146 行在保存回显异常后也会采信未做末尾复核的读回。

可组合 `device/tests/apply.py:117–130,708–713`。在 rate 回放中让首项 reply 为 `["ff aa","51 31"]`，调用 `change_at_guard(data,3,{10:1})`。现路径不读取第四次配置，500 Hz 会被列为临时生效并附上最初的配置号。预期在确认失败后的具体字段前检查读回归属，无法核实时保留此前确认项，标明本次发送项有待核实，避免输出混合快照。此处影响反馈可信度，未发现可多写或越权的路径。

###### RS03　中　换鼠标或板载配置后，上一目标的临时回执仍显示在当前目标上

规格 T03 第 148 行「不把旧包显示为新结果」，第 72 行「我希望能区分已临时生效、保存已确认、保存未确认和失败」。

沿用 `macos/OfflineTests/ReviewContract.swift:63–118` 的两个场景。A 回报率 500 Hz 临时生效，随后换 B 或切换配置，B 读到 1000 Hz。`macos/Sources/DraftSession.swift:109–119` 不区分目标地附加 temporary 等元数据，`frontend/src/editor.js:55–77` 优先显示「回报率临时生效」并跳过目标变化提示。按刷新也会因原目标不匹配而保留该提示。

应保留风险和禁止自动重放，但明确提示待核对的是上一设备或配置，并说明切回后刷新或还原草稿。当前目标仅显示当前读数。

###### RS04　低　另一开关的操作可掩盖登录项仍需系统批准的状态

规格第 36 行「我希望能分别选择登录时启动和低电量通知，以便控制后台行为」。

`macos/Sources/LocalPreferences.swift:105–112,204–206` 将待批准登录项保留为开，便于用户撤销。再次切换通知时，返回的原因只描述本次操作。`frontend/src/preferences.ts:32–38,47–48` 用新提示完全覆盖旧提示，登录项仅剩「开」。若登录项待批且通知遭拒，重进页面的提示亦只有通知遭拒。

可将 `PreferenceContract.swift` 中待批准场景延伸到再切换通知。建议单独保留待批准状态，撤销能力不变。

##### 缺项与阶段限制

- 规格第 114–116 行「UI 的第 4、5 项须经实物逐键确认」「仅在用户选用时请求必要权限」「读到关闭状态不代表能直接写关闭」。五键绑定、Mac 常驻动作及 Logo 写回仍以隔离验证、只读或预览为限。未获得完整实机确认，不能按正式可用功能签收。
- 规格第 111 行「插有接收器不代表鼠标在线」和 T05 第 150 行「保存、断电重连、恢复原值」。专属与 Omni 接收器实际通信、系统权限、完全断电保持以及新增紧前检查的实机验证不在本次静态证据内。早期七次有线拔插与新版回放分开看待。
- 规格第 132–133 行「最小化或被完全遮挡时暂停动画和绘制」「静止画面按变化重绘」。审查未发现新增预计算或回收路径直接违反这两项约定。真实遮挡、样图和内存预算看主线测量。

##### 额外范围

未发现本批新增无关设备控制、真实改绑、固件写入、系统授权自动申请或回放绕到实机等超出约定的行为。未获得授权的实机工作保持关闭。

### 主线处理与证据

- 初审 S01–S08 涵盖切档同步、混合提交、过期保存提示、观察进程恢复、传输中断、缺失字段、多轮保存和 Logo 唤醒。分别以脚本流、窗口回放、宿主会话测试和回执验证覆盖。关闭状态 Logo 仍只预览，没有进行硬件写入。
- 复审 RC01–RC09 覆盖每次改动与保存前的配置检查、控件同步、跨窗回执、显式复核、保存跟踪、接收器拒绝分类、可选字段恢复、偏好隔离及来源冲突。见 `device/src/apply/transaction.rs`、`macos/Sources/DraftSession.swift`、`PersistenceCheck.swift`、`LocalPreferences.swift` 及前端对应交互用例。硬件协议无法保证最后一次确认到设备执行命令之间完全无实体操作。
- 终审 RS01 对自动休眠和预警分别模拟单项生效、晚到读回、其他程序修改和原值缺失。只有已确认的关联值符合本次目标时才保留仍有效的草稿，无自动重试。RS02 在拒绝、保留字段异常和保存未确认后的再次读取中核对配置归属及最后档位，冲突时不附错误配置的快照。见[协议修复记录](../receipt-guard/progress.md)。
- 终审 RS03 旧风险继续阻止再次提交。其他设备或配置不显示旧结果，界面引导切回后复核。RS04 登录项待批准时单独保留待批状态，通知成功、拒绝和重新进入偏好页面均不抹掉该状态。见[独立偏好检查](../preference-state/progress.md)。系统实际批准仍未测试。
- 未验证的实机改绑、Mac 输入监听、校准、板载配置、无线配对、固件和公开分发继续受限。离线通过仅表示对应程序行为通过检查。

**逐轮统计**　Standards 初审 11（最高为高）、复审 9（最高为中）、终审 5（最高为 P2）。Spec 初审 8（最高为高）、复审 9（最高为高）、终审 4（最高为中）。
