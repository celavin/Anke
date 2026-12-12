---
name: kengan-flavor
description: >-
  通过无状态 CLI 从代码端批量或按角色提取《平行世界的拳愿淘汰赛》已有角色的特性/技能名与风味文本（剥离规则正文以节省上下文）。
  用于采样、对读或核查项目卡面文案。
---

# 拳愿风味文本语感采样技能

写作与维护见 [05 风味文本设计指南](../../../docs/05-风味文本设计指南.md)。CLI 只展示项目卡中的特性名、技能名和风味文本，适合对读初稿或核查现有条目。

## 常用命令（在 `app/` 目录执行）

```powershell
# 1. 拉取原著 32 强全部风味文本（默认，约 250 行）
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
