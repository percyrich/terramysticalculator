@echo off
rem Converts every .json file in a folder, Board Game Arena and Snellman games alike (see ConvertTool\README.md).
rem   run-convert-all.bat GameConvert\samples
rem Saves, reports and traces go to ConvertTool\out, with summary.txt (one line a game); the console output also goes to convert-results.txt.
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage: run-convert-all.bat folder
  pause
  exit /b 1
)
rem A trailing backslash would escape the closing quote ("folder\" ...), so it is dropped.
set "DIR=%~1"
if "%DIR:~-1%"=="\" set "DIR=%DIR:~0,-1%"
echo Converting every game in %DIR% ...
dotnet run --project ConvertTool\ConvertTool.csproj -- "%DIR%" "" ConvertTool\out > convert-results.txt 2>&1
echo Exit code: %ERRORLEVEL% (0 = every game converted, 3 = some stopped part-way: see ConvertTool\out\summary.txt) >> convert-results.txt
type convert-results.txt
pause
