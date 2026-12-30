!define APPNAME "Grok Edge MCP Bridge"
!define VERSION "0.2.0"
Name "${APPNAME}"
OutFile "..\..\dist\release-artifacts\grok-edge-mcp-bridge-${VERSION}-windows-setup.exe"
InstallDir "$LOCALAPPDATA\grok-edge-mcp-bridge"
RequestExecutionLevel user

Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "..\..\dist\release\*.*"
  ExecWait 'node "$INSTDIR\cli.mjs" install --from "$INSTDIR"'
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  ExecWait 'node "$INSTDIR\cli.mjs" uninstall'
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR"
SectionEnd
