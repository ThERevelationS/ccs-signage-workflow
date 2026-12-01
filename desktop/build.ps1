$ErrorActionPreference = "Stop"
$dotnet = "C:\Program Files\dotnet\dotnet.exe"
$iscc = "C:\Users\BrettHeinlein\AppData\Local\Programs\Inno Setup 6\ISCC.exe"
$solution = Join-Path $PSScriptRoot "CcsPermitServer\CcsPermitServer.sln"
$appProject = Join-Path $PSScriptRoot "CcsPermitServer\App\CcsPermitServer.App.csproj"
$hostProject = Join-Path $PSScriptRoot "CcsPermitServer\Host\CcsPermitServer.Host.csproj"
$dist = Join-Path $PSScriptRoot "dist"

& $dotnet build $solution --configuration Release
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $dotnet publish $appProject --configuration Release --runtime win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
  --output (Join-Path $dist "app")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $dotnet publish $hostProject --configuration Release --runtime win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
  --output (Join-Path $dist "host")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $iscc (Join-Path $PSScriptRoot "installer\CcsPermitServer.iss")
exit $LASTEXITCODE
