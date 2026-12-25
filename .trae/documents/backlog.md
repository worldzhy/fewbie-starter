# Backlog

Unfinished engineering tasks. Completed items are deleted (git history is the archive).

来源标记：`[安全评审 round3 2026-10-31]` 指 devbie 仓 `.trae/documents/expert-review-2026-10-31-round3.md`（已入库）。本仓条目由 2026-11-02 二次取证拆 ID 入账。

## 治理残余

（已全部关闭：G4-5 Dockerfile 推 `e06a9e6`，G4-6 smoke test + Node 原生 runner 推 `e8b907d`（统一 fewbie-starter 与 newbie-starter 测试栈），ci.yml timeout-minutes 推 `35eb3bb`。）

## 组件体系评审 round1 残余（2026-11-21，台账 `.trae/documents/findings.md`）

（已全部关闭：CLI 1.12.0 发布后 `check:template` 绿——2026-11-22 用 `1.12.0` 重跑通过；`digest` 字段已随 `.fewbie/framework.json` 落地。）

## R110-10 属性字符串门禁（2026-12-25 入账，来自 nightwatch-frontend）

（已关闭：`noStrings: true` 评估为模板 171 条告警、绝大多数是 `className`/`variant`/`href` 等非文案属性，不可全局启用；改为模板 `eslint.config.mjs` 的本地规则 `r7/no-copy-attributes`——只查 `title`/`subtitle`/`placeholder`/`alt`/`label`/`description`/`retryLabel`/`aria-*` 等文案属性，放行 URL、ARN、路径、单 token、逗号 token 与时区等技术值，测试夹具豁免；`scripts/eslint-rules.test.mjs` 补 5 组断言，基线已重生成，经 `template update` 下发宿主。）
