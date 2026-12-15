; Ritim62 kurulum programı – Hazırlayan: CANER62
Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"

!define APPNAME "Ritim62"
!define VERSION "1.2.0"
!define PUBLISHER "CANER62"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ritim62"

Name "${APPNAME}"
OutFile "..\dist\Ritim62-Kurulum-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Ritim62"
InstallDirRegKey HKCU "Software\Ritim62" "InstallDir"
RequestExecutionLevel user
BrandingText "Ritim62 · Hazırlayan: CANER62"

VIProductVersion "1.2.0.0"
VIAddVersionKey /LANG=1055 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1055 "CompanyName" "${PUBLISHER}"
VIAddVersionKey /LANG=1055 "FileDescription" "Ritim62 Kurulum"
VIAddVersionKey /LANG=1055 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1055 "LegalCopyright" "CANER62"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Ritim62 kurulumuna hoş geldiniz"
!define MUI_WELCOMEPAGE_TEXT "YouTube Music için Spotify tarzı masaüstü oynatıcı.$\r$\n$\r$\nVideo, 10 bantlı ekolayzır, mini oynatıcı ve arka planda çalma.$\r$\n$\r$\nDevam etmek için İleri'ye tıklayın."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Ritim62.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Ritim62'yi şimdi başlat"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Turkish"

Section "Ritim62" SecMain
  ; açıksa kapat
  nsExec::Exec 'taskkill /F /IM Ritim62.exe'
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  File "icon.ico"
  CreateDirectory "$SMPROGRAMS\Ritim62"
  CreateShortCut "$SMPROGRAMS\Ritim62\Ritim62.lnk" "$INSTDIR\Ritim62.exe" "" "$INSTDIR\icon.ico" 0
  CreateShortCut "$SMPROGRAMS\Ritim62\Ritim62'yi Kaldır.lnk" "$INSTDIR\Kaldir.exe" "" "$INSTDIR\icon.ico" 0
  CreateShortCut "$DESKTOP\Ritim62.lnk" "$INSTDIR\Ritim62.exe" "" "$INSTDIR\icon.ico" 0
  WriteRegStr HKCU "Software\Ritim62" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Kaldir.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  WriteUninstaller "$INSTDIR\Kaldir.exe"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM Ritim62.exe'
  Delete "$DESKTOP\Ritim62.lnk"
  RMDir /r "$SMPROGRAMS\Ritim62"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\Ritim62"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.caner62.ritim62"
SectionEnd
