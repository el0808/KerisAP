# 审查过程

- git rev-parse 60734cf 得到 60734cf4f671c06a2ebff854ee1c434a08f4981a。已核对 git diff --merge-base 60734cf、git ls-files --others --exclude-standard 和 git log 60734cf..HEAD --oneline。固定点后无提交，工作区包含前两版修改。
- 对 ../../work/keris-build10-11/base 的 src、tests、Info.plist、BundleTests.sh 分别做 diff -ru。构建 11 本轮涉及 renderer.js、model/gpu.js、model/composite.glsl、render-lifecycle.test.mjs 和两处构建号。
- 从 interior.mesh.gz 静态解码电池组 7,302 个顶点与芯片组 1,898 个顶点。绕 17 mm 支点的最大半径分别为 27.827 和 12.924 mm。按最大缩放 1.10、焦距 430 计算，投影距中心不超过画布边长的 21.76% 和 10.09%，均在中心裁切的 25% 半宽内。
- 核查视口变化时的缓存键、镜头复位、光效局部合成、前后台回收与关闭路径，未发现额外设备操作或超出范围的功能。已向主开发反馈降档采样和空闲后重新分配的问题。结论依据代码与几何数据，不代表实测画面差异或耗时。
