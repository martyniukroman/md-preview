@echo off
reg delete "HKCU\Software\Classes\SystemFileAssociations\.md\shell\MdPreview" /f >nul 2>&1
reg delete "HKCU\Software\Classes\SystemFileAssociations\.markdown\shell\MdPreview" /f >nul 2>&1
reg delete "HKCU\Software\Classes\Directory\Background\shell\MdPreview" /f >nul 2>&1
echo md-preview context-menu entries removed.
