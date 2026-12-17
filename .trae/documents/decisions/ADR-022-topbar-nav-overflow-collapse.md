# ADR-022：`TopbarNav` 按可用宽度折叠溢出条目

- 状态：已采纳
- 日期：2026-12-17
- 仓：fewbie-starter
- 关系：扩展 ADR-021（`showLabels`），取代其“溢出菜单归宿主”的口径
- 触发：crewbie-web 顶栏在空间不足时出现横向滚动条；用户要求进入下拉折叠区，并判定折叠行为应上收框架

## 背景

ADR-021 把 `TopbarNav` 定为跨宿主导航原子，但把溢出处理留给宿主：框架只提供尾部 `children` 插槽，ADR-021 的 cross-host 表也写着“溢出菜单：宿主决定”。

结果是两个宿主各自处理，且都不可移植：

- crewbie-web 在 `TopbarNav` 上传 `className="overflow-x-auto"`，空间不足时出现横向滚动条；用户明确否定这种形态。
- nightwatch-frontend 用固定条数切分（前 5 条渲染、其余进自建 Popover）。条数阈值与条目文字宽度无关，中文与英文标签宽度不同、条目数量随权限组变化，固定阈值必然在某些视口下要么过早折叠、要么溢出。

“导航放不下时收进下拉”属于导航原子的呈现职责，不属于宿主的业务逻辑；条目本身由宿主按权限过滤后传入，折叠不改变可见性判定。因此该行为必须由框架唯一实现。

## 候选方案

| 方案                 | 做法                                                 | 结论                                                                           |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| A 保持宿主实现       | 各宿主自己测量或按条数切分                           | **否决**：crewbie-web 已退化为横向滚动；固定条数阈值与标签宽度无关，必然漂移   |
| B 框架按固定条数折叠 | `TopbarNav` 增加 `maxVisible` 参数                   | **否决**：与 nightwatch 现有阈值同类，标签宽度与语言无关性无法成立             |
| C 框架按实测宽度折叠 | `TopbarNav` 测量自身可用宽度，放不下的条目进尾部下拉 | **采纳**：行为唯一、与标签宽度和宿主无关；宿主只提供条目与溢出菜单的无障碍名称 |

## 决策

1. `TopbarNav` 拥有溢出折叠：`nav` 为 `min-w-0 flex-1 overflow-hidden`，即导航占用顶栏中品牌与尾部动作之外的剩余宽度；它按 `clientWidth` 与条目实测宽度（含 `gap` 与尾部内容宽度）计算可见条数，其余条目渲染进尾部 `Ellipsis` 下拉。导航必须是顶栏行的直接子元素，宿主不能再把它包进内容宽度的容器，否则可用宽度没有确定来源。
2. `TopbarNav` 新增必填属性 `overflowLabel`（溢出触发器的无障碍名称），文案仍由宿主按 i18n 提供；框架不携带副本。
3. 条目与尾部宿主内容保持固有宽度（`shrink-0`）。此前条目可被子容器挤压，测量宽度与实际渲染宽度不一致。
4. 被折叠的条目保持挂载但 `position: absolute; visibility: hidden`：既不占据行内空间、不可聚焦、不进无障碍树，又保留固有宽度，使下一次测量不需要额外的隐藏副本。
5. 折叠由 `useLayoutEffect` 在绘制前完成，`ResizeObserver` 监听导航与尾部内容尺寸，`window resize` 覆盖 `showLabels` 文字在 `sm` 断点开关导致的宽度变化。
6. 折叠计算抽成纯函数 `computeVisibleCount`，作为该规则的可测试不变量。
7. 尾部 `children` 插槽保留，用于额外动作；它作为保留宽度参与计算，不再承担溢出职责。

## Cross-host check

| 维度         | 框架层（fewbie-starter）                       | crewbie-web            | nightwatch-frontend | 未来宿主 |
| ------------ | ---------------------------------------------- | ---------------------- | ------------------- | -------- |
| 溢出折叠     | `TopbarNav` 唯一实现                           | 继承                   | 继承                | 继承     |
| 溢出菜单文案 | `overflowLabel` 由宿主传入                     | `shell.moreNav`        | `ariaMoreNav`       | 宿主自备 |
| 尾部插槽     | 支持，参与宽度计算                             | 未使用                 | 迁移后不再自建溢出  | 按需     |
| 横向滚动     | 不提供                                         | 删除 `overflow-x-auto` | 原本没有            | 不提供   |
| 条目顺序     | 保持宿主传入顺序                               | 不变                   | 不变                | 不变     |
| 回滚         | 删除测量逻辑与触发器，恢复 `overflow` 交给宿主 | 恢复 `overflow-x-auto` | 恢复固定条数切分    | —        |

## 影响

- 两个宿主的导航在空间不足时统一折叠为下拉，不再出现横向滚动条或被裁掉且无法访问的条目。
- `overflowLabel` 为必填属性，宿主必须补一次文案参数（编译期强制）。
- nightwatch-frontend 的固定条数切分（前 5 条 + 自建 Popover）随同一轮模板同步删除，宽视口下会显示此前被阈值隐藏的条目；条目仍按权限组过滤，不改变访问控制。
- 被折叠条目保留在 DOM 中但不可聚焦、不进无障碍树，键盘与读屏用户经溢出菜单访问。
- 框架文件随 `fewbie template update` 同步，基线 digest 只经 CLI 重算（ADR-010 第 1 条）。

## 验证

- fewbie-starter：`computeVisibleCount` 覆盖“全部放得下 / 放不下时保留触发器宽度 / 计入尾部内容 / 一条都放不下”四种情况；`npm run check:structure`、`npm test`、`npm run format:check`、`npm run lint`、`npm run build`、`npm run check:template` 全绿。
- crewbie-web 与 nightwatch-frontend：`fewbie template update` 后 `check:structure`、`format:check`、`lint`、`build` 全绿；窄视口下导航折叠为下拉且无横向滚动条。
