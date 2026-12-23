@echo off
rem Converts a Board Game Arena or Snellman Terra Mystica game into a .tmcalc save (see ConvertTool\README.md).
rem   run-convert.bat                          the sample game, GameConvert\samples\EP1-333098289.json
rem   run-convert.bat game.json                a game saved by either bookmarklet
rem   run-convert.bat log.json gamedatas.json  a BGA game given as two files
rem The save, a report and a trace go to ConvertTool\out; the console output also goes to convert-results.txt.
cd /d "%~dp0"
if "%~1"=="" (
  set LOG=GameConvert\samples\EP1-333098289.json
  set DATA=
) else (
  set LOG=%~1
  set DATA=%~2
)
echo Converting %LOG% ...
dotnet run --project ConvertTool\ConvertTool.csproj -- "%LOG%" "%DATA%" ConvertTool\out > convert-results.txt 2>&1
echo Exit code: %ERRORLEVEL% (0 = whole game converted, 3 = stopped part-way: see the report) >> convert-results.txt
type convert-results.txt
pause
