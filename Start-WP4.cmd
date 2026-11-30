@echo off
setlocal
cd /d "%~dp0"

set "WP4_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%WP4_NODE%" (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo Node.js could not be found. Open this project in Codex and try again.
    pause
    exit /b 1
  )
  set "WP4_NODE=node.exe"
)

if not exist "%~dp0node_modules\vite\bin\vite.js" (
  echo The website dependencies are missing from this project folder.
  echo Open this project in Codex to restore them.
  pause
  exit /b 1
)

echo.
echo Starting WP4...
echo Open http://127.0.0.1:5173/wp4/ in your browser.
echo Keep this window open while using the website.
echo Press Ctrl+C to stop the website.
echo.
"%WP4_NODE%" "%~dp0node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --strictPort
if errorlevel 1 (
  echo.
  echo If port 5173 is already in use, check whether another website window is running.
  pause
)
