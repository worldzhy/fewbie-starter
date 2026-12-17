# ADR-019：共享安全路径谓词

- 状态：已采纳
- 日期：2026-12-09
- 仓：fewbie-starter
- 触发：nightwatch-frontend 复用审计发现两个宿主与 account-access 各维护一份路径安全判断

## 背景

`isSafeInternalPath` 与 `isSafeExternalUrl` 是多个导航、下载和 OAuth 回调共用的安全边界。nightwatch-frontend 与 crewbie-console-frontend 的宿主实现相同，account-access 的 OAuth 回调又保留了一份较短的内部路径判断。三份实现会对控制字符、反斜杠、协议相对地址和长度限制产生独立演进，调用方无法确认自己使用的是哪一套规则。

该逻辑不包含任何宿主业务概念，也不属于账户登录状态机；只把它留在 account-access 会迫使其他导航与下载场景继续复制。

## 候选方案

| 方案 | 做法                                                       | 结论                                       |
| ---- | ---------------------------------------------------------- | ------------------------------------------ |
| A    | 保留宿主与模块各自实现                                     | 拒绝。安全规则继续漂移，复用问题没有解决   |
| B    | 把谓词放进 account-access，其他场景复制或依赖该模块        | 拒绝。通用导航与下载不应依赖账户访问模块   |
| C    | 在 fewbie 框架提供两个纯函数，宿主与 registry 模块统一引用 | 采纳。规则只有一份，且不引入宿主运行时依赖 |
| D    | 宿主保留本地实现，仅增加跨仓同步检查                       | 拒绝。检查只能发现差异，不能消除多份真源   |

## 决策

1. 在 `src/fewbie/framework/security/safe-path.ts` 提供 `isSafeInternalPath(value: string | null | undefined)` 与 `isSafeExternalUrl(value: string | null | undefined)` 两个纯函数。
2. 以两个宿主当前的完整规则为唯一行为基线：站内路径必须是非空、长度不超过 2048、无控制字符与反斜杠、以单个 `/` 开头的字符串；站外地址只允许 `http` 与 `https` 协议。
3. nightwatch-frontend、crewbie-console-frontend 与 account-access 删除本地实现，所有调用点直接引用框架路径，不保留再导出兼容层。
4. 框架行为测试覆盖空值、控制字符、反斜杠、协议相对地址、超长路径、合法站内路径，以及站外协议的允许与拒绝分支。registry 现有 OAuth 回调测试继续固定调用结果。
5. 框架基线清单只由 `fewbie template update --template-path .` 生成；两个宿主通过 `fewbie template update` 获取新文件，不手工编辑框架同步文件。

## Cross-host check

| 维度     | 框架层（fewbie-starter）                     | 宿主与 registry 使用方                       |
| -------- | -------------------------------------------- | -------------------------------------------- |
| 接口签名 | 两个接收可空字符串、返回布尔类型谓词的纯函数 | 不包装、不改签名                             |
| 安全规则 | 唯一实现与行为测试                           | account-access 获得与宿主一致的完整校验      |
| 业务依赖 | 不包含 Nightwatch、crewbie、OAuth 或路由名称 | 宿主继续决定每个调用点的安全回退路径         |
| 可移植性 | 任意 fewbie 宿主和 registry 模块可导入       | 不依赖 next、React、宿主 API 或会话设施      |
| 回滚     | 删除框架导出                                 | 各使用方需恢复本地实现，因此回滚必须跨仓协调 |

## 影响

- fewbie-starter 新增共享实现与测试，并刷新框架基线。
- fewbie-modules 的 account-access 与测试 harness 改用框架实现。
- nightwatch-frontend 与 crewbie-console-frontend 更新模板后机械替换导入并删除本地副本。
- 后续路径安全规则只需在框架层修改一次，所有已同步宿主与模块获得同一行为。

## 验证要求

- fewbie-starter：框架行为测试、结构检查、格式检查、模板检查、构建。
- fewbie-modules：account-access 回调测试、契约与类型检查、格式检查。
- 两个宿主：相关路径测试或全量测试中的对应用例、静态检查、格式检查与构建。
