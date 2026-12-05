@echo off
rem Liga o painel do pesquisador (http://localhost:3017/?r=1#painel).
rem Roda sozinho quando o Windows entra (registrado pelo ligar-com-o-windows.bat).
cd /d "C:\Users\thiag\Downloads\monitor-de-atividade"
set PORT=3017
title Catalogo - servidor do painel (nao feche)
npm.cmd run dev
