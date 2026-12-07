import React, { useState } from 'react';
import { X, Copy, Check } from 'lucide-react';
import { HIDDEN_SHEET_COLUMNS, SHEET_COLUMNS, VISIT_COLUMNS } from '../utils/sheetColumns';

interface AppsScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const APPS_SCRIPT_CODE = `// Cole no Google Apps Script vinculado à sua planilha do Google Sheets
// Publicar como Aplicativo da Web (Acesso: Qualquer pessoa)

// A ordem das colunas não muda (as linhas já gravadas continuam no lugar certo).
const HEADERS = ${JSON.stringify(SHEET_COLUMNS.map((c) => c.key))};

// Nome que aparece no topo de cada coluna e o que ela quer dizer (também na aba "Legenda").
// O painel do pesquisador usa estes mesmos nomes.
const COLUNAS = {
${SHEET_COLUMNS.map((c) => `  ${c.key}: ${JSON.stringify([c.label, c.description])},`).join(String.fromCharCode(10))}
};
const ESCONDIDAS = ${JSON.stringify(HIDDEN_SHEET_COLUMNS)};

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

// Tira as linhas vazias e põe as linhas em ordem de data, hora e nº da ação (chegam fora de ordem pela internet).
function arrumarAba(sheet) {
  if (sheet.getLastRow() < 2) return;
  const vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
  for (let i = vals.length - 1; i >= 0; i--) if (vals[i].every((v) => v === '')) sheet.deleteRow(i + 2);
  if (sheet.getLastRow() > 2) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).sort([
      { column: 1, ascending: true }, { column: 2, ascending: true }, { column: HEADERS.indexOf('passo') + 1, ascending: true },
    ]);
  }
}

// "03/12/2026" + "13:37:22" → número que dá para ordenar (dia × 100000 + segundos do dia).
function quandoLinha(r) {
  const d = String(r[HEADERS.indexOf('data')]).split('/');
  const h = String(r[HEADERS.indexOf('hora')]).split(':');
  return ((Number(d[2]) || 0) * 10000 + (Number(d[1]) || 0) * 100 + (Number(d[0]) || 0)) * 100000 +
    (Number(h[0]) || 0) * 3600 + (Number(h[1]) || 0) * 60 + (Number(h[2]) || 0);
}

// Recebe um registro ou uma lista. Registro com o mesmo id atualiza a linha (não duplica).
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const data = JSON.parse(e.postData.contents);
    const tocadas = {};
    (Array.isArray(data) ? data : [data]).forEach((payload) => {
      const sheetName = payload.dia === 'Dia 2' ? 'Dia 2' : 'Dia 1';
      const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
      prepararAba(sheet);
      const row = HEADERS.map((key) => payload[key] ?? '');
      const found = payload.id
        ? sheet.getRange(1, HEADERS.indexOf('id') + 1, sheet.getLastRow(), 1)
            .createTextFinder(String(payload.id)).matchEntireCell(true).findNext()
        : null;
      if (found) sheet.getRange(found.getRow(), 1, 1, row.length).setValues([row]);
      else sheet.appendRow(row);
      tocadas[sheetName] = sheet;
    });
    Object.keys(tocadas).forEach((n) => arrumarAba(tocadas[n]));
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
    ['Pessoa', 'Pessoa 1, Pessoa 2... na ordem em que cada participante apareceu pela primeira vez (o código continua na coluna Participante). Visitas de teste aparecem como Teste.'],
    ['Aba Visitas', 'Uma linha por visita: cada vez que a pessoa abriu o site (a contagem de ações recomeça do 1).'],
    ['Visita nº', '1 = primeira vez que a pessoa abriu o site naquele dia, 2 = segunda vez...'],
    ['Entrada / Saída', 'Hora da primeira e da última ação da visita. Quando a visita não tem a linha "Saiu do site", a Saída é a hora da última ação mais o tempo ativo dela.'],
    ['Até abrir o 1º livro (s)', 'Tempo ativo até a pessoa abrir o primeiro livro (vazio se não abriu nenhum).'],
    ['Livros diferentes', 'Livros distintos abertos (abrir o mesmo duas vezes conta uma).'],
    ['Pesquisas sem resultado', 'Pesquisas que não acharam nenhum livro.'],
    ['Voltas rápidas (livro < 10 s)', 'Livros abertos e largados em menos de 10 s (a pessoa voltou para a lista ou fez outra coisa). Sinal de que o livro não era o que ela queria.'],
    ['Buscas refeitas', 'Pesquisas feitas logo depois de outra pesquisa (a pessoa corrigiu ou trocou o termo).'],
    ['Voltou no outro dia?', 'sim = o mesmo participante (mesmo aparelho) também visitou o site no outro dia da pesquisa.'],
    ['Livros indicados', 'Quantos livros a pessoa indicou para a biblioteca (pelo botão da pesquisa sem resultado ou pelo link "Indique um livro"). Os títulos estão no Resumo.'],
    ['Resposta da pergunta', 'O que a pessoa respondeu em "Achou algum livro que te interessou?" (aparece depois de 1 min e meio no site). Vazio = não respondeu.'],
    ['Saída registrada?', 'sim = a visita terminou com a linha "Saiu do site". não = o celular fechou ou bloqueou antes de avisar (o tempo até a última ação continua valendo).'],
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
  const indicados = {};
  const todas = [];
  const col = (k) => HEADERS.indexOf(k);
  ['Dia 1', 'Dia 2'].forEach((nome) => {
    const sheet = ss.getSheetByName(nome);
    if (!sheet) return;
    prepararAba(sheet);
    arrumarAba(sheet);
    if (sheet.getLastRow() < 2) return;
    // Data e hora como aparecem na tela (o valor bruto de uma hora é uma data de 1899).
    const range = sheet.getDataRange();
    const telas = range.getDisplayValues();
    const [, ...rows] = range.getValues().map((r, i) => {
      r[col('data')] = telas[i][col('data')];
      r[col('hora')] = telas[i][col('hora')];
      return r;
    });
    rows.forEach((r) => {
      todas.push(r);
      if (r[col('teste')] === 'sim') return;
      if (r[col('acao')] === 'Abriu livro') livros[r[col('pagina')]] = (livros[r[col('pagina')]] || 0) + 1;
      if (r[col('acao')] === 'Indicou livro') {
        const titulo = String(r[col('onde')]).replace(/ [(](pesquisa sem resultado|link fixo)[)]$/, '').trim().toLowerCase();
        if (titulo) indicados[titulo] = (indicados[titulo] || 0) + 1;
      }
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
  tabela(12, 'Livro indicado', indicados);
  // A última ação de verdade (o "recalculado em" é só a hora em que esta aba foi refeita).
  const ultima = todas.filter((r) => r[col('teste')] !== 'sim').sort((a, b) => quandoLinha(b) - quandoLinha(a))[0];
  resumo.getRange(1, 10, 4, 1).setValues([['Última ação registrada'], [ultima ? ultima[col('data')] + ' ' + ultima[col('hora')] : 'nenhuma'], ['Resumo recalculado em'], [new Date()]]);
  criarVisitas(ss, todas);
}

// Aba "Visitas": uma linha por participante em cada dia, juntando as linhas das abas Dia 1 e Dia 2.
const VISITAS = ${JSON.stringify(VISIT_COLUMNS)};
// "16:15:31" + 430 s → "16:22:41".
function somarHora(hora, segundos) {
  const h = String(hora).split(':').map(Number);
  const t = Math.round((h[0] || 0) * 3600 + (h[1] || 0) * 60 + (h[2] || 0) + segundos) % 86400;
  const dois = (n) => (n < 10 ? '0' : '') + n;
  return dois(Math.floor(t / 3600)) + ':' + dois(Math.floor((t % 3600) / 60)) + ':' + dois(t % 60);
}

function criarVisitas(ss, todas) {
  const col = (k) => HEADERS.indexOf(k);
  // "03/12/2026" + "13:37:22" → número que dá para ordenar.
  const quando = (r) => {
    const d = String(r[col('data')]).split('/');
    const h = String(r[col('hora')]).split(':');
    return ((Number(d[2]) || 0) * 10000 + (Number(d[1]) || 0) * 100 + (Number(d[0]) || 0)) * 100000 +
      (Number(h[0]) || 0) * 3600 + (Number(h[1]) || 0) * 60 + (Number(h[2]) || 0);
  };
  // Em quais dias cada participante apareceu (para "Voltou no outro dia?").
  const diasDe = {};
  todas.forEach((r) => { if (r[col('teste')] !== 'sim') (diasDe[r[col('visitante')]] = diasDe[r[col('visitante')]] || {})[r[col('dia')]] = 1; });
  const grupos = {};
  todas.forEach((r) => {
    if (!r[col('visitante')]) return;
    const chave = r[col('visitante')] + '|' + r[col('dia')];
    (grupos[chave] = grupos[chave] || []).push(r);
  });
  // Cada vez que o site é aberto a contagem de ações recomeça do 1: é uma visita nova.
  const visitas = [];
  Object.values(grupos).forEach((rs) => {
    rs.sort((a, b) => quando(a) - quando(b) || (Number(b[col('passo')]) || 0) - (Number(a[col('passo')]) || 0));
    let atual = null;
    rs.forEach((r) => {
      // Reabrir o site em até 30 s (recarregar a página) continua a mesma visita.
      if (!atual || (Number(r[col('passo')]) === 1 && quando(r) - quando(atual[atual.length - 1]) > 30)) visitas.push((atual = []));
      atual.push(r);
    });
  });
  visitas.sort((a, b) => quando(a[0]) - quando(b[0]));
  // Pessoa 1, Pessoa 2... na ordem em que apareceram (mais fácil de seguir que o código).
  const pessoas = {};
  const linhas = visitas.map((rs, i) => {
    const codigo = rs[0][col('visitante')];
    // Visitas de teste não entram na numeração das pessoas.
    if (rs[0][col('teste')] !== 'sim') pessoas[codigo] = pessoas[codigo] || 'Pessoa ' + (Object.keys(pessoas).length + 1);
    const anteriores = visitas.slice(0, i).filter((v) => v[0][col('visitante')] === rs[0][col('visitante')] && v[0][col('dia')] === rs[0][col('dia')]).length;
    // A linha "Saiu do site" já é a soma da visita: fica fora das somas.
    const acoes = rs.filter((r) => r[col('acao')] !== 'Saiu do site');
    const soma = (k) => Math.round(acoes.reduce((s, r) => s + (Number(r[col(k)]) || 0), 0) * 10) / 10;
    const primeiro = acoes.findIndex((r) => r[col('acao')] === 'Abriu livro');
    const ateLivro = primeiro < 0 ? '' : acoes.slice(0, primeiro).reduce((s, r) => s + (Number(r[col('duracao_s')]) || 0), 0);
    const abertos = acoes.filter((r) => r[col('acao')] === 'Abriu livro');
    const pesquisas = acoes.filter((r) => r[col('acao')] === 'Pesquisou');
    const partes = {};
    acoes.forEach((r) => String(r[col('tempo_por_parte')]).split(' · ').forEach((p) => {
      const m = p.match(/^(.*) (\\d+)s$/);
      if (m) partes[m[1]] = (partes[m[1]] || 0) + Number(m[2]);
    }));
    const primeira = rs[0];
    const ultima = rs[rs.length - 1];
    return [
      rs[0][col('teste')] === 'sim' ? 'Teste' : pessoas[codigo], primeira[col('visitante')], anteriores + 1, primeira[col('dia')], primeira[col('data')], primeira[col('origem')], primeira[col('aparelho')],
      // Sem a linha "Saiu do site" (o celular fechou sem avisar), a saída é a hora da última ação mais o tempo dela.
      primeira[col('hora')], ultima[col('acao')] === 'Saiu do site' ? ultima[col('hora')] : somarHora(ultima[col('hora')], Number(ultima[col('duracao_s')]) || 0),
      soma('duracao_s'), soma('total_parado_s'), soma('total_fora_aba_s'), ateLivro,
      abertos.length, new Set(abertos.map((r) => r[col('pagina')])).size,
      pesquisas.length, pesquisas.filter((r) => /· 0 resultado/.test(String(r[col('onde')]))).length,
      acoes.filter((r) => r[col('acao')] === 'Filtrou por').length,
      Object.entries(partes).map(([n, s]) => n + ' ' + s).join(' · '),
      // Abriu o livro e saiu dele em menos de 10 s para fazer outra coisa no site.
      abertos.filter((r) => Number(r[col('duracao_s')]) < 10 && r[col('destino')] && String(r[col('destino')]).indexOf('Saiu do site') !== 0).length,
      // Pesquisou logo depois de outra pesquisa (corrigiu ou trocou o termo).
      pesquisas.filter((r) => String(r[col('veio_de')]).indexOf('Pesquisou') === 0).length,
      Object.keys(diasDe[primeira[col('visitante')]] || {}).length > 1 ? 'sim' : 'não',
      acoes.filter((r) => r[col('acao')] === 'Indicou livro').length,
      acoes.filter((r) => r[col('acao')] === 'Respondeu pergunta').map((r) => r[col('onde')]).pop() || '',
      ultima[col('acao')] === 'Saiu do site' ? 'sim' : 'não',
      primeira[col('teste')],
    ];
  });
  const aba = ss.getSheetByName('Visitas') || ss.insertSheet('Visitas');
  aba.clear();
  // Data, Entrada e Saída como texto: assim não viram datas de 1899.
  ['Data', 'Entrada', 'Saída'].forEach((t) => aba.getRange(1, VISITAS.indexOf(t) + 1, linhas.length + 1, 1).setNumberFormat('@'));
  aba.getRange(1, 1, linhas.length + 1, VISITAS.length).setValues([VISITAS, ...linhas]);
  aba.getRange(1, 1, 1, VISITAS.length).setFontWeight('bold').setWrap(true);
  aba.setFrozenRows(1);
}`;

export const AppsScriptModal: React.FC<AppsScriptModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="script-modal-title" className="text-base font-semibold text-slate-900">
              Integração com as Páginas Dia 1 e Dia 2
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estrutura compatível com o objeto window.PESQUISA das suas páginas HTML
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de integração"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Suas páginas HTML de <strong>Dia 1</strong> (<code>dia1_alta_densidade</code>) e{' '}
            <strong>Dia 2</strong> (<code>dia2_media_densidade</code>) já enviam os eventos de
            tempo visível, troca de aba, inatividade e cliques para o seu Apps Script. O script abaixo
            separa automaticamente os registros nas abas <strong>Dia 1</strong> e <strong>Dia 2</strong> da planilha,
            que podem ser importadas ou sincronizadas neste painel.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Para este catálogo enviar os logs dos participantes: publique o script como Aplicativo da Web
            (executar como você, acesso: qualquer pessoa), copie a URL que termina em <code>/exec</code> para{' '}
            <code>VITE_LOGS_SCRIPT_URL</code> no arquivo <code>.env.local</code> e reinicie o servidor.
            Cada registro tem um <code>id</code>: reenviar atualiza a mesma linha.
          </p>

          <div className="relative">
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
              {APPS_SCRIPT_CODE}
            </pre>
            <button
              type="button"
              onClick={handleCopy}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar código</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
