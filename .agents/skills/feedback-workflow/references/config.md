先定位含 tools/config.ts 的 paseo-feedback-plugin 目录和目标项目根目录。阅读目标仓库的 README、产品文档、现有 .feedback 配置和本地变更。沿用已发布的项目 ID，核对它与 Paseo 项目仓库映射一致。

1. 按插件 shared/ 下的 project.schema.json、form.schema.json、workflow.schema.json 生成或更新目标仓库 .feedback/ 中的同名 YAML。保留用户已设置的策略和字段键。产品版本使用字符串。
2. 从实际业务流程提取少量可回答的问题。标题、描述、附件、严重程度和提交人由看板提供，不重复配置。选项用非空字符串，字段键唯一且含义稳定。检查公开标签与提示，移除内部路径和凭据。
3. 新项目默认手动分析、人工审核、通过后等待派发。仅在用户选择后启用自动审核、自动驳回或自动执行。说明策略会作用于已有待确认工单。分析提示词放在 .feedback/prompts/，按需列出本机可用技能。不要将工单内容写进策略。
4. 在插件目录执行以下命令，替换仓库路径和项目 ID。修复全部校验错误，报告字段、默认操作和行为变化。

```sh
npm run config -- check /path/to/project project-id
```

用户要求发布时，使用已配置的 BOARD_URL 与 API_TOKEN 环境变量。不要输出令牌。先预览，再用预览返回的当前版本替换 REVISION。首次发布版本为 0。发生版本冲突时重新对照远端变更。

```sh
npm run config -- preview /path/to/project project-id
npm run config -- publish /path/to/project project-id REVISION
```

重新读取看板元数据核对版本、字段和选项。只有表单会发布。工作流由插件从映射仓库读取。未发布时明确说明。
