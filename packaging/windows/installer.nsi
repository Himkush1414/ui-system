; The installer of Dream UI: scripts/dev/installer.sh packs it with NSIS.
;
; For one person, without administrator rights. Everything it writes:
;   %LOCALAPPDATA%\Programs\UISystem      the program
;   "Dream UI" in the Start menu, and on the desktop if ticked
;   HKCU\...\Uninstall\UISystem           the entry in Windows' app list
; It downloads nothing, starts no script and no shell, adds nothing that starts
; with Windows (that is a switch in the app, off at first), and nothing in it is
; compressed or hidden: a scanner sees the files as they are.
;
; Given by installer.sh: NAME, VERSION, VERSION4, STAGE, LISTS, OUT, ICON, SIDE; for the
; test (scripts/test/setup.ps1) also TESTDIR: other folders and another registry key.

Unicode true
SetCompress off
CRCCheck on
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all

!include MUI2.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include x64.nsh
!include StrFunc.nsh
${Using:StrFunc} StrLoc
${Using:StrFunc} UnStrLoc

!define PUBLISHER "Himkush1414"
!define SITE "https://github.com/Himkush1414/ui-system"
!ifdef TESTDIR
  !define LOCAL "${TESTDIR}\Local"
  !define ROAMING "${TESTDIR}\Roaming"
  !define MENU "${TESTDIR}\Programs"
  !define DESK "${TESTDIR}\Desktop"
  !define KEY "Software\DreamUiTest"
!else
  !define LOCAL "$LOCALAPPDATA"
  !define ROAMING "$APPDATA"
  !define MENU "$SMPROGRAMS"
  !define DESK "$DESKTOP"
  !define KEY "Software\Microsoft\Windows\CurrentVersion"
!endif
!define ENTRY "${KEY}\Uninstall\UISystem"
!define CLOSEAPP 1 ; ENDSESSION_CLOSEAPP: Windows' own word for "leave, you are being updated"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "${LOCAL}\Programs\UISystem"
BrandingText "${NAME} ${VERSION}"
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VERSION4}"
VIFileVersion "${VERSION4}"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "FileDescription" "${NAME} installer"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 ${PUBLISHER}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "OriginalFilename" "DreamUI-${VERSION}-setup.exe"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDE}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${SIDE}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "${NAME} ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "A dock, a notch, a top bar and more for Windows, each one yours to switch on or off.$\r$\n$\r$\nIt is installed for you only and needs no administrator rights. Nothing in Windows is changed until you choose it in the app, and everything goes back when you switch it off.$\r$\n$\r$\nYour settings are kept when you install over an earlier version."
!define MUI_FINISHPAGE_TITLE "${NAME} is installed"
!define MUI_FINISHPAGE_TEXT "Pick a look or your own modules; nothing changes until you confirm.$\r$\n$\r$\nCtrl+Alt+Shift+R puts Windows back at any time.$\r$\n$\r$\nTo remove it: Windows Settings > Apps > Installed apps > ${NAME}."
!define MUI_FINISHPAGE_RUN "$INSTDIR\ui-system.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${STAGE}\LICENSE"
!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; ------------------------------------------------------------------ the app runs
; $0 = 1 while one of our two programs is in use.
!macro InUse
  StrCpy $0 0
  !insertmacro Held "$INSTDIR\ui-system.exe"
  !insertmacro Held "$INSTDIR\ui-system-watchdog.exe"
!macroend
!macro Held FILE
  ${If} ${FileExists} "${FILE}"
    ClearErrors
    FileOpen $1 "${FILE}" a
    ${If} ${Errors}
      StrCpy $0 1
    ${Else}
      FileClose $1
    ${EndIf}
  ${EndIf}
!macroend
; The app is asked to leave, as Windows asks at an update: it puts Windows back
; first. It is never ended by force from here.
!macro LeaveFn UN
Function ${UN}Leave
  again:
  !insertmacro InUse
  ${If} $0 = 0
    Return
  ${EndIf}
  FindWindow $2 "UISystemHub"
  ${If} $2 <> 0
    DetailPrint "Asking ${NAME} to close"
    SendMessage $2 ${WM_QUERYENDSESSION} 0 ${CLOSEAPP} /TIMEOUT=5000
    SendMessage $2 ${WM_ENDSESSION} 1 ${CLOSEAPP} /TIMEOUT=15000
  ${EndIf}
  StrCpy $3 0
  ${DoWhile} $3 < 40
    Sleep 250
    !insertmacro InUse
    ${If} $0 = 0
      Return
    ${EndIf}
    IntOp $3 $3 + 1
  ${Loop}
  IfSilent stop
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME} is still open.$\r$\n$\r$\nQuit it with its icon near the clock (right-click > Quit), then choose Retry." IDRETRY again
  stop:
  SetErrorLevel 4
  Abort "${NAME} is still open; nothing was changed."
FunctionEnd
!macroend
!insertmacro LeaveFn ""
!insertmacro LeaveFn "un."

; ------------------------------------------------------------------ before it starts
!macro Refuse CODE TEXT
  MessageBox MB_OK|MB_ICONSTOP "${TEXT}" /SD IDOK
  SetErrorLevel ${CODE}
  Quit
!macroend
Function .onInit
  ${IfNot} ${RunningX64}
    !insertmacro Refuse 3 "${NAME} needs 64-bit Windows."
  ${EndIf}
  ${IfNot} ${AtLeastBuild} 19041
    !insertmacro Refuse 3 "${NAME} needs Windows 10 (2004) or newer."
  ${EndIf}
  ; The folder is always this one: the app, its updater and the uninstaller know it.
  StrCpy $INSTDIR "${LOCAL}\Programs\UISystem"
  ; WebView2, a part of Windows 11, draws its pages.
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONEXCLAMATION "${NAME} needs Microsoft Edge WebView2, which is missing on this PC.$\r$\n$\r$\nOpen Microsoft's download page now? Install it, then start this installer again." /SD IDNO IDNO +2
    ExecShell "open" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
    SetErrorLevel 3
    Quit
  ${EndIf}
  ; Somebody else's folder of that name is left alone.
  ${If} ${FileExists} "$INSTDIR\*.*"
  ${AndIfNot} ${FileExists} "$INSTDIR\install.json"
  ${AndIfNot} ${FileExists} "$INSTDIR\ui-system.exe"
    FindFirst $1 $2 "$INSTDIR\*.*"
    ${DoWhile} $2 != ""
      ${If} $2 != "."
      ${AndIf} $2 != ".."
        FindClose $1
        !insertmacro Refuse 3 "$INSTDIR holds files that are not ours. Nothing was changed."
      ${EndIf}
      FindNext $1 $2
    ${Loop}
    FindClose $1
  ${EndIf}
FunctionEnd

; ------------------------------------------------------------------ shortcuts
; Never over a shortcut of that name that opens something else.
!macro Shortcut FOLDER
  StrCpy $1 "$INSTDIR\ui-system.exe"
  ${If} ${FileExists} "${FOLDER}\${NAME}.lnk"
    !insertmacro Target "${FOLDER}\${NAME}.lnk"
  ${EndIf}
  ${If} $1 == "$INSTDIR\ui-system.exe"
    CreateShortcut "${FOLDER}\${NAME}.lnk" "$INSTDIR\ui-system.exe" "" "$INSTDIR\ui-system.exe" 0 SW_SHOWNORMAL "" "${NAME}: settings, modules and the On/Off switch"
  ${EndIf}
!macroend
; $1 = where a shortcut leads (IShellLinkW, IPersistFile).
!macro Target LNK
  StrCpy $1 ""
  System::Call 'ole32::CoCreateInstance(g "{00021401-0000-0000-C000-000000000046}", p 0, i 1, g "{000214F9-0000-0000-C000-000000000046}", *p .r8) i .r9'
  ${If} $9 = 0
    System::Call '$8->0(g "{0000010b-0000-0000-C000-000000000046}", *p .r7) i .r9'
    ${If} $9 = 0
      System::Call '$7->5(w "${LNK}", i 0) i .r9'
      ${If} $9 = 0
        System::Call '$8->3(w .r1, i ${NSIS_MAX_STRLEN}, p 0, i 0)'
      ${EndIf}
      System::Call '$7->2()'
    ${EndIf}
    System::Call '$8->2()'
  ${EndIf}
!macroend

; ------------------------------------------------------------------ install
Section "${NAME}" SecApp
  SectionIn RO
  Call Leave
  SetOverwrite on
  ClearErrors
  !include "${LISTS}\install.nsh"
  ${If} ${Errors}
    SetErrorLevel 5
    Abort "The files could not be written. Is the disk full? Run the installer again; your settings are kept."
  ${EndIf}
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  ; What the script installer of earlier versions left.
  Delete "$INSTDIR\uninstall.ps1"
  ReadRegStr $0 HKCU "${KEY}\Run" "UISystemRecover"
  ${StrLoc} $1 "$0" "$INSTDIR" ">"
  ${If} $1 != ""
    DeleteRegValue HKCU "${KEY}\Run" "UISystemRecover"
  ${EndIf}

  !insertmacro Shortcut "${MENU}"

  WriteRegStr HKCU "${ENTRY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${ENTRY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${ENTRY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${ENTRY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ENTRY}" "DisplayIcon" "$INSTDIR\ui-system.exe,0"
  WriteRegStr HKCU "${ENTRY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${ENTRY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegStr HKCU "${ENTRY}" "URLInfoAbout" "${SITE}"
  WriteRegDWORD HKCU "${ENTRY}" "NoModify" 1
  WriteRegDWORD HKCU "${ENTRY}" "NoRepair" 1
  SectionGetSize ${SecApp} $0
  WriteRegDWORD HKCU "${ENTRY}" "EstimatedSize" $0
SectionEnd

Section "Shortcut on the desktop" SecDesk
  !insertmacro Shortcut "${DESK}"
SectionEnd

; ------------------------------------------------------------------ uninstall
!macro UnShortcut FOLDER LINK
  ${If} ${FileExists} "${FOLDER}\${LINK}.lnk"
    !insertmacro Target "${FOLDER}\${LINK}.lnk"
    ${If} $1 == "$INSTDIR\ui-system.exe"
      Delete "${FOLDER}\${LINK}.lnk"
    ${EndIf}
  ${EndIf}
!macroend
!macro UnRun WHERE VALUE
  ReadRegStr $0 HKCU "${KEY}\${WHERE}" "${VALUE}"
  ${UnStrLoc} $1 "$0" "$INSTDIR" ">"
  ${If} $1 != ""
    DeleteRegValue HKCU "${KEY}\${WHERE}" "${VALUE}"
  ${EndIf}
!macroend

Var Restored
Section "un.${NAME}" UnApp
  SectionIn RO
  Call un.Leave
  ; Windows as it was, from the copy made before the first change.
  StrCpy $Restored 0
  ${If} ${FileExists} "$INSTDIR\ui-system-watchdog.exe"
    ExecWait '"$INSTDIR\ui-system-watchdog.exe" --restore' $Restored
  ${EndIf}
  ${If} ${FileExists} "${ROAMING}\UISystem\lockscreen\before.json"
    ExecWait '"$INSTDIR\ui-system.exe" --restore-lock-screen' $0
  ${EndIf}
  !insertmacro UnRun "Run" "UISystem"
  !insertmacro UnRun "Run" "UISystemRecover"
  !insertmacro UnRun "RunOnce" "UISystemRecovery"
  !insertmacro UnShortcut "${MENU}" "${NAME}"
  !insertmacro UnShortcut "${DESK}" "${NAME}"
  !insertmacro UnShortcut "${MENU}" "UI System"
  !insertmacro UnShortcut "${DESK}" "UI System"
  !insertmacro UnShortcut "${MENU}" "UI"
  !insertmacro UnShortcut "${DESK}" "UI"
  DeleteRegKey HKCU "${ENTRY}"
  SetOutPath "$TEMP"
  !include "${LISTS}\uninstall.nsh"
  ; The packs that come with the app; also one an update of the app has added.
  RMDir /r "$INSTDIR\themes"
  Delete "$INSTDIR\uninstall.exe"
  Delete "$INSTDIR\uninstall.ps1"
  Delete "$INSTDIR\install.json"
  RMDir /r "$INSTDIR\.before-update"
  ; Only when empty: a file somebody put there stays, and its folder.
  RMDir "$INSTDIR"
SectionEnd

Section "un.Settings, caches and logs" UnData
  ; Our own files by name. Notes, reminders, links, the shelf's list, lyrics and
  ; packs are the person's: they stay (as in scripts/uninstall.ps1).
  !define C "${ROAMING}\UISystem"
  Delete "${C}\config.json"
  Delete "${C}\profile.json"
  Delete "${C}\config.corrupt.json"
  Delete "${C}\config.tmp"
  Delete "${C}\suspended"
  Delete "${C}\backup.tmp"
  Delete "${C}\backup.corrupt.json"
  Delete "${C}\config.v1.json"
  Delete "${C}\config.v2.json"
  Delete "${C}\config.before-import.json"
  Delete "${C}\crashes.json"
  Delete "${C}\starts.json"
  Delete "${C}\starts.test.json"
  Delete "${C}\lyrics-folder.bin"
  ${If} $Restored = 0
    Delete "${C}\backup.json"
  ${EndIf}
  Delete "${C}\notch\clipboard.bin"
  Delete "${C}\notch\screentime.json"
  RMDir "${C}\notch"
  ; Our smaller copies of the pictures behind the notch: 16 hex digits.
  FindFirst $1 $2 "${C}\pictures\????????????????.bin"
  ${DoWhile} $2 != ""
    Delete "${C}\pictures\$2"
    FindNext $1 $2
  ${Loop}
  FindClose $1
  RMDir "${C}\pictures"
  ${IfNot} ${FileExists} "${C}\lockscreen\before.json"
    Delete "${C}\lockscreen\before.jpg"
    Delete "${C}\lockscreen\before.png"
    RMDir "${C}\lockscreen"
  ${EndIf}
  RMDir "${C}\themes"
  RMDir "${C}"
  !define L "${LOCAL}\UISystem"
  RMDir /r "${L}\icons"
  RMDir /r "${L}\logs"
  RMDir /r "${L}\drag"
  RMDir /r "${L}\update"
  RMDir /r "${L}\wallpapers"
  Delete "${L}\watchdog.json"
  Delete "${L}\heartbeat"
  Delete "${L}\heartbeat.tmp"
  RMDir "${L}"
  ; What the web view kept for our own pages. It lets go of its files a moment
  ; after the app has closed.
  StrCpy $3 0
  ${DoWhile} $3 < 20
    RMDir /r "${LOCAL}\app.uisystem.desktop\EBWebView"
    ${IfNot} ${FileExists} "${LOCAL}\app.uisystem.desktop\EBWebView\*.*"
      ${Break}
    ${EndIf}
    Sleep 300
    IntOp $3 $3 + 1
  ${Loop}
  RMDir "${LOCAL}\app.uisystem.desktop"
SectionEnd
