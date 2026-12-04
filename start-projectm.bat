@echo off
rem Starts Project-M in one click: backend (Django), Celery worker and frontend (Vite),
rem each in its own terminal tab, then opens the app in the browser.
rem PostgreSQL and Redis run as Windows services and start with Windows.
rem To stop everything: close the terminal window.

setlocal
set "ROOT=%~dp0"
set "ROOT=%ROOT:~0,-1%"
set "VENV=%ROOT%\projectmVenv\Scripts"
set "BACKEND=%ROOT%\backend\core"

rem Each tab runs this same file with a role
if /i "%~1"=="django" goto django
if /i "%~1"=="celery" goto celery
if /i "%~1"=="vite" goto vite

title Project-M launcher

rem --- checks -------------------------------------------------------------
if not exist "%VENV%\python.exe" (
  echo Python environment not found at %VENV%
  pause
  exit /b 1
)
call :service postgresql-x64-18 PostgreSQL || (pause & exit /b 1)
call :service Redis Redis || (pause & exit /b 1)

netstat -ano | findstr /r /c:":8000 .*LISTENING" >nul && (
  echo Project-M already seems to be running. Opening it in the browser.
  start "" http://localhost:5173
  timeout /t 3 >nul
  exit /b 0
)

rem --- start --------------------------------------------------------------
where wt >nul 2>nul
if %errorlevel%==0 (
  wt -w new new-tab --title Django -d "%BACKEND%" cmd /k call "%~f0" django ; new-tab --title Celery -d "%BACKEND%" cmd /k call "%~f0" celery ; new-tab --title Vite -d "%ROOT%" cmd /k call "%~f0" vite
) else (
  start "Django" cmd /k call "%~f0" django
  start "Celery" cmd /k call "%~f0" celery
  start "Vite" cmd /k call "%~f0" vite
)

echo Starting Project-M... the browser opens in a few seconds.
timeout /t 8 /nobreak >nul
start "" http://localhost:5173
exit /b 0

rem --- the three services -------------------------------------------------
:django
title Django
cd /d "%BACKEND%"
"%VENV%\python.exe" manage.py migrate --noinput
"%VENV%\python.exe" manage.py runserver
exit /b

:celery
title Celery
cd /d "%BACKEND%"
"%VENV%\celery.exe" -A core worker -l info -P solo
exit /b

:vite
title Vite
cd /d "%ROOT%"
npm run dev
exit /b

rem --- helpers ------------------------------------------------------------
:service
sc query "%~1" | findstr /c:"RUNNING" >nul && exit /b 0
echo %~2 is not running. Trying to start it...
net start "%~1" >nul 2>nul && exit /b 0
echo Could not start %~2. Right-click this file and choose "Run as administrator",
echo or start the "%~1" service from the Services app.
exit /b 1
