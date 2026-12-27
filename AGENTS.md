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
