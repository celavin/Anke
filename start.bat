@echo off
setlocal
chcp 65001 >nul
title 平行世界的拳愿淘汰赛 - 快速启动

cd /d "%~dp0app" || (
    echo [错误] 找不到 app 目录。
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [错误] 未检测到 Node.js / npm，请先安装 Node.js。
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [提示] 首次启动，正在安装依赖...
    call npm install
    if errorlevel 1 (
        echo [错误] 依赖安装失败。
        pause
        exit /b 1
    )
)

echo [启动] 正在启动本地开发服务器并自动打开浏览器...
echo [提示] 按 Ctrl+C 可停止服务。
echo.
call npm run dev -- --open

if errorlevel 1 (
    echo.
    echo [错误] 服务异常退出。
    pause
    exit /b 1
)
