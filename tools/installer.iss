; Citizen Telemetry installer (Inno Setup 6), built by tools/build_app.sh.
;
; For the current user only (no administrator), in %LOCALAPPDATA%\Programs: that folder stays writable, so
; updates can replace the app in place. The player's files (settings, exports, logs) are in another folder,
; never touched by install or uninstall.

; Until it replaces the Python app (PLAN.md, step 12), it installs BESIDE it, under its own name. Then:
;   Id "{D330B506-BEE6-4E2E-A0C4-6A331EB1B499}" (the Python app's: never change it again),
;   Name "Citizen Telemetry", Folder "CitizenTelemetry", and what the Python app leaves is to be removed.
#define Id "{4C0B8F0E-5B0B-4B52-9B0C-6E1B7C3A9D27}"
#define Name "Citizen Telemetry (Rust)"
#define Folder "CitizenTelemetryRust"

#define Site "https://github.com/sammgelfond/citizen-telemetry"
#ifndef AppVersion
  #error Pass /DAppVersion=X.Y.Z
#endif

[Setup]
AppId={{#Id}
AppName={#Name}
AppVersion={#AppVersion}
AppVerName={#Name} {#AppVersion}
AppPublisher=Citizen Telemetry
AppPublisherURL={#Site}
AppSupportURL={#Site}/issues
AppUpdatesURL={#Site}/releases
PrivilegesRequired=lowest
DefaultDirName={userpf}\{#Folder}
DisableProgramGroupPage=yes
LicenseFile={#RepoRoot}\LICENSE
OutputDir={#OutDir}
OutputBaseFilename=CitizenTelemetry-{#AppVersion}-setup
SetupIconFile={#RepoRoot}\assets\app.ico
UninstallDisplayIcon={app}\CitizenTelemetry.exe
UninstallDisplayName={#Name}
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[InstallDelete]
Type: filesandordirs; Name: "{app}\licenses"

[Files]
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{#Name}"; Filename: "{app}\CitizenTelemetry.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\{#Name}"; Filename: "{app}\CitizenTelemetry.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\CitizenTelemetry.exe"; Description: "Start Citizen Telemetry"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Close this copy of the app first (only the one installed here), or Windows keeps its files.
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -Command ""Get-Process CitizenTelemetry -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '{app}\*' } | Stop-Process -Force; Start-Sleep -Milliseconds 800"""; Flags: runhidden waituntilterminated; RunOnceId: "CloseApp"

[UninstallDelete]
; Also what an update put there after the install.
Type: filesandordirs; Name: "{app}\licenses"
Type: filesandordirs; Name: "{app}\_update"
Type: files; Name: "{app}\*.old"
Type: files; Name: "{app}\*.md"
