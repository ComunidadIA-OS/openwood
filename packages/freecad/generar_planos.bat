@echo off
title OpenWood - Generador de planos

if "%~1"=="" (
    echo.
    echo  Arrastra un archivo JSON de mueble sobre este .bat para generar los planos.
    echo.
    pause
    exit /b
)

set "OPENWOOD_JSON=%~1"

:: ── Extraer furniture_id del JSON (via PowerShell) para conocer la carpeta de salida ──
set "TMP_ID=%~dp0.ow_tmp"
powershell -NoProfile -Command "try { (Get-Content '%OPENWOOD_JSON%' -Raw | ConvertFrom-Json).furniture_id.Trim() } catch { '' }" > "%TMP_ID%" 2>nul
set /p FURN_ID=<"%TMP_ID%"
del "%TMP_ID%" 2>nul

if not "%FURN_ID%"=="" (
    set "OUTPUT_DIR=%~dp0output\%FURN_ID%"
    set "OUTPUT_PDF=%~dp0output\%FURN_ID%\%FURN_ID%.pdf"
) else (
    set "OUTPUT_DIR=%~dp0output"
    set "OUTPUT_PDF="
)

echo.
echo  JSON de entrada  : %OPENWOOD_JSON%
echo  Carpeta de salida: %OUTPUT_DIR%
if not "%OUTPUT_PDF%"=="" echo  PDF combinado    : %OUTPUT_PDF%
echo.
echo  Abriendo FreeCAD...
echo  (Cierra FreeCAD cuando hayas terminado de revisar los planos)
echo.

"C:\Program Files\FreeCAD 1.1\bin\freecad.exe" "C:\Users\Oscar\Desktop\OpenWood\generate_drawings.py"

echo.
echo  ================================================================
echo   Planos guardados en:
echo     %OUTPUT_DIR%
if not "%OUTPUT_PDF%"=="" (
    echo.
    echo   PDF combinado ^(una hoja por pieza^):
    echo     %OUTPUT_PDF%
)
echo  ================================================================
echo.
pause
