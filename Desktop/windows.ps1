$ErrorActionPreference='Stop'
python Desktop/assemble.py windows
if($LASTEXITCODE){throw 'assembly'}
Set-Location Desktop
Invoke-WebRequest https://media.githubusercontent.com/media/aosiosam/AI-Live-Cam/fd57ac11bcea907d06a1533eaa0403a0dcf9d76c/AI-live/AI-live-Cam-Setup.exe -OutFile old.exe
if((Get-FileHash old.exe).Hash -ne '4A66F92CCCE4FB04A9294E4B3864D3BFF1A3C64A25CEBE39FC7636222A81CC0D'){throw 'baseline digest'}
function Install-Client($file,$folder){
 $proc=Start-Process -FilePath "$PWD\$file" -WindowStyle Hidden -Wait -PassThru -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=$PWD\$folder"
 if($proc.ExitCode){throw "Install failed $($proc.ExitCode)"}
}
Install-Client old.exe base
python -m pip install pefile pyinstaller
python build.py
if($LASTEXITCODE){throw 'client'}
$compiler="${env:ProgramFiles(x86)}\Inno Setup 6"
if(!(Test-Path "$compiler\Languages\ChineseSimplified.isl")){
 (Get-Content release.iss -Raw).Replace('compiler:Languages\ChineseSimplified.isl','compiler:Default.isl') | Set-Content release.iss -Encoding utf8BOM
}
& "$compiler\ISCC.exe" release.iss
if($LASTEXITCODE){throw 'inno'}
Install-Client AI-live-Cam-Setup.exe check
if((Get-FileHash check/Studio/resources/app.asar).Hash -ne (Get-FileHash client.asar).Hash){throw 'installed client'}
Get-FileHash AI-live-Cam-Setup.exe
