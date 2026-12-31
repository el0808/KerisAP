# 0.2.1 发布前标准审查

对照 `readonly-0.1.0`（23a49db）检查交互版增量及新文件。以下为静态追踪结果。复现路径用于添加离线回归，未操作设备、浏览器或系统偏好。未发现允许额外硬件写入的 P0 / P1 问题。

## 明确的项目约定冲突

### S1 · P2 · 丢失当前档位仍提示可应用

`contracts/interactive.md` 第 3 行规定有缺失或冲突的基线应禁用对应操作。第 43 行要求每条修改与保存前核对当前配置和档位。

- `device/src/apply/mod.rs` 第 45–49、59–77 行只统一检查 `!snapshot["profile"].is_null()`，档位缺失时回报率等仍在 writable。实际 `device/src/apply/transaction.rs` 第 49 行对所有操作都执行 `guard::comparison(baseline, &fresh, "activeStage")?`。
- `frontend/src/draft.ts` 第 30–42、137–141 行和 `macos/Sources/SettingsChanges.swift` 第 191–194 行只有 DPI 操作需要有效档位。
- 以 `device/tests/apply.py` 的 `mutate(data, "profile", {11: 0})` 生成档号未知、配置 1、回报率 1000 的快照。选 500 Hz 时应用仍可点，设备层一定以 missingOriginal 拒绝。现有 `test_guard_wire_identity_and_baseline` 只验证最后一段拦截。
- 预期无有效当前档时禁止提交，读数及本地预览可用。补充从能力到提交按钮的同一快照回归，验证无 apply 消息和无配置写入。

### S2 · P2 · 某项原值冲突会冻结其他控件并丢失正在输入的 DPI

`contracts/interactive.md` 第 39 行要求编辑期间同步未修改控件并保留输入与焦点。第 12 行要求保留编辑并明确告知冲突。

- `frontend/src/editor.js` 第 78–89 行在一个待改字段冲突时返回 `null`。此时 `frontend/src/panel.js` 第 398–405、435 行的 `!editor?.locked` 不成立，执行 `finishDpi(false)`，随后跳过 `if(values)reset(values)`。
- 初始 1000 Hz，点选 500，打开第 1 档铅笔输入 450 但先不提交。推送同设备、同配置、更高修订号，带 rate=250、angle=8、activeStage=3、draftConflict=changedValue，第 1 档原值仍为 400。按当前分支，输入框消失，角度与选中档仍停在旧值。
- 预期继续锁住提交，但未编辑的角度和当前档应更新。被编辑档位本身仍有效时保留输入框与焦点。可在 `frontend/tests/editing-sync.test.mjs` 用上述推送覆盖。

### S3 · P2 · 还原草稿同时清除硬件风险，测试与交互契约冲突

`contracts/interactive.md` 第 35–37 行规定仅同实例同来源同配置的有效显式刷新解除本次风险。根 README 的还原只丢弃草稿，设备临时生效值仍需刷新复核。

- `frontend/src/panel.js` 第 162、296–299 行在有冲突时允许点击还原并显示「已还原」。`frontend/src/editor.js` 第 107–112 行执行 `if(clear){conflict='';reviewRequired=false}`。随后 `macos/Sources/DraftSession.swift` 第 58–62 行用 `self = DraftSession()` 清空全部状态。硬件没有收到恢复命令。
- `macos/OfflineTests/RecoveryContract.swift` 第 53–57 行明确断言空草稿清掉 uncertain，和上述契约不一致。部分生效后用户点「还原」即可看见成功提示，重开也没有风险提示。
- 预期主动丢弃仅释放草稿，保留 temporary、uncertain、saveUnconfirmed 及提交锁直到有效复核。若产品选择允许显式忽略风险，应明确提示设备值未恢复，并同步更新契约。现有测试需要跟随最终语义。

## 判断性建议

### S4 · P3 · 动态画面中途隐藏会长期保留中间纹理

`frontend/src/renderer.js` 第 329、384 行每次渲染先取消释放计时，仅 `!motion&&!animatesLogo(get())&&pulseStart===null` 时再安排。第 851–857 行的 stop 停帧后没有安排释放。转场中或动态灯效播放时隐藏窗口或断开设备，可能直到下一次静止绘制或关窗才释放深度缓冲和中间纹理。属于空闲内存优化机会，未观察到持续增长的证据。可让停止绘制也启动同一个延时释放流程。建议给 `frontend/tests/render-lifecycle.test.mjs` 增加真实动态偏好下隐藏后快进 15 秒的句柄计数和恢复帧检查。

### S5 · P3 · Primitive Obsession，渲染层角色依赖多个裸序号

`frontend/src/renderer.js` 第 246、321、330–335、357、365–366 行由 `['body','board','pack','optic','details','charge']` 决定顺序，分配、附件与 mipmap 又各自依赖 `i===3||i===4`、`ensureLayer(4)`、`i===0?layers[4]:i===2?layers[5]:null`。扩充透视层时漏同步一处即可给错误纹理生成 mipmap 或挂错电量蒙版。可用同一份命名常量或只读表表达层角色、蒙版和采样方式，保持每帧无新增对象分配。当前顺序一致。

## 其余结论与范围

未发现本次改动放宽正式可写字段、允许回放回退真机、修改真实按键或固件、绕过偏好主动授权、将预览图当成设备实际值的路径。上一轮提出的设置组共用清单、预览与运行装配分离已在工作树中落实。外壳打包、头部脚本 CSP、WebGL 失效回退及非缓存关窗清理有对应代码或回归。跨实体切换无法靠协议实现原子锁。最新写前检查顺序、实机通知授权、WKWebView 长时间内存以及图像一致性仍需独立运行证据。
