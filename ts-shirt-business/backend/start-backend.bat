@echo off
title KSG Menswear Backend Server
echo Starting KSG Menswear backend server at http://localhost:8765/ ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
