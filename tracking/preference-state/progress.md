# 验证进度

- 核对规格第 36、85、117 行与工单 12。沿用原生消息、前端可见控件和明确注入的系统接口测试。基线为 readonly-0.1.0。
- 仅使用临时离线测试目录。禁用真实系统设置、通知和设备操作。
- 原生首次失败后，临时观察到登录模拟服务只查询一次，注册状态保持 requiresApproval，但通知切换成功的响应只有 login=true、notifications=true，无法区分登录批准与否。宿主单独保留待批观察值，响应仅在待批准时附 loginPending=true，现有 reason 仍表示本次操作的结果。该标记不会写入用户偏好。
- 界面首次失败后，在同一待批状态分别输入通知成功与拒绝。登录开关标记「待批准」，提示同时保留登录项和通知的处理指引。兼容仅带 requiresApproval 的旧响应。
- `NativeContract.preferences()` 使用隔离的 Swift 6 命令行入口连续运行两次，10 组全部通过。覆盖再次打开后两种提示并存、独立撤销、系统批准后不再提示。主线可用 `macos/test-offline.sh` 运行同一组合同。
- 临时 Node 离线替身从公开 `localPreferences()` 入口经 load 和 toggle 验证可见文字、开关选中和可撤销状态。两次通过。已通过 `cd frontend && node_modules/.bin/tsc --noEmit && node --check tests/preferences.test.mjs`。正式浏览器用例已加入 `tests/preferences.test.mjs`，等待主线统一运行。未访问真实登录项、通知服务、用户窗口和鼠标。

## Standards

按 CODING_STANDARDS.md 第 1、2、5、6 条自查。本次只在原生偏好响应中新增可选观察值，复用现有消息和开关布局。未更改权限请求、保存键、系统 API 或设备交互。无新增违规。

## Spec

对照工单 12 及规格第 36 行，终审 RS04 复现后已修复。回放与界面替身均支持两项状态共存和单独关闭登录项。实际 macOS 授权界面未操作。

本次自查新增规范问题 0 项，终审规格问题 RS04 共 1 项已修复。
