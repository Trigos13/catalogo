# Publicar a tela dos participantes no GitHub Pages

O site publicado tem **só a tela do participante** (catálogo, filtros e página do livro).
O painel (importar, buscar ISBN, logs) continua no seu computador.
Os logs vão para a planilha Google pelo Apps Script.

## Uma vez só

1. Crie uma conta em https://github.com.
2. Crie um repositório **público** e **vazio** (ex.: `catalogo`). No plano grátis, o GitHub Pages exige repositório público.
3. No PowerShell, dentro da pasta do projeto, troque `SEU-USUARIO` e rode:

   ```powershell
   git init -b main
   git add .
   git commit -m "Primeira versão"
   git remote add origin https://github.com/SEU-USUARIO/catalogo.git
   git push -u origin main
   ```

   No primeiro `push`, o Windows abre uma janela para você entrar no GitHub.
4. No repositório, no GitHub:
   - **Settings → Pages → Source: GitHub Actions**.
   - **Settings → Secrets and variables → Actions → Variables → New repository variable**:
     nome `VITE_LOGS_SCRIPT_URL`, valor = a URL do Apps Script que termina em `/exec`.
5. Em **Actions**, rode de novo o "Publicar site" (ou faça um novo envio). Em cerca de 1 minuto, o site fica em:
   - Dia 1: `https://SEU-USUARIO.github.io/catalogo/?dia=1`
   - Dia 2: `https://SEU-USUARIO.github.io/catalogo/?dia=2`
   - O participante não é identificado: cada aparelho sorteia um código aleatório. O link não leva nome
     (`&p=` é ignorado, a não ser nos testes: `&p=teste-...`, que a planilha marca como teste).
   - De onde veio: no QR code use `&origem=qr`, na etiqueta NFC `&origem=nfc`
     (ex.: `?dia=1&origem=qr`). Sem isso, a planilha mostra `link`.

## Toda vez que mudar os livros

1. Abra o painel no seu computador (`http://localhost:3017/#painel`), com o servidor rodando.
2. Importe ou edite os livros e espere a busca nos portais terminar.
3. Clique em **Publicar site**. O botão mostra o andamento (`Publicando 12/300`).
   Ele busca os dados extras de cada livro (Wikipédia, autor, capa), grava em `public/` e envia ao GitHub.
4. O site atualiza cerca de 1 minuto depois.

O livro que já foi publicado não é buscado de novo. Se você mudar o título ou o ISBN de um livro,
apague o arquivo dele em `public/dossie/` antes de publicar.

## Cuidados

- Tudo no repositório é público: o código, o catálogo e a URL do Apps Script. A senha do painel e a pasta `data/` não vão para o GitHub.
- Quem tiver a URL do Apps Script consegue mandar linhas para a planilha.
