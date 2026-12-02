---
name: kengan-tournament
description: >-
  通过无状态 CLI 驱动《平行世界的拳愿淘汰赛》抽签、分轮/全量模拟、查看进程与按需查看单局详情。
  当用户要求开启一届拳愿淘汰赛、抽签、推进某轮比赛、查看晋级情况或复盘某场对局时使用。
---

# 拳愿淘汰赛无状态 CLI 技能

所有操作均无状态且完全确定性：相同的 `--preset`、`--size` 与 `--seed` 必然复现同一届赛程与每一场结果。

## 预设名单池与微调参数

| 参数 | 说明 |
| :--- | :--- |
| `--preset kat32` | 原著 32 强（默认） |
| `--preset kengan` | 拳愿正统动态池（自动随新增正统角色扩展），32 人赛制下按种子确定性抽取 32 人 |
| `--exclude <名单>` | 从所选预设中剔除指定角色（逗号分隔，支持 ID 或中文名，如 `--exclude shen,koga` 或 `--exclude 申武龙`） |
| `--include <名单>` | 向所选预设中追加指定角色（逗号分隔，支持 ID 或中文名，如 `--include gojo,sukuna`） |
| `--battle-damage` | 开启战损与赛后 `1d10` 恢复机制（默认关闭；开启后 `draw`/`simulate`/`match` 附带 `startHp` 与 `rec` 简洁恢复字段） |

## 常用命令（在 `app/` 目录执行）

```powershell
# 1. 抽签（支持在预设基础上直接增删微调，无需手填完整名单）
node scripts/tourney-cli.mjs draw --preset kengan --seed s2026 --exclude shen --include gojo

# 2. 推进淘汰赛（--up-to-round N 仅推进至第 N 轮；省略则一键完赛）
node scripts/tourney-cli.mjs simulate --preset kengan --seed s2026 --up-to-round 1

# 3. 查看指定轮次进程（--round N 仅返回第 N 轮，极大节省上下文）
node scripts/tourney-cli.mjs status --preset kengan --seed s2026 --up-to-round 3 --round 3

# 4. 查看单局复盘（默认 --detail summary，仅返回胜负/输出/MVP/名场面）
node scripts/tourney-cli.mjs match --preset kengan --seed s2026 --match R1-M1

# 5. 按需查看单局逐回合摘要或完整战报
node scripts/tourney-cli.mjs match --preset kengan --seed s2026 --match R1-M1 --detail turns
node scripts/tourney-cli.mjs match --preset kengan --seed s2026 --match R1-M1 --detail full --format anke

# 6. 查看预设池选手清单
node scripts/tourney-cli.mjs fighters --preset kengan
```

## 返回字段说明

- `draw` / `simulate` / `status` 中每场对局均附带对阵拓扑字段：`half`（`'左' | '右' | '决赛'`）、`quarter`（`'A' | 'B' | 'C' | 'D'`，该轮场次 ≥ 4 时存在）与 `next`（下一轮晋级场次 ID，如 `'R2-M1'`）。
- 开启 `--battle-damage` 时，每场附带入场血量 `startHp`（如 `"16/18:19/28"`）与赛后恢复摘要 `rec`（如 `"伤1 1d10=4 → 19/28"`）。

## 调用纪律（保持上下文精简）

1. **按需钻取**：先用 `draw` / `simulate` / `status` 看宏观进程；只有需要复盘特定场次时才调用 `match`。
2. **由简入繁**：查单局优先使用默认 `--detail summary`；需要写回合过程时用 `--detail turns`；仅当用户明确索要完整逐条战报时才用 `--detail full`。
3. **跨轮查进度**：在 32 人赛制中查看某一轮时，配合 `--round N` 过滤输出。
