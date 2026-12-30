# KERIS AP · 有线只读版

本机内部构建 0.1.0（1），用于 Apple Silicon Mac 与 ROG Keris Wireless AimPoint（P709）。双击 KerisAP.app 后，从菜单栏的 KERIS 打开设置。连接 USB 数据线后可以查看电量、当前配置、四档 DPI、传感器、灯光与电源读数。点页脚刷新图标或选菜单栏的「刷新设备」可复读。关窗保留菜单，菜单中「退出 KERIS AP」结束运行。

**只读边界**　还原和应用保持禁用。按键页可以点选实体位置，不显示未经验证的绑定。固件页仅提供 ASUS 支持入口。没有配置写入、保存、校准、刷写或登录项注册。专属接收器、Omni 与蓝牙尚未开放。

- [本轮证据和限制](docs/acceptance.md)
- [总体进度](tracking/main/progress.md) · [36 项任务](tracking/main/task.md) · [问题](tracking/main/issue.md) · [独立审查](tracking/main/review.md)
- [契约](contracts/README.md) · [前端](frontend/README.md) · [设备](device/README.md)
- [第三方资产与分发条件](docs/distribution.md)

## 构建和回放

构建机为 macOS 27.4 arm64、Xcode 27.1、Swift 6.4、Node 24.15、Rust 1.101。安装依赖和首次构建需要访问 npm 与 Cargo 源，应用运行不需要服务器、Node 或 Rust。

```sh
./scripts/build.sh
./scripts/test-monitor.sh
./macos/test.sh
./macos/Tests/StartupTests.sh
./scripts/test-window.sh
```

构建脚本先运行前端类型检查，再生成 Swift 的 UniFFI 绑定和静态库，打包签名，验证中文路径，最后用包内的读取器运行 HID 回放。通过后更新 `.build/KerisAP.app`。测试命令默认只用样本，窗口测试需要图形会话。原稿比对所用的单独 headless shell 见前端说明。

```sh
.build/KerisAP.app/Contents/MacOS/KerisAP --demo
.build/KerisAP.app/Contents/MacOS/KerisAP --replay device/tests/fixtures/online.json --show
```

第一条打开带「演示」标记的交互预览。第二条走完整只读路径并标记「回放」。分别运行，退出一个再启动另一个。常规双击不注入任何样本。

## 需要真机的独立验收

只在有唯一有线 AP 且准备验收时运行。下列入口只查询设置，不代替用户操作鼠标。

- `python3 scripts/check-wired.py --live` 校验六个读取请求和去标识结果。
- `KERIS_TRACE=1 ./scripts/test-window.sh --live 2>.build/real-window.log` 运行原生界面与图像比对。保持测试窗口可见，再用 `python3 scripts/trace_report.py .build/real-window.log` 核对传输。
- `./scripts/test-window.sh --replug` 等待人工拔线和重新连接。`--stage` 在两次手动切档后分别按回车核对。后者仅观察变更和恢复，不自动更改档位。
