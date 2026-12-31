# 规格结论

## 已修复一项

用户要求「加入检查更新按钮」，原规格第 36 行要求可独立控制登录和通知。首次从灯光页打开偏好设置时，`frontend/src/app-updates.ts` 第 8 行沿用的样式类被 `panel.js` 第 80 行当作灯光控件，第 87 行对空节点写入 `hidden`，第 235–236 行的偏好加载被打断。离线执行原函数和主线 `light-entry-red.log` 第 26–33 行均复现异常。

修复后，`page-views.js` 第 60 行与 `panel.js` 第 80 行通过 `data-logo-preview` 限定灯光控件。`frontend/tests/preferences.test.mjs` 第 231–254 行验证首次进入、检查更新、返回保留预览且无设备提交，`light-entry-green.log` 第 14–21 行四项通过。未发现新增越界行为。

## 交付核验范围

工单 36 第 15 行要求「若候选包变化，重跑受影响项目」。首轮 `.build/r8/verified` 中 ZIP 的 `app.js` 摘要以 `c7a4bdce` 开头，未包含上述修复。已核对重建的 0.3.2（8）应用，三项 Web 资源与修复后的产物逐一相同，`app.js` 摘要以 `2f4b8f17` 开头，含专属灯光标记。最终安装包、公开标签、实际发布和回下载由主线核验。
