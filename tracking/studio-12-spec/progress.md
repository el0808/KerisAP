# 复核过程

- 核对 git diff --merge-base 60734cf、git ls-files --others --exclude-standard 和 git log 60734cf..HEAD --oneline。固定点后无提交，工作区包含既有改动。
- 用 diff -ru 将 ../../work/keris-menu-12/base 下的 Sources、Tests 与 macos 同名目录逐项比较，另核对 Info.plist。差异涉及 AppDelegate.swift、Probe.swift、MenuTests.swift、EventTests.swift、BundleTests.sh 和构建号。
- 检查启动、演示、快照刷新及断连路径。菜单栏用 computermouse 图标，更新标题时保留图标。提示与辅助功能标签保留应用身份。菜单操作和数据采集路径未变。检查了菜单和设备事件的测试断言，未运行应用或测试，未访问设备。
