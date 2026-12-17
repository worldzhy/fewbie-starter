# ADR-021：`TopbarNav` 用 `showLabels` 同时支持纯图标与图标加文字

- 状态：已采纳
- 日期：2026-12-17
- 仓：fewbie-starter
- 触发：nightwatch-frontend 顶栏导航为纯图标，crewbie-web 为图标加文字；用户要求宿主通过参数选择形式

## 背景

`TopbarShell`（ADR-020）只提供顶栏骨架与 `header` 插槽，导航渲染仍由宿主手写：

- nightwatch-frontend：图标按钮 + Tooltip，选中态依赖外层 `[&_button[data-active=true]]` 类选择器，溢出条目另开 Popover。
- crewbie-web：图标 + 文字，文字在 `sm` 以下隐藏，选中态写在按钮自身的条件类名里。

同一件“顶栏导航长什么样”的事被两个宿主各写一遍，差异只应是表现形式，却连选中态样式和可访问性处理都不同。框架需要一个共用原子，把“是否显示文字标签”收成一个布尔参数。

## 候选方案

| 方案                     | 做法                                                          | 结论                                                                                               |
| ------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| A 新增 `TopbarNav` 原子  | 框架提供导航组件，宿主在 `header` 插槽里组合，传 `showLabels` | **采纳**：与 `SidebarShell` + `sidebar-chrome` 的既有分工对称；`TopbarShell` 不感知导航模型        |
| B 导航收进 `TopbarShell` | shell 增加 `nav` 与 `showLabels` 参数                         | **否决**：溢出菜单、权限判定、安全路径校验都是宿主逻辑，上移框架会让壳承担导航模型，或再开一层插槽 |
| C 两者都提供             | `TopbarNav` 为底层，`TopbarShell` 再包便捷参数                | **否决**：同一能力两套入口，框架表面积与维护面都变大                                               |

属性命名另评估过 `presentation: "icon" \| "icon-label"`：它没有指出变化维度是“标签是否显示”，且与 notification-center 已有的 `presentation`（渲染位置）同词不同义，因此改用单一维度的布尔 `showLabels`。

## 决策

1. 在 `src/fewbie/framework/shell/topbar-chrome.tsx` 新增 `TopbarNav` 与 `TopbarNavItem`，与 `sidebar-chrome.tsx` 平级。
2. `showLabels` 取值：
   - `false`（默认）：图标按钮，`aria-label` + Tooltip 承担可读名称（nightwatch-frontend 现状）。
   - `true`：图标 + 文字，文字从 `sm` 断点起显示，以下回退为纯图标（crewbie-web 现状）。
3. `TopbarNavItem` 只描述导航条目：`key`、`label`、`icon`、`active`，以及 `href`（渲染链接）或 `onSelect`（宿主自行处理选择，如安全路径校验后导航）。
4. 选中态样式由组件统一为 `bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary`，宿主不再写类选择器或条件类名。
5. `TopbarNav` 提供 `children` 尾部插槽，宿主的溢出菜单、额外动作渲染在同一 `nav` 内；溢出菜单的内容与交互仍归宿主。
6. `TopbarShell` 的 API 不变：导航仍是 `header` 插槽的一部分，宿主决定是否放、放哪里。

## Cross-host check

| 维度     | 框架层（fewbie-starter）              | nightwatch-frontend          | crewbie-web  | 未来宿主 |
| -------- | ------------------------------------- | ---------------------------- | ------------ | -------- |
| 导航渲染 | `TopbarNav` 唯一实现                  | `showLabels` 省略（`false`） | `showLabels` | 传参选择 |
| 选中态   | 组件内统一                            | 继承                         | 继承         | 继承     |
| 溢出菜单 | `children` 插槽                       | 仍由宿主渲染                 | 无           | 宿主决定 |
| 导航动作 | `href` 或 `onSelect`                  | `onSelect` + 安全路径校验    | `href`       | 二选一   |
| 小屏     | `showLabels` 为真时 `sm` 以下只留图标 | 不适用                       | 保持现状     | 同左     |

## 影响

- 两个宿主的导航 map 收敛为条目数组，不再各自维护按钮尺寸、Tooltip 与选中态。
- 纯图标形式保留 Tooltip 与 `aria-label`；图标加文字形式保留可见文字，可访问名称不依赖 Tooltip。
- 框架新增一个跨宿主原子组件，需 `fewbie template update` 同步；基线 digest 只经 CLI 重算（ADR-010 第 1 条）。

## 验证

- fewbie-starter：`npm run check:structure`、`npm test`、`npm run format:check`、`npm run build`、`npm run check:template` 全绿；`showLabels` 两种取值由框架测试覆盖。
- crewbie-web 与 nightwatch-frontend：`fewbie template update` 后导航外观不变，`check:structure`、`format:check`、`lint`、`build` 全绿。
