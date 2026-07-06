; Custom NSIS install logic for Activity Intelligence

!macro customInit
  ; Check if app is running before install
  nsExec::ExecToLog 'tasklist /FI "IMAGENAME eq Activity Intelligence.exe" /NH'
  Pop $0
  ${If} $0 == "0"
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "检测到 Activity Intelligence 正在运行，安装前请先关闭应用。" IDOK continue IDCANCEL abort
    abort:
      Abort
    continue:
  ${EndIf}
!macroend

!macro customInstall
  ; Create app config and local runtime data directories
  CreateDirectory "$APPDATA\Activity Intelligence"
  CreateDirectory "$LOCALAPPDATA\Activity Intelligence"
  CreateDirectory "$LOCALAPPDATA\Activity Intelligence\data"
  CreateDirectory "$LOCALAPPDATA\Activity Intelligence\captures"
  CreateDirectory "$LOCALAPPDATA\Activity Intelligence\logs"

  ; Write default collector config if not exists
  IfFileExists "$APPDATA\Activity Intelligence\activity_collector.config.json" skipConfig
    FileOpen $0 "$APPDATA\Activity Intelligence\activity_collector.config.json" w
    FileWrite $0 '{$\r$\n'
    FileWrite $0 '  "poll_interval": 0.5,$\r$\n'
    FileWrite $0 '  "hash_threshold": 6,$\r$\n'
    FileWrite $0 '  "thumb_width": 480,$\r$\n'
    FileWrite $0 '  "thumb_height": 270,$\r$\n'
    FileWrite $0 '  "capture": { "interval_sec": 60, "jpeg_quality": 75, "scale_ratio": 1.0 },$\r$\n'
    FileWrite $0 '  "uia": { "enabled": true, "timeout_ms": 350, "max_nodes": 800, "min_content_area_ratio": 0.25, "detector_version": "uia_v1" },$\r$\n'
    FileWrite $0 '  "interaction": { "enabled": true, "mouse_move_enabled": true, "mouse_click_enabled": true, "mouse_scroll_enabled": true, "keyboard_enabled": true, "focus_enabled": true, "mouse_move_min_interval_ms": 250, "keyboard_capture_text": true, "flush_interval_sec": 1.0, "max_batch_size": 200 },$\r$\n'
    FileWrite $0 '  "data_retention_days": 30,$\r$\n'
    FileWrite $0 '  "cleanup_interval_sec": 86400,$\r$\n'
    FileWrite $0 '  "ignore_pids": [],$\r$\n'
    FileWrite $0 '  "ignore_process_names": []$\r$\n'
    FileWrite $0 '}$\r$\n'
    FileClose $0
  skipConfig:
!macroend

!macro customUnInit
  ; Ask whether to keep user data on uninstall
  MessageBox MB_YESNO|MB_ICONQUESTION "是否保留用户数据（数据库、截图、日志）？" IDYES keepData IDNO removeData
  keepData:
    Goto done
  removeData:
    RMDir /r "$APPDATA\Activity Intelligence"
    RMDir /r "$LOCALAPPDATA\Activity Intelligence"
  done:
!macroend

!macro customUnInstall
  ; Clean up auto-start registry on uninstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ActivityIntelligence"
!macroend
