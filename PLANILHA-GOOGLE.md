# Ligar o app a uma planilha do Google (passo a passo)

Depois disto, cada ação dos participantes vira uma linha numa planilha sua do Google, nas abas **Dia 1** e **Dia 2**.
Leva uns 10 minutos e é feito **uma vez só**.

> Nomes dos menus conferidos na documentação do Google em 02/12/2026
> (developers.google.com/apps-script/guides/web). Se algum nome estiver um pouco diferente na sua tela, procure o mais parecido.

**Antes de começar:** use uma conta **Gmail pessoal**. Contas de escola ou empresa (Google Workspace) às vezes
não mostram a opção "Qualquer pessoa" no passo 4, e aí os celulares não conseguem gravar.

---

## Passo 1 — Criar a planilha

1. No computador, abra **https://sheets.google.com** e entre na sua conta.
2. Clique em **Em branco** (o quadro com o **+** colorido).
3. Clique em **Planilha sem título** (no alto, à esquerda) e dê um nome, por exemplo **Logs da pesquisa**. Tecle Enter.
4. Não crie abas nem colunas. O script cria as abas **Dia 1** e **Dia 2**, com os títulos, quando chegar a primeira linha.
   A aba **Página1** que já existe pode ficar (ou ser apagada depois).

## Passo 2 — Abrir o Apps Script da planilha

1. Na planilha, no menu de cima, clique em **Extensões → Apps Script**.
2. Abre uma aba nova do navegador com o editor. No alto está escrito **Projeto sem título**.
3. Clique em **Projeto sem título** e dê um nome, por exemplo **Receber logs**. Clique em **Renomear**.

> O script precisa ser aberto **de dentro da planilha** (por Extensões). Assim ele fica ligado a ela e sabe onde gravar.

## Passo 3 — Colar o código

1. No editor, no arquivo **Código.gs**, aparece:
   ```
   function myFunction() {

   }
   ```
   Selecione tudo (**Ctrl+A**) e apague (**Delete**).
2. Copie o código abaixo inteiro e cole no editor (**Ctrl+V**).
   (O mesmo código está no painel do app: **Conectar Script → Copiar código**.)

```javascript
// Cole no Google Apps Script vinculado à sua planilha do Google Sheets
// Publicar como Aplicativo da Web (Acesso: Qualquer pessoa)

const HEADERS = [
  'data', 'hora', 'visitante', 'dia', 'condicao', 'pagina', 'origem',
  'passo', 'acao', 'onde', 'duracao_s', 'posicao_pct', 'itens_abertos',
  'destino', 'veio_de', 'tela', 'aparelho', 'teste',
  'total_visivel_s', 'total_fora_aba_s', 'total_parado_s',
  'rolagem_max_pct', 'total_cliques', 'aberto_de', 'livros_vistos', 'tempo_por_parte', 'id'
];

// Recebe um registro ou uma lista. Registro com o mesmo id atualiza a linha (não duplica).
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const data = JSON.parse(e.postData.contents);
    (Array.isArray(data) ? data : [data]).forEach((payload) => {
      const sheetName = payload.dia === 'Dia 2' ? 'Dia 2' : 'Dia 1';
      const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
      if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
      const row = HEADERS.map((key) => payload[key] ?? '');
      const found = payload.id
        ? sheet.getRange(1, HEADERS.length, sheet.getLastRow(), 1)
            .createTextFinder(String(payload.id)).matchEntireCell(true).findNext()
        : null;
      if (found) sheet.getRange(found.getRow(), 1, 1, row.length).setValues([row]);
      else sheet.appendRow(row);
    });
  } finally {
    lock.releaseLock();
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
// Aba "Resumo": livros mais abertos e pesquisas mais feitas, somando os dois dias, sem as visitas de teste.
// Atualiza sozinha ao abrir a planilha; com ela aberta, use o menu Pesquisa → Atualizar resumo.
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Pesquisa').addItem('Atualizar resumo', 'atualizarResumo').addToUi();
  atualizarResumo();
}

function atualizarResumo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const livros = {};
  const pesquisas = {};
  ['Dia 1', 'Dia 2'].forEach((nome) => {
    const sheet = ss.getSheetByName(nome);
    if (!sheet || sheet.getLastRow() < 2) return;
    const [head, ...rows] = sheet.getDataRange().getValues();
    const [acao, pagina, onde, teste] = ['acao', 'pagina', 'onde', 'teste'].map((k) => head.indexOf(k));
    rows.forEach((r) => {
      if (r[teste] === 'sim') return;
      if (r[acao] === 'Abriu livro') livros[r[pagina]] = (livros[r[pagina]] || 0) + 1;
      if (r[acao] === 'Pesquisou') {
        const m = String(r[onde]).match(/^"(.*)"/);
        const termo = (m ? m[1] : String(r[onde])).trim().toLowerCase();
        if (termo) pesquisas[termo] = (pesquisas[termo] || 0) + 1;
      }
    });
  });
  const resumo = ss.getSheetByName('Resumo') || ss.insertSheet('Resumo');
  resumo.clearContents();
  const tabela = (coluna, titulo, contagem) => {
    const lista = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
    resumo.getRange(1, coluna, lista.length + 1, 2).setValues([[titulo, 'Vezes'], ...lista]);
  };
  tabela(1, 'Livro mais aberto', livros);
  tabela(4, 'Pesquisa', pesquisas);
  resumo.getRange(1, 7, 2, 1).setValues([['Atualizado em'], [new Date()]]);
}
```

3. Clique no ícone de **disquete** (Salvar projeto), ou tecle **Ctrl+S**.
   Se aparecer um erro em vermelho, o código não foi colado inteiro: apague tudo e cole de novo.

> **Não clique em "Executar".** Esta função só funciona quando o app envia dados.
> Se executar no editor, aparece um erro sobre `postData`. É normal e não estraga nada.

## Passo 4 — Publicar como "App da Web"

1. No canto **superior direito** do editor, clique no botão azul **Implantar → Nova implantação**.
2. Na janela que abre, ao lado de **Selecionar tipo**, clique na **engrenagem** (Ativar tipos de implantação) e escolha **App da Web**.
3. Preencha:
   - **Descrição:** `logs da pesquisa` (opcional).
   - **Executar como:** **Eu** (aparece o seu e-mail). O script grava na planilha com a sua permissão.
   - **Quem pode acessar:** **Qualquer pessoa**.
     ⚠️ Não escolha "Qualquer pessoa com uma Conta do Google" nem "Somente eu": os celulares dos participantes não estão logados na sua conta.
4. Clique em **Implantar**.

## Passo 5 — Autorizar (só na primeira vez)

1. Aparece "O app da Web precisa que você autorize o acesso aos seus dados". Clique em **Autorizar acesso**.
2. Escolha a **sua conta** do Google.
3. Aparece a tela **"O Google não verificou este app"**. É normal: o app é seu, feito agora.
   Clique em **Avançado** (pequeno, embaixo, à esquerda) e depois em **Acessar Receber logs (não seguro)**.
4. Na tela de permissões ("Ver, editar, criar e excluir suas planilhas…"), marque o que for pedido e clique em **Permitir** (ou **Continuar**).

## Passo 6 — Copiar a URL

1. De volta ao editor, a janela **Nova implantação** mostra **App da Web → URL**, que começa com
   `https://script.google.com/macros/s/` e **termina em `/exec`**.
2. Clique em **Copiar** e depois em **Concluído**.
3. Guarde essa URL. Ela é a "porta de entrada" da planilha.

> Se perder a URL: **Implantar → Gerenciar implantações** mostra de novo.

## Passo 7 — Testar a planilha sozinha (sem o app)

No PowerShell, troque `COLE-A-URL-AQUI` pela URL do passo 6 e rode:

```powershell
$url = 'COLE-A-URL-AQUI'; Invoke-RestMethod -Method Post -Uri $url -ContentType 'text/plain; charset=utf-8' -Body '[{"id":"teste-1","dia":"Dia 1","data":"02/12/2026","visitante":"teste","acao":"Teste da planilha","origem":"qr"}]'
```

- A resposta deve ser `ok : True`.
- Na planilha, deve aparecer a aba **Dia 1**, com a linha de títulos e uma linha **"Teste da planilha"**.
- Rode de novo: a linha **não duplica** (mesmo `id`, só atualiza).
- Depois **apague a linha de teste** (clique no número da linha 2 → botão direito → **Excluir linha**). Não apague a linha 1 (títulos).

Se não funcionar, veja "Problemas comuns" no fim.

## Passo 8 — Ligar o app à planilha

**No seu computador (servidor do app):**

1. Abra a pasta do projeto (`Downloads\monitor-de-atividade`) e abra o arquivo **`.env.local`** no Bloco de Notas
   (botão direito → Abrir com → Bloco de Notas).
2. Na linha `VITE_LOGS_SCRIPT_URL=`, cole a URL depois do `=`, sem espaços e sem aspas:
   ```
   VITE_LOGS_SCRIPT_URL=https://script.google.com/macros/s/AKfy.../exec
   ```
3. Salve e **reinicie o servidor do app** (feche e abra de novo). Na versão final, rode antes `npm.cmd run build`.

**No site do GitHub (quando publicar):**

4. No repositório: **Settings → Secrets and variables → Actions → aba Variables → New repository variable**.
   Nome: `VITE_LOGS_SCRIPT_URL`. Valor: a mesma URL. Clique em **Add variable**.
5. Em **Actions → Publicar site → Run workflow**, publique de novo.

## Passo 9 — Conferir com o app

1. No celular (ou numa janela anônima do computador), abra o link do participante, por exemplo
   `…/?dia=1&origem=qr&p=teste`.
2. Pesquise algo, abra um livro, role a página e **feche a aba**.
3. Em alguns segundos, a aba **Dia 1** mostra as linhas: `passo` (1, 2, 3…), `acao` (Pesquisou, Abriu livro, Saiu do site),
   `onde` (termo pesquisado, posição do livro), `duracao_s`, `rolagem_max_pct`, `total_cliques`, `origem` (qr), `visitante` (teste) e `id`.
4. Apague as linhas de teste antes de começar a pesquisa.

---

## Depois de ligado

- **Não mude a ordem das colunas** nem apague a coluna **`id`** (a última). O script usa ela para atualizar a linha certa.
  Para analisar, crie **outra aba** ou faça uma cópia da planilha.
- **Mudou o código do script?** Use **Implantar → Gerenciar implantações → ícone de lápis → Versão: Nova versão → Implantar**.
  Assim a **URL continua a mesma**. Uma "Nova implantação" cria outra URL, e você teria de trocar no `.env.local` e no GitHub.
- **Trazer os dados para o painel do app:** na planilha, **Arquivo → Fazer download → Microsoft Excel (.xlsx)**;
  no painel, **Importar Planilha** e escolha o arquivo. As abas Dia 1 e Dia 2 são lidas separadas.

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| No teste do PowerShell, uma página de login ou erro 401/403 | Em **Quem pode acessar** não ficou **Qualquer pessoa**. Gerenciar implantações → lápis → troque → Nova versão → Implantar. |
| "Script function not found: doPost" | O código não foi salvo. Cole de novo, salve (Ctrl+S) e publique uma **Nova versão**. |
| Nenhuma linha aparece, sem erro | A URL no `.env.local` está errada (precisa terminar em `/exec`, não `/dev`) ou o servidor não foi reiniciado. |
| A opção "Qualquer pessoa" não existe | A conta é de escola ou empresa. Use um Gmail pessoal: crie a planilha e o script nele. |
| Linhas duplicadas para a mesma ação | A coluna `id` foi movida ou apagada. Volte a ordem das colunas (veja a lista `HEADERS` no código). |
| "Exception: Lock timeout" no registro de execuções | Muitos envios ao mesmo tempo. Os dados reenviam sozinhos a cada minuto; se repetir muito, me avise. |

Para ver se o script recebeu algo: no editor do Apps Script, menu da esquerda → **Execuções** (ícone de lista).
Cada envio aparece como uma execução de `doPost`, com "Concluído" ou o erro.
