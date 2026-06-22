@echo off
chcp 65001 >nul
echo ==========================================
echo Starting TTS and Backend Services...
echo ==========================================

:: 1. Start Python TTS Background Server
echo Starting TTS Server...
start /b "TTS_Server" python D:\20260602_AI_TEST\src\utils\tts_server.py

:: 2. Start Node.js Backend (Port 3000)
echo Starting Node.js Backend...
start /b "Backend_Server" cmd /c "cd /d D:\20260602_AI_TEST && npm start"

:: 3. Start Frontend Dev Server (Port 5173)
echo Starting Frontend Dev Server...
start /b "Frontend_Server" cmd /c "cd /d D:\20260602_AI_TEST\client && npm run dev"

:: 4. Wait for services to be ready
echo Waiting for services to be ready...
timeout /t 7 /nobreak >nul
:: start http://localhost:5173/

echo ==========================================
echo All services started!
echo ==========================================
pause
