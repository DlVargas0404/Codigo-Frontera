@echo off
chcp 65001 >nul
cd /d "%~dp0"
set /p CF_USUARIO=Usuario del docente (sin espacios, ej. profe.tec): 
set /p CF_NOMBRE=Nombre completo: 
set /p CF_ROL=Rol (docente o admin) [docente]: 
if "%CF_ROL%"=="" set CF_ROL=docente
node server.js crear-docente %CF_USUARIO% "%CF_NOMBRE%" %CF_ROL%
pause
