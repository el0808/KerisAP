# Standards 审查进展

- git diff --merge-base baseline 和 git log baseline..HEAD --oneline 均为空，按 git ls-files --others --exclude-standard 所列新增项目审查。
- 已检查只读传输、Web 桥接、状态发布、前端呈现、基线测试和打包路径。以现成包内诊断器匿名回放，直接调用前端 project 核实超时原因。未启动 GUI、访问硬件、重新构建或重跑截图。
- 完成。审查时记录 2 个规范问题及 4 个需判断的异味。证据和复现命令见 issue.md，修复和复验由主线跟踪。
