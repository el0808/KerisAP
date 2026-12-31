# C 按键与板载配置进度

- 已核对规格、工单、现有回放、Squire 1ad498f 和 G-Helper ddece35 设备事实。无直接可复用的 Squire AP 按键解析器，候选数据来源详见 issue。主线已确认仅显式回放附带该新字段，无实机新命令。
- 按工单逐项从公开结果写失败用例。22 测试 `--replay` 快照及边界帧记录，覆盖格式和 UI 槽位，不证明实物对应。23、26 使用纯离线 Rust 模拟接口，覆盖重读、原值保护和状态转换，不证明 AP 接受候选命令。

## 22　显式回放读取

- RED　`tests/buttons.py` 首次交换两侧键时，输出中找不到 buttons。增加专用回放查询，独立读取五个候选槽并按物理位置排序后通过。
- RED　禁用、静音与循环 DPI 被当成未知。完善有依据的三个动作码后通过，0xAB34 仍按原码保留且 action 为空。
- RED　移除 profile 应答时仍给出五键。要求先确定板载配置后通过。无应答、错头、错层、截短、超长、错误 ID 时不补默认值。
- GREEN　`cargo build --locked --offline` 及 `--features interactive` 两种构建各通过 5 项按键回放。原始只读 probe.py 19 项、交互 apply.py 27 项通过。以同一交互回放助手跑 macos/test-offline.sh 和加 --readonly 的版本，均通过。测试只调 --replay，未访问实物。

## 23　单键读回及恢复

- RED　公开测试 `button_mapping.rs` 起初缺少 ReplaySession。随后逐条用例发现无法还原的动作、移动过的唯一主点击、空白基线和旧修订需单独阻止。前侧键原有后退动作，静音后恢复成后退，验证使用固定来源 01E5。
- RED　最短反例为 `ff aa` 后跟 `51 21`，引发了第二条保存请求。分别替换为单独拒绝、拒绝加迟到回显、非零报告 ID、空回复。只有中间两种多出保存。候选有线会话对拒绝和异常报告立即停止，随后仍读取可确认的实际状态。其余样本覆盖换配置、断开、缺失回包、读回不符、其他按键变化、保存无回显与未恢复的主点击。
- GREEN　10 项事务测试和普通 apply 对未授权参数的阻断均通过。覆盖全部八个动作、五个物理位置、其余四键和未知码保留。匿名命令只可通过固定的 Rust 离线会话方法触发，应用和助手均没有此操作入口。

## 26　板载配置与草稿隔离

- RED　初始没有切换接口。模拟只允许目标、不允许回到原配置时错误尝试切换。缺少新配置的按键时，回放传输还会继续返回上一配置的数据。改为显式声明双向允许集合，新配置各组应答独立提供。
- RED　外部切配置、旧回复、配置更改中目标被替换及外部观测损坏分别测试。损坏的观测曾保留旧的在线状态，现会使旧修订失效，仍能接受后续有效样本。
- GREEN　6 项配置测试通过。第 1 配置第 2 档切到第 5 配置第 3 档，分别重读按键、回报率、各档值、颜色、灯光及电源，再恢复原配置。只观察到 `50 02 04` 和 `50 02 00` 两次模拟切换，无保存请求。
- 样本修正记录　测试的初始电源包只有 10 字节。Squire 使用至少 20 字节解析鼠标设置，短包只能报告电量，预警字段为空。模拟包改为 20 字节，未放松真实解析限制。

## 复验

以下命令在 device 目录执行，使用开发环境已有的 Rust 工具链和离线缓存。Swift 测试仅运行无窗口的传输回放。

```sh
cargo build --locked --offline
python3 tests/buttons.py target/debug/keris-probe
python3 tests/probe.py target/debug/keris-probe
python3 tests/receivers.py target/debug/keris-probe
cargo test --locked --offline --features interactive
cargo build --locked --offline --features interactive --release
python3 tests/buttons.py target/release/keris-probe
python3 tests/apply.py target/release/keris-probe
python3 tests/receivers_apply.py target/release/keris-probe
../macos/test-offline.sh "$PWD/target/release/keris-probe"
../macos/test-offline.sh --readonly "$PWD/target/release/keris-probe"
```

- 本次使用独立的 CARGO_TARGET_DIR。只读 5 项按钮、20 项常规、11 项接收器回放通过。交互模式 Rust 2 项传感器、10 项按钮、6 项配置通过。Release 交互 5 项按键、27 项常规、1 组接收器写入拒绝通过。普通样本仍为 6 次读取，附带按键样本为 7 次。5 种额外候选 CLI 选项均被拒绝。
- Swift 离线测试重跑时遇到 #24 并行开发中的未实现方法，待该批合入后交互模式 37 项、只读模式 22 项通过。另用临时无窗口测试从真实 Swift Probe 读取 Release 助手的 `tests/fixtures/buttons.json`，交给 TypeScript 的 `readButtons`，五项依次为主键点击、辅助点击、中键点击、后退、前进，写入列表不含按键。
- 格式化与空白检查通过。当前离线工具链没有 Clippy，本次未执行 Clippy 静态检查。未启动、修改或连接实物和用户界面。

## Standards

以 `readonly-0.1.0` 为起点自审本模块的工作树与新增文件。候选发送限具体 Replay 类型，通用发包函数私有，不接入生产桥。将重复测试辅助函数集中到 tests/board，按键码统一为 Action 枚举。模拟会话移至 profiles/session，和基础读写帧分离。主线负责独立并行审查。

## Spec

22 候选读取仅附加于显式有线回放。23 和 26 已覆盖离线读取、动作检查、恢复、拒绝和陈旧状态。实物支持性、按键方向、切换时机、持久化与校准均未验证。现场核验表及动作清单见 [issue.md](issue.md)，须另行授权。
