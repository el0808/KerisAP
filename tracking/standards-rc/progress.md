# 规范复审进展

1. 在 `outputs/KerisAP` 核对 `git rev-parse readonly-0.1.0` 和 `git log readonly-0.1.0..HEAD --oneline`。无中间提交，首次清点有 53 个已跟踪文件变动。以 `git diff --merge-base readonly-0.1.0` 及 `git ls-files --others --exclude-standard` 两条路径覆盖未提交增量。
2. 对照前轮 `tracking/review-standards-02` 和 `tracking/review-spec-02`。初步追踪 `DeviceMonitor → DraftSession → editor → panel` 与 `Probe → apply → transaction`，重点验证未确认风险的生存期与刷新行为。
3. 复核 `bridge/{Diagnostic.swift,src/lib.rs,build.sh}`、`device/src/{lib,main,probe,wire,replay,fields,stage,verified,sensor}.rs`、`apply/`、`receivers/`、`profiles/` 和 `buttons/`。对照 Squire 的 `session.rs`、`protocol.rs`、`hidapi_backend.rs` 和 `lock.rs`，检查唯一目标、传输锁、字段预检、写后重读、保存回显和回放出口。未发现从回放错误退至实机，接收器回放仍然只读。
4. 复核 `macos/Sources/` 中的宿主、消息桥、设置及回执验证、草稿和持久化核对、档位订阅、系统偏好和本机动作。对照 `macos/OfflineTests/` 的现有情景，尤其是 `RecoveryContract.logoWake`、`interruptedWarning`、`recoverPendingFields`、`ApplyContract.partiallyApplied`、`reopenDuringApply` 及 `PreferenceContract.preferencesWhileStopping`。将「刷新失败后普通重连」「部分生效时关闭并重开」「仅预览后休眠」「等待偏好授权时重开」分别代入同一状态机。
5. 复核 `frontend/src/` 中 `session.ts`、`snapshot.ts`、`equipment.ts`、`draft.ts`、`editor.js`、`panel.js`、`performance.js`、`pickers.js`、`readings.js`、偏好与桥、样式、模型几何和渲染器，核对 `frontend/tests/` 相应场景。检查隐藏恢复、页面销毁、触发灯效、软件回退与按需加载，未发现新增渲染逻辑触及设备。保留焦点时除活动档外的数值未同步，详见 RC04。
6. 复核 `scripts/build.sh`、`macos/build.sh`、`tests/check_apply_bridge.py`、`tests/verify_evidence.py`、`tests/evidence_contract.py`、`tests/stage_stream.py`、`scripts/wired_roundtrip.py` 等入口及匿名样本。重新清点并阅读并行新增的 `scripts/build-study.sh`、`tests/WindowStudy.swift` 与 `tests/window-study.js`，确认其使用显式文件回放。审查未执行其中任何命令。
7. 复核并行加入的 `macos/OfflineTests/ReviewContract.swift`、`frontend/tests/editing-sync.test.mjs` 和主线对应修改。经静态复读，RC01 的跨设备风险清除、RC06 的接收器误判以及仅有草稿时的休眠误报已在当前实现消除。RC02 仅保留页面端，RC03 仅保留未启动时的失败路径。将 `device/tests/apply.py` 第 551–559 行代入最新的 `IncompleteApply`，另记 RC11。复核时共清点到 78 个跟踪目录之外的新文件。

## 复核边界

以 `git diff --merge-base readonly-0.1.0` 逐组核对改动，检查完清单后回到每条发现所引源文件，确认相应代码仍存在。前轮活动档高亮、未知活动档、档位助手退出恢复、原值互相矛盾、连续保存、已解决的回放来源冲突、优化模式跳过断言等不重复计入本轮。仍有 9 项，详见 [issue.md](issue.md)。

此处仅保存静态路径及推演，未编译、运行测试、采集窗口图像、测量性能或验证任何硬件状态。未读取本机系统信息或偏好，未触发网络、权限和外部操作。后续修改与动态回归由主线记录。
