Unicode true
RequestExecutionLevel user
Name "LimitDeck"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\LimitDeck"
Icon "..\windows\LimitDeck.ico"
UninstallIcon "..\windows\LimitDeck.ico"
SetCompressor zlib
AutoCloseWindow true
ShowInstDetails nevershow
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\LimitDeck"

Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section "Install"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\LimitDeck.lnk" "$INSTDIR\LimitDeck.exe" "" "$INSTDIR\resources\app\windows\LimitDeck.ico"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "LimitDeck"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\resources\app\windows\LimitDeck.ico"
  Exec '"$INSTDIR\LimitDeck.exe"'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\LimitDeck.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.limitdeck.desktop"
  ; Remove only the files installed by this package. Keep user settings.
  !include "${REMOVALS}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
