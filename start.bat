@echo off
echo ========================================
echo Starting ReInbox Server
echo ========================================

cd /d "%~dp0"

echo [1/3] Checking PM2 list for 'reindex'...
call npx pm2 describe reindex >nul 2>&1

if %errorlevel% neq 0 (
    echo - 'reindex' not found in PM2.
    echo - Building the Next.js application...
    call pnpm run build
    
    echo - Starting PM2 via ecosystem.config.js...
    call npx pm2 start ecosystem.config.js
) else (
    echo - 'reindex' found in PM2. Restarting...
    call npx pm2 restart ecosystem.config.js
)

echo.
echo ========================================
echo Server Started Successfully!
echo ========================================
pause
