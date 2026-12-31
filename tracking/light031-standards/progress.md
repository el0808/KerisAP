# 审查证据

已确认 79582da 为固定基线，区间仅有 23a49db。复核 git diff --merge-base 79582da --stat、git ls-files --others --exclude-standard 和 git log 79582da..HEAD --oneline。本轮只评估 .build/v031/031.patch 的 9 个文件。规范来源为 CODING_STANDARDS.md 第 3–8 行和 code-review 规范轴。

- 复核既有日志，未自行启动浏览器、应用或设备。等价复查命令为在 frontend 中构建相应版本后运行 `node --test --test-concurrency=1 tests/controls.test.mjs tests/logo-edge.test.mjs`。
- red-initial.log 记录一键预览 60% 和下拉开启 0%，预期均为 100%。drag-red.log 记录滑至 65% 时仍为 off，预期 static。all.log 已显示三个用例通过。edits-realpage.log 记录原生回放预览通过。
- red-spill.log 记录 WebGL 和 Canvas 的 spill 分别为 1812、521，预期小于 8。green-first.log 记录 0、0，亮区为 1786、1722，七视图对比通过。此指标检测亮区周围的暗红光晕，不能独立证明亮区几何形状。
- panel.js、page-views.js 的操作只修改草稿，renderer.js 两条绘制路径去掉了外溢层。Info.plist 与 BundleTests.sh 版本一致。ApplicationSmoke.swift 与两组前端测试核对可见结果。live-030.md 区分设备、用户和窗口证据。
