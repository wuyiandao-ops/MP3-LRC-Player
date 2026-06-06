@echo off
chcp 65001 >nul
echo ==========================================
echo 正在啟動語音合成與後端服務...
echo ==========================================

:: 1. 啟動 Python TTS 背景服務
echo 正在啟動 TTS 服務...
start "TTS_Server" python D:\20260602_AI_TEST\src\utils\tts_server.py

:: 2. 啟動 Node.js 後端 (Port 3000)
echo 正在啟動 Node.js 後端...
start "Backend_Server" cmd /c "cd /d D:\20260602_AI_TEST && npm start"

:: 3. 啟動前端開發伺服器 (Port 5173)
echo 正在啟動前端開發伺服器...
start "Frontend_Server" cmd /c "cd /d D:\20260602_AI_TEST\client && npm run dev"

:: 4. 等待前端伺服器啟動 (約 7 秒)
echo 等待服務準備就緒 (開啟瀏覽器)...
timeout /t 7 /nobreak >nul
start http://localhost:5173/

echo ==========================================
echo 所有服務已啟動，瀏覽器將自動開啟！
echo ==========================================
pause
