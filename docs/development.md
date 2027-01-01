# 从 Git 仓库构建和验证

[返回首页](../README.md) · [架构](architecture.md) · [开发约定](../CODING_STANDARDS.md) · [原始规格](../approved-plan/spec.md)

## 构建环境

此次在 Apple Silicon Mac 上验证。运行已打包的应用无需安装这些工具。

| 工具 | 本次使用 | 用途 |
| --- | --- | --- |
| macOS 与 Xcode | 27.4、Xcode 27.1、Swift 6.4 | AppKit、WebKit、IOKit、Swift 编译和本地签名 |
| Rust 与 Cargo | Rust 1.101.0 | 设备库、UniFFI 静态库与绑定生成。设备库声明最低 Rust 1.100 |
| Node.js 与 npm | 24.15.0、11.12.1 | TypeScript 检查、Vite 打包、界面回放 |
| Python | 3.9.6 | 许可汇总、回放、包检查与证据核对 |

应用版本以 [Info.plist](../macos/Info.plist) 的 `CFBundleShortVersionString` 和 `CFBundleVersion` 为准。前端、桥接和设备包有独立的内部版本号。首次安装依赖需要能访问 npm 和 Cargo 的软件源，缓存完备后可离线构建。

## 获取源码

要复现本次发布的构建 13，使用 v0.3.3 标签。以下命令检出固定版本，若准备开发下一版可直接克隆默认分支。

```sh
git clone --branch v0.3.3 https://github.com/el0808/KerisAP.git
cd KerisAP
```

构建 7 发布前的提交保存在 `v0.3.2-build.7`。如本机保留了旧的 v0.3.2 标签，可先在新目录克隆确认版本，避免覆盖已有分支或修改。

### 离线还原

若已持有旧版构建 8 的本地备份文件，可用 `git clone -b main ./KerisAP-v0.3.2-build.8.bundle KerisAP-restored` 恢复副本，进入目录后用 `git fsck --full` 和 `git describe --tags --exact-match HEAD` 核对。这个文件仅用于本地备份。GitHub Release 提供应用安装盘、备用 ZIP 及校验文件。

## 构建应用

在原工程、已恢复的副本或源码包解压后的 `KerisAP` 目录执行以下命令。

```sh
./scripts/build.sh --interactive
```

构建脚本会在缺少 `frontend/node_modules` 时按锁文件安装前端依赖。已有依赖而锁文件发生变化时，先运行 `npm --prefix frontend ci --ignore-scripts --no-audit --no-fund`。Rust 构建使用 `--locked`。构建过程只跑匿名样本，结束后将 `.build/KerisAP.app` 指向最近一次成功构建的应用。

| 命令 | 作用 |
| --- | --- |
| `./scripts/build.sh --interactive` | 交互版，普通窗口可提交当前授权的有线设置。无参数时也是这一版 |
| `./scripts/build.sh --readonly` | 只读版，宿主不提供设备设置提交入口 |
| `npm --prefix frontend run build` | 仅打包 Web 页面。没有原生桥时不会访问设备 |

## 不接鼠标启动

在工程根目录选择下列一条命令，退出后再启动另一种模式。

```sh
.build/KerisAP.app/Contents/MacOS/KerisAP --practice --show
.build/KerisAP.app/Contents/MacOS/KerisAP --demo
.build/KerisAP.app/Contents/MacOS/KerisAP --replay device/tests/fixtures/online.json --show
```

第一种使用交互版自带的独立体验副本。第二种查看原型。第三种使用固定设备样本。三者都与真实设备和系统偏好隔离。普通双击启动时会管理真实设备，普通窗口旁边也能单独打开体验窗口。

## 离线测试

**设备层与界面层**　以下测试使用匿名输入。界面测试依赖独立的 `chrome-headless-shell` 可执行文件，路径通过 `KERIS_HEADLESS_SHELL` 传入。项目只包含 Playwright Core，首次执行前需单独准备这个程序。脚本不会调用日常浏览器。详见[前端说明](../frontend/README.md)。

```sh
./device/test.sh
./device/test-interactive.sh
./scripts/build.sh --interactive
export KERIS_HEADLESS_SHELL="/path/to/chrome-headless-shell"
npm --prefix frontend test
```

**宿主与桥接层**　下面两个宿主测试命令内部会进入 `macos/` 目录，所以参数以 `../.build/` 开头。第二次故意给只读宿主配交互助手，验证宿主仍拒绝写入。只读助手的独立验证包含在 `--readonly` 构建中。

```sh
./macos/test-offline.sh ../.build/KerisAP.app/Contents/MacOS/keris-probe
./macos/test-offline.sh --readonly ../.build/KerisAP.app/Contents/MacOS/keris-probe
./scripts/test-monitor.sh
./scripts/test-stage.sh
./macos/test.sh
./macos/Tests/BundleTests.sh
```

**原生窗口**　需要已登录的 macOS 图形会话。下列命令使用替身设备，部分会显示临时窗口、切换焦点或占用菜单栏。

```sh
./macos/Tests/StartupTests.sh
./scripts/test-window.sh
./scripts/test-window.sh --practice
./scripts/test-window.sh --inspect-fixtures
./scripts/test-window.sh --edits
./scripts/test-window.sh --focus
```

**验证历史记录**　校验既有的匿名有线测试证据、性能计算和 0.3.0 离线采样。这些命令不会自动在新版本上重测性能。

```sh
python3 tests/verify_evidence.py
python3 tests/study_metrics.py
python3 tests/study_report.py
python3 scripts/report_study.py tracking/main/bench-030/release
```

## 实机测试需单独安排

先退出同时管理同一只鼠标的程序，留一只有线 AP，确认目标和原值。下面入口会访问硬件，不能并入普通回放套件。

| 入口 | 说明 |
| --- | --- |
| `python3 scripts/check-wired.py --live` | 一次性检查六个常规只读请求，输出去标识结果 |
| `KERIS_TRACE=1 ./scripts/test-window.sh --live 2>.build/real-window.log` | 原生实机读数，随后用 `python3 scripts/trace_report.py .build/real-window.log` 汇总 |
| `./scripts/test-window.sh --replug` 或 `--stage` | 分别等待人工拔插或按实体键切档再切回 |
| `scripts/wired_roundtrip.py` | **会实际修改并保存鼠标设置**。只用于逐项验收，需要记录原值、复读、恢复和再次核对 |

## 修改与审查

改动前查阅[36 项依赖](../approved-plan/README.md)与[当前工单状态](../tracking/main/task.md)。先跑能复现缺陷的失败用例，再改实现、跑回归。按[开发约定](../CODING_STANDARDS.md)记录问题、证据和未测范围。协议字段变化时同步修改[共享契约](../contracts/README.md)与跨层样本。

- 界面改动沿用 [7 张原型基线](../frontend/baseline)。转场还应检查首帧、中间帧和快速返回，参考[电池离场测试](power-032.md)。
- 字体已经内嵌。新中文文案可用 `python3 scripts/ui_font.py` 检查覆盖，检查与重新生成子集才需要带 WOFF2 支持的 fontTools。
- 不把本机路径、系统设置、身份标识、原始设备日志、签名凭据或构建目录提交到 Git。应用包与校验文件单独保存。

## 打包可下载的应用

先完成交互构建和验证，再在 Apple Silicon Mac 上运行下列命令。安装盘背景使用与界面回放相同的独立渲染器，需要按上文设置 `KERIS_HEADLESS_SHELL`。打包依赖安装在构建目录，不进入应用。

```sh
python3 -m venv .build/release-tools
.build/release-tools/bin/python -m pip install dmgbuild==1.6.7 ds-store==1.3.4 mac-alias==2.2.4
.build/release-tools/bin/python scripts/package_release.py .build/downloads
```

打包脚本使用 macOS 的磁盘映像和签名工具。输出目录必须是新目录。发布时只上传 DMG、ZIP 与 SHA256SUMS。脚本创建并验证本地文件，不创建标签、不推送、不联系实际鼠标。首次打包验证使用了 Python 3.13。若检查未通过，请保留步骤与错误，重新生成时指定新目录。

[图标源文件](../macos/Resources/KerisAP.svg)和编译后的 ICNS 均在仓库内。仅在修改图标时运行 `node scripts/render-icon.mjs`，再构建一次。普通应用构建不需要安装打包工具或浏览器。

发布前确认 Git 标签、应用版本和下载文件使用同一份源码。查新服务以 `v主版本.次版本.补丁` 比较正式版，请为以后新增的版本递增三段版本号，不要只改构建号。
