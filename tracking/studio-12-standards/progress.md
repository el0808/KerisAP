# 审查证据

- `git rev-parse 60734cf` 确认基线。原提交至 HEAD 无新提交，`git diff --merge-base 60734cf` 和 `git ls-files --others --exclude-standard` 包含往期改动。
- 对 `../../work/keris-menu-12/base` 与 `macos` 下的 Sources、Tests、Info.plist 分别执行 `diff -ru`。本轮只改动 AppDelegate.swift、Probe.swift、MenuTests.swift、EventTests.swift、BundleTests.sh 和 Info.plist。
- 菜单由 Swift 管理，未知与 0% 分开显示。主线 `../../work/keris-menu-12/red.log` 记录图标断言失败，`green.log` 记录修复后菜单与事件测试通过。仅查阅日志和代码，未启动应用、运行测试或访问设备。
