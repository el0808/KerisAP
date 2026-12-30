# KERIS AP 前端

在本目录运行以下命令。依赖就绪后构建、测试及应用页面可全程离线运行。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
```

测试仅使用 Playwright 的独立 `chrome-headless-shell`。本机默认路径是工作区下的 `work/keris-dev/ui/chrome-headless-shell-mac-arm64/chrome-headless-shell`，也可设置环境变量 `KERIS_HEADLESS_SHELL` 指向独立测试二进制文件。找不到时直接报错。测试不查找、启动或连接系统浏览器。

## 启动方式

- 原生窗口以本地文件方式加载 `dist/index.html`，页面只有 `snapshot` 与 `refresh` 两种宿主请求。没有原生桥时显示连接不可用和空列表。脱机、休眠、实例不明确或读取失败时移除设备卡。读取某个字段失败时，其他已知值继续显示。
- 在浏览器打开 `dist/index.html?demo=1` 可查看确认稿。应用的演示窗口由宿主加上同一参数。演示不会建立原生会话，所有操作只在页面里生效。演示侧栏有「演示」标记。模拟电量、绑定、固件、更新说明和偏好不会参与设备显示。
- 浏览器测试可用 `?demo=1&power=0&theme=ice` 隐藏电源能力并更换主题色。仅供隔离验证，生产页面忽略这些测试开关。另可使用 `?demo=1&rates=125,500` 验证只有两档可选。真实只读会话使用宿主的 `capabilities.rates`，不会采用查询参数。
- 执行 `npm run dev` 可启动 Vite 开发服务器。正式构建使用 IIFE 和相对路径，不依赖本地服务器。界面依赖的字体、图标和预生成缩略图都内嵌到构建资源中。

## 模块边界

| 模块 | 职责 |
| --- | --- |
| main.ts、session.ts | Vue 生命周期、Pinia 快照、宿主读请求、推送和修订号排序 |
| snapshot.ts、demo.ts | 共享只读快照投影与独立演示输入。设备值先校验再展示 |
| features.ts | 页面顺序、能力条件、标题、按键名称和镜头目标 |
| panel.js、controls.js、performance.js、pickers.js、readings.js | 复用已确认的可操作界面。只读字段与演示编辑分流 |
| geometry.js、renderer.js | 原有毫米坐标几何和材质。共用一套 WebGL 模型，支持软件光栅化回退。隐藏时停帧，静止时无需连续重绘 |
| design.css、app.css、artwork.js | 确认稿样式、只读补充样式与图标 |
| keris-top.png | 直接从确认稿导出的 138 × 256 俯视缩略图，挂载一次后复用 |

严格类型检查覆盖 TypeScript。原有 JavaScript 几何、着色器及界面控件使用浏览器行为和截图回归。新增页面时先核对快照契约与组件能力，在 features.ts 登记镜头及名称，再添加页面内容、行为测试和独立参考画面。

## 验证范围

见 [基线来源](baseline/README.md)。测试在临时上下文加载构建产物，用共享 [快照样本](../contracts/snapshot.json) 回放不同读数和修订顺序。图像比较排除侧栏的演示标记。原生窗口接管系统三色按钮，实机只读页面额外显示连接、刷新、配置、不可用原因等运行信息。鼠标写入、固件安装和真实系统偏好修改均未接入。

字体说明随构建保存在 `NOTICE.txt`。ROG 字体沿用项目的个人预览素材，公开分发前仍需核实授权。
