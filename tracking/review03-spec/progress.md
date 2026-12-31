# 0.3 规格审查过程

- 已核对 git rev-parse 79582da 的结果为 79582da8d60a7d25c5f3214b0e0ce765a20bdc78，git log 79582da..HEAD --oneline 只有 23a49db。git diff --merge-base 79582da --stat 非空，git ls-files --others --exclude-standard 覆盖未跟踪项。0.2.2 未独立提交，以下以 .build/v03/review 的 prior、current、changed.txt 和 increment.patch 识别实际增量。
- 已通读 ../Keris-AP-任务包/spec.md、36 张工单验收项、tracking/audit-022/{report,issue}.md、tracking/main/task.md、contracts/{interactive,0.3}.md、device/CONTRACT.md 和两组开发记录。核对了正常、旧式回放、独立离线体验三种宿主来源，以及 Swift、UniFFI、Rust、页面的调用关系。正常版设备权限仍为 verified.rs 的七类，未发现未授权改绑、开启 Logo、无线写入、系统权限、固件或校准入口。
- 在本轮初审归档对应的候选包 M12h3ZEM 中仅使用 keris-probe --replay。将 inspect-buttons、inspect-dongle、inspect-omni 三个样本通过 /dev/stdin 读入，先记录正常快照，再只改 devices[0].path，模拟宿主紧接着发起 --inspect <route> --replay。旧实现向替换路径分别发出 8、6、8 个查询，未见设置命令。已告知主线在打开接口前核对原实例。
- 通过 Node 24 内存导入实际 editor.js、snapshot.ts、draft.ts，使用 contracts/practice-1.json 和宿主拒绝回执格式。切配置失败留有 profile 草稿时，连续显式复核仍返回 conflict=true，提示「切换配置未确认，请刷新核对」。按还原时仍锁定，需清空宿主草稿后再次复核。原生复现另见主线 profile-red.log。另定位到离线状态首次主动复核、邻键改绑清空已启用的 Mac 动作及抬升高度说明缺失。
- 以原候选助手的 --replay device/tests/fixtures/power.json 为基线，只删除 powerIdle 或 powerLow，再对同一份输入核对前端 canApply 和 --apply --replay 的结果。只改 5 分钟时前端两次均允许，助手均返回 blocked / capability，无模拟写入。以上测试未打开应用、浏览器或真实设备，未对用户授权、网络或系统输入作任何操作。
- 修复后，用 device/target/capabilities-03/debug、device/target/capabilities-03-read/debug 和 bridge/target/capabilities-03 中现有的三个 keris-probe 复核。先用 --replay 获取实例，后用 --inspect <route> --expected --replay <样本>，通过标准输入分别传入匹配和替换的实例。三种助手的正常五键、专属接收器、Omni 查询数为 9、6、8，替换实例均为 0。针对有线另测配置或活动档不符，仅有 6 次原有快照读取，未发出 12 05 五键查询。
- Node 再次导入当前源码验证。缺少 powerIdle 或 powerLow 的四种组合均不能提交。模拟被拒绝后去掉普通草稿中的 profile，主动刷新一次恢复编辑，操作序列仅 draft、apply。
- 核对主线 .build/v03 里的 profile-red.log、bound-first.log、action-neighbor-red.log、power-host-red.log、powerUI-red.log 和 inspection-messages-red.log 与修复后 recovery-3.log、bound-swift.log、after-review-ui.log、inspection-messages-green.log。前端两组回归分别为 45 和 28 项通过，范围有重叠。原生用例覆盖相邻按键、旧风险跨窗口保留、首次主动复核、三类切换失败及限定入口。未自行启动构建、应用或浏览器。
- 初审 7 项，复核时已全部处理，见 issue.md。仅修改本目录三个跟踪文件。硬件及公开发布验收仍由主线统一安排。
