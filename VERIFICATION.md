# 工作树验证与交接

在当前工作树的 `second/` 中运行，首次执行 `npm ci`。Node 24 可直接运行仓库的 TypeScript 测试。浏览器检查默认使用本机 Chrome。以下三项仅验证 PJG，保持 `YINENG_DEVICE` 未设置或为 `pjg-10`。

| 入口 | 验证范围 |
| --- | --- |
| `npm run verify` | 根据当前原件和标定重新生成装配，执行严格类型检查与 Node 回归。无需手工复制其他工作树的装配包 |
| `npm run verify -- browser` | 含快速检查，另外启动本工作树自己的临时 Vite 服务。工具装卸用真实鼠标和模拟触屏并跳过 CAD 绘制。分镜采样、开门引导、开发短课与完整课程内容检查、跟练均绘制模型 |
| `npm run verify -- release` | 从源码重新构建、运行 Node 测试，用本次 dist 做离线加载和失败恢复、桌面与小屏布局、教学和摇把验证。带开发参数访问生产包时也不能启用调试接口 |

三个入口各自独立。每次生成新的 `.visual/verify-*/`，保留每步日志、截图及 `report.json`。报告包含 Git 版本、工作区是否有改动、Node 环境、源模型与标定摘要、步骤和退出码。任一步失败会停止并返回非零结果。临时 Vite 服务只绑定本机随机端口，结束时关闭。不要在同一工作树内同时启动两次资产生成或打包。原生宿主、实机触屏和性能仍需分别验证。

## D2 交替构建

同一工作树依次执行，任一步失败先保留日志。两次 release 各自记录报告目录。

```sh
npm run verify -- release &&
npm run verify:specimen &&
npm run verify -- release &&
npm run verify -- browser
```

`verify:specimen` 内部选定样件并构建。它检查 `dist-specimen/` 仅含 HTML、JS，排除 PJG 标识、装配引用和接地工具，再从本地文件模拟离线站点，断言无教学、电流、小车和机构入口，点中中心轴且拖动改变画面。截图仅在内存比较，另存终端输出作为证据。它不检查 PJG 包。两次 release 均核对 `dist/generated/assembly.bin` 存在、页面无样件内容，结合离线截图确认 PJG 正常启动。另查生产页带 `?course=door` 仍有十章。

原生仅 PJG。按 [README](README.md) 分别打包，在 Windows、Android 上断网冷启并复查拾取、教学和恢复，记录宿主版本、产物摘要与结果。未运行的项目明确标注。

## PJG 单独复查

复用对应工作树的服务。使用 `npm run dev -- --port 4210` 和 `npm run preview -- --port 4211` 可覆盖默认端口。服务默认对局域网开放。先检查端口归属，分配见 [AGENTS.md](AGENTS.md)。以下是验证工作树的示例。

```sh
VIEWER_URL=http://127.0.0.1:4210/ node tests/manual-tools-browser.mjs
VIEWER_URL=http://127.0.0.1:4210/ CHAPTERS=01 STEPS=01.1 node tests/teaching-frames.mjs
VIEWER_URL=http://127.0.0.1:4210/ GUIDE_RENDER=1 node tests/door-guide-browser.mjs
VIEWER_URL=http://127.0.0.1:4211/ node tests/orbit-browser.mjs
```

独立截图默认写入 `.visual/` 下的独立目录，`SHOTS` 可指定其他输出目录。显式复用同一目录会覆盖同名文件。单独运行时，`teaching-browser.mjs` 与 `crank-browser.mjs` 在未传 `VIEWER_URL` 时走离线 dist。组合验证会清除这些外部覆盖值。

开发服务器上的 `?verify=manual` 提供拾取点查询，`?verify=lesson` 由测试控制教学时钟并提供教学状态与错误场景注入。它们仅供开发验证显式启用，不用于正常练习。测试保持真实的 Playwright 指针操作和实际模型拾取，分镜检查使用播放器实际的推进方法。未带参数的开发页保留正常时钟。

## A2 桌面嵌入资源

在启用 Windows 互操作的 WSL 中运行 `npm run build:desktop`，随后运行
`bash tests/verify-desktop.sh`。后者核对正常产物，并临时编译交换了
`index.html` 与 `render-licenses.txt` 内容的 EXE，预期拒绝并指出 index.html。

仅对可信、本次构建的 EXE 使用 `tools/verify_delivery.py`。它会执行
`--web-manifest`，在启动 Wails 前读取实际 embed.FS 并从标准输出返回
路径到 SHA-256 的 JSON 映射。无法执行或未收到有效清单时校验失败。
旧版 EXE 不识别此参数，可能打开界面。

## 独立会话与工作树最小交接模板

开始前用 `git rev-parse --show-toplevel HEAD` 和 `git status --short` 核对位置、基线与已有改动。每个会话只操作约定范围，服务与证据留在所属工作树。

```text
任务编号 / 会话职责 / 可改文件与排除项
工作树绝对路径 / 分支 / 基线 → 提交或未提交差异
设备与输入版本 / 开发和预览端口 / 服务归属及状态
复现命令与环境 / 通过、失败、跳过 / 报告、日志及截图路径
未验证项与风险 / 下一项依赖 / 合并顺序与冲突注意事项
```
