# 事务核验进度

已阅读产品规格 §4.4、§5、交互契约、开发约定和 #15、#16、#17、#21。与主线确认复用既有单次 profile 查询，保持事务独占句柄和私有会话，不借用只读观察缓存。仅离线验证。

- RED。加入仅交互回放支持的 profileSequence，按每次 profile 查询提供一组应答。旧事务连续两轮在预检期间换配置后仍发出 51 31 04 00 02。用例拓展到实体切档、第二项和保存前变化后共 6 个分支失败。
- GREEN。每条变更及保存前通过同一私有会话、原句柄和锁复用已登记的 12 00，前后确认 USB 身份。提交首项前核对基线活动档，提交后与最近一次独立重读比较。检查失败停止发送，没有自动恢复。来源中伪造 receiver 的回归覆盖 6 种值。
- RED → GREEN。拒绝或畸形包后跟迟到有效回显的 8 个分支原先仍会执行命令。紧前检查限制为第一条答复有效，已全部拦截。计划内切档随后被实体键改走时，从已生效移回待处理。
- RC07。先复现 Logo、XY、档色由缺失恢复时误停，以及恢复后再改动或消失未正确区分。修复时补测同批后续传感器组先恢复又消失，曾错误保存。整批关联组严格核对，独立字段允许可靠补齐并滚动以最新读数核对，36 项应用回放均通过。
- 已向主线同步 16 行单项成功跟踪序列和旧版 14 行记录的区别。未更改验收脚本或任何实测证据。

## 最终复核

- 规格复核以产品规格 §4.4、T02–T06、T10 和 #15、#16、#17、#21 为依据。紧前读数与完整读回共同界定一次确认。紧前配置丢失或改变时，当前步单列 uncertain，之前已确认项保留 applied，未执行项保留 pending。只发生实体切档时，受影响的活动档回到 pending。失败路径不附混合配置的快照。
- 规范复核基于 baseline 79582da，另核对本地未跟踪的交互模块。两个入口共用 SETTINGS_GROUPS，按键模拟仍严格比对。Stage 观察只提供读取函数，同进程模拟写入前后均未改变观察服务的授权。禁止恢复未知原值，正式白名单和协议命令没有变化。
- 回报率单项回放共 16 条记录。完整读取采用 battery、profile、settings、dpi_xy、dpi_colors、led_logo。每次完整读取后加一次 profile。首次核验后执行 rate，第二次核验后执行 save。模拟仅打开一次 sim-A。普通快照保持六条。五项组合提交时，每项变更以及最后一次保存都紧随核验查询。
- 补充回归覆盖独立 Logo 的单个未知属性恢复、已知颜色保护，及后续步骤丢失配置的三类字段回执。

## 可复现的离线验收

在 device 目录使用项目已有离线 Rust 工具链。以下 19 项 Rust 测试和 75 项 CLI 用例通过，共 94 项。CLI 中应用 38、普通读取 20、接收器来源 1、按键 5、接收器 11。默认只读与受控验收特性均编译，格式及交互构建 Clippy 检查通过。

```sh
export CARGO_TARGET_DIR="$PWD/target/transaction-check"
cargo fmt --check
cargo check --offline --locked --no-default-features
cargo check --offline --locked --features validation
cargo clippy --offline --locked --features interactive --all-targets --no-deps -- -D warnings
cargo test --offline --locked --features interactive --tests
cargo build --offline --locked --features interactive
for suite in apply probe receivers_apply buttons receivers
do
    python3 "tests/$suite.py" "$CARGO_TARGET_DIR/debug/keris-probe"
done
```

七轮旧记录只能证明旧版的实机结果。本轮增强逻辑仅以回放验证，未验证其在真机上的时延、兼容性和重连持久化。
