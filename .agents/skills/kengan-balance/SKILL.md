---
name: kengan-balance
description: >-
  通过无状态 CLI 驱动《平行世界的拳愿淘汰赛》单角色平衡性实验、改卡前后双版本对比（胜率/Wilson置信区间/A-B站位/逐对手/逐技能/逐局翻转）与异常战报回放校验。
  当用户要求测试角色强度、调平人物卡数值、对比改版前后差异、排查技能零触发/低命中或抽样核对异常战报时使用。
---

# 拳愿平衡性实验与对照分析技能

本技能通过 `app/scripts/balance-cli.mjs`（`npm.cmd run balance`）为 Agent 提供可复现、与前端统计页同源的单角色平衡性测试、双版本 A/B 对比和异常样本回放验证。统计口径见 [08 战后复盘与统计指南](../../../docs/08-战后复盘与统计指南.md)，强度基准见 [04 角色卡设计规范](../../../docs/04-角色卡设计规范.md)。

## 标准调优闭环（均在 `app/` 目录执行）

1. **改卡前跑基线（Baseline）**（大样本 JSON 建议写入会话 scratch 目录，避免污染仓库）：
   ```powershell
   npm.cmd run balance -- --fighter fei --pool kat32 --matches 200 --seed lab01 --summaries --name baseline --out baseline.json
   ```
2. **修改角色卡并通过单测后，用同一配置跑候选版（Candidate）**：
   ```powershell
   npm.cmd run balance -- --fighter fei --pool kat32 --matches 200 --seed lab01 --summaries --name candidate --out candidate.json
   ```
3. **双版本配对对比（纯读文件，不重跑战斗）**：
   ```powershell
   npm.cmd run balance -- --compare baseline.json candidate.json
   # 如需机器可读 JSON，追加 --json
   # 若两份文件对手池不同但仍需比较交集，显式追加 --common-only（会报告剔除人数与局数）
   ```
4. **按需抽样回放异常对局并核对确定性**：
   ```powershell
   npm.cmd run balance -- --replay candidate.json --category fastest_win --index 0
   ```

## 常用参数速查

| 参数 | 说明 |
| :--- | :--- |
| `--fighter <id>` | 目标角色稳定 ID（如 `fei`、`ohma`、`kuroki`） |
| `--pool <kat32\|kengan\|all>` | 预设对手池；`kat32` 为原著 32 强（池外 32 人 / 池内 31 人），与 `kengan` 拳愿正统分开标识 |
| `--opponents <id1,id2,...>` | 自定义对手 ID 列表（校验未知 ID、重复项与空池） |
| `--matches <N>` | 每名对手对战局数（偶数局目标在 A 侧，奇数局在 B 侧）；快速摸底用 `20~50`，正式验收用 `200~500` |
| `--seed <seed>` | 基础种子（沿用 `${baseSeed}-single-${target.id}-${opp.id}-${k}`）；追加 `--seed-number` 可按数字类型保留 |
| `--max-turns <N>` | 单局最大回合上限（默认 `60`） |
| `--summaries` | 记录逐局摘要（启用后 `--compare` 可输出胜→负 / 负→胜 / 涉平局翻转计数及样例种子） |
| `--name <label>` | 实验名称标注（写入 `meta.experimentName`） |
| `--out <path>` | 保存完整结果 JSON（含 `summary`、`opponents`、`profile`、`anomalies`） |
| `--compare <a> <b>` | 对比两份结果 JSON；配置/样本不一致时默认停止配对，需 `--common-only` 显式比较共同子集 |
| `--replay <file>` | 回放校验结果文件中的异常样本；配合 `--category` 与 `--index` 使用 |

可用 `--category`：`fastest_win`（最快胜利）、`longest_match`（最长对局）、`lowest_hp_win`（最低残血胜）、`biggest_comeback`（最大逆转胜）、`core_skill_unused_loss`（核心技能未发动即败北）、`rare_skill_trigger`（罕见技能触发）、`fatal_self_damage_loss`（自伤致死）。

## Agent 读取与使用要点

- **先看摘要再深挖**：命令行 stdout 会直接打印总胜率、95% Wilson 置信区间、A/B 站位胜率与回合均值/中位数；需要定位技能问题时再读取结果 JSON 中的 `profile.perSkillStats`（可用局率、封锁/执行数、察觉识破率、正伤/辅助有效率、归属伤害占比）、`profile.formStats`（形态开启率与回合末覆盖率）与 `profile.defeatCauses`（致命自伤 / 期限判负 / 对手击倒）。
- **勿用小样本下结论**：`matches <= 20` 时 Wilson 区间较宽，仅作快速冒烟；正式调平建议 `kat32` 每人 `200~500` 场。
- **不要把临时实验 JSON 提交进仓库**：输出路径优先指向临时目录或会话 `scratch/` 目录。
