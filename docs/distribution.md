# 内部候选包与分发条件

工单 30 的内部构建部分。版本 0.1.0（1），应用标识 `local.kerisap.manager`。arm64 主程序和读取助手都声明最低 macOS 13.0，仅在 macOS 27.4 上实测。未验证 Intel 或其他系统版本。应用解压后约 5.9 MiB。应用及辅助程序为本地临时签名，未使用 Developer ID，未公证，不上传外部渠道。

## 来源和现有处理

| 组成 | 处理 |
|---|---|
| Squire 0.13.0，1ad498f | 复用设备表、Rust 协议和共享 HID 实现，保留原 MIT 许可与 Daniel Draes 署名，见 device/vendor/squire/LICENSE |
| G-Helper，ddece35 | 只参考型号与协议事实，本工程没有移入其源文件；不据此推定有线写入已经验证 |
| UniFFI 0.33.0 | 静态链接，MPL 2.0。绑定来自目录 bridge 的本地构建。包内列出未修改依赖的版本及对应源码地址 |
| Rust、HIDAPI、Vue 和 Pinia | 使用 bridge/Cargo.lock 与 frontend/package-lock.json 固定应用依赖；scripts/notices.py 从安装目录汇集许可至 Resources/Web/THIRD-PARTY.txt。独立开发诊断另附 device/THIRD_PARTY_NOTICES.txt |
| 中文字体 | 使用确认稿中的霞鹜 975 圆体 700W 子集。随包附 Web/NOTICE.txt 中的版权与 SIL OFL 1.1 |
| ROG Fonts、ROG 标志 | 沿用用户选定的私用预览素材。未核实公开嵌入、商标或再分发权限 |
| 主模型、缩略图及参考画面 | 从已确认的侧键版本迁入。来自既有模型与用户拆机照片的精修结果。原始模型的公开分发条件待核对，预览参考图不打入应用 |

## 已验和未验

压缩包使用 ditto 保留应用结构。解压到临时中文空格路径，再复制验证签名和可执行权限。包内读取器通过完整传输回放。没有改动系统 Applications、登录项或通知设置，不要求更改系统安全策略。

在正式发布前，还须确认公开分发所需的素材授权，核实依赖及许可证清单完整性，确认支持系统和渠道，完成签名公证、全新安装、升级保留偏好、退出及卸载验证。当前无旧版本偏好可迁移，不能据临时目录复制宣称升级验收通过。
