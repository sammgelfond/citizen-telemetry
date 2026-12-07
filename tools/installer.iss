; Citizen Telemetry installer (Inno Setup 6). Built by tools/build_exe.sh after the app folder:
;   ISCC.exe /DAppVersion=X /DAppDir=OUT\CitizenTelemetry /DOutDir=OUT /DRepoRoot=. tools\installer.iss
; → OUT\CitizenTelemetry-X-setup.exe
;
; Installs for the current user only (no administrator) in %LOCALAPPDATA%\Programs\CitizenTelemetry:
; that folder stays writable, so INSTALL & RESTART (app_updates.py) still updates the app in place.
; The settings in %LOCALAPPDATA%\CitizenTelemetry are never touched, by install or uninstall.
; Never change AppId: Windows finds the installed copy (upgrade, uninstall) by it.

#ifndef AppVersion
  #error Pass /DAppVersion=X.Y.Z
#endif

[Setup]
AppId={{D330B506-BEE6-4E2E-A0C4-6A331EB1B499}
AppName=Citizen Telemetry
AppVersion={#AppVersion}
AppVerName=Citizen Telemetry {#AppVersion}
AppPublisher=Citizen Telemetry
AppPublisherURL=https://github.com/sammgelfond/citizen-telemetry
AppSupportURL=https://github.com/sammgelfond/citizen-telemetry/issues
AppUpdatesURL=https://github.com/sammgelfond/citizen-telemetry/releases
PrivilegesRequired=lowest
DefaultDirName={userpf}\CitizenTelemetry
DisableProgramGroupPage=yes
DisableDirPage=auto
UsePreviousAppDir=yes
LicenseFile={#RepoRoot}\LICENSE
OutputDir={#OutDir}
OutputBaseFilename=CitizenTelemetry-{#AppVersion}-setup
SetupIconFile={#RepoRoot}\assets\app.ico
UninstallDisplayIcon={app}\CitizenTelemetry.exe
UninstallDisplayName=Citizen Telemetry
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
; Close a running copy first (Windows Restart Manager), and start it again afterwards.
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{app}\config\saves"

[Icons]
Name: "{userprograms}\Citizen Telemetry"; Filename: "{app}\CitizenTelemetry.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\Citizen Telemetry"; Filename: "{app}\CitizenTelemetry.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\CitizenTelemetry.exe"; Description: "Start Citizen Telemetry"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Close this copy of the app first (only the one installed here), or Windows keeps its files.
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -Command ""Get-Process CitizenTelemetry -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '{app}\*' } | Stop-Process -Force; Start-Sleep -Milliseconds 800"""; Flags: runhidden waituntilterminated; RunOnceId: "CloseApp"

[InstallDelete]
; What an older version left that the new one no longer ships (updates add files Setup never logged).
Type: filesandordirs; Name: "{app}\_internal"
Type: filesandordirs; Name: "{app}\licenses"

[UninstallDelete]
; The app's own files, also those an update put there after the install. The player's exported
; files (config\saves) stay, and so does everything in %LOCALAPPDATA%\CitizenTelemetry.
Type: filesandordirs; Name: "{app}\_internal"
Type: filesandordirs; Name: "{app}\licenses"
Type: filesandordirs; Name: "{app}\_update"
Type: filesandordirs; Name: "{app}\logs"
Type: files; Name: "{app}\*.old"
Type: filesandordirs; Name: "{app}\*.old"
Type: files; Name: "{app}\*.md"
Type: files; Name: "{app}\LICENSE"
