; ZenTrades Lead Bot — Windows installer (NSIS 3).
; Per-user install, no admin rights: %LOCALAPPDATA%\ZenTrades Lead Bot
; Build (from zt-lead-bot):  node installer/stage.mjs --os windows --out build/windows/payload
;                            makensis -DVERSION=1.1.0 -DOUTFILE=<path>.exe installer/windows/LeadBot.nsi
; Silent install (IT / tests):
;   ZenTrades-Lead-Bot-Setup.exe /S /NAME="Jane Doe" /TOKEN=pat-... /CODE=ZT1.... [/AT=07:30] [/NOSCHEDULE]
;   Exit code 0 = installed, 2 = missing settings, 3 = setup failed.

Unicode true
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "TextFunc.nsh"

!ifndef VERSION
  !define VERSION "1.1.0"
!endif
!ifndef PAYLOAD
  !define PAYLOAD "..\..\build\windows\payload"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\..\build\ZenTrades-Lead-Bot-Setup.exe"
!endif
!define APP "ZenTrades Lead Bot"
!define REGKEY "Software\ZenTrades Lead Bot"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZenTradesLeadBot"
!define MENU "$SMPROGRAMS\ZenTrades Lead Bot"

Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\ZenTrades Lead Bot"
InstallDirRegKey HKCU "${REGKEY}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show
BrandingText "ZenTrades Lead Bot ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "${APP} installer"
VIAddVersionKey "CompanyName" "ZenTrades"
VIAddVersionKey "LegalCopyright" "ZenTrades"

Var Name
Var Token
Var Code
Var At
Var NoSchedule
Var Offline
Var HasTeam
Var hName
Var hToken
Var hCode
Var hAt
Var hNoSched

!define MUI_ABORTWARNING
!define MUI_ICON "${NSISDIR}\Contrib\Graphics\Icons\modern-install.ico"
!define MUI_UNICON "${NSISDIR}\Contrib\Graphics\Icons\modern-uninstall.ico"
!define MUI_WELCOMEPAGE_TITLE "Install the ${APP}"
!define MUI_WELCOMEPAGE_TEXT "This sets up the ZenTrades daily lead bot on this PC:$\r$\n$\r$\n  - the bot and its own copy of Node.js (downloaded once, about 30 MB)$\r$\n  - a daily run at the time you choose$\r$\n  - Start menu shortcuts to run it, check HubSpot and open your leads$\r$\n$\r$\nYou'll need your HubSpot private-app token and the team setup code from the Lead Bot page. No admin rights needed.$\r$\n$\r$\nThe bot uses Microsoft Edge or Google Chrome, which this PC already has."
!insertmacro MUI_PAGE_WELCOME
Page custom SettingsPage SettingsLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "The lead bot is installed"
!define MUI_FINISHPAGE_TEXT "Your leads will land in the 'ZenTrades Leads' folder on your desktop, and in the team's Lead Bot page.$\r$\n$\r$\nFirst, check that the HubSpot dedupe works with your portal. Then run a first batch with the browser visible."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Check the HubSpot dedupe now (recommended)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunCheck
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Run a first batch now, with the browser visible"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION RunHeaded
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NAME=" $Name
  ${GetOptions} $R0 "/TOKEN=" $Token
  ${GetOptions} $R0 "/CODE=" $Code
  ${GetOptions} $R0 "/AT=" $At
  StrCpy $NoSchedule 0
  ClearErrors
  ${GetOptions} $R0 "/NOSCHEDULE" $R1
  ${IfNot} ${Errors}
    StrCpy $NoSchedule 1
  ${EndIf}
  StrCpy $Offline 0
  ClearErrors
  ${GetOptions} $R0 "/OFFLINE" $R1
  ${IfNot} ${Errors}
    StrCpy $Offline 1
  ${EndIf}

  ; Upgrading: start from the settings already on this PC.
  StrCpy $HasTeam 0
  ${If} ${FileExists} "$INSTDIR\.env"
    ${If} $Name == ""
      ${ConfigRead} "$INSTDIR\.env" "ZT_SDR_NAME=" $Name
    ${EndIf}
    ${If} $Token == ""
      ${ConfigRead} "$INSTDIR\.env" "HUBSPOT_TOKEN=" $Token
    ${EndIf}
    ${If} $Code == ""
      ${ConfigRead} "$INSTDIR\.env" "ZT_SETUP_CODE=" $Code
    ${EndIf}
    ${ConfigRead} "$INSTDIR\.env" "ZT_TEAM_URL=" $R1
    ${If} $R1 != ""
      StrCpy $HasTeam 1
    ${EndIf}
  ${EndIf}
  ${If} $At == ""
    ReadRegStr $At HKCU "${REGKEY}" "At"
  ${EndIf}
  ${If} $At == ""
    StrCpy $At "07:30"
  ${EndIf}

  ${If} ${Silent}
    Call Validate
    Pop $R2
    ${If} $R2 != ""
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

; Pushes "" when the settings are usable, else a message.
Function Validate
  ${If} $Name == ""
    Push "Please enter your name, as the team should see it."
    Return
  ${EndIf}
  ${If} $Token == ""
    Push "Please enter your HubSpot private-app token."
    Return
  ${EndIf}
  ${If} $Code == ""
  ${AndIf} $HasTeam == 0
    Push "Please paste the team setup code from the Lead Bot page (it starts with ZT1.)."
    Return
  ${EndIf}
  ${If} $Code != ""
    StrCpy $R3 $Code 4
    ${If} $R3 != "ZT1."
      Push "That team setup code doesn't look right: it starts with ZT1. Copy it again from the Lead Bot page."
      Return
    ${EndIf}
  ${EndIf}
  StrLen $R3 $At
  StrCpy $R4 $At 1 2
  ${If} $R3 != 5
  ${OrIf} $R4 != ":"
    Push "Please enter the daily time as HH:MM, for example 07:30."
    Return
  ${EndIf}
  Push ""
FunctionEnd

Function SettingsPage
  !insertmacro MUI_HEADER_TEXT "Your settings" "Needed once. Change them later with Start menu > ZenTrades Lead Bot > Edit settings."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 10u "Your name (as the team will see it)"
  Pop $0
  ${NSD_CreateText} 0 11u 100% 12u "$Name"
  Pop $hName
  ${NSD_CreateLabel} 0 29u 100% 10u "HubSpot private-app token (read-only scopes)"
  Pop $0
  ${NSD_CreatePassword} 0 40u 100% 12u "$Token"
  Pop $hToken
  ${NSD_CreateLabel} 0 58u 100% 10u "Team setup code (on the Lead Bot page after you sign in; starts with ZT1.)"
  Pop $0
  ${NSD_CreateText} 0 69u 100% 12u "$Code"
  Pop $hCode
  ${NSD_CreateLabel} 0 87u 100% 10u "Run every day at (24-hour clock, HH:MM)"
  Pop $0
  ${NSD_CreateText} 0 98u 22% 12u "$At"
  Pop $hAt
  ${NSD_CreateCheckbox} 28% 98u 72% 12u "Don't schedule it; I'll run it myself"
  Pop $hNoSched
  ${If} $NoSchedule == 1
    ${NSD_Check} $hNoSched
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function SettingsLeave
  ${NSD_GetText} $hName $Name
  ${NSD_GetText} $hToken $Token
  ${NSD_GetText} $hCode $Code
  ${NSD_GetText} $hAt $At
  ${NSD_GetState} $hNoSched $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $NoSchedule 1
  ${Else}
    StrCpy $NoSchedule 0
  ${EndIf}
  Call Validate
  Pop $0
  ${If} $0 != ""
    MessageBox MB_ICONEXCLAMATION|MB_OK "$0"
    Abort
  ${EndIf}
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  ; Replace the program; keep settings (.env), leads (out), history (data), logs and Node.
  RMDir /r "$INSTDIR\src"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\config"
  RMDir /r "$INSTDIR\node_modules"
  File /r "${PAYLOAD}\*.*"
  CreateDirectory "$INSTDIR\out"

  ${IfNot} ${FileExists} "$INSTDIR\.env"
    FileOpen $0 "$INSTDIR\.env" w
    FileWrite $0 "# Lead bot settings. Change them with Start menu > ZenTrades Lead Bot > Edit settings.$\r$\n"
    FileWrite $0 "# Holds your HubSpot token and the team key: never share this file outside the team.$\r$\n"
    FileWrite $0 "ZT_MIX=even$\r$\n"
    FileClose $0
  ${EndIf}
  ${ConfigWrite} "$INSTDIR\.env" "ZT_SDR_NAME=" "$Name" $0
  ${ConfigWrite} "$INSTDIR\.env" "HUBSPOT_TOKEN=" "$Token" $0
  ${If} $Code != ""
    ${ConfigWrite} "$INSTDIR\.env" "ZT_SETUP_CODE=" "$Code" $0
    ; The setup code replaces a team URL and key from an older zip install.
    ${ConfigWrite} "$INSTDIR\.env" "ZT_TEAM_URL=" "" $0
    ${ConfigWrite} "$INSTDIR\.env" "ZT_TEAM_KEY=" "" $0
  ${EndIf}

  DetailPrint "Getting Node.js and setting up the daily run (this can take a minute)..."
  StrCpy $1 ""
  ${If} $NoSchedule == 1
    StrCpy $1 "$1 -NoSchedule"
  ${EndIf}
  ${If} $Offline == 1
    StrCpy $1 "$1 -Offline"
  ${EndIf}
  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\scripts\setup-windows.ps1" -At $At$1'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "Setup could not finish (see the details in this window). Check the internet connection and run the installer again." /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndIf}

  CreateDirectory "${MENU}"
  CreateShortcut "${MENU}\Run lead bot now.lnk" "$INSTDIR\scripts\bot.cmd" "now" "$SYSDIR\shell32.dll" 137
  CreateShortcut "${MENU}\Run lead bot (browser visible).lnk" "$INSTDIR\scripts\bot.cmd" "headed" "$SYSDIR\shell32.dll" 13
  CreateShortcut "${MENU}\Check HubSpot dedupe.lnk" "$INSTDIR\scripts\bot.cmd" "check" "$SYSDIR\shell32.dll" 23
  CreateShortcut "${MENU}\Check setup.lnk" "$INSTDIR\scripts\bot.cmd" "doctor" "$SYSDIR\shell32.dll" 21
  CreateShortcut "${MENU}\Leads folder.lnk" "$INSTDIR\out"
  CreateShortcut "${MENU}\Edit settings.lnk" "$WINDIR\notepad.exe" '"$INSTDIR\.env"'
  CreateShortcut "${MENU}\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\ZenTrades Leads.lnk" "$INSTDIR\out"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${REGKEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "At" "$At"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "ZenTrades"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" $0
SectionEnd

Function RunCheck
  ExecShell "open" "$INSTDIR\scripts\bot.cmd" "check"
FunctionEnd

Function RunHeaded
  ExecShell "open" "$INSTDIR\scripts\bot.cmd" "headed"
FunctionEnd

Section "Uninstall"
  nsExec::ExecToLog 'powershell.exe -NoProfile -Command "Unregister-ScheduledTask -TaskName $\'ZenTrades Lead Bot$\' -Confirm:$$false -ErrorAction SilentlyContinue"'
  Pop $0
  RMDir /r "$INSTDIR\src"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\config"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\node"
  RMDir /r "$INSTDIR\logs"
  Delete "$INSTDIR\.env"
  Delete "$INSTDIR\.env.example"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  RMDir /r "${MENU}"
  Delete "$DESKTOP\ZenTrades Leads.lnk"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "${REGKEY}"
  ${If} ${FileExists} "$INSTDIR\out\*.*"
    DetailPrint "Your leads were kept in $INSTDIR\out"
  ${EndIf}
SectionEnd
