# 月刃 AP 设备通信

## 设备库默认只读构建

此处的默认指 Cargo 单独构建。项目根目录的 `scripts/build.sh` 默认会为应用启用 `interactive`。如需只读程序须指定 `scripts/build.sh --readonly`。

宿主通过 `bridge/` 的 Swift 与 UniFFI 调用 `keris_probe::run`。独立命令行与宿主使用同一个实现。构建需要 macOS、Xcode 命令行工具和 Rust 1.100 以上，回放测试另需 Python 3.9 以上。在本目录执行以下命令即可离线回放，首次构建需取得 Cargo 依赖。

```sh
./test.sh
./build.sh ./target/keris-probe
./target/keris-probe --replay tests/fixtures/online.json
./target/keris-probe --replay tests/fixtures/ambiguous.json
./target/keris-probe --replay tests/fixtures/online.json --battery
```

`--battery` 和 `--snapshot` 单独使用时访问真实设备。前者只读电量，后者依次读取电量、配置、传感器、四档 XY、档色及 Logo。仅在 USB 0B05/1A66、接口 0、唯一且同路径全部为厂商集合的情况下共享打开。这两个常规入口只判断接收器是否存在，不打开接收器。每次查询前清理旧包，两种长度按 65、64 字节顺序尝试，拒绝非零报告 ID、命令不符或字段不足。每个查询的读取预算 800 ms，宿主另设进程超时。关闭句柄后复核设备身份。协议未提供序号，同一路径同一命令在清空旧包后才迟到的同形回包无法仅靠协议分辨。

标准输出始终为一行 [v1 快照](../contracts/README.md)，进程级失败除外。实例 ID 来自当次路径的摘要，仅供会话比对。真实设备可用 `KERIS_TRACE=1` 在标准错误查看发送前的名称、长度和检查结论。回放仅使用 fixture 中的匿名数据，其标准错误末行另含模拟打开记录和完整发包。

## 主动核验与模拟设备

[设备助手增量契约](CONTRACT.md)列出调用、字段和安全边界。下面的兼容核验命令仅用于匿名样本。真实核验必须由用户主动触发并由宿主提供 `--expected` 和相应的预期身份。正常快照、后台轮询、按键监听和配置提交不得自动启动候选读取。

```sh
./target/keris-probe --inspect buttons --replay tests/fixtures/inspect-buttons.json
./target/keris-probe --inspect dongle --replay tests/fixtures/inspect-dongle.json
./target/keris-probe --inspect omni --replay tests/fixtures/inspect-omni.json
```

五键读取使用 G-Helper 普通层查询格式及 Squire 的交换、清空与回显核对，另外限制目标、字节与长度。在打开句柄前比对来源实例，在同一个有线句柄内复核配置及活动档位。专属接收器只读 1A68 接口 0，Omni 只读 1ACE 接口 2 并在读取前后核对配对表。真实验证仍待逐键和两类接收器的实物报告。任何核验都不能授权写入。

## 回放格式

- `devices` 为模拟集合列表，同一路径表示一个接口。`after` 可模拟读完后的拔线或换机。
- `pending` 是查询前的旧回复列表。`replies` 以六个只读名称索引，值是按顺序返回的小写十六进制帧，字段间用空格分隔，空列表代表超时。
- `unavailable` 模拟无法打开，`only64` 模拟只接受 64 字节报告。
- 缺失值、异常字段和不对称 XY 不回填，详见 `issues`。断连、歧义、休眠或读取失败不会保留旧快照。时间、修订号及跨进程乱序检查由宿主负责。

## 设置的隔离回放

`./test-interactive.sh` 构建 Cargo 的 `interactive` 功能并测试 [有线交互契约](../contracts/interactive.md)。这条命令只运行模拟传输。默认构建不编译 apply 模块，拒绝 `--apply`。在设备目录中运行以下示例可复现回报率的成功回放。

```sh
./test-interactive.sh
python3 - <<'PY'
import json, subprocess
tool = "target/interactive/debug/keris-probe"
sim = ["--replay", "tests/fixtures/rate.json"]
baseline = json.loads(subprocess.check_output([tool, *sim]))
request = dict(v=1, baseline=baseline, changes={"rate": 500})
print(subprocess.check_output([tool, "--apply", *sim], input=json.dumps(request), text=True))
PY
```

每份场景包含一组独立的模拟设备、读回和预期报文。测试文件的 `writes` 数组按先后指定完整命令 `expect`、设备回显 `reply`、之后各查询的覆盖值 `replies` 和可选的重新枚举结果 `devices`。回放校验每个发出帧的内容和长度，依据样本返回读数。修改仅在本次调用中有效，重新启动读取同一份文件会看到初始值。模拟打开记录与十六进制输出仅限回放。

| 样本 | changes | 预期 |
| --- | --- | --- |
| `rate.json` | `{"rate":500}` | 从 1000 改到 500，核对后保存一次 |
| `stage.json` | `{"activeStage":3}` | 仅切档，四档数值和档色不变 |
| `power.json` | `{"idle":5}` | 保留 10% 预警 |
| `mixed.json` | `{"rate":500,"dpi":{"1":450}}` | 第二项不符，第一项临时生效，不保存 |
| `unconfirmed.json` | `{"rate":500}` | 保存未获确认，再读取一次，无重发 |

## 写入边界

- `interactive` 的真实路径只允许 [经过实机验收的字段](src/verified.rs)。单独编译的 `validation` 用于工单 31 的受控有线验证，实际请求限制为一个字段或单个 DPI 档位。该构建不能用作发行包。回放可验证多项组合。命令行参数、页面和环境变量不能授予额外权限。
- 主机核对受信来源、会话修订、重复提交和当前草稿。Rust 严格解析 16 KiB 内的版本化请求，拒绝回放与真实来源混用。在共享锁实际持有时打开唯一的有线目标，核对实例、板载配置、相关原值、可写能力和支持范围。
- Squire 的 `Change` 负责生成具体修改、保留原档色及读回匹配。每个命令同时受型号登记和 AP 本地白名单限制。一次会话固定同一条有线连接，不能切换鼠标或退回接收器。读取保留原有长度兼容，修改及保存只尝试一次 65 字节的报告。每次发出修改或保存前，在原会话再次核对板载配置和活动档。每项后重读，检查关联值与未变字段。无关组仅允许原先缺失的信息恢复，后续以最近一次有效读数为准。所有项相符才保存一次。手动或自动重连不能重放上次写入。
- 板载配置或活动档缺失时，保留其他可见读数，清空 `writable`。拒绝、关联值不符和保存无回显时，也要在读回末尾复核配置和活动档。若归属不明，丢弃本次快照，保留先前确认项。若同配置末次有效档位与已确认的目标不同，原切档项回到待处理列表。
- 失败时 `applied` 是已观察到的修改，`pending` 是未执行或已读回不匹配的修改，`uncertain` 是发出后无法确认的修改。只有 `saved` 表示保存回显成功，仍需通过实机重连检查持久性。遇到丢失的写回显时不保存。遇到丢失的保存回显时重读，不重发。设置 `KERIS_TRACE=1` 仅在实际发送时记录类别、报告长度和回显结果。
- 月刃 AP 的 Logo 关闭模式不可写。原值为关闭或无法识别时保持预览。亮度 0 不代替关闭。正式设备路径不改按键、板载配置、抬升高度、防抖或固件。

## 上游来源

[phifogg/squire-gear 0.13.0](https://github.com/phifogg/squire-gear/tree/1ad498f473bae4535af17f0e063d4f593f43a754) 采用 [MIT 许可](vendor/squire/LICENSE)。本目录保留原始 devices.json、squire-core 源码及清单。squire-io 仅保留共享 hidapi 传输、锁、状态目录定位及对应接口，额外要求 HID 总线为 USB。工作区和依赖清单仅保留构建这些模块所需的条目。未引入 Squire 的授权记录、网络、桌面界面或更新流程。G-Helper 仅作行为对照，无源码移植。独立 CLI 对应的第三方声明见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
