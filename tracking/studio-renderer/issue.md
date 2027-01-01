# 问题与复现

从 frontend 运行 npm run build 后，执行 node --test tests/studio-render.test.mjs。无需真实设备。

| 场景 | 初测 | 处理结果 |
|---|---|---|
| 首屏模型 | 7,613,424 B 超过 3,000,000 B | 量化网格首屏 2,632,468 B，复测通过 |
| 旋转、复位与实时 DPI  | 拖动和静止的画布一致，motion did not change the camera | 接入旋转控制、双击复位、边界回弹后通过 |
| 惯性中收到 DPI 更新 | the DPI push snapped the model back to the preset | 角度曾仅在惯性结束时写回，面板重建使用了旧视角。改为随运动同步局部角度，复测通过 |
| 默认视角遮住尾部 | editing-sync 针对 Logo 的比较无法分辨明暗 | 保持低前方造型，调整测试开始前的视角。核对结果见 progress.md |

旧系统使用 atob 读取 Vite 预展开的数据，无需运行时解压 API。定向用例已覆盖 WebGL 不可用、上下文丢失、CPU 路径、窗口隐藏、关闭和持续静止时回收资源。所有采样均为测试浏览器的请求量，不是显存实占。
