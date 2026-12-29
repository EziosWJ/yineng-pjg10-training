# PJG 项目开发约定

这是 PJG-10(6) 生产项目。通用能力进入 `yineng-3d-engine`，本仓库只保留 PJG 设备实现、动作约束、模型绑定、课程、题库、面板和发布配置。

## 代码边界

- 能脱离 PJG 型号成立的视图、教学和调度能力应先提交到 Engine。
- 只涉及 PJG 机构、闭锁、标定、课程或界面的代码留在本仓库。
- Engine 通过 `.engine` 子模块使用，产品代码不得直接修改子模块内容。
- 修改通用能力时先在 Engine 分支开发和验证，合并后再升级 `.engine` 指针。
- 模型、CAD、视频和现场照片通过 `assets.lock.json` 与 GitHub Release 获取，不提交 Git。

## 日常命令

```sh
npm ci
npm run assets:fetch
npm run dev -- --host 0.0.0.0 --port 4182
npm test
npm run build
```

升级 Engine 后执行 `git submodule update --init`，检查 `.engine` 指向的提交，重新运行素材、构建和完整回归。交接必须写出 Engine 提交、资产版本、验证命令、报告路径和未验证项。

不要把未经验证的设备抽象反向塞回 Engine。新设备先在独立产品或样件中验证，确认复用后再提取通用能力。

## second 工单与交付

本仓库对应反馈项目 `second`，应用仓库是 `EziosWJ/yineng-pjg10-training`。主目录为 `~/projects/yineng-pjg10-training`。在派发工作树中使用当前目录，不要切回主目录改代码或使用旧的 yineng/second。

涉及反馈、已确认工单、派发开发、提交复核或应用发布草稿时，先读 [.agents/skills/feedback-workflow/SKILL.md](.agents/skills/feedback-workflow/SKILL.md)。从仓库根目录执行以下只读查询，按需加 `--id 工单号` 或 `--status pending`。

```sh
python3 .agents/skills/feedback-workflow/scripts/tickets.py --project second
```

- 脚本直接读取 Paseo 用户设置中的看板地址、项目映射和凭据。不要输出设置文件或令牌。插件源码及配置工具在 `~/projects/feedback-system/paseo-feedback-plugin`，技能源在其中的 `skills/feedback-workflow`。
- 插件从映射主目录的 `.feedback/workflow.yaml` 读取策略。自动派发只处理指定工单，遵守派发提示的限制。人工核对时优先检查处理中和待复核队列，按工单给出目标提交、复现与回归证据。提交代码、回写、创建发布草稿分别按用户授权执行。
- 核对联锁、课程和模型时参照 TEACHING.md、DOOR-INTERLOCK.md、MODEL-V2.md 和 src。新工作树先检查 .engine、Node 24 和锁定素材，按 README 初始化。不要覆盖尚未备份的标定修改。
- 应用版本取 package.json 并核对 desktop/wails.json、mobile/android/app/build.gradle 和界面。反馈表单 V2 和 pjg10-assets-* 素材标签都不能用作应用版本。先查目标仓库现有应用草稿，禁止修改素材发布。
- 发布前执行 npm test、npm run build 和 npm run verify -- release。按交付平台运行 npm run build:desktop（desktop/build/bin/ 下的 Windows EXE）或先 npm ci --prefix mobile 再 npm run build:android（mobile/build/ 下的调试 APK）。说明签名类型和未完成的设备验证。仅上传与目标提交一致的新产物，附 SHA-256。用户要求发布草稿时保持 GitHub Release 为 draft，回读确认后提供链接。
