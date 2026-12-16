# ADR-020：`TopbarShell` 拥有顶栏骨架与唯一内容内边距

- 状态：已采纳
- 日期：2026-12-17
- 仓：fewbie-starter
- 触发：crewbie-web 控制台页面偏窄且相对顶栏出现水平偏移；用户要求基于 fewbie 的站点基础状态与 nightwatch 一致

## 背景

nightwatch-frontend 的基础状态是：固定高度顶栏通栏、内容区通栏并只由 shell 提供内边距、没有画布宽度上限。crewbie-web 复用了这套结构，但宿主代码叠了三层容器，产生两类可视缺陷：

1. `ConsoleShell` 的 `main` 同时使用 `mx-auto` 与 `max-w-6xl`，而顶栏通栏：视口超过 1152px 后内容区居中、顶栏贴边，两者左边缘不再对齐。
2. 页面层再次声明宽度与内边距：`settings/layout.tsx` 套了第二个 `mx-auto max-w-4xl px-6 py-8` 的 `main`，任务详情页在 `PageShell inset="none"` 上又加 `mx-auto max-w-4xl p-6`。窄画布被二次居中，左右留白从 24px 变成约 62px。

两边框架文件当时逐字节相同（`page-shell.tsx`、`sidebar-shell.tsx` 与 fewbie-starter 全等），`fewbie template update --check` 为绿，因此这不是模板版本落后，而是框架缺少“顶栏基础状态”这一层：`SidebarShell` 只覆盖 account-level 侧栏布局，顶栏布局由每个宿主各自手写，重复实现后必然漂移。

`PageShell` 的 `inset` 语义也缺少约束：`platform` 表示由页面补内边距，但它不知道外层 shell 是否已经补过，于是“shell 有内边距 + 页面 inset=platform”会静默叠成双层内边距，nightwatch-frontend 当前正处于这个状态（`main` 有 `px-4 sm:px-6 lg:px-8`，页面又传 `inset="platform"`）。

## 候选方案

| 方案                                                    | 做法                                                                      | 结论                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| A 只修宿主                                              | crewbie-web 自己把 main 改为通栏、删掉嵌套容器                            | **否决**：下一个宿主会再次手写顶栏并重复同样的偏移；框架仍无基础状态                          |
| B 新增 `TopbarShell`，内边距由页面显式改 `inset="none"` | 框架提供骨架，宿主逐页移除内边距                                          | **否决**：合法性依赖每个页面记得改，双层内边距仍是可表达状态，nightwatch 已有页面违反         |
| C 新增 `TopbarShell` 并声明内边距归属                   | 骨架拥有通栏 main 与内边距，通过上下文告诉 `PageShell` “本层已提供内边距” | **采纳**：基础状态由框架唯一实现；双层内边距在 `TopbarShell` 内不可表达，宿主页面无需逐页适配 |

## 决策

1. 在 `src/fewbie/framework/shell/` 新增 `TopbarShell`，拥有顶栏基础状态：
   - 顶栏 `sticky top-0 z-30 h-14 border-b`，宿主内容作为 `header` 插槽渲染在 `flex h-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8` 内，与内容列共用同一水平内边距；`headerClassName` 供宿主叠加品牌色 token。
   - 内容列 `main` 为 `min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8`，**不设画布宽度上限、不居中**，使顶栏与内容区左边缘一致；`min-w-0` 沿用 ADR-016 的宽表格约束。
   - 采用 sticky 而非 fixed：顶栏占据文档流，内容区不需要 `mt-14` 补偿，偏移量不会出现第二处来源。
2. `TopbarShell` 通过 `ShellInsetProvider` 声明“本层已提供内容内边距”。`PageShell` 读取该上下文：外层已提供时不再追加 `px-6 pb-8`，`inset` 属性在此时不产生第二层内边距。`SidebarShell` 的 `main` 没有内边距，不声明归属，页面继续由 `PageShell` 补内边距，行为不变。
3. 需要窄阅读列的页面自己拥有局部宽度（如设置表单的 `grid max-w-3xl`），并左对齐于内容列，不再整页二次居中。
4. fewbie-starter 参考首页去掉居中画布（`width="default"` 改为默认 `full`），使新建站点的默认基础状态就是通栏 + 单层内边距。
5. R5 门禁扩展：嵌套 `layout.tsx` 手写顶栏骨架（`sticky top-0` 或 `fixed inset-x-0 top-0`）而未渲染 `TopbarShell` 时失败，与侧栏规则对称。
6. 宿主通过 `fewbie template update` 获得该骨架；顶栏内的品牌、导航、账号菜单、通知等仍是宿主内容，放入 `header` 插槽，框架不感知导航模型。

## Cross-host check

| 维度     | 框架层（fewbie-starter）                                    | 宿主层（crewbie-web / nightwatch-frontend / 未来宿主） |
| -------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| 顶栏骨架 | `TopbarShell` 唯一实现                                      | 渲染 `TopbarShell`，只提供 `header` 内容               |
| 内容宽度 | 通栏、无上限                                                | 继承，不再手写 `max-w-*` 居中                          |
| 内边距   | main 提供一次，上下文阻止 `PageShell` 再补                  | 页面无需改 `inset` 即不会双算                          |
| 窄阅读列 | `PageShell width="default"` 仍可显式选择                    | 表单等局部容器自行 `max-w-3xl` 并左对齐                |
| 侧栏布局 | `SidebarShell` 不变（不声明内边距归属）                     | account-level 布局行为不变                             |
| 回滚     | 删除 `TopbarShell` 与上下文，`PageShell` 回到无条件补内边距 | 宿主恢复自写顶栏，R5 顶栏规则一并回滚                  |

## 影响

- nightwatch-frontend 与 crewbie-web 的顶栏宿主代码收敛为“插槽内容 + 一条 `<TopbarShell>`”，基础状态不再随宿主漂移。
- nightwatch-frontend 现有页面的 `inset="platform"` 在其 shell 迁移到 `TopbarShell` 后自动变为单层内边距，左右留白从约 48px 收为 32px（lg）；这是本 ADR 有意接受的视觉变化。
- 框架新增一个跨宿主契约组件，属于模板基线变更，需 `fewbie template update` 同步；基线 digest 只经 CLI 重算（ADR-010 第 1 条）。

## 验证

- fewbie-starter：`npm run check:structure`、`npm test`、`npm run format:check`、`npm run build`、`npm run check:template` 全绿；`topbar-shell` 的内边距归属由框架测试覆盖。
- crewbie-web：`fewbie template update` 后设置页与任务详情不再嵌套第二层宽度；1440px 视口下顶栏与内容区左边缘一致，`main` 无 `max-width` 上限。
