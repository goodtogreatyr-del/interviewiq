@echo off
setlocal
cd /d "%~dp0"

echo.
echo INTERVIEWIQ - Local Demo Launcher
echo --------------------------------

if not exist ".env.local" (
  echo ERROR: .env.local was not found.
  echo Create it from .env.example and add your own Supabase and OpenAI values.
  echo Never share .env.local or paste its contents into chat.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing locked project dependencies...
  call npm ci
  if errorlevel 1 (
    echo Dependency installation failed.
    pause
    exit /b 1
  )
)

echo Starting INTERVIEWIQ...
echo Keep this window open while presenting.
echo Open http://localhost:3000/login in your browser.
echo.
call npm run dev

echo.
echo The development server has stopped.
pause
