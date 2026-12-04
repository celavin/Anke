# 项目总览与导航（AGENTS.md）

本项目是面向《平行世界的拳愿淘汰赛》安科规则构建的回合制战斗引擎与交互式 Web 模拟平台，采用 TypeScript + React 19 + Vite + Vitest 实现。内置涵盖原著拳愿淘汰赛 32 强、加纳进化形态、外传/候补、《拳愿奥米伽》续作及跨作品联动在内的角色池（以 `app/src/fighters/index.ts` 注册表为准），提供自由对决、32 人拳愿淘汰赛、4/8/16 人自定义淘汰赛、全角色强度天梯/热力图/深度统计与批量淘汰赛（支持自定义选池子与 4/8/16/32 赛制），以及独立的人物卡图鉴，并支持单局与整届淘汰赛战报导出及面向 Agent 分析的结构化统计导出。

## 目录结构

| 路径 | 职责说明 |
| :--- | :--- |
| [AGENTS.md](./AGENTS.md) | 项目入口文档、目录导航、常用命令与工程约定 |
| [docs/01-基础文档.md](./docs/01-基础文档.md) | 核心玩法、回合骨架、玩法模式与基础状态速览 |
| [docs/02-详细文档.md](./docs/02-详细文档.md) | 全部判定公式、二级判定表、伤害结算管线、组技状态机与扩展子系统 |
| [docs/03-代码实现.md](./docs/03-代码实现.md) | 源码模块职责、类型与钩子契约、分析与导出管线、前端结构、新角色接入指南与测试体系 |
| [docs/04-角色卡设计规范.md](./docs/04-角色卡设计规范.md) | 角色卡唯一真相源（SSOT）维护流程、被动触发技展示规范、强度基准线与验收标准 |
| [docs/05-风味文本设计指南.md](./docs/05-风味文本设计指南.md) | 风味文本定位与无状态采样 CLI / Skill 入口说明（以原著真实样本自行把握语感） |
| [docs/06-角色设计模式深度归纳.md](./docs/06-角色设计模式深度归纳.md) | 七大机制杠杆、数值预算语法、特性十大模式、技能节拍与博弈范式、组技光谱、构筑闭环与防同质化自检铁律 |
| [docs/07-角色卡格式与用词规范.md](./docs/07-角色卡格式与用词规范.md) | 以《拳愿阿修罗》原著 32 强为基准的角色卡格式模板、技能类型行纯净规范、去动作描写、范式化写法与统一术语词典 |
| [docs/08-战后复盘与统计指南.md](./docs/08-战后复盘与统计指南.md) | 战后复盘与数据统计子系统的模块边界、统计口径与不变式、消费层约定及扩展联动清单 |
| `app/src/engine/` | 纯 TypeScript 战斗引擎、淘汰赛赛程、统计分析、人物卡格式化与战报导出层（零 React/DOM 依赖） |
| `app/src/fighters/` | 各角色独立定义与共享子系统（含 `index.ts` 注册表与跨角色辅助模块） |
| `app/src/components/` | 前端各功能视图与共享渲染组件 |
| `app/src/App.tsx` | React 主入口：顶部模式导航、自由对决双侧人物卡、中央战报流与悬浮公式提示 |
| `app/scripts/sync-cards.mjs` | 将代码中托管的续作/联动角色卡一键同步导出至 `角色卡/*.txt` |
| `app/scripts/flavor-cli.mjs` | 面向 Agent 的无状态风味文本采样 CLI（仅返回角色特性/技能名与风味文本） |
| `app/scripts/tourney-cli.mjs` | 面向 Agent 的无状态淘汰赛 CLI（抽签 / 模拟 / 查进程 / 查单局） |
| `.agents/skills/kengan-tournament/SKILL.md` | 项目内淘汰赛 Agent Skill（封装无状态 CLI 调用规范） |
| `.agents/skills/kengan-bracket-table/SKILL.md` | 项目内首轮抽签对阵表格式化 Agent Skill（分区 Markdown 表格模板 + 强角色自动加粗脚本） |
| `.agents/skills/kengan-flavor/SKILL.md` | 项目内风味文本采样 Agent Skill（通过 CLI 拉取真实样本把握语感） |
| `app/src/__tests__/` | Vitest 自动化测试套件（覆盖引擎、角色机制、淘汰赛与统计导出） |
| `app/RULES_AMBIGUITIES.md` | 规则考据与引擎默认裁定记录 |
| `原文/` | 原帖全量文本（`tieba_lz_7038463764.md`）与分段索引（`索引.md`） |
| `角色卡/` | 全部角色纯文本人物卡存档（含原帖历史摘录与代码托管同步的续作卡） |
| `战斗记录/` | 战斗记录存档（一般不查看这个目录，仅用户保存用） |

## 文档阅读路径

1. **快速了解规则与玩法**：阅读 [docs/01-基础文档.md](./docs/01-基础文档.md)。
2. **核查数值公式、判定表或机制细节**：阅读 [docs/02-详细文档.md](./docs/02-详细文档.md)。
3. **修改引擎、接入新角色或维护前端与测试**：阅读 [docs/03-代码实现.md](./docs/03-代码实现.md)。
4. **设计、微调、书写或同步人物卡**：阅读 [docs/04-角色卡设计规范.md](./docs/04-角色卡设计规范.md)、[docs/05-风味文本设计指南.md](./docs/05-风味文本设计指南.md)、[docs/06-角色设计模式深度归纳.md](./docs/06-角色设计模式深度归纳.md) 与 [docs/07-角色卡格式与用词规范.md](./docs/07-角色卡格式与用词规范.md)。
5. **维护战后复盘、数据统计或平衡诊断**：阅读 [docs/08-战后复盘与统计指南.md](./docs/08-战后复盘与统计指南.md)。

## 开发与校验命令

以下命令均在 `app/` 目录下执行（Windows PowerShell 环境需使用 `.cmd` 后缀）：

```powershell
# 启动本地开发服务器
npm.cmd run dev

# 将代码中的托管角色卡同步导出至 角色卡/*.txt
npm.cmd run sync-cards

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
- **角色卡单一真相源（SSOT）**：对战区左右人物卡与人物卡图鉴直接读取 `app/src/fighters/<id>.ts`；托管角色卡通过 `npm.cmd run sync-cards` 同步导出至 `角色卡/*.txt`。详细规范见 [docs/04-角色卡设计规范.md](./docs/04-角色卡设计规范.md)。
- **查看角色卡**：若用户要求查看选手角色卡，在明确非代码工作的情况下,直接读取项目根目录 角色卡/ 下的对应 .txt 文件即可。
- **版本管理（Git）**：本项目已接入 Git 版本控制，远程仓库为 `https://github.com/celavin/Anke.git`（主分支 `main`，忽略规则见 [.gitignore](./.gitignore)）。**记得时常提交**：每完成一项独立改动（如引擎修改、新角色接入、前端调整或文档更新）并通过校验后，应及时 `git commit` 并推送至 `origin/main`，保持提交记录清晰、便于回溯。
