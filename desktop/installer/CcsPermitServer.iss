#define ProductName "CCS Permit Server"
#define ProductVersion "1.0.0"
#define ProductPublisher "CCS"
#define InstallAppDir "{localappdata}\Programs\CCS Permit Server"

[Setup]
AppId={{A6B829E5-F997-46F1-937E-6C31F7DC905F}
AppName={#ProductName}
AppVersion={#ProductVersion}
AppPublisher={#ProductPublisher}
DefaultDirName={#InstallAppDir}
DefaultGroupName={#ProductName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=force
RestartApplications=no
OutputDir=..\dist
OutputBaseFilename=CCS-Permit-Server-Setup
SetupIconFile=..\CcsPermitServer\Assets\CcsPermitServer.ico
UninstallDisplayIcon={app}\CCS Permit Server.exe
UninstallDisplayName={#ProductName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\dist\publish\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#ProductName}\CCS Permit Server"; Filename: "{app}\CCS Permit Server.exe"; IconFilename: "{app}\CcsPermitServer.ico"
Name: "{autodesktop}\CCS Permit Server"; Filename: "{app}\CCS Permit Server.exe"; IconFilename: "{app}\CcsPermitServer.ico"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "CCS Permit Server Host"; ValueData: """{app}\CCS Permit Server Host.exe"""; Flags: uninsdeletevalue

[Run]
Filename: "{app}\CCS Permit Server Host.exe"; Description: "Start the permit server tray host"; Flags: nowait postinstall

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM ""CCS Permit Server.exe"""; Flags: runhidden; RunOnceId: "ClosePermitServerApp"
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM ""CCS Permit Server Host.exe"""; Flags: runhidden; RunOnceId: "ClosePermitServerHost"

[Code]
var
  RepoPathPage: TInputDirWizardPage;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM "CCS Permit Server.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM "CCS Permit Server Host.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := '';
end;

procedure InitializeWizard;
begin
  RepoPathPage := CreateInputDirPage(wpSelectDir,
    'Permit server repository', 'Choose the local repository used by the Host',
    'The Host starts the controller from this repository. Keep the path available to this Windows account.',
    False, '');
  RepoPathPage.Add('Repository path');
  RepoPathPage.Values[0] := 'D:\DevinProjects\ccs-signage-workflow-clean';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  SettingsDir, SettingsFile, EscapedRepo: String;
  Lines: TArrayOfString;
begin
  if CurStep = ssPostInstall then
  begin
    SettingsDir := ExpandConstant('{localappdata}\CCS Permit Server');
    SettingsFile := SettingsDir + '\settings.json';
    if not FileExists(SettingsFile) then
    begin
      ForceDirectories(SettingsDir);
      EscapedRepo := RepoPathPage.Values[0];
      StringChangeEx(EscapedRepo, '\', '\\', True);
      SetArrayLength(Lines, 1);
      Lines[0] := '{"repoPath":"' + EscapedRepo + '","nodePath":"node","apiBaseUrl":"http://127.0.0.1:4175"}';
      SaveStringsToUTF8File(SettingsFile, Lines, False);
    end;
  end;
end;
