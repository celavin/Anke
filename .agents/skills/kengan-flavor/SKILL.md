---
name: kengan-flavor
description: >-
  通过无状态 CLI 从代码端批量或按角色提取《平行世界的拳愿淘汰赛》已有角色的特性/技能名与风味文本（剥离规则正文以节省上下文）。
  当用户要求编写、重写、补全或优化角色的风味文本（flavor）时使用。
---

# 拳愿风味文本语感采样技能

编写或修改任何角色的风味文本（`flavor`）前，**不要凭空套用规则或模板**，先调用无状态 CLI 拉取原著 32 强（或气质相近角色）的真实样本，自行体会语感、节奏与分寸。

## 常用命令（在 `app/` 目录执行）

```powershell
# 1. 拉取原著 32 强全部风味文本（默认，约 250 行，最纯粹的语感基准）
node scripts/flavor-cli.mjs

# 2. 按角色池拉取（kat32 / omega / extra / all）
node scripts/flavor-cli.mjs --pool omega
node scripts/flavor-cli.mjs --pool all

# 3. 指定一个或多个角色（支持 ID、中文名或模糊匹配；会自动标出空项）
node scripts/flavor-cli.mjs --fighters 黑木,初见,加纳
node scripts/flavor-cli.mjs --fighters kuroki,hatsumi,gojo

# 4. 批量拉取时同时显示尚未填写风味文本的条目
node scripts/flavor-cli.mjs --pool all --include-empty
```

## 工作流

1. **先采样**：运行 `node scripts/flavor-cli.mjs`（全量 `kat32` 或按目标角色气质用 `--fighters` 拉取 3～6 名对标角色），直接从真实样本中把握语感。
2. **先看现状**：若为既有角色改写，用 `--fighters <目标角色>` 查看其现有条目与留空项。
3. **落盘同步**：确认文案后，修改 `app/src/fighters/<id>.ts` 中的 `flavor` 字段；若属托管角色卡，执行 `npm.cmd run sync-cards` 同步导出至 `角色卡/*.txt`。
