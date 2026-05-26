@echo off
title OpenWood - Generador de GLBs

if "%~1"=="" (
    echo.
    echo  Arrastra un archivo JSON de mueble sobre este .bat para generar los GLBs.
    echo.
    pause
    exit /b
)

set "OPENWOOD_JSON=%~1"

:: ── Extraer furniture_id del JSON (via PowerShell) para mostrar la carpeta de salida ──
set "TMP_ID=%~dp0.ow_tmp"
powershell -NoProfile -Command "try { (Get-Content '%OPENWOOD_JSON%' -Raw | ConvertFrom-Json).furniture_id.Trim() } catch { '' }" > "%TMP_ID%" 2>nul
set /p FURN_ID=<"%TMP_ID%"
del "%TMP_ID%" 2>nul

if not "%FURN_ID%"=="" (
    set "OUTPUT_DIR=%~dp0output\%FURN_ID%"
) else (
    set "OUTPUT_DIR=%~dp0output"
)

echo.
echo  JSON de entrada  : %OPENWOOD_JSON%
echo  Carpeta de salida: %OUTPUT_DIR%
echo.
echo  Abriendo FreeCAD para generar los GLBs...
echo.

"C:\Program Files\FreeCAD 1.1\bin\freecad.exe" "C:\Users\Oscar\Desktop\OpenWood\generate_glbs.py"

echo.
echo  ================================================================
echo   GLBs guardados en:
echo     %OUTPUT_DIR%
echo  ================================================================
echo.
pause
