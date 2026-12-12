# 角色卡目录说明

本目录的每份 TXT 都由角色定义生成，与人物卡图鉴复制功能共用 `formatFighterCardText`。修改卡文请编辑 `app/src/fighters/<id>.ts`。每名角色须在 `metadata.ts` 登记唯一的 `managedCardFilename`。

在 `app/` 目录运行以下命令。

- `npm.cmd run sync-cards` 同步全部角色。
- `npm.cmd run sync-cards -- --fighters meguro` 只同步目黑正树。
- `npm.cmd run sync-cards -- --check` 只读检查导出结果。

[迁移前的未托管卡](../原文/原始角色卡/) 保留当时的文件名和内容，供历史考据。同步校验只比较导出文本与代码卡文，战斗逻辑另由测试验证。

详见[角色卡设计规范](../docs/04-角色卡设计规范.md)。
