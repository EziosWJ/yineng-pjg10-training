# 自由操作 · 实现顺序

需求见 [规格](FREE-MODE.md)，编号与跨模块接口见 [契约](FREE-MODE-CONTRACT.md)。以下为实施计划，未验收项不视为完成。

## 并行分工

| 任务 | 独占改动范围 | 开发顺序 |
|---|---|---|
| A 快照与布局 | index.html、src/ui.css、src/course.ts、新建 src/free-snapshots.ts、tests/free-snapshots* | P0 右侧面板、分组与预设、适配窄屏。由 HTML 加载模块，监测选项准备完成。保留原控件 ID |
| B 实物交互与集成 | src/devices/pjg-10/main.ts、src/assembly.ts、src/service.ts、新建交互模块、tests/free-interaction* | P0 检修架、连接、外抽手势与复装。P1 工具拾取、接入电气反馈和特写。P2 高亮与触摸提示 |
| C 机构与电气 | src/motion.ts、src/player.ts、src/current.ts、tests/free-motion* | P0 双把回归、支撑与连接闭锁、连续外抽接口。P1 按钮和流光判定、工具状态回归 |

各任务从现有工作区增量修改，不覆盖已有变更。A 不改 main.ts，B 不复制 C 的校验，C 不依赖新界面。按契约直接并行开发，先用各自测试验证接口。共享 4182 开发服务，遵守 AGENTS.md。

## 集成验收顺序

1. P0 先验证 F01–F05。每个快照与同路径手动到位的机械姿态一致。缺一个连接、行程中断、复装和逆向收纳均测试。
2. P1 验证 F06–F08。分别检查有电、断电、旋钮转动、联锁拒绝、手分和回弹。未核实项标记为示意或待确认。
3. P2 检查操作点可发现性、受阻提示、触屏和相机争用。用 Playwright 验证快照与徒手操作两条完整路径，复测演示 01、02、03、04A、04B、05–08。
4. 在 second 运行 node_modules/.bin/tsc --noEmit 和 npm test，记录通过项、未验证场景及原因。并行开发期间的局部通过不等于集成通过。
