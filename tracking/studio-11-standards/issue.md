# 规范审查结论

未发现明确违反仓库书面标准的改动。以下为判断性发现。

1. **中等，回收后的第一次透视仍可能集中分配纹理。** `frontend/src/renderer.js:130–135,272–273` 中 `if(id!==lastView)` 允许保留旧画面，`gpu?.reserveInterior(N)` 仅准备三张小纹理。`frontend/src/model/gpu.js:105–116,127–132,170–173` 的 `ensureLayer(i,name==='reflection'||cropped.has(name)?N/2:N)` 会在下一次绘制一起重建外壳、细节和倒影，合计 2.25 倍画布面积。若此时透视已可见，再加主板共 3.25 倍。`frontend/tests/render-lifecycle.test.mjs:578–601` 仅验证外壳仍缓存的场景。建议在 `controlMotion(page)` 后、首次取样前推进时钟 15 秒并复用逐帧断言，单列回收后的性能。现有每帧至多一张全尺寸纹理的结论应限于外壳缓存有效时。
2. **中等，运动时的轮廓和材质采样可能失真。** `frontend/src/model/composite.glsl:16–19,54–56,88–90` 新增 `sampleUV=(uv-.5)*coverage+.5`。拖动和慢帧时，`frontend/src/model/gpu.js:65–66,248` 的线性过滤会混合不透明表面和透明黑色清屏值。无 Logo 的外壳边界若采样权重为 a，颜色已是 C×a，随后 `color(face,shell.a)` 又乘一次 a。例如权重 0.5 时表面贡献只有 C×0.25。相邻材质编号也可能插值成第三种编号。可在运动帧检查高反差轮廓及接缝，按覆盖率恢复直通色，离散材质使用最近像素。七个固定视角无法覆盖这一情况。
3. **低，可能存在 Duplicated Code。** `frontend/tests/render-lifecycle.test.mjs:489,514,544,567,574` 重复读取 `page.evaluate(()=>window.geometryWidth)`。建议沿用同文件 `stats(page)` 的方式集中为一次定义，减少变更测量方式时的漏改。
