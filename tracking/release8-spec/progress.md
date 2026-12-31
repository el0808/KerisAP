# 核对记录

- `macos/Resources/KerisAP.svg` 与本地备选 C 逐字节一致。首轮 ZIP 中图标与项目 ICNS 相同，版本为 0.3.2（8）。首轮 DMG 与 ZIP 的 SHA-256 均与清单相符。
- `macos/Sources/AppDelegate.swift` 第 18–20、62、79、94–95 行区分普通、离线、演示和回放。菜单和偏好共用 `AppUpdates.swift` 第 35–75 行的查询服务。第 93–96 行仅在用户选择后打开固定入口。匿名请求与三段比较见 `GitHubReleases.swift` 第 40–74 行。
- 主线 `.build/r8` 初测记录中，`ui-final.log` 前端 135 项通过，`strict-native.log` 覆盖版本判断和隔离偏好，`native-ui-green.log` 覆盖桥接与菜单存在，`package-verified.log` 记录挂载、应用程序链接、签名和内容核验。另查验了灯光页修复前后的专项记录。
- 主线补充了 `macos/Tests/UpdateTests.swift` 第 18–34 行的无窗口菜单触发及退出取消测试。`MenuTests.swift` 第 17–22、53–56 行用模拟服务检查回放时的菜单与请求隔离。`menu-check.log` 第 1–9 行均通过。
