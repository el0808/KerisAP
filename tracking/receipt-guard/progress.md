# 进度

沿用用户批准的应用与 HID 回放边界。用匿名 CLI `keris-probe --replay` 及 `--apply --replay` 验证快照、回执和接收的报文序列，可发现配置归属、权限和重复写入问题，不能证明实体设备可靠性。使用 `device/target/receipt-guard` 独立编译，不连接实机。

从 device 运行 `CARGO_NET_OFFLINE=true ./test-interactive.sh Apply.test_rejected_write_cannot_attribute_an_unverified_readback`，原实现稳定失败 `['rate'] != []`。仅保留 ff aa 拒绝，仍在第 14 份报文提前返回并附旧配置快照。只换成成功回显时，第 15 份报文识别配置变化，回执正确列出 uncertain。依次核对提交路径提前返回、回放序列、回执组装。命令计数与 transaction.rs 控制流指向第一项。

其余回归按相同方式逐项运行，定位后修复。

| Apply 用例 | 初次失败 | 修正结果 |
|---|---|---|
| test_rejected_write_cannot_attribute_an_unverified_readback | 错误报告 rate 生效 | changedProfile，仅一次修改，rate 归 uncertain |
| test_unconfirmed_save_cannot_replace_confirmed_steps_with_a_mixed_snapshot | 第 22 份报文就直接采信重读的旧值 | 第 23 份仅核对，不重发，归属不明时不附快照 |
| test_missing_active_stage_preserves_readings_but_disables_every_write | 仍声明六类可写能力 | 0 和越界 5 均解析为未知，保留读数，禁用提交 |
| test_failed_write_or_save_respects_last_same_profile_stage_without_replaying | 已切回第 2 档仍报第 3 档生效，后续步骤失败也会误撤保留项 | 四种组合均尊重末次已核实档位，无重复修改 |

在 device 目录设置 `CARGO_NET_OFFLINE=true`，`CARGO_TARGET_DIR=$PWD/target/receipt-guard`。执行 `./test-interactive.sh` 后对同目录的 `$CARGO_TARGET_DIR/interactive/debug/keris-probe` 依次运行 tests 下的 probe.py、buttons.py、receivers.py、receivers_apply.py。交互命令共 42 + 20 + 5 + 11 + 1 项通过。只读 `./test.sh` 20 项通过。运行 `cargo fmt --check`、`cargo clippy --locked --features interactive --all-targets --no-deps -- -D warnings` 无异常，`cargo test --locked --features interactive` 19 项与 `cargo test --locked` 2 项通过。

另用 tests/apply.py 的 Apply 重放九种组合。提交 500 Hz、第 1 档 450 DPI、选择第 3 档。分别模拟 rate 拒绝后迟到回显、rate 的 settings 偏移 16 改成 1、mixed 第二项不符。调用 change_at_guard 在读完第 3 或第 5 个 profile 后分别注入切换配置、回复耗尽、活动档为 0。九次均只执行到发生问题的那项，未执行项全部保留，没有跨配置快照。

## Standards

以 readonly-0.1.0 为基点，结合未跟踪文件核对 CODING_STANDARDS.md 和 interactive 契约。终审指出的可写声明与实际前置条件冲突已通过 RG2 消除。复核时将三处待处理字段拼接统一到 outcome::status，沿用已有只读配置命令。未改允许写入名单、消息形状或授权边界。

## Spec

对照工单 16、21 和产品规格 4.4，确认 RG1 与 RG3 的异常回执符合逐项保留和不重试的约定。正常一次提交仍是 16 份报文。实体切换与实机持久化仍受硬件制约，回放不代替实际重连。

规范方向 1 项已处理，主要风险为未知档位误显示可提交。产品方向 2 项已处理，主要风险为失败回执错误确认设备状态。
