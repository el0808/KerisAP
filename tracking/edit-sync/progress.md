# 编辑同步进展

已回看规格第 5 节、工单约束、RC02、开发约定和交互 v1。使用既有离线消息桥、按钮、输入和外发消息核验该缺陷。复用四档投影与设备能力判定，不改协议。

1. 以 0° → +15° 的一次推送定位显示不同步。附加探针确定下一次草稿已有正确角度与修订号。
2. 使用性能页同一个渲染函数生成最新控件，在文档外比较变化。编辑中的输入框与仍可用的滑轨保持原节点，隐藏按键和刻度也更新。滑轨失效时焦点转回输入框，结束后去掉缺失档位的预览标记。
3. 能力变更时同步可见导航及电量，灯效变化时按需排队绘制。未改变主题、字形、模型素材或协议。
4. 单进程隔离回放。前四套相关测试初次合并通过 42 项，再加入应用按钮键盘焦点、当前档整体丢失和电源状态断言。演示模式七张基线的变化像素均为 0。
5. 最终隔离构建及五套测试共 49/49 通过，包含本模块 8 例。使用 Node 24.15.0，测试约 43.5 秒。三个 JS 文件的 node --check、git diff --check 和源文件对比通过。

在项目根复核本次隔离产物可执行以下命令。

```sh
export KERIS_HEADLESS_SHELL="$PWD/../../work/keris-dev/ui/chrome-headless-shell-mac-arm64/chrome-headless-shell"
cd .build/edit-sync/frontend
npm run build
node --test --test-concurrency=1 tests/editing-sync.test.mjs tests/drafts.test.mjs tests/capabilities.test.mjs tests/guard.test.mjs tests/demo.test.mjs
```

这里只验证离线 headless shell 的匿名快照行为。原生 WKWebView、写入和实机核验均未操作。
