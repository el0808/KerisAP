# Studio 渲染资源

本目录保存已确认的离线优化版几何和热点数据。常规构建只读取这四个文件，Vite 在构建阶段展开 gzip，写入本地页面的非执行数据块。运行时在首次可见、首次进入透视和首次折叠总览时分别读取，无额外网络请求。WebKit 无需支持 DecompressionStream。

- keris.mesh.gz 保存外壳、底座、按键、滚轮和 Logo。共 79,585 个顶点，含 CPU 回退路径使用的徽标细节。WebGL 使用独立矢量蒙版。
- interior.mesh.gz 保存电路板、电池和主控。共 81,026 个顶点。
- anchors.json 保存各页热点的三维锚点。visibility.gz 按水平角 720 列和俯仰角 181 行排列，每半度一个方向，每字节按位编码可见性。相机投影和模型变更时一并更新。
- 模型文件起始为小端 32 位 JSON 长度，随后是材质和网格索引表。补齐至双字节边界后，依次为每片表面的位置及法线差分流和三角形索引差分流。位置以 1/512 毫米量化，法线以 1/2047 量化。

来源为同一工作区 KerisAP-UI-Optimized 的 assets 目录。可在该参考工程用 npm run bake 从冻结原型重建，再同步此处资源。不使用运行界面的设备信息。原始曲面生成器和对应校验继续由上一级目录独立保留。

| 原始输入 | SHA-256 |
|---|---|
| reference/keris-ap-fold-overview.html | b6d8b28667d3265e79b1f6b5119b8e4f437ba55c625be75419bf1770a4780a8b |
| tools/bake.mjs | 6122217552a92e1bc160fe8aaaa92bd1c912ba2125cfbbdb521f01a9382b8313 |
