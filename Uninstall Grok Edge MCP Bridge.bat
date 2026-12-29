@echo off
set ROOT=%~dp0
if exist "%ROOT%dist\release\cli.mjs" (
  node "%ROOT%dist\release\cli.mjs" uninstall
) else (
  node "%ROOT%packages\bridge\dist\cli.js" uninstall
)
pause
