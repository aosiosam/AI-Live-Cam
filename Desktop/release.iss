[Setup]
AppId={{6DA85A63-0442-4D9E-B4B0-8D54093333E8}
AppName=AI 换人换装
AppVersion=1.2.22
VersionInfoVersion=1.2.22.0
DefaultDirName={autopf}\AI换人换装
DefaultGroupName=AI 换人换装
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\AI 换人换装.exe
SetupIconFile=app-icon.ico
OutputDir=.
OutputBaseFilename=AI-live-Cam-Setup
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式"; Flags: unchecked
[Files]
Source: "client\Studio\resources\compat-camera\register-compat-camera.ps1"; DestDir: "{tmp}"; DestName: "register-compat-camera.ps1"; Flags: dontcopy
Source: "client\Studio\resources\compat-camera\x64\CamWear.CompatCamera.dll"; DestDir: "{tmp}"; DestName: "compat-x64.dll"; Flags: dontcopy
Source: "client\Studio\resources\compat-camera\x86\CamWear.CompatCamera.dll"; DestDir: "{tmp}"; DestName: "compat-x86.dll"; Flags: dontcopy
Source: "client\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\AI 换人换装"; Filename: "{app}\AI 换人换装.exe"
Name: "{group}\卸载 AI 换人换装"; Filename: "{uninstallexe}"
Name: "{userdesktop}\AI 换人换装"; Filename: "{app}\AI 换人换装.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\AI 换人换装.exe"; Description: "启动 AI 换人换装"; Flags: nowait postinstall skipifsilent

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  TempPath: String;
  Code: Integer;
begin
  Result := '兼容摄像头安装失败。请关闭正在使用摄像头的程序，然后重试。';
  TempPath := ExpandConstant('{tmp}');
  ExtractTemporaryFile('register-compat-camera.ps1');
  ExtractTemporaryFile('compat-x64.dll');
  ExtractTemporaryFile('compat-x86.dll');
  if not ForceDirectories(TempPath + '\x64') or not ForceDirectories(TempPath + '\x86') then Exit;
  if not FileCopy(TempPath + '\compat-x64.dll', TempPath + '\x64\CamWear.CompatCamera.dll', False) then Exit;
  if not FileCopy(TempPath + '\compat-x86.dll', TempPath + '\x86\CamWear.CompatCamera.dll', False) then Exit;
  if Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
    '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + TempPath + '\register-compat-camera.ps1"',
    TempPath, SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0) then Result := '';
end;
