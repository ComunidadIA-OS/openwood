; Inno Setup script para OpenWood
; Compilar con: iscc installer\installer.iss
; (requiere Inno Setup 6: https://jrsoftware.org/isdl.php)

#define MyAppName "OpenWood"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "OpenWood"
#define MyAppExeName "OpenWood.exe"

[Setup]
AppId={{A7F4E1B0-9C2D-4E5F-8B3A-1D2E3F4A5B6C}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
DisableDirPage=no
OutputDir=..\build\installer
OutputBaseFilename=OpenWood-Setup-{#MyAppVersion}
Compression=lzma
SolidCompression=yes
WizardStyle=modern
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
CloseApplications=no
SetupIconFile=..\assets\icon.ico
UninstallDisplayIcon={app}\icon.ico

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "..\build\OpenWood.exe";          DestDir: "{app}";                Flags: ignoreversion
Source: "..\build\icon.ico";              DestDir: "{app}";                Flags: ignoreversion
Source: "..\build\node.exe";              DestDir: "{app}";                Flags: ignoreversion
Source: "..\build\backend\*";             DestDir: "{app}\backend";        Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\frontend\dist\*";       DestDir: "{app}\frontend\dist";  Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\freecad\*";             DestDir: "{app}\freecad";        Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\freecad_assets\*";      DestDir: "{app}\freecad_assets"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\freecad_lib\*";         DestDir: "{app}\freecad_lib";    Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\freecad-bin\*";         DestDir: "{app}\freecad-bin";    Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{#MyAppName}";              Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icon.ico"
Name: "{autodesktop}\{#MyAppName}";               Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon
Name: "{userprograms}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent
