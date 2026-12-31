# 0.2.2 独立审查进度

- 已读开发约定和技能，确认原基准 `readonly-0.1.0` 为 `23a49db`，到当前 HEAD 无新增提交。工作区存在 58 个已跟踪文件的差异和额外未跟踪文件。以正式 ZIP 和源码对照为主，不把工单状态当作证据。

- 冻结材料相互一致。对比工作区及 `KerisAP-source.zip` 内的源码和 `approved-plan`，逐文件一致。对比 `KerisAP-arm64.zip` 和发布目录也相符。0.2.1 与 0.2.2 主程序不同，助手、HTML、JS、CSS 与两份许可一致。
- 逐项查阅工单的 109 条验收复选项。用 CSV 取直接依赖，并检查报告中每个编号只出现一次。36 张工单分类为 14 项覆盖、5 项偏差、8 项受限、9 项待验。所有 32 项故事及 13 个场景各有专门条目。
- 复核主线的原生及界面回放摘录，结合宿主、协议和前端路径核对四种交互风险与架构问题。直接证据和静态判断分列，未运行 GUI 或真实传输。
- 复读历史七份匿名有线记录，校验全部通过。验证 0.2.1 测量绑定到 0.2.2 时被拒绝，具体结果为 `Invalid study: packaged file differs from measurements: MacOS/KerisAP`。
- 本次独立回放 13 组，固定执行 `../KerisAP-0.2.2/KerisAP.app/Contents/MacOS/keris-probe --replay /dev/stdin`，由标准输入传入 `device/tests/fixtures/online.json` 的匿名变体。未使用纯实机参数，也未提交设置。

| 样本 | 观察 |
|---|---|
| online 不变 | online wired，活动档 2，预警 10，模拟能力含 light |
| 删除 replies.dpi_colors | online，dpiColors 原因为 timeout，可写移除 dpi，其他字段保留 |
| 删除 replies.battery | error timeout，即便给出其余五组回复也未继续 |
| 删除 replies.settings | online，rate、angle、snap、debounce 原因均为 timeout |
| 删除 replies.profile | online，活动档未知，可写为空 |
| 第 1 档 XY 异值 | issues.dpi.1 返回 xy-mismatch，不伪造标量 |
| 电量回复偏移 6 置 7 | low 未知，idle 和 low 均不可写 |
| 电量回复偏移 6 置 40 | low 为 40，两项电源能力保留 |
| 使用 buttons.json | 能提供五个仅回放绑定 |
| 只列 1A68 | offline，dongle，receiver-only |
| 只列 1ACE | offline，omni，receiver-only |
| 有线与 1A68 并存 | online wired |
| 有线与 1ACE 并存 | online wired |

### 复查命令

在项目根目录执行。第二条用来验证拒绝混用版本，预期返回非零。

```sh
python3 -B tests/verify_evidence.py
python3 -B scripts/report_study.py tracking/main/bench-021/release --app ../KerisAP-0.2.2/KerisAP.app
../KerisAP-0.2.2/KerisAP.app/Contents/MacOS/keris-probe --replay device/tests/fixtures/online.json
```

只写本目录中的四份文档。未修改程序、发布包、真机状态和系统权限。
