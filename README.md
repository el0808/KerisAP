<img src="macos/Resources/KerisAP.svg" width="96" alt="KERIS AP 红白刀锋图标">

# KERIS AP

给 **ROG Keris Wireless AimPoint（月刃 AP，P709）** 用的免费 macOS 菜单栏工具。插上 USB 数据线就能查看电量、调整四档 DPI 和回报率，也能在 3D 模型上预览侧键位置、Logo 灯效和电池状态。

**v0.3.3 · 构建 13**　Apple Silicon · macOS 13.0 起 · 非 ASUS 官方产品

**[下载 Mac 安装盘（DMG）](https://github.com/el0808/KerisAP/releases/download/v0.3.3/KerisAP-v0.3.3-macOS-arm64.dmg)**　[备用 ZIP](https://github.com/el0808/KerisAP/releases/download/v0.3.3/KerisAP-v0.3.3-macOS-arm64.zip)　[校验值](https://github.com/el0808/KerisAP/releases/download/v0.3.3/SHA256SUMS)　[发布记录](https://github.com/el0808/KerisAP/releases/tag/v0.3.3)

当前使用本地临时签名，未经 Apple 公证。首次打开可能被 macOS 拦截，请先阅读[安装说明](docs/getting-started.md)。

[更新记录](CHANGELOG.md) · [开发与构建](docs/development.md) · [素材与分发说明](docs/distribution.md)

![KERIS AP 离线体验的性能页，当前选中第二档 800 DPI，回报率为 1000 Hz](docs/images/performance.png)

图中为离线体验。真实设备窗口只显示这只鼠标当前可用的设置。

## 快速开始

退出旧版，打开 DMG，把左侧的 `KerisAP.app` 拖进右侧的「应用程序」，然后从「应用程序」启动。点菜单栏的**鼠标图标**，选择「打开设置…」。应用常驻菜单栏，Dock 没有图标。

以后可在菜单栏选 **检查更新…**，或者在偏好设置里点击 **检查更新**。只在主动检查时访问 GitHub 正式发布渠道，发现新版后手动打开下载页。此功能不更新鼠标固件。

- **只想先试界面**　选「打开离线体验…」，确认左侧写着「离线体验」。改键、配置切换、防抖和灯光都作用于临时副本，关掉体验窗口就会重置。
- **连接真实鼠标**　用 USB 数据线连接月刃 AP。点击档位卡选择目标档位，点击卡片右上角的铅笔只编辑数值。回车确认草稿，Esc 取消输入。
- **保存设置**　普通窗口的「应用」会写入真实设备。「还原」只撤销未提交的草稿。若提示保存未确认，请按 ⌘R 核对读数，避免连续提交。

## 从模型打开设置

拖动鼠标模型可以转动视角，双击模型区域回到默认角度。点设置栏左侧的箭头，模型会居中，大小保持不变。转到不同角度，点部件旁的文字就能打开对应的快捷设置。再点右侧箭头可回到完整面板。

![收起设置栏后的离线体验，滚轮、侧键和 USB 接口旁分别显示性能、按键和固件入口](docs/images/overview.png)

## 当前能力

| 页面 | 有线设备 | 限制 |
| --- | --- | --- |
| 性能 | 调整四档 DPI、当前档位、回报率、直线修正和角度。设置窗口可见时跟随底部 DPI 键 | 不写入按键防抖，不执行传感器校准 |
| 按键 | 五键定位，前后侧键自动转到侧视图。可主动读取当前配置的候选绑定 | 实体键与槽位对应待逐键验证，真实改键和 Mac 动作暂未开放 |
| 灯光 | 预览 Logo。关灯后选常亮，默认红色、100% 亮度 | 仅模型预览，无法保证写入后恢复原关闭状态 |
| 电源 | 查看电量和充电状态，调整自动休眠和低电量提醒 | 电量条与电池在 20% 及以下转红，提醒阈值另设 |
| 固件 | 区分鼠标和接收器版本，提供 ASUS 支持入口 | 版本缺失时显示未读取，应用不刷写固件 |

专属 2.4 GHz 接收器和 Omni 目前只提供主动确认后的单次只读检测，仍待对应硬件验收。蓝牙不在本版配置范围内。详见[试用须知与故障排查](docs/getting-started.md)。

## 从源码构建

用 [v0.3.3 标签](https://github.com/el0808/KerisAP/tree/v0.3.3) 获取构建 13 的源码。上一版 [v0.3.2](https://github.com/el0808/KerisAP/releases/tag/v0.3.2) 仍可下载。

在装有 Xcode、Node.js、Rust 和 Python 3 的 Mac 上，从仓库根目录执行以下命令。首次构建需要获取锁文件中的依赖。第二条命令只启动离线体验。

```sh
./scripts/build.sh --interactive
.build/KerisAP.app/Contents/MacOS/KerisAP --practice --show
```

交互版最近一次成功构建位于 `.build/KerisAP.app`。如需只读版，执行 `./scripts/build.sh --readonly`。应用运行时不依赖 Node、Rust 或本地服务器。

## 工程与验证

- [开发环境与离线验证](docs/development.md) · [架构](docs/architecture.md) · [开发约定](CODING_STANDARDS.md)
- [前端与 3D 渲染](frontend/README.md) · [原生宿主](macos/Sources) · [Swift 与 Rust 桥接](bridge) · [设备协议](device/README.md) · [消息契约](contracts/README.md)
- [产品规格](approved-plan/spec.md) · [36 张工单与依赖](approved-plan/README.md) · [当前任务](tracking/main/task.md) · [进度](tracking/main/progress.md) · [已知问题](tracking/main/issue.md)
- [分版本实测](tracking/main/live-030.md) · [Logo 修复](docs/lighting-031.md) · [电源转场修复](docs/power-032.md) · [0.3.0 性能记录](docs/performance-030.md)

本项目提供免费下载。中文界面采用霞鹜 975 圆体子集，随包保留 [SIL OFL 1.1 声明](frontend/public/NOTICE.txt)。第三方代码、ROG 字体与标志、模型等素材的来源和适用范围见[分发说明](docs/distribution.md)。
