$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Version = (Get-Content (Join-Path $Root "package.json") | ConvertFrom-Json).version
$Out = Join-Path $Root "dist\release-artifacts"
New-Item -ItemType Directory -Force -Path $Out | Out-Null

$Zip = Join-Path $Out "grok-edge-mcp-bridge-$Version-windows.zip"
if (Test-Path $Zip) { Remove-Item $Zip }
Compress-Archive -Path (Join-Path $Root "dist\release\*") -DestinationPath $Zip

$Nsi = Join-Path $PSScriptRoot "grok-edge-mcp-bridge.nsi"
(Get-Content $Nsi) -replace '0\.2\.0', $Version | Set-Content $Nsi
$MakeNsis = Get-Command makensis -ErrorAction SilentlyContinue
if ($MakeNsis) {
  & makensis $Nsi
} else {
  Write-Host "NSIS is not installed. The Windows zip installer is still published."
}

$Setup = Join-Path $Out "grok-edge-mcp-bridge-$Version-windows-setup.exe"
if ((Test-Path $Setup) -and $env:WINDOWS_CERTIFICATE_PFX -and $env:WINDOWS_CERTIFICATE_PASSWORD) {
  $Pfx = Join-Path $Out "windows-cert.pfx"
  [IO.File]::WriteAllBytes($Pfx, [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE_PFX))
  & signtool sign /f $Pfx /p $env:WINDOWS_CERTIFICATE_PASSWORD /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $Setup
  Remove-Item $Pfx
} else {
  Write-Host "Windows signing secrets are absent. The installer stays unsigned."
}
