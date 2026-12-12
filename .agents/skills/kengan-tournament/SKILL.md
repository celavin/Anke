---
name: kengan-tournament
description: >-
  通过无状态 CLI 驱动《平行世界的拳愿淘汰赛》抽签、分轮/全量模拟、查看进程、按需查看单局详情以及一键导出单局战报至 战斗记录/ 目录。
  当用户要求开启一届拳愿淘汰赛、抽签、推进某轮比赛、查看晋级情况、复盘或导出某场对局战报时使用。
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
| `--no-battle-damage` | 关闭战损机制（**默认开启**战损与赛后 `1d10` 恢复机制，`draw`/`simulate`/`match` 自动附带 `startHp` 与 `rec` 字段；也兼容显式传入 `--battle-damage`） |

## 常用命令（在 `app/` 目录执行）

```powershell
# 1. 抽签（省略 --seed 时由 CLI 自动生成真随机种子并在返回 JSON 的 seed 字段中输出）
node scripts/tourney-cli.mjs draw --preset kengan --exclude shen --include gojo

# 2. 推进淘汰赛（复用 draw 返回的 seed；--up-to-round N 仅推进至第 N 轮，省略则一键完赛）
node scripts/tourney-cli.mjs simulate --preset kengan --seed <draw返回的seed> --up-to-round 1

# 3. 查看指定轮次进程（--round N 仅返回第 N 轮，极大节省上下文）
node scripts/tourney-cli.mjs status --preset kengan --seed <draw返回的seed> --up-to-round 3 --round 3

# 4. 查看单局复盘（默认 --detail summary，仅返回胜负/输出/MVP/名场面）
node scripts/tourney-cli.mjs match --preset kengan --seed <draw返回的seed> --match R1-M1

# 5. 按需查看单局逐回合摘要或完整战报
node scripts/tourney-cli.mjs match --preset kengan --seed <draw返回的seed> --match R1-M1 --detail turns
node scripts/tourney-cli.mjs match --preset kengan --seed <draw返回的seed> --match R1-M1 --detail full --format anke

# 6. 一键导出单局完整战报到 战斗记录/ 目录（默认 anke 格式 .txt，不污染上下文）
node scripts/tourney-cli.mjs export --preset kengan --seed <draw返回的seed> --match R1-M1
# 可选：--tag <标签> 附加文件名后缀；--format anke|markdown|json；--out-dir <目录>；--no-battle-damage 关闭战损
node scripts/tourney-cli.mjs export --preset kengan --seed <draw返回的seed> --match R5-M1 --tag 星落绝杀

# 7. 查看预设池选手清单
node scripts/tourney-cli.mjs fighters --preset kengan
```

## 返回字段说明

- `draw` / `simulate` / `status` 中每场对局均附带对阵拓扑字段：`half`（`'左' | '右' | '决赛'`）、`quarter`（`'A' | 'B' | 'C' | 'D'`，该轮场次 ≥ 4 时存在）与 `next`（下一轮晋级场次 ID，如 `'R2-M1'`）。
- 默认开启战损模式（除非传入 `--no-battle-damage`），每场附带入场血量 `startHp`（如 `"16/18:19/28"`）与赛后恢复摘要 `rec`（如 `"伤1 1d10=4 → 19/28"`）。
- `export` 默认将完整战报写入项目根目录的 `战斗记录/`，文件名为 `<seed>-<matchId>_<红方>_vs_<蓝方>[_<tag>].<txt|md|json>`，仅返回 `{ ok, matchId, seed, roundName, a, b, format, path, bytes }` 精简回执。

## 调用纪律（保持上下文精简与种子防撞车）

1. **默认开启战损**：所有淘汰赛默认开启战损与赛后 `1d10` 恢复机制，无需用户手动声明；仅当用户明确要求关闭战损时才传 `--no-battle-damage`。
2. **新开赛事必须用真随机种子**：除非用户明确指定 `--seed`，否则执行 `draw` 时**严禁手动编造日期或常见套路种子**（如 `kat20261202`、`s2026`、`s1` 等，极易在不同对话间撞车复现同一局）。直接省略 `--seed`（或传 `--seed random`）让 CLI 自动生成加密随机种子，随后将该届 `draw` 返回的 `seed` 原样复用到本场后续的 `simulate` / `status` / `match` / `export` 命令中。
3. **按需钻取**：先用 `draw` / `simulate` / `status` 看宏观进程；只有需要复盘特定场次时才调用 `match`。
4. **由简入繁**：查单局优先使用默认 `--detail summary`；需要写回合过程时用 `--detail turns`；仅当用户明确索要完整逐条战报时才用 `--detail full`。
5. **导出战报直走 `export`**：当用户要求保存/导出某场对局战报时，直接调用 `export` 子命令落盘到 `战斗记录/`，切勿先用 `match --detail full` 拉进上下文再手动写文件。
6. **跨轮查进度**：在 32 人赛制中查看某一轮时，配合 `--round N` 过滤输出。
7. **首轮对阵表渲染**：向用户呈现初次 `draw` 对阵表时，配合 `kengan-bracket-table` 技能（可直接将 `draw` 输出管道传入 `../.agents/skills/kengan-bracket-table/scripts/format-bracket.mjs`）输出分区 Markdown 表格并自动加粗强角色。

