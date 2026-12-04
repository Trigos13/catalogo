// Cole no Google Apps Script vinculado à sua planilha do Google Sheets
// Publicar como Aplicativo da Web (Acesso: Qualquer pessoa)

// A ordem das colunas não muda (as linhas já gravadas continuam no lugar certo).
const HEADERS = ["data","hora","visitante","dia","condicao","pagina","origem","passo","acao","onde","duracao_s","posicao_pct","itens_abertos","destino","veio_de","tela","aparelho","teste","total_visivel_s","total_fora_aba_s","total_parado_s","rolagem_max_pct","total_cliques","aberto_de","livros_vistos","tempo_por_parte","id"];

// Nome que aparece no topo de cada coluna e o que ela quer dizer (também na aba "Legenda").
// O painel do pesquisador usa estes mesmos nomes.
const COLUNAS = {
  data: ["Data","Dia do mês em que a ação aconteceu."],
  hora: ["Hora","Hora em que a ação começou."],
  visitante: ["Participante","Código sorteado no aparelho da pessoa. Todas as linhas com o mesmo código são da mesma pessoa. Não identifica quem é."],
  dia: ["Dia","Dia 1 (mais conteúdo) ou Dia 2 (menos conteúdo)."],
  condicao: ["Condição","Nome técnico do dia: dia1_alta_densidade ou dia2_media_densidade."],
  pagina: ["Livro ou tela","O livro aberto, ou \"Catálogo\" quando a pessoa estava na lista."],
  origem: ["Entrou por","qr (QR code), nfc (etiqueta) ou link (mandado por mensagem)."],
  passo: ["Nº da ação","Ordem da ação dentro da visita: 1 é a primeira coisa que a pessoa fez."],
  acao: ["O que fez","Ex.: Abriu a página, Abriu livro, Abriu item, Pesquisou, Filtrou por, Saiu do site."],
  onde: ["Detalhe","Onde ou o quê: a seção aberta, o texto pesquisado e quantos resultados trouxe, a posição do livro na lista."],
  duracao_s: ["Tempo ativo (s)","Segundos com a página na tela e a pessoa mexendo (até 1 min sem mexer ainda conta)."],
  posicao_pct: ["Posição na lista (%)","Ao abrir um livro: onde ele estava na lista (10% = perto do topo)."],
  itens_abertos: ["Livros abertos até aqui","Quantos livros a pessoa já tinha aberto nesta visita."],
  destino: ["O que fez depois","A ação seguinte."],
  veio_de: ["O que fez antes","A ação anterior."],
  tela: ["Tamanho da tela","Largura x altura da tela do aparelho."],
  aparelho: ["Aparelho","celular ou computador."],
  teste: ["É teste?","sim = visita de teste (fica fora do Resumo)."],
  total_visivel_s: ["Tempo ativo (repetido)","Igual à coluna Tempo ativo (fica escondida)."],
  total_fora_aba_s: ["Tempo fora da aba (s)","Segundos com o site aberto, mas em outra aba ou app."],
  total_parado_s: ["Tempo parado (s)","Segundos com a página na tela, mas mais de 1 min sem mexer."],
  rolagem_max_pct: ["Quanto rolou (%)","Até onde a pessoa desceu a página (100% = viu tudo)."],
  total_cliques: ["Cliques","Quantos cliques ou toques nesta ação."],
  aberto_de: ["Livro aberto a partir de","De onde o livro foi aberto: lista, pesquisa, livros relacionados..."],
  livros_vistos: ["Capas vistas antes","Quantas capas a pessoa viu na lista antes de abrir este livro."],
  tempo_por_parte: ["Tempo em cada parte","Segundos lendo cada parte da ficha do livro. Ex.: Resumo 12s · Sobre o autor 35s."],
  id: ["id (técnico)","Usado só pelo script para atualizar a linha (fica escondida)."],
};
const ESCONDIDAS = ["total_visivel_s","id"];

// Primeira linha com os nomes claros, a explicação em cada título, a linha fixa e as colunas técnicas escondidas.
function prepararAba(sheet) {
  const titulos = HEADERS.map((k) => COLUNAS[k][0]);
  const atual = sheet.getLastRow() > 0 ? sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0] : [];
  if (atual.join('|') === titulos.join('|')) return;
  if (sheet.getLastRow() === 0) sheet.appendRow(titulos);
  const cabecalho = sheet.getRange(1, 1, 1, HEADERS.length);
  cabecalho.setValues([titulos]).setNotes([HEADERS.map((k) => COLUNAS[k][1])]).setFontWeight('bold').setWrap(true);
  sheet.setFrozenRows(1);
  ESCONDIDAS.forEach((k) => sheet.hideColumns(HEADERS.indexOf(k) + 1));
}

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
      prepararAba(sheet);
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

// Aba "Legenda": o que quer dizer cada coluna das abas Dia 1 e Dia 2.
function criarLegenda(ss) {
  const legenda = ss.getSheetByName('Legenda') || ss.insertSheet('Legenda');
  legenda.clearContents();
  const linhas = HEADERS.filter((k) => ESCONDIDAS.indexOf(k) < 0).map((k) => COLUNAS[k]);
  const visitas = [
    ['', ''],
    ['Aba Visitas', 'Uma linha por participante em cada dia, somando as linhas das abas Dia 1 e Dia 2.'],
    ['Entrada / Saída', 'Hora da primeira e da última ação da visita.'],
    ['Até abrir o 1º livro (s)', 'Tempo ativo até a pessoa abrir o primeiro livro (vazio se não abriu nenhum).'],
    ['Livros diferentes', 'Livros distintos abertos (abrir o mesmo duas vezes conta uma).'],
    ['Pesquisas sem resultado', 'Pesquisas que não acharam nenhum livro.'],
  ];
  legenda.getRange(1, 1, linhas.length + visitas.length + 1, 2).setValues([['Coluna', 'O que quer dizer'], ...linhas, ...visitas]);
  legenda.getRange(1, 1, 1, 2).setFontWeight('bold');
  legenda.setColumnWidth(1, 200).setColumnWidth(2, 600);
  legenda.setFrozenRows(1);
}

function atualizarResumo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  criarLegenda(ss);
  const livros = {};
  const pesquisas = {};
  const semResultado = {};
  const todas = [];
  const col = (k) => HEADERS.indexOf(k);
  ['Dia 1', 'Dia 2'].forEach((nome) => {
    const sheet = ss.getSheetByName(nome);
    if (!sheet) return;
    prepararAba(sheet);
    if (sheet.getLastRow() < 2) return;
    const [, ...rows] = sheet.getDataRange().getValues();
    rows.forEach((r) => {
      todas.push(r);
      if (r[col('teste')] === 'sim') return;
      if (r[col('acao')] === 'Abriu livro') livros[r[col('pagina')]] = (livros[r[col('pagina')]] || 0) + 1;
      if (r[col('acao')] === 'Pesquisou') {
        const m = String(r[col('onde')]).match(/^"(.*)"/);
        const termo = (m ? m[1] : String(r[col('onde')])).trim().toLowerCase();
        if (termo) pesquisas[termo] = (pesquisas[termo] || 0) + 1;
        if (termo && /· 0 resultado/.test(String(r[col('onde')]))) semResultado[termo] = (semResultado[termo] || 0) + 1;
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
  tabela(7, 'Pesquisa sem resultado', semResultado);
  resumo.getRange(1, 10, 2, 1).setValues([['Atualizado em'], [new Date()]]);
  criarVisitas(ss, todas);
}

// Aba "Visitas": uma linha por participante em cada dia, juntando as linhas das abas Dia 1 e Dia 2.
const VISITAS = ["Participante","Dia","Data","Entrou por","Aparelho","Entrada","Saída","Tempo ativo (s)","Tempo parado (s)","Tempo fora da aba (s)","Até abrir o 1º livro (s)","Livros abertos","Livros diferentes","Pesquisas","Pesquisas sem resultado","Filtros usados","Tempo em cada parte (s)","É teste?"];
function criarVisitas(ss, todas) {
  const col = (k) => HEADERS.indexOf(k);
  const grupos = {};
  todas.forEach((r) => {
    const chave = r[col('visitante')] + '|' + r[col('dia')];
    (grupos[chave] = grupos[chave] || []).push(r);
  });
  const linhas = Object.values(grupos).map((rs) => {
    rs.sort((a, b) => (Number(a[col('passo')]) || 0) - (Number(b[col('passo')]) || 0));
    // A linha "Saiu do site" já é a soma da visita: fica fora das somas.
    const acoes = rs.filter((r) => r[col('acao')] !== 'Saiu do site');
    const soma = (k) => acoes.reduce((s, r) => s + (Number(r[col(k)]) || 0), 0);
    const primeiro = acoes.findIndex((r) => r[col('acao')] === 'Abriu livro');
    const ateLivro = primeiro < 0 ? '' : acoes.slice(0, primeiro).reduce((s, r) => s + (Number(r[col('duracao_s')]) || 0), 0);
    const abertos = acoes.filter((r) => r[col('acao')] === 'Abriu livro');
    const pesquisas = acoes.filter((r) => r[col('acao')] === 'Pesquisou');
    const partes = {};
    acoes.forEach((r) => String(r[col('tempo_por_parte')]).split(' · ').forEach((p) => {
      const m = p.match(/^(.*) (\d+)s$/);
      if (m) partes[m[1]] = (partes[m[1]] || 0) + Number(m[2]);
    }));
    const primeira = rs[0];
    const ultima = rs[rs.length - 1];
    return [
      primeira[col('visitante')], primeira[col('dia')], primeira[col('data')], primeira[col('origem')], primeira[col('aparelho')],
      primeira[col('hora')], ultima[col('hora')],
      soma('duracao_s'), soma('total_parado_s'), soma('total_fora_aba_s'), ateLivro,
      abertos.length, new Set(abertos.map((r) => r[col('pagina')])).size,
      pesquisas.length, pesquisas.filter((r) => /· 0 resultado/.test(String(r[col('onde')]))).length,
      acoes.filter((r) => r[col('acao')] === 'Filtrou por').length,
      Object.entries(partes).map(([n, s]) => n + ' ' + s).join(' · '),
      primeira[col('teste')],
    ];
  });
  const visitas = ss.getSheetByName('Visitas') || ss.insertSheet('Visitas');
  visitas.clearContents();
  visitas.getRange(1, 1, linhas.length + 1, VISITAS.length).setValues([VISITAS, ...linhas]);
  visitas.getRange(1, 1, 1, VISITAS.length).setFontWeight('bold').setWrap(true);
  visitas.setFrozenRows(1);
}
