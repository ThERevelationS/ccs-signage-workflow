@echo off
rem Skips MCP servers inside CCS permit-fleet AI sessions (CCS_FLEET_ACP=1); runs them normally everywhere else.
if "%CCS_FLEET_ACP%"=="1" exit /b 0
%*
