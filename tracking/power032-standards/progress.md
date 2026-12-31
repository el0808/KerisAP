# 复核证据

已确认固定点 79582da，区间提交仅 23a49db。从 ../KerisAP-0.3.1/KerisAP-source.zip 读取五个旧文件，与工作区逐文件生成统一差异，结果与 6006 字节补丁一致。

- frontend/src/renderer.js 第 675–676、696 行统一控制光晕可见性及绘制。仅使用已有页面状态和电量快照，未改动电池模型淡出或设备访问。
- frontend/tests/render-lifecycle.test.mjs 第 133–185 行可在 frontend 构建后用 `node --test --test-name-pattern='leaving power|interrupted power|hidden battery' tests/render-lifecycle.test.mjs` 复查。.build/v032/red-exit.log 记录 WebGL、Canvas 各有 8 次残留，预期均为 0。red-prefs.log 显示设置页仍可见光晕。green-exit.log 四项通过，两条绘制路径均为 0 次残留。
- tests/ApplicationSmoke.swift 第 282、306–314 行在隔离回放中检查点击后同一事件内的布局。native-red.log 记录切换到性能页仍有光晕，native-green.log 对应检查通过。
- macos/Info.plist 第 10–11 行与 macos/Tests/BundleTests.sh 第 13–14 行版本均为 0.3.2，构建号 7。

仅复核已有日志，未自行运行应用、浏览器或实机。完整回归与七视图比对由主线核验。
