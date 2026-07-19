@echo off
echo ========================================
echo Rebuilding and Deploying ReInbox Server
echo ========================================

cd /d "%~dp0"

echo [1/3] Building the Next.js application...
call pnpm run build

echo.
echo [2/3] Reloading PM2 Server...
rem Reload PM2 safely using config
call npx pm2 reload ecosystem.config.js

echo.
echo ========================================
echo Deployment Successful!
echo ========================================
pause
