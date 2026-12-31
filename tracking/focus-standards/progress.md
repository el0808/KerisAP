# 焦点修复 · 复核进度

- 已核实 `readonly-0.1.0` 指向 `23a49db`。`git log readonly-0.1.0..HEAD --oneline` 无新增提交，`git diff --merge-base readonly-0.1.0` 与 `git ls-files --others --exclude-standard` 均有内容。用 `../KerisAP-0.2.1/KerisAP-source.zip` 中对应三份原文件分离出本轮变化。
- 静态追踪原生输入框、窗口、消息来源和测试进程。核对了主线 `./scripts/test-window.sh --focus` 的失败证据 `400 selected but app active=false, key window=false`。修复后连续两次成功由主线报告，未把模拟输入当作用户实机键盘验收。
- 本次未运行应用、浏览器、设备助手、系统输入事件或任何硬件操作。两项 P3 建议已转交主线。
