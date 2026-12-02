---
name: kengan-bracket-table
description: >-
  将《平行世界的拳愿淘汰赛》初次抽签（draw）结果格式化为分区 Markdown 对阵表，并自动对强角色加粗高亮。
  当用户要求展示淘汰赛抽签结果、生成首轮分区对阵表，或刚调用完 tourney-cli.mjs draw 需要向用户呈现首轮签表时使用。
---

# 首轮抽签对阵表格式化

在 `app/` 目录下将 `draw` 输出管道传入内置脚本，直接生成分区 Markdown（首行附带种子号，可直接复用推进）：

```powershell
node scripts/tourney-cli.mjs draw --preset kat32 --battle-damage | node ../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs
```

可选参数：`--bold "A,B"` 覆盖加粗名单；`--extra-bold "A,B"` 追加加粗；`--no-meta` 省略首行元信息。

## 格式模板（手填参考）

- 16/32 人按 `左半区 · A 区` / `左半区 · B 区` / `右半区 · C 区` / `右半区 · D 区` 拆表；8 人按 `左半区` / `右半区`；4 人单表。
- 仅加粗强角色名，不加粗括号内 HP（如 `**吴 雷庵**（28）`）；无血量时表头改为 `红方` / `蓝方`。

```markdown
左半区 · A 区

| 场次 | 红方（HP） | vs | 蓝方（HP） | 次轮去向 |
| :--- | :--- | :---: | :--- | :--- |
| `R1-M1` | 茂吉·罗宾逊（22） | vs | 御雷 零（18） | `R2-M1` |
| `R1-M2` | 坂东 洋平（24） | vs | **吴 雷庵**（28） | `R2-M1` |
```
