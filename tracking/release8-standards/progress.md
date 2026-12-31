# 复核证据

- `git diff --merge-base 792edf8` 与 `git ls-files --others --exclude-standard` 初查分别有 22 个变更文件和 11 个新增文件。`git log 792edf8..HEAD --oneline` 为空。
- `.build/r8/` 下的 `api-red.log`、`update-ui-red.log`、`icon-red.log` 有失败记录。`strict-native.log`、`native-ui-green.log` 和 `ui-final.log` 分别记录契约、原生窗口和 135 项界面测试通过。七视图中按键和灯光各差 1172、3174 像素，其余五张为零，与 `docs/lighting-031.md` 的历史结果一致。
- `cmp .build/r8/C.svg macos/Resources/KerisAP.svg` 相同。`package-verified.log` 记录挂载、签名、许可文件与包内容检查通过。在 `.build/r8/verified` 运行 `shasum -a 256 -c SHA256SUMS`，DMG 与 ZIP 均匹配。
- 追加复核 `page-views.js` 第 60 行与 `panel.js` 第 80 行。灯光预览只选取 `[data-logo-preview]`，不再误选查新按钮。`light-entry-red.log` 记录进入偏好页时设置空节点的 hidden 属性失败，`light-entry-green.log` 记录 4 项回归通过。前述全量测试与初次打包均在此修复之前。
- 通过 Python 的 `zipfile` 核对初次 ZIP，构建号为 8，图标与仓库一致，`NOTICE.txt`、`THIRD-PARTY.txt` 均存在。初包的 `app.js` 尚无 `data-logo-preview`，已提醒主线重新构建、打包和验证。
- `menu-check.log` 新增菜单动作和退出取消验证通过。`final-build.log` 显示重建的构建 8 通过移位签名检查，应用内 `app.js` 已包含修复。新归档的验收由主线记录。
- 除文件比对及校验外，只读复核实现与现有证据。未运行图形程序，未访问网络或实物设备。
