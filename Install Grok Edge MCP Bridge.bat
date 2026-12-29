@echo off
set ROOT=%~dp0
if exist "%ROOT%dist\release\cli.mjs" (
  node "%ROOT%dist\release\cli.mjs" install --from "%ROOT%dist\release"
) else (
  node "%ROOT%packages\bridge\dist\cli.js" install --from "%ROOT%"
)
pause
