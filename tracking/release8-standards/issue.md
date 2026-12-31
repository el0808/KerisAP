# 规范结论

初查未发现明确违反仓库规范的改动。以下三项为判断性建议。

1. **回放隔离测试**。`macos/Tests/MenuTests.swift` 第 17、21 行的 `AppDelegate(entry: page, probe: probe, replay: sample)` 默认没有更新服务。即便删去 `AppDelegate.swift` 第 20 行的回放判断，菜单缺席断言仍会通过。按 `CODING_STANDARDS.md` 第 3 行的行为测试原则，建议传入离线替身，验证菜单缺席且页面查新被拒。正式代码已正确隔离。
2. **菜单行为测试**。`macos/Tests/UpdateTests.swift` 第 12–17 行在点击前检查 `settingsWindow() == nil`，随后另建窗口。菜单动作失效或误开设置时测试仍可通过。依同条原则，建议实际触发菜单，断言检查期间无设置窗，再验证退出时取消。
3. **可能存在 Duplicated Code**。`frontend/tests/preferences.test.mjs` 第 155、189、219、238 行重复 `{...initial,appVersion:'0.3.2',appBuild:'8'}`。统一为一个只读测试样本可避免版本信息漂移，保留各自的回执与断言。

## 静态复核

三项建议均已落实。`MenuTests.swift` 第 17–22、55 行传入模拟服务，同时断言菜单缺席与页面请求被拒。`UpdateTests.swift` 第 18–33 行调用菜单动作，验证查询期间无设置窗及退出时取消。`preferences.test.mjs` 第 12 行的 `releasePreferences` 由四个用例共用。调整后的回归结果由主线记录。
