# 审查证据

- `git rev-parse 60734cf` 解析为 `60734cf4f671c06a2ebff854ee1c434a08f4981a`。`git log 60734cf..HEAD --oneline` 为空。`git diff --merge-base 60734cf` 和 `git ls-files --others --exclude-standard` 包含构建 9 已有内容。
- 在仓库根目录设 `b9=../../work/keris-build9-10-benchmark/b9`，复核 `diff -ru "$b9/src" frontend/src`、`diff -ru "$b9/tests" frontend/tests`、`diff -ru "$b9/Info.plist" macos/Info.plist`。差异覆盖五个源文件、两个测试文件和构建号。另核对 `macos/Tests/BundleTests.sh` 的构建号 10 断言。
- 静态追踪局部灯光合成、不同尺寸颜色与深度附件的分配和释放、镜头暂停与恢复、实体切档时的权限和草稿核验。已读主线 `.build/ten-editing-sync.log` 的五项通过记录与 `.build/ten-render-lifecycle.log` 的首帧失败记录。后者记录的是此前普通转场测试，与本次提出的中断路径不同。
- 未启动浏览器或应用，未连接设备，未独立执行回归、截图或打包。中断场景的验证步骤已发给主线。

## 第二轮静态复核

运行 `diff -ru ../../work/keris-build9-10-benchmark/round1-src frontend/src` 后，差异限于 `model/gpu.js`、`panel.js`、`renderer.js`。复核 `frontend/tests/studio.test.mjs` 第 93–113 行和 `frontend/tests/render-lifecycle.test.mjs` 第 41–43、467–517 行。首轮两项已在源码中调整。复查未启动浏览器、应用或设备，下面列出的边界情况由代码路径推演，已交主线验证。
