@echo off
rem Starts the dashboard. The first time it installs what is needed, which takes a few minutes.
cd /d "%~dp0"
where python >nul 2>nul || (echo Python 3.12 or newer is needed: https://www.python.org & pause & exit /b 1)
where node >nul 2>nul || (echo Node.js 22 or newer is needed: https://nodejs.org & pause & exit /b 1)
if not exist .venv\Scripts\python.exe python -m venv .venv || (pause & exit /b 1)
.venv\Scripts\python -c "import fastapi,uvicorn,numba,jquantstats" 2>nul || .venv\Scripts\python -m pip install -r requirements.txt || (pause & exit /b 1)
if not exist data\prices.parquet .venv\Scripts\python tools\make_example.py --prices || (pause & exit /b 1)
if not exist dashboard\web\node_modules (pushd dashboard\web & call npm ci & popd)
if not exist dashboard\web\dist\index.html (pushd dashboard\web & call npm run build & popd)
if not exist dashboard\web\dist\index.html (echo The pages could not be built. & pause & exit /b 1)
if "%PORT%"=="" for /f %%p in ('.venv\Scripts\python tools\open_page.py port') do set PORT=%%p
echo The dashboard opens at http://127.0.0.1:%PORT%. Keep this window open while you use it.
start "" /b .venv\Scripts\python tools\open_page.py
.venv\Scripts\python -X utf8 dashboard\server.py
pause
