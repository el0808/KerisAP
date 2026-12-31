# KERIS AP v1 · 读取契约

这里定义通用读取格式。当前交互包另受[有线交互契约](interactive.md)和[0.3 增量契约](0.3.md)约束。单独的 `--readonly` 构建不提供设备应用入口。

snapshot.json 是测试向量，不是默认值。keris-probe --snapshot 或 --battery 输出单行 JSON。已知设备状态都返回退出码 0，进程异常由宿主显示 error。v 固定 1。status 为 online、offline、ambiguous、asleep、error 之一。实机 online 要有非空 id、connection 为 wired。常规快照只有显式回放支持 dongle 和 omni 的只读来源，须与型号及 ID 前缀一致。0.3 另有经过用户确认的一次性只读核验，结果不替换常规快照。其余字段均可能为 null 或缺省，缺失即未知。所有状态都要支持只有 v 和 status 的错误或离线回包。部分字段不可读，仍为 online。battery 为整数百分比，profile 和 activeStage 从 1 开始，dpi 可为带 null 项的四元素数组。idle 为分钟，0 表示从不，null 表示未知。light.mode 为 static、breathing、color-cycle、react、battery、off 或 unknown，亮度 0 到 100。诊断进程每次只采一个快照，revision 从 1 开始，timestamp 为采样结束的 Unix 毫秒。Swift 在向 Web 发布前为本次会话统一赋予递增修订号与发布时间，仅发完整快照和错误状态，电量快查不能覆盖已知参数。窗口中同修订号去重，过期结果丢弃。

WKWebView 加载 Web/index.html。正常启动先读取当前设备，--demo 才追加 ?demo=1。JS window.webkit.messageHandlers.keris.postMessage({v:1,op:"snapshot"}) 返回 Promise，值为快照对象。op:"refresh" 用于主动刷新。原生推送 window.dispatchEvent(new CustomEvent('keris:snapshot',{detail:快照对象}))。读取消息不改设置，不接受任意命令，演示模式与设备隔离。加载到非受信页面不开放桥。

扩展只读字段可缺省。dpiXY 为四项 X/Y 数对，某一项异常时该项为 null。X、Y 不相等时不拼成单个 DPI。dpiColors 为四个 #RRGGBB 值，light.speed 为设备报告的可选速度，issues 按字段保留未读取原因。实机常规读取只允许 12 07、12 00、12 04 00、12 04 02、12 04 03、12 03 00 六个查询，其余数据区全零。菜单栏快查仅用 12 07。Swift 辅助进程经 UniFFI 调用同一 Rust 读取实现，输出一行 JSON，普通页面没有传入命令行参数或文件路径的通道。

回放模式的 replay 为 true，菜单与页面都标明来源。宿主独立根据启动参数确定此标记。rejected 仅说明收到拒绝，状态为 error，不能据此确定正在休眠。只有收到系统睡眠事件才发确定的 asleep。完整在线快照的 capabilities.rates 声明可显示的回报率（Hz），capabilities.power 声明有无电源页。缺失字段的 issues 使用同名键，DPI 的单项为 dpi.1 至 dpi.4。组失败时继承组原因，单项原因优先。
