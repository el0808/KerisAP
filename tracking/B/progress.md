# B · macOS 进度

- 已接手 02、05、07。先运行空状态、开关窗与受限消息处理的行为测试，再联调只读设备。
- 测试边界沿用已确认的产品规格第 5 节。用户观察到的菜单、窗口、快照与请求结果验证行为，模拟传输验证异常恢复。模拟回放不能代替真机证据。
- 02 红灯　运行 ./test.sh，首次测试构建显示 cannot find 'AppDelegate' in scope。补齐菜单栏生命周期后，再运行得到 PASS launch, open once, close and reopen, terminate。应用默认按需开窗，测试涉及真实 AppKit 窗口。
- 工具链为 arm64 macOS，Xcode 27.1 和 Apple Swift 6.4。审查起点 79582da，测试向量来自已确认的只读契约。
- 02 桥测试先失败于宿主无页面参数。加入仅限本地主页面的受限读取后，WK 真实测试发现样本缺少字符集声明。
- 02 绿灯　./test.sh 使用真实 WKWebView，四类非法请求均拒绝，空页面开关重复验证，演示没有桥；Tests/BundleTests.sh 从缺少脚本到通过独立 .app 生成、资源比较和签名验证。
- 05 红灯　真实 AppKit 测试首先报告 Missing refresh。加入刷新入口、串行去重和独立探测子进程后，七轮回放读取共 7 次，已通过在线充电、0%、未知、休眠、离线、多个设备和错误状态验证。
- 07 红灯　WK 测试首先报告 window must receive a timestamped complete snapshot。接入真实 Promise 桥、修订计数、Unix 毫秒戳和 CustomEvent 后，已覆盖来自窗口的刷新和来自菜单栏的推送，关窗后仍可继续刷新菜单。
- 05、07　插拔事件测试首先缺少 handle。补 IOKit USB 精确过滤与唤醒处理，回放核对一次电量读取被拔线取消，再接入及唤醒各读取一次完整设置。未测试 USB 真插拔。
- 02 界面对齐　默认红绿灯中心实际落在 (39,16)，对照 1120 × 728 设计预期为 (52.5,24.6)。重排 AppKit 标准控件并屏蔽模拟圆点，WK 自动化已通过。
- 10　先缺少 SupportLink。补充页面来源、链接来源与 URL 精确匹配后，测试覆盖单击、非单击、非受信任页面、不同域名、查询参数、明文链接与本地文件，未实际启动外部浏览器。
- 05 最终核对　新接口允许回放电量快查。先复现 menu replay must use --battery，再将快查与完整回放分开，确认七次菜单查询全部带快查参数。
- 02 独立入口　./Tests/StartupTests.sh 用真实签名临时包和只记录参数的测试替身启动，含空格和中文的路径可用，内置助手确认收到 --replay 样本路径 --battery。仅启动菜单栏模式。
- 02 拖动复查　测试发现 WKWebView 拦截标题区，透明拖动区限定在装饰图案与空白处，验证该区允许拖动、原生黄灯与页面导航可命中。

## 复查记录

以 Git 79582da 和新增 macos 目录为范围。
- 开发标准　Swift 6 严格类型检查发现 WebKit 两个委托和并发回调缺少主线程标注。已补齐并重新通过类型检查。无硬件写入、通用发包、用户偏好变更及下载逻辑。系统事件只订阅特定 VID/PID 的 USB 服务与睡眠唤醒。
- 产品规格　按 02、05、07、10 合并复查。已修复快查回放参数遗漏、标题区不可拖动和重复红绿灯。主 Agent 已确认真实前端与设备回放可完成离线、在线、选择侧键、歧义、恢复和关窗重开。
- 验证命令在 macos 目录运行，./test.sh 共七组通过，./Tests/BundleTests.sh 与 ./Tests/StartupTests.sh 均通过。另用 xcrun swiftc -swift-version 6 -parse-as-library -warnings-as-errors -typecheck Sources/*.swift 检查生产代码。
