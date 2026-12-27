# 接入新设备

[计划 D2](ENGINEERING-PLAN.md) 用本地法兰几何验证共用启动、观察、拾取和独立出包。D3 要等真实设备资料到位。当前每个 Vite 进程选择一个设备，未知 ID 会报错。

| YINENG_DEVICE | 页面与入口 | 资源与输出 |
| --- | --- | --- |
| `pjg-10`（默认） | 根 `index.html`、`src/devices/pjg-10/main.ts` | `public/` → `dist/`，支持 Web、Windows 和 Android |
| `specimen` | `src/devices/specimen/` 下的 `index.html` 和 `main.ts` | 内置法兰盘、中心轴和六个螺栓，无公共资源目录，仅 Web，输出 `dist-specimen/` |

在设备工作树的 `second/` 运行，端口按 [AGENTS.md](AGENTS.md) 调整。开发和预览分别启动，切换设备时重新启动自己的进程。环境变量只作用于当条命令。

```sh
YINENG_DEVICE=specimen npm run dev -- --port 4240
YINENG_DEVICE=specimen npm run build
YINENG_DEVICE=specimen npm run preview -- --port 4241
```

## 最小观察入口

1. 在 `tools/device.mjs` 注册唯一 ID、`entry`、`html`、独立 `outDir` 和 `publicDir`。无静态资源时设 `publicDir: false`，省略 `prepare`。省略 `html` 会沿用 PJG 页面。
2. 参照 [样件页面](src/devices/specimen/index.html) 保留 `#loading` 内的 strong 和重试按钮、header、main、`#viewport`，加载 `/src/startup.ts`。Vite 将 `@device` 指向入口。按 [类型声明](src/app/device.d.ts) 导出异步 `run(stage)`，上报阶段，完成首帧再返回，失败向上抛出。
3. 参照 [样件入口](src/devices/specimen/main.ts) 用 `createViewport` 建视图，为 `createPicker` 提供网格、部件标识、包围盒与索引范围。核对缩放、旋转、点击和拖动区分。仅展示已实现的能力。型号、面板、机构和课程留在设备侧，`src/platform/` 不反向引用设备。
4. 参照 [边界测试](tests/device-boundaries.test.mjs) 和 [离线测试](tests/specimen-browser.mjs) 为新 ID 增加断言，检查包内容、无外部请求、可拾取和无空入口。按 [验证与交接](VERIFICATION.md) 交替构建并回归 PJG，新增设备另配对应测试。

## 真实设备试接入

- 先收集原件版本与摘要、装配树、单位和坐标系、照片及操作证据。建立稳定部件 ID 与源节点对应表，核对尺度、层级和拾取后再做动作。
- 需要装配时在 `tools/devices/<id>/` 实现生成脚本，将 `prepare` 配为相对 `tools/assets.mjs` 的模块路径。`tools/assets.mjs` 在开发启动及构建前调用它。可复用 `tools/assembly-pack.mjs` 和 `tools/encode.mjs`。独立存放标定、报告和发布资源，离线按相对路径加载。校验失败指出设备和文件。保留 PJG 双 GLB 摘要、旧模型配对及 3,013 实例校验。
- 配置生成脚本时同时声明 `inputs` 正则，匹配相对 `second/` 的输入路径（统一使用 `/`）。包含模型、标定与生成器，排除输出文件，防止重复触发。Vite 通过 `tools/assets.mjs` 重建所选设备。验证更新只刷新目标设备。
- 先标定一组有证据的轴线、行程、初态和闭锁，再接一节课。参考 `src/devices/pjg-10/` 的 operations、teaching 和 door-course。开发短课沿用 PJG 第 01 章。区分实测、示意与待核实项，记录平台改动、复用点、重复人工步骤及返工原因。
