# 复核过程

- `git rev-parse --verify readonly-0.1.0` 确认 23a49db。按 `git diff --merge-base readonly-0.1.0` 和 `git ls-files --others --exclude-standard` 核实范围。标签至当前 HEAD 无新提交。
- 解读前版源码包中的同名文件，与 `macos/Sources/SettingsPage.swift`、`tests/ApplicationSmoke.swift`、`scripts/test-window.sh` 逐一比较。核对 `frontend/src/performance.js` 中进入编辑和确认草稿的时序，以及 `panel.js` 的刷新和切页处理。
- 遵循主线已有的失败与修复证据。主线报告同一焦点回放在 0.2.1 产生 `400 selected but app active=false, key window=false`，修改后两次通过。新测试先让独立进程持有焦点，检查应用激活、窗口和 WebView 第一响应者，验证数字及跨页结果。本次未重复运行。
- 未发现切档、改参或保存权限扩展。保留真实键盘复测，见 [复核结论](issue.md)。
