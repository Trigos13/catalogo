@echo off
rem Faz o servidor do painel ligar sozinho sempre que voce entrar no Windows (minimizado).
rem Para desfazer: reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v CatalogoServidor /f
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v CatalogoServidor /t REG_SZ /d "cmd /c start \"Catalogo\" /min \"C:\Users\thiag\Downloads\monitor-de-atividade\iniciar-servidor.bat\"" /f
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v CatalogoServidor > "%USERPROFILE%\.cache\video-editor\catalogo-inicio.txt" 2>&1
