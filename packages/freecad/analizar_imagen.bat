@echo off
title OpenWood - Analizar imagen con Gemini

if "%~1"=="" (
    echo.
    echo  Arrastra una imagen de mueble sobre este .bat para obtener su JSON.
    echo  Formatos soportados: jpg, jpeg, png, webp, heic, heif, gif
    echo.
    echo  El modelo de Gemini se lee de .gemini_model ^(editable a mano^).
    echo  La API key se lee de .gemini_key  ^(crea el archivo si no existe^).
    echo.
    pause
    exit /b
)

set "IMAGE=%~1"
set "BASENAME=%~n1"

:: Mostrar el modelo activo (línea de .gemini_model que empieza por '* ')
set "MODEL_FILE=%~dp0.gemini_model"
set "TMP_MOD=%~dp0.ow_tmp_model"
powershell -NoProfile -Command "try { $line = (Select-String -Path '%MODEL_FILE%' -Pattern '^\s*\*\s*(\S+)' | Select-Object -First 1); $line.Matches[0].Groups[1].Value } catch { 'gemini-2.5-pro' }" > "%TMP_MOD%" 2>nul
set /p ACTIVE_MODEL=<"%TMP_MOD%"
del "%TMP_MOD%" 2>nul
if "%ACTIVE_MODEL%"=="" set "ACTIVE_MODEL=gemini-2.5-pro"

:: Detectar la versión activa del prompt (primera línea '## vN' del CHANGELOG)
set "CHANGELOG=%~dp0prompts\CHANGELOG.md"
set "TMP_VER=%~dp0.ow_tmp_pver"
powershell -NoProfile -Command "try { (Select-String -Path '%CHANGELOG%' -Pattern '^##\s+(v\d+)' | Select-Object -First 1).Matches[0].Groups[1].Value } catch { 'vUNK' }" > "%TMP_VER%" 2>nul
set /p ACTIVE_PROMPT=<"%TMP_VER%"
del "%TMP_VER%" 2>nul
if "%ACTIVE_PROMPT%"=="" set "ACTIVE_PROMPT=vUNK"

echo.
echo  Imagen : %IMAGE%
echo  Modelo : %ACTIVE_MODEL%
echo  Prompt : %ACTIVE_PROMPT%
echo  Salida : %~dp0test_data\%BASENAME%_%ACTIVE_MODEL%_%ACTIVE_PROMPT%.json
echo.

python "%~dp0gemini_analyze.py" "%IMAGE%"

echo.
echo  ================================================================
echo   Para cambiar de modelo, edita: %~dp0.gemini_model
echo   Para generar planos del JSON, arrastralo a generar_planos.bat
echo  ================================================================
echo.
pause
