@echo off
setlocal enabledelayedexpansion

REM Absolute path to launch.vbs (this script lives in the same folder).
REM launch.vbs runs node hidden, so no cmd window flashes when the registry
REM entry fires. preview.cmd is kept for terminal-visible debugging.
set "TARGET=%~dp0launch.vbs"
REM Escape backslashes for .reg file content.
set "TARGET_REG=!TARGET:\=\\!"

set "REGFILE=%TEMP%\md-preview-install.reg"

> "%REGFILE%" echo Windows Registry Editor Version 5.00
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\SystemFileAssociations\.md\shell\MdPreview]
>>"%REGFILE%" echo @="Open in Markdown Preview"
>>"%REGFILE%" echo "Icon"="\"!TARGET_REG!\""
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\SystemFileAssociations\.md\shell\MdPreview\command]
>>"%REGFILE%" echo @="wscript.exe \"!TARGET_REG!\" \"%%1\""
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\SystemFileAssociations\.markdown\shell\MdPreview]
>>"%REGFILE%" echo @="Open in Markdown Preview"
>>"%REGFILE%" echo "Icon"="\"!TARGET_REG!\""
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\SystemFileAssociations\.markdown\shell\MdPreview\command]
>>"%REGFILE%" echo @="wscript.exe \"!TARGET_REG!\" \"%%1\""
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\Directory\Background\shell\MdPreview]
>>"%REGFILE%" echo @="Open in Markdown Preview"
>>"%REGFILE%" echo "Icon"="\"!TARGET_REG!\""
>>"%REGFILE%" echo.
>>"%REGFILE%" echo [HKEY_CURRENT_USER\Software\Classes\Directory\Background\shell\MdPreview\command]
>>"%REGFILE%" echo @="wscript.exe \"!TARGET_REG!\" \"%%V\""

reg import "%REGFILE%"
set "RC=%ERRORLEVEL%"
del "%REGFILE%" >nul 2>&1

if "%RC%"=="0" (
  echo md-preview context-menu entries installed for current user.
) else (
  echo Registry import failed with code %RC%.
)

endlocal
