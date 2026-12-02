---
name: kengan-bracket-table
description: >-
  将《平行世界的拳愿淘汰赛》初次抽签（draw）结果格式化为分区 Markdown 对阵表，并自动对强角色加粗高亮。
  当用户要求展示淘汰赛抽签结果、生成首轮分区对阵表，或刚调用完 tourney-cli.mjs draw 需要向用户呈现首轮签表时使用。
---

# 拳愿淘汰赛首轮对阵表格式化技能

本技能用于将 `tourney-cli.mjs draw` 返回的抽签 JSON 快速整理为统一、易读的分区 Markdown 对阵表，并对强角色名进行加粗高亮。

## 快速用法（推荐：管道一键生成）

在 `app/` 目录下，直接将 `draw` 输出管道传入本技能自带脚本，即可零出错生成成品 Markdown（附带赛事元信息与强角色自动加粗）：

```powershell
# 原著 32 强（开启战损）
node scripts/tourney-cli.mjs draw --preset kat32 --battle-damage | node ../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs

# 拳愿正统动态池 + 自定义增删
node scripts/tourney-cli.mjs draw --preset kengan --exclude shen --include gojo --battle-damage | node ../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs

# 仅自定义覆盖强角色加粗名单（逗号分隔）
node scripts/tourney-cli.mjs draw --preset kat32 --seed 7fe27dd0 --battle-damage | node ../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs --bold "黑木 玄斋,加纳 咢,吴 雷庵"

# 在默认强角色名单基础上追加加粗角色
node scripts/tourney-cli.mjs draw --preset kat32 --seed 7fe27dd0 --battle-damage | node ../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs --extra-bold "阿古谷 清秋,大久保 直也"
```

> 若后续还需要基于本次 `draw` 的 `seed` 推进赛程，脚本首行会直接输出 `种子：\`<seed>\``，原样复用即可。

## 输出格式规范（手动填写模板）

若不调用脚本、由 Agent 直接填写，严格遵循以下样式：

1. **分区标题**：
   - 16/32 人赛制按半区与四分区拆成 4 张独立表格：`左半区 · A 区`、`左半区 · B 区`、`右半区 · C 区`、`右半区 · D 区`（纯文本独立成行，不加 `#` 避免标题过大）。
   - 8 人赛制拆成 2 张：`左半区`、`右半区`。
   - 4 人赛制合为 1 张：`首轮对阵`。
2. **表格结构（5 列）**：
   - 有血量数据时表头为 `| 场次 | 红方（HP） | vs | 蓝方（HP） | 次轮去向 |`，血量用全角括号紧跟角色名：`茂吉·罗宾逊（22）`。
   - 无血量数据时表头简化为 `| 场次 | 红方 | vs | 蓝方 | 次轮去向 |`。
   - `场次` 与 `次轮去向` 均使用行内代码包裹（`` `R1-M1` ``、`` `R2-M1` ``），`vs` 列居中对齐（`:---:`）。
3. **强角色加粗规则**：
   - **只加粗角色名，不加粗括号及血量**：`**吴 雷庵**（28）`。
   - 保持视觉克制（一般每届加粗占比控制在 25%~35% 左右）；若为全顶流明星局，仅加粗其中的 T0 核心。

### 模板示例

```markdown
左半区 · A 区

| 场次 | 红方（HP） | vs | 蓝方（HP） | 次轮去向 |
| :--- | :--- | :---: | :--- | :--- |
| `R1-M1` | 茂吉·罗宾逊（22） | vs | 御雷 零（18） | `R2-M1` |
| `R1-M2` | 坂东 洋平（24） | vs | **吴 雷庵**（28） | `R2-M1` |
| `R1-M3` | **初见 泉**（19） | vs | 因番 良（17） | `R2-M2` |
| `R1-M4` | 千叶 贵之（18） | vs | 金田 末吉（15） | `R2-M2` |
```

## 默认强角色加粗名单

- **原著 32 强（`kat32`）**：黑木 玄斋、加纳 咢、吴 雷庵、十鬼蛇 王马、若槻 武士、尤里乌斯·莱因哈特、加奥朗·温萨瓦多、初见 泉、桐生 刹那
- **进化 / 外传 / 《拳愿奥米伽》**：加纳 咢（武）、加纳 咢（无形×武）、十鬼蛇 二虎、岚山 十郎太、罗伦·多纳尔、飞 王芳、申 武龙
- **跨作品联动**：五条 悟、两面宿傩
