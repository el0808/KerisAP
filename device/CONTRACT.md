# 0.3 设备助手增量契约

原 v1 读写字段与状态沿用。所有入口在 Swift 助手和独立 Rust CLI 同名。下面的示例均仅使用匿名样本，路径从 device 目录计算。

## 一次性只读核验

受信宿主先读取普通快照，用户主动核验后由宿主生成预期身份。助手接收 `--inspect buttons|dongle|omni --expected`，回放时再添加 `--replay 同一文件`。标准输入只接受一个 v1 JSON 对象，拒绝重复字段、缺失字段、额外字段、未知前缀、无效档位或配置。页面不能传入实例标识或 HID 路径。

- 有线核验输入格式为 `{"v":1,"id":"usb:0123456789abcdef","profile":1,"activeStage":2}`。配置范围 1–5，档位范围 1–4。
- 无线核验输入格式为 `{"v":1,"receiverId":"receiver:usb:0123456789abcdef"}`。示例标识仅说明格式，实际值来自同一份在场快照。
- 真实核验必须同时提供 `--expected` 及其标准输入。省略该选项仅适用于明确指定 `--replay` 的旧样本测试。设备锁内先核对路由与身份，换成其他实例时不打开句柄、不发送任何查询。五键查询前后还会核对有线配置和档位。身份变化返回 `device-changed`，异常入参在打开传输前直接拒绝。

| 调用 | 样本返回的关键字段 |
|---|---|
| `--inspect buttons --expected --replay tests/fixtures/inspect-buttons.json` | inspection=buttons，connection=wired，id 与同一设备正常读取一致，profile=1。第 4 项为 position=4，slot=4，source=485，code=484，action=back，verified=false |
| `--inspect dongle --expected --replay tests/fixtures/inspect-dongle.json` | inspection=dongle，connection=receiver=dongle，id 以 dongle:usb: 开头，profile=1，receiverFirmware=03.1A.2B，firmware=null |
| `--inspect omni --expected --replay tests/fixtures/inspect-omni.json` | inspection=omni，connection=receiver=omni，id 以 omni:usb: 开头，profile=1，两份固件版本分别保留 |

仅在用户明确选择核验且当前来源一致时，宿主可以省略末尾的 --replay 和路径来执行一次真实只读核验。结果保留 v=1、revision、timestamp、replay 布尔值和 inspection。所有核验的 capabilities.editable 和 capabilities.writable 都是空数组。成功时 status=online，model=keris-wireless-aimpoint。五个物理位置均为候选，未知动作保留原始 code，action=null。真实设备及核验结果绝不返回 verified=true。已有写入入口拒绝核验快照。

上述三个样本均设有 `inspectionOnly=true`。先用 `--replay 同一文件` 取得普通快照，核验前不会发出候选五键或无线查询。唯一可信的接收器接口带 `receiverId`，格式为 `receiver:usb:` 加 16 位小写十六进制字符。核验成功时须与来源一致。该标识只用于当前会话的实例比对，不能替代在线鼠标的 id。Omni 鼠标的 id 还包含配对表摘要。

核验失败时无可用按键或旧读数。按 status 和 reason 展示。典型状态为 offline（disconnected、unpaired、receiver-only）、ambiguous（multiple、pair-conflict）、error（wrong-route、device-changed、missingOriginal、invalid-reply、timeout、rejected、busy、open、io）。原始 --snapshot 在只有接收器时仍报告 offline、reason=receiver-only、receiver=dongle / omni / multiple。核验不得自动重试或切换到其他连接。

## 有状态模拟

宿主独占 advanced.json 的临时副本。读用 --replay 副本路径，向 --apply --replay-session 副本路径的标准输入发送原 v1 对象。baseline 完整回传，包含 replay=true 及正整数 replayGeneration。用户修改的目标必须同时出现在 capabilities.editable、writable。以下三项各自独立提交。

| changes | 能力约束 | 成功结果 |
|---|---|---|
| {"button":{"position":4,"code":484}} | button，buttonActions 的动作名对应整数码。物理位置和原五键须匹配 | saved，applied=["buttons.4"] |
| {"profile":{"number":2,"discardDraft":true}} | profile，profiles 中的编号，确认丢弃草稿 | switched，applied=["profile"] |
| {"debounce":16} | debounce，sensor.debounce=verified 和 sensor.debounceValues 中的毫秒数 | saved，applied=["debounce"] |

成功快照 snapshot 为新读数，replayGeneration 递增。非活动配置独立保留。普通七项和已开启的 Logo 通过原 v1 changes 组合提交。原 --apply --replay 不修改文件，不接受上述三项。真实设备仍限已验证的七项，普通回放与有状态模拟均不会自动走实机。

### 模拟能力与故障

- `stateful=true` 的匿名有线样本为一个设备、一个活动配置及若干独立的 `otherProfiles`。明确的 `simulatedProfiles`、`simulatedActions` 提供配置和动作的选择范围。目标动作和恢复原动作必须均获支持。
- `simulatedDebounce` 为 null、空数组或原值也在其中的可选数组，分别演示不支持、只读、可验证修改。只改模拟寄存值，再由 Squire 解析读回。没有防抖硬件写指令。
- 设置可选字段 `fault` 为 `reject`、`disconnect`、`mismatch`、`save-timeout`，可复现拒绝、中断、读回不符、保存无确认。故障时保留原文件。再次读取显示最后成功持久化的模拟值。只有分开读取的回放结果可作该样本的确认，任何回放都不表示硬件已经验收。
- 只有显式会话应用命令能够替换临时副本。调用方须先复制并隔离原始文件。限制为不超过 256 KiB 的普通单链接文件。提交依次核对代次、来源、原值与能力，取得完整回读后原子替换。常规回放脚本继续使用原有固定应答，不能通过附加 stateful 绕过。
