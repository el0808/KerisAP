# 复核进度

- 已确认基线 `readonly-0.1.0` 为 `23a49db`。核对 `git diff --merge-base readonly-0.1.0` 与 `git ls-files --others --exclude-standard`，提交列表为空。审查按工作中版本和未跟踪新文件进行。
- 对照 `../../.scratch/keris-ap-macos/spec.md`、同目录工单、开发任务与并行安排，以及项目约定和交互契约。按工单 12、14–21、26、29 核对宿主、页面、设备层之间的状态变化。
- 在 `device/tests/apply.py` 找到电源同包部分生效、回显拒绝和紧前切换的例子。交叉检查 `macos/OfflineTests/ReviewContract.swift`、`RecoveryContract.swift` 和前端草稿测试，提出可加入行为测试的反例。静态推演未作为实跑通过证据。
- 核对未验证型号、接收器和回放模式，复查档位助手单独读取、暂停与失败退避。外壳由构建阶段预计算，透明视图按需装入内部；GPU 合成保留末帧，静止后回收中间帧缓存，关闭时另行释放几何缓冲与程序。未依据代码推断真实帧率或内存达标。
- 发现与范围已发送主线。审查结果为检查时的代码快照，后续修复以主线补齐的回放结果为准。
