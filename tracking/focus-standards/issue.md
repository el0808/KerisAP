# 焦点修复 · 规范审查发现

## 成文约定

未发现违反。对照 CODING_STANDARDS.md 第 3–5、8 行、contracts/README.md 第 7 行及 contracts/interactive.md 第 12 行。SettingsPage.swift 的焦点请求限定为本地受信主页面和独立内容世界，窗口可见且未最小化时处理，关窗移除处理器。焦点请求与设备消息分开，没有新增设置写入或保存路径。测试仅对独立回放窗口的文本输入客户端插入数字。

## 判断性建议

### F1 · P3 · 后台刷新断言可能提前

tests/ApplicationSmoke.swift 第 182–184 行 `try await load("online", web)` 后固定等待 `Task.sleep(for: .milliseconds(150))`，随即检查 `!NSApp.isActive`。load 只发起刷新。慢机器可能在快照到达前通过负断言，随后进入点击阶段。建议先观察本次有效快照修订号推进或新值已显示，再确认焦点仍在对照程序。

### F2 · P3 · 可能的 Duplicated Code

tests/ApplicationSmoke.swift 的 `requested == ["--edits"] || requested == ["--focus"]` 与 scripts/test-window.sh 第 13 行的 `== "--edits" ||` 和 `== "--focus"` 都需要知道哪些模式不产出截图。后续新增测试模式时可能漏改一处，让脚本读取上一轮截图。可在脚本中只对明确产图的默认模式及 `--live` 执行比对。

规范方向共 2 项建议，最高 P3，无发布阻断。以上行号对应打包前首次复核时的工作树。
