# 审查证据

- `git rev-parse 60734cf` 得到 `60734cf4f671c06a2ebff854ee1c434a08f4981a`。`git log 60734cf..HEAD --oneline` 为空。`git diff --merge-base 60734cf` 与 `git ls-files --others --exclude-standard` 包含构建 9、10 的既有差异。
- 在仓库根目录以 `base=../../work/keris-build10-11/base` 检查 `diff -ru "$base/src" frontend/src`、`diff -ru "$base/tests" frontend/tests`、`diff -ru "$base/Info.plist" macos/Info.plist` 和 `diff -ru "$base/BundleTests.sh" macos/Tests/BundleTests.sh`。变化限于 renderer.js、model/gpu.js、model/composite.glsl、render-lifecycle.test.mjs 及两处构建号。
- 静态追踪预分配、绘制、回收、恢复、关闭和上下文丢失。释放函数清空稀疏纹理数组、两份深度缓冲及缓存。未发现重复释放、遗漏预分配资源或新增设备访问。构建号和包测试均为 11。
- 按 `frontend/src/model/asset.js` 的差分编码只读解包 `frontend/model/studio/interior.mesh.gz`，消费 689814 个 16 位值，与文件一致。电池层和芯片层的顶点到 (0,0,17) 的最远距离分别为 27.827 和 12.924 毫米。按最大缩放 1.10 和透视距离 430，半径 r 的投影单侧上界为 `r*1.1/141/sqrt(1-(r/430)^2)`，分别占全宽 21.76% 和 10.09%，小于裁剪边界 25%。镜像层、裁剪层的视口偏移保持整数。
- 参考主线 `tracking/studio-11` 和 `../../work/keris-build10-11/step.log` 的记录。未独立启动应用、浏览器、测试或打包，也未连接设备。下列风险为静态推演，运行验证由主线负责。
