# Studio 集成进度

本地工作树 local/studio-ui 从 60734cf 建立。原工程 main 和应用程序目录的构建 8 均保留。测试包使用名称 KerisAP Studio、版本 0.3.2、构建 9 和独立标识 local.kerisap.manager.studio。

- Vue 3 与 Pinia 仍通过原 session 和 editor 使用 Swift 消息桥、UniFFI 和 Rust。快捷面板与完整页共享同一个草稿、能力值、应用受理和结果处理。新镜头与折叠状态只存在窗口内部。
- 基于匿名有线样本，原版没有折叠控件。接入工作室背景和折叠后，偏好往返测试通过。快捷回报率测试先因没有热点失败，完成接入后触发 Esc 的焦点问题，修复后通过。进一步验证未读取数据、切档、断连、回连和只读限制。
- 构建通过 scripts/build.sh --interactive 的所有桥接和回放验证。最终资源使用已核对的同一交互助手和最新 Vite 输出重新打包。app.js、app.css 和 index.html 经 cmp 核对一致。
- npm --prefix frontend test 共 142 项通过。独立原型七视图比对通过。首屏 WebGL 网格上传从 7,613,424 B 降至 2,632,468 B，透视累计 4,743,516 B。
- macos/test-offline.sh 在本机输出 62 条 PASS。macos/Tests/BundleTests.sh、macos/Tests/PreferenceBundle.sh、scripts/test-stage.sh、scripts/test-monitor.sh 和独立安装位置签名检查通过。
- 原生回放通过五页、前后侧键、从电源和固件折叠、快捷面板、草稿、模拟提交、未确认与部分成功、偏好、接收器和窗口重开。原生回放一次混合提交未获得许可，单独复核和完整复跑均通过，详见 issue.md。
- 在用户确认退出正式版后，执行 scripts/check-wired.py --live，只发出六类预期查询。scripts/test-window.sh --live 的原生七视图、菜单电量、状态同步、窗口重开和画面对比通过。未调用实物设置写入、绑定或刷写。
- 最终 .app 和 ZIP 已在输出目录生成，解压后复核签名。正常打开交付副本，确认仅构建 9 运行、设置窗口可见且实体切档监听已启动。未推送或发布。

## Standards

对 60734cf 的工作树改动与新增文件进行核对。兼容性与规范问题 2 项已处理。独立应用标识与系统偏好白名单不符会阻断本地设置，风险中等。测试版只接受其精确标识，打包和非打包的正反例已通过。原生回放后重绘让按键焦点落回文档，Esc 快捷操作失效，风险低。改用本窗口的文档事件并保留下拉菜单和对话框的优先级。未改变写入范围。git diff --check 通过。

## Spec

渲染子代理独立核对 T07、T08、T09、T13 和最新交互要求，详见 ../studio-renderer/progress.md。中等 1 项为惯性期间设备更新使镜头复位，低风险 1 项为旧测试视角遮挡尾标，两项均已处理。已按用户后续设计更新旧的红线与锁定视角断言，未将候选截图作为独立参考。

合计 Standards 2 项，最高中等。Spec 2 项，最高中等。另保留一次未稳定复现的混合提交回放记录，供持续验证。
