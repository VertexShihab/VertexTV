; Round 12: the v0.4.29/v0.4.30 exe + installer already embed the
; dark logo A icon (verified byte-for-byte in the release setup
; exe resource), but Windows kept showing the old corner-flag icon
; from its icon cache / pinned shortcut after upgrading in place.
; Tell the shell associations changed so Explorer drops the cached
; icon for the exe and its shortcuts right after install/uninstall.
!macro NSIS_HOOK_POSTINSTALL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, i 0, i 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, i 0, i 0)'
!macroend
