@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   Hand-Tracked Projection Installation
echo ============================================================
echo.
echo Starting a local web server on http://localhost:8000
echo A browser window will open in a moment.
echo.
echo   ^>^>^>  KEEP THIS BLACK WINDOW OPEN while using the app.  ^<^<^<
echo         Close it (or press Ctrl+C) to stop the app.
echo.

REM Open the default browser after a ~2 second delay (the server below blocks).
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & explorer http://localhost:8000"

REM Use whichever runtime is installed: Python (py), Python (python), or Node.
REM serve.py / http-server -c-1 both disable browser caching so refreshes are fresh.
where py >nul 2>nul && ( py -3 serve.py 8000 & goto :end )
where python >nul 2>nul && ( python serve.py 8000 & goto :end )
where node >nul 2>nul && ( npx --yes http-server -p 8000 -c-1 & goto :end )

echo.
echo  ERROR: Could not find Python or Node.js on this computer.
echo  Install Python (free) from https://www.python.org/downloads/
echo  Tick "Add Python to PATH" during install, then run this file again.
echo.
pause

:end
endlocal
