# 核对记录

- 固定点 `79582da` 至 HEAD 只有提交 `23a49db`。从 0.3.1 源码归档与当前五文件重建补丁，和 6006 字节的候选补丁逐字一致。
- `.build/v032/red-exit.log` 中 WebGL 和 Canvas 各有四个目标页在首帧和中段残留。偏好设置和原生回放在 `red-prefs.log`、`native-red.log` 分别失败。
- `green-exit.log` 中两条渲染路径残留均为零，遮挡恢复、偏好设置和连续切页通过。原生 `native-green.log` 第 1 行记录导航当次事件检查通过。以上均为主线日志。
- `full.log` 第 99 行通过电量边界用例。`frontend/tests/live.test.mjs` 第 62–92 行覆盖未知、0%、19%、20%、21%、83%、100%、独立预警阈值及减少动态效果。
