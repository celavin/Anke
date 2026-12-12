# 项目总览与导航（AGENTS.md）

本项目是面向《平行世界的拳愿淘汰赛》安科规则构建的回合制战斗引擎与交互式 Web 模拟平台，采用 TypeScript + React 19 + Vite + Vitest 实现。内置涵盖原著拳愿淘汰赛 32 强、加纳进化形态、外传/候补、《拳愿奥米伽》续作及跨作品联动在内的角色池（以 `app/src/fighters/index.ts` 注册表为准），提供自由对决、32 人拳愿淘汰赛、4/8/16 人自定义淘汰赛、全角色强度天梯/热力图/深度统计与批量淘汰赛（支持自定义选池子与 4/8/16/32 赛制），以及独立的人物卡图鉴，并支持单局与整届淘汰赛战报导出及面向 Agent 分析的结构化统计导出。

## 目录结构

| 路径 | 职责说明 |
| :--- | :--- |
| [AGENTS.md](./AGENTS.md) | 项目入口导航、常用命令与工程约定 |
| [docs/01-基础文档.md](./docs/01-基础文档.md) | 游戏规则与玩法模式速览 |
| [docs/02-详细文档.md](./docs/02-详细文档.md) | 判定公式、受击/肢破/大失败表与组技等详细规则 |
| [docs/03-代码实现.md](./docs/03-代码实现.md) | 代码架构、引擎钩子接口与新角色接入步骤 |
| [docs/04-角色卡设计规范.md](./docs/04-角色卡设计规范.md) | 角色卡维护流程、强度基准线与验收标准 |
| [docs/05-风味文本设计指南.md](./docs/05-风味文本设计指南.md) | 角色风味文本的写法定位与原著采样工具用法 |
| [docs/06-角色设计模式深度归纳.md](./docs/06-角色设计模式深度归纳.md) | 原著角色数值、特性与技能的常见设计套路（设计新角色时参考，避免同质化） |
| [docs/07-角色卡格式与用词规范.md](./docs/07-角色卡格式与用词规范.md) | 角色卡文本排版模板、规则文案精简写法与统一术语表 |
| [docs/08-战后复盘与统计指南.md](./docs/08-战后复盘与统计指南.md) | 战后复盘与数据统计的口径约定、模块分工与扩展步骤 |
| [docs/09-角色卡维护与核查.md](./docs/09-角色卡维护与核查.md) | 角色卡来源、卡文与执行逻辑的核查、全量托管和验收 |
| `app/src/engine/` | 纯 TypeScript 核心引擎（战斗、淘汰赛、统计分析与战报导出） |
| `app/src/fighters/` | 各角色定义文件与注册表（`index.ts`） |
| `app/src/components/` | 前端页面与共享 UI 组件 |
| `app/src/App.tsx` | 前端主入口与模式切换 |
| `app/scripts/sync-cards.mjs` | 将代码中的托管角色卡同步导出至 `角色卡/*.txt`（支持 `--fighters` 与 `--check`） |
| `app/scripts/flavor-cli.mjs` | 提取角色风味文本样本的无状态 CLI |
| `app/scripts/tourney-cli.mjs` | 驱动淘汰赛抽签、模拟、查进度与导出战报的无状态 CLI |
| `app/scripts/balance-cli.mjs` | 驱动单角色平衡性实验、双版本对比与异常样本回放校验的无状态 CLI |
| `.agents/skills/kengan-tournament/SKILL.md` | 淘汰赛 CLI 调用指南 Skill |
| `.agents/skills/kengan-bracket-table/SKILL.md` | 淘汰赛首轮分区对阵表格式化 Skill |
| `.agents/skills/kengan-flavor/SKILL.md` | 角色风味文本采样 Skill |
| `.agents/skills/kengan-balance/SKILL.md` | 单角色平衡性实验与双版本对比 Skill |
| `app/src/__tests__/` | Vitest 自动化测试（引擎、角色、淘汰赛与统计） |
| `app/RULES_AMBIGUITIES.md` | 原作模糊规则的考据与引擎裁定记录 |
| `原文/` | 原帖全量文本与行号索引（`索引.md`） |
| `角色卡/` | 全部角色纯文本人物卡存档 |
| `战斗记录/` | 用户保存的战报存档目录（默认不主动读取） |

## 文档阅读路径

1. **快速了解规则与玩法**：阅读 [docs/01-基础文档.md](./docs/01-基础文档.md)。
2. **核查数值公式、判定表或机制细节**：阅读 [docs/02-详细文档.md](./docs/02-详细文档.md)。
3. **修改引擎、接入新角色或维护前端与测试**：阅读 [docs/03-代码实现.md](./docs/03-代码实现.md)。
4. **设计、微调、书写、同步或排查人物卡**：先读 [docs/09-角色卡维护与核查.md](./docs/09-角色卡维护与核查.md)，再参阅 [docs/04-角色卡设计规范.md](./docs/04-角色卡设计规范.md)、[docs/05-风味文本设计指南.md](./docs/05-风味文本设计指南.md)、[docs/06-角色设计模式深度归纳.md](./docs/06-角色设计模式深度归纳.md) 与 [docs/07-角色卡格式与用词规范.md](./docs/07-角色卡格式与用词规范.md)。
5. **维护战后复盘、数据统计或平衡诊断**：阅读 [docs/08-战后复盘与统计指南.md](./docs/08-战后复盘与统计指南.md)。

## 开发与校验命令

以下命令均在 `app/` 目录下执行（Windows PowerShell 环境需使用 `.cmd` 后缀）：

```powershell
# 启动本地开发服务器
npm.cmd run dev

# 将代码中的托管角色卡同步导出至 角色卡/*.txt（支持 --fighters id1,id2 与 --check 只读校验）
npm.cmd run sync-cards
npm.cmd run sync-cards -- --check

# 单角色平衡性实验、双版本对比与异常样本回放校验（详见 .agents/skills/kengan-balance/SKILL.md）
npm.cmd run balance -- --fighter fei --pool kat32 --matches 200 --seed lab01 --summaries --out baseline.json
npm.cmd run balance -- --compare baseline.json candidate.json
npm.cmd run balance -- --replay baseline.json --category fastest_win --index 0

# TypeScript 类型检查
npx.cmd tsc --noEmit

# 运行全量 Vitest 测试（含循环赛回归、淘汰赛与统计导出单测）
npm.cmd test

# 构建生产包（tsc -b && vite build）
npm.cmd run build
```

PowerShell 5.1 串联校验模板：

```powershell
Set-Location app; npm.cmd run sync-cards; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npx.cmd tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd run build
```

## 工程约定

- **确定性随机**：战斗、淘汰赛抽签与统计分析中的全部骰点均经由 `SeededRng` 生成，相同阵容与随机种子必然产出完全一致的战报与胜负。
- **原文检索方式**：`原文/tieba_lz_7038463764.md` 体积约 1.5 MB，核对原作段落时先查 [原文/索引.md](./原文/索引.md) 定位行号，再按行区间分段读取。
- **角色卡维护**：全部 `角色卡/*.txt` 由代码生成，禁止手改。修改前按 [维护与核查指南](./docs/09-角色卡维护与核查.md) 分别核对卡文、角色钩子和引擎调用条件。同步通过只证明文本一致。历史卡保存在 `原文/原始角色卡/`，不参与同步。
- **角色卡写法**：玩家卡文一条规则一行，写清触发者、时机、判定与结果。特性说明何时发动，技能说明做什么。结算细节和边界裁定写在对应逻辑旁的代码注释里。详见 [卡文与代码注释的分工](./docs/09-角色卡维护与核查.md#卡文与代码注释的分工)。
- **查看角色卡**：若用户要求查看选手角色卡，在明确非代码工作的情况下,直接读取项目根目录 角色卡/ 下的对应 .txt 文件即可。
- **版本管理（Git）**：本项目已接入 Git 版本控制，远程仓库为 `https://github.com/celavin/Anke.git`（主分支 `main`，忽略规则见 [.gitignore](./.gitignore)）。**记得时常提交**：每完成一项独立改动（如引擎修改、新角色接入、前端调整或文档更新）并通过校验后，应及时 `git commit` 并推送至 `origin/main`，保持提交记录清晰、便于回溯。
