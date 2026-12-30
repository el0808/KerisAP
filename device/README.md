# 月刃 AP 有线只读诊断

宿主通过 `bridge/` 的 Swift 与 UniFFI 调用 `keris_probe::run`。独立命令行与宿主使用同一个实现。构建需要 macOS、Xcode 命令行工具和 Rust 1.100 以上，回放测试另需 Python 3.9 以上。在本目录执行以下命令即可离线回放，首次构建需取得 Cargo 依赖。

```sh
./test.sh
./build.sh ./target/keris-probe
./target/keris-probe --replay tests/fixtures/online.json
./target/keris-probe --replay tests/fixtures/ambiguous.json
./target/keris-probe --replay tests/fixtures/online.json --battery
```

`--battery` 和 `--snapshot` 单独使用时访问真实设备。前者只读电量，后者依次读取电量、配置、传感器、四档 XY、档色及 Logo。仅在 USB 0B05/1A66、接口 0、唯一且同路径全部为厂商集合的情况下共享打开。仅判断接收器是否存在，绝不打开接收器。每次查询前清理旧包，两种长度按 65、64 字节顺序尝试，拒绝非零报告 ID、命令不符或字段不足。每个查询的读取预算 800 ms，宿主另设进程超时。关闭句柄后复核设备身份。协议未提供序号，同一路径同一命令在清空旧包后才迟到的同形回包无法仅靠协议分辨。

标准输出始终为一行 [v1 快照](../contracts/README.md)，进程级失败除外。实例 ID 来自当次路径的摘要，仅供会话比对。真实设备可用 `KERIS_TRACE=1` 在标准错误查看发送前的名称、长度和检查结论。回放仅使用 fixture 中的匿名数据，其标准错误末行另含模拟打开记录和完整发包。

## 回放格式

- `devices` 为模拟集合列表，同一路径表示一个接口。`after` 可模拟读完后的拔线或换机。
- `pending` 是查询前的旧回复列表。`replies` 以六个只读名称索引，值是按顺序返回的小写十六进制帧，字段间用空格分隔，空列表代表超时。
- `unavailable` 模拟无法打开，`only64` 模拟只接受 64 字节报告。
- 缺失值、异常字段和不对称 XY 不回填，详见 `issues`。断连、歧义、休眠或读取失败不会保留旧快照。时间、修订号及跨进程乱序检查由宿主负责。

## 上游来源

[phifogg/squire-gear 0.13.0](https://github.com/phifogg/squire-gear/tree/1ad498f473bae4535af17f0e063d4f593f43a754) 采用 [MIT 许可](vendor/squire/LICENSE)。本目录保留原始 devices.json、squire-core 源码及清单。squire-io 仅保留共享 hidapi 传输、锁、状态目录定位及对应接口，额外要求 HID 总线为 USB。工作区和依赖清单仅保留构建这些模块所需的条目。未引入 Squire 的授权记录、网络、桌面界面或更新流程。G-Helper 仅作行为对照，无源码移植。独立 CLI 对应的第三方声明见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
