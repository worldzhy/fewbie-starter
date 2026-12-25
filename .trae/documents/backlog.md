# Backlog

Unfinished engineering tasks. Completed items are deleted (git history is the archive).

来源标记：`[安全评审 round3 2026-10-31]` 指 devbie 仓 `.trae/documents/expert-review-2026-10-31-round3.md`（已入库）。本仓条目由 2026-11-02 二次取证拆 ID 入账。

## 治理残余

（已全部关闭：G4-5 Dockerfile 推 `e06a9e6`，G4-6 smoke test + Node 原生 runner 推 `e8b907d`（统一 fewbie-starter 与 newbie-starter 测试栈），ci.yml timeout-minutes 推 `35eb3bb`。）

## 组件体系评审 round1 残余（2026-11-21，台账 `.trae/documents/findings.md`）

（已全部关闭：CLI 1.12.0 发布后 `check:template` 绿——2026-11-22 用 `1.12.0` 重跑通过；`digest` 字段已随 `.fewbie/framework.json` 落地。）

## R110-10 属性字符串门禁（2026-12-25 入账，来自 nightwatch-frontend）

- [ ] `react/jsx-no-literals` 只传 `allowedStrings`，插件仅在 `noStrings: true` 时检查 JSX 属性字符串——`aria-label="…"`、`title="…"`、`placeholder="…"` 等硬编码文案可绕过 R7 门禁。需在模板 `eslint.config.mjs` 打开属性检查（评估 `noStrings: true` 对模板与宿主现有代码的告警面，必要时先清理或加白名单），再经 `fewbie template update` 下发各宿主。
