# ADR-023：`SectionTabs` 拥有分区导航与内容的间距

- 状态：已采纳
- 日期：2026-12-17
- 仓：fewbie-starter
- 触发：crewbie-web 与 nightwatch-frontend 的设置页标签栏与内容贴合，用户要求复用组件“加进来就正确显示”，不允许调用方逐个补间距

## 背景

`SectionTabs` 是跨宿主的分区导航原子，但它自身不声明与下方内容的间距，于是每个调用方各自补：

- crewbie-web 设置页：补 `mb-6`；
- nightwatch-frontend 设置页（`AccountSettingsTabs`）：没有补，标签栏与卡片贴合，成为可视缺陷；
- console-iam 各页：补 `mb-4`；
- nightwatch-frontend 应用面板（`panel-tabs`）：补 `mb-4`。

同一层导航出现 24px、16px、0 三种间距。零间距是可表达的，也就是“漏传一个类名就错”，这正是复用组件不该暴露的失败状态。

## 候选方案

| 方案                         | 做法                                                       | 结论                                                                                   |
| ---------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A 维持调用方传间距           | 每个页面自己声明 `mb-*`                                    | **否决**：漏传即贴合，已产生实际缺陷；同一层出现多个取值                               |
| B `SectionTabs` 默认声明间距 | 组件根节点带默认下边距，调用方不传；确需不同间距时显式覆盖 | **采纳**：默认即正确；`cn` 基于 tailwind-merge，后传的类覆盖默认值                     |
| C 间距收进 `PageShell`       | 由页面画布统一补                                           | **否决**：`PageShell` 是页面画布，不拥有页面内部的分区导航；没有标签栏的页面也会被牵连 |

默认值取 `mb-4`（16px），沿用 IAM 页与应用面板已经在用的档位；标题块到标签栏的 24px 仍由 `PageHeader` 提供，组件只负责自己与内容的间距。

## 决策

1. `SectionTabs` 根节点默认声明 `mb-4`，作为分区导航与下方内容的唯一间距来源。
2. 宿主与 registry 模块不再传 `mb-*`：crewbie-web 设置页、nightwatch-frontend 设置页、console-iam 各页、nightwatch-frontend 应用面板全部移除该覆盖。
3. 确需不同间距的调用方可以继续传 `className="mb-*"`；`cn` 的 tailwind-merge 保证覆盖结果确定，不依赖类名顺序。
4. 组件注释写明间距归属，避免后续再在调用方补。

## Cross-host check

| 维度     | 框架层（fewbie-starter）   | crewbie-web | nightwatch-frontend           | registry 模块        |
| -------- | -------------------------- | ----------- | ----------------------------- | -------------------- |
| 间距来源 | `SectionTabs` 默认 `mb-4`  | 不传        | 不传                          | 不传                 |
| 设置页   | —                          | 继承        | 继承（`AccountSettingsTabs`） | —                    |
| IAM 页   | —                          | 继承        | 继承                          | console-iam 各页不传 |
| 覆盖能力 | 保留 `className`           | 可用        | 可用                          | 可用                 |
| 回滚     | 去掉默认类，恢复调用方自补 | 恢复 `mb-6` | 恢复 `mb-6` / `mb-4`          | 恢复 `mb-4`          |

## 影响

- 设置页标签栏与内容由贴合变为 16px 间距；IAM 页与应用面板维持原有 16px，全站分区导航间距收敛为一个值。
- console-iam 模块的 5 个页面去掉 `mb-4`，属 registry 变更，需 registry-first 落地后宿主按 lock 基线同步。
- 框架文件随 `fewbie template update` 同步，基线 digest 只经 CLI 重算（ADR-010 第 1 条）。

## 验证

- fewbie-starter：`npm run lint`、`npm test`、`npm run build`、`npm run check:template` 全绿。
- fewbie-modules：console-iam 模块测试全绿。
- 两个宿主：`lint`、`build`、`check:structure` 全绿；浏览器实测设置页标签栏→内容 16px，IAM 页同样为 16px。
