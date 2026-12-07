import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvOrTsvText, parseExcelArrayBuffer } from './spreadsheet';
import { logToSheetRow } from './logSender';
import { SHEET_COLUMNS, buildVisits, parsePartTimes } from './sheetColumns';
import { summarizeDayLogs } from './monitoring';
import * as XLSX from 'xlsx';

// Uma visita como o Apps Script grava: título com os nomes claros, colunas na ordem do HEADERS.
const rows: Record<string, string | number>[] = [
  { data: '05/12/2026', hora: '10:00:00', visitante: 'p_abc', dia: 'Dia 1', condicao: 'dia1_alta_densidade', pagina: 'Catálogo', origem: 'qr', passo: 1, acao: 'Abriu a página', onde: '-', duracao_s: 20, posicao_pct: '', itens_abertos: 0, destino: 'Pesquisou · Catálogo', veio_de: '', tela: '390x844', aparelho: 'celular', teste: 'não', total_visivel_s: 20, total_fora_aba_s: 0, total_parado_s: 5, rolagem_max_pct: 40, total_cliques: 2, aberto_de: '', livros_vistos: '', tempo_por_parte: '', id: 'log-1', capas_na_tela: '' },
  { data: '05/12/2026', hora: '10:00:20', visitante: 'p_abc', dia: 'Dia 1', condicao: 'dia1_alta_densidade', pagina: 'Catálogo', origem: 'qr', passo: 2, acao: 'Pesquisou', onde: '"machado" · 0 resultado(s)', duracao_s: 3, posicao_pct: '', itens_abertos: 0, destino: '', veio_de: '', tela: '390x844', aparelho: 'celular', teste: 'não', total_visivel_s: 3, total_fora_aba_s: 0, total_parado_s: 0, rolagem_max_pct: 0, total_cliques: 1, aberto_de: '', livros_vistos: '', tempo_por_parte: '', id: 'log-2', capas_na_tela: '' },
  { data: '05/12/2026', hora: '10:00:23', visitante: 'p_abc', dia: 'Dia 1', condicao: 'dia1_alta_densidade', pagina: 'Dom Casmurro', origem: 'qr', passo: 3, acao: 'Abriu livro', onde: 'posição 3 de 20', duracao_s: 51, posicao_pct: 15, itens_abertos: 1, destino: 'Saiu do site · Dom Casmurro', veio_de: 'Pesquisou · Catálogo', tela: '390x844', aparelho: 'celular', teste: 'não', total_visivel_s: 51, total_fora_aba_s: 4, total_parado_s: 0, rolagem_max_pct: 90, total_cliques: 3, aberto_de: 'lista', livros_vistos: 12, tempo_por_parte: 'Resumo 16s · Sobre o autor 35s', id: 'log-3', capas_na_tela: 'Dom Casmurro 8s · Iracema 3s' },
  { data: '05/12/2026', hora: '10:01:33', visitante: 'p_abc', dia: 'Dia 1', condicao: 'dia1_alta_densidade', pagina: 'Dom Casmurro', origem: 'qr', passo: 4, acao: 'Saiu do site', onde: '-', duracao_s: 74, posicao_pct: '', itens_abertos: 1, destino: '', veio_de: '', tela: '390x844', aparelho: 'celular', teste: 'não', total_visivel_s: 74, total_fora_aba_s: 4, total_parado_s: 5, rolagem_max_pct: 90, total_cliques: 6, aberto_de: '', livros_vistos: 12, tempo_por_parte: 'Resumo 16s · Sobre o autor 35s', id: 'log-4', capas_na_tela: '' },
];
const label = (k: string) => SHEET_COLUMNS.find((c) => c.key === k)!.label;
const asCsv = (useLabels: boolean) => {
  const keys = SHEET_COLUMNS.map((c) => c.key);
  const cell = (v: unknown) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [keys.map((k) => cell(useLabels ? label(k) : k)).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
};

test('o painel lê a planilha com os nomes claros e com os nomes técnicos, todas as colunas', () => {
  for (const useLabels of [true, false]) {
    const logs = parseCsvOrTsvText(asCsv(useLabels), '05/12/2026', '06/12/2026');
    assert.equal(logs.length, 4);
    const book = logs[2];
    assert.equal(book.id, 'log-3');
    assert.equal(book.visitorId, 'p_abc');
    assert.equal(book.step, 3);
    assert.equal(book.activeSeconds, 51);
    assert.equal(book.awaySeconds, 4);
    assert.equal(book.maxScrollPct, 90);
    assert.equal(book.cameFrom, 'Pesquisou · Catálogo');
    assert.equal(book.nextAction, 'Saiu do site · Dom Casmurro');
    assert.equal(book.itemsOpened, 1);
    assert.equal(book.openedFrom, 'lista');
    assert.equal(book.booksSeen, 12);
    assert.deepEqual(book.partTimes, { Resumo: 16, 'Sobre o autor': 35 });
    assert.equal(book.screenSize, '390x844');
    // A rolagem não vem mais da posição na lista.
    assert.equal(logs[0].maxScrollPct, 40);
    assert.equal(logs[1].maxScrollPct, 0);
  }
});

test('o detalhe do painel mostra os mesmos valores que a planilha gravou', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  logs.forEach((log, i) => {
    const back = logToSheetRow(log);
    for (const { key } of SHEET_COLUMNS) {
      if (key === 'condicao') continue;
      assert.equal(String(back[key]), String(rows[i][key]), `${key} na linha ${i + 1}`);
    }
  });
});

test('a aba Visitas do painel faz a mesma conta da planilha', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  assert.deepEqual(Object.values(buildVisits(logs)[0]), [
    'Pessoa 1', 'p_abc', 1, 'Dia 1', '05/12/2026', 'qr', 'celular', '10:00:00', '10:01:33', 74, 5, 4, 23, 1, 1, 1, 1, 0, 'Resumo 16 · Sobre o autor 35', 0, 0, 'não', 0, '', 'sim', 'não',
  ]);
});

test('Visitas: cada vez que a contagem recomeça do 1 é uma visita nova', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  const again = logs.slice(0, 1).map((l) => ({ ...l, id: 'x', startedAt: '11:00:00', activeSeconds: 7 }));
  const visits = buildVisits([...logs, ...again]);
  assert.equal(visits.length, 2);
  assert.equal(visits[1]['Visita nº'], 2);
  assert.equal(visits[1]['Tempo ativo (s)'], 7);
  assert.equal(visits[1]['Saída registrada?'], 'não');
});

test('Visitas: reabrir o site em até 30 s (recarregar) continua a mesma visita', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  const again = logs.slice(0, 1).map((l) => ({ ...l, id: 'x', startedAt: '10:01:40', activeSeconds: 7 }));
  const visits = buildVisits([...logs, ...again]);
  assert.equal(visits.length, 1);
  assert.equal(visits[0]['Saída'], '10:01:47'); // sem "Saiu do site": 10:01:40 + 7 s
});

test('Excel baixado do Google: data e hora em número viram texto', () => {
  const keys = SHEET_COLUMNS.map((c) => c.key);
  const ws = XLSX.utils.aoa_to_sheet([keys.map(label), ...rows.map((r) => keys.map((k) => r[k]))]);
  ws['A2'] = { t: 'n', v: 46359 }; // 03/12/2026
  ws['B2'] = { t: 'n', v: 0.68 }; // 16:19:12
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dia 1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const [first] = parseExcelArrayBuffer(buf, '03/12/2026', '04/12/2026');
  assert.equal(first.date, '03/12/2026');
  assert.equal(first.startedAt, '16:19:12');
});

test('o resumo do dia não soma de novo a linha "Saiu do site"', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  const s = summarizeDayLogs(logs);
  assert.equal(s.totalSeconds, 74);
  assert.equal(s.uniqueVisitors, 1);
});

test('Excel baixado da planilha: lê Dia 1 e pula Resumo, Legenda e Visitas', () => {
  const wb = XLSX.utils.book_new();
  const keys = SHEET_COLUMNS.map((c) => c.key);
  const sheet = XLSX.utils.aoa_to_sheet([keys.map(label), ...rows.map((r) => keys.map((k) => r[k]))]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Dia 1');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Participante', 'Dia'], ['p_abc', 'Dia 1']]), 'Visitas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Coluna', 'O que é'], ['Data', 'x']]), 'Legenda');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  assert.equal(parseExcelArrayBuffer(buf, '05/12/2026', '06/12/2026').length, 4);
});

test('parsePartTimes lê o texto da coluna Tempo em cada parte', () => {
  assert.deepEqual(parsePartTimes('Resumo 12s · Sobre o autor 35s'), { Resumo: 12, 'Sobre o autor': 35 });
  assert.equal(parsePartTimes(''), undefined);
});

test('Visitas: voltas rápidas, buscas refeitas, outro dia e resposta da pergunta', () => {
  const base = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026')[0];
  const at = (startedAt: string, extra: Partial<typeof base>) => ({ ...base, id: startedAt, startedAt, ...extra });
  const logs = [
    at('10:00:00', { step: 1, action: 'Abriu a página' }),
    at('10:00:10', { step: 2, action: 'Pesquisou', section: '"it" · 8 resultado(s)', cameFrom: 'Abriu a página · Catálogo' }),
    at('10:00:15', { step: 3, action: 'Pesquisou', section: '"stephen" · 0 resultado(s)', cameFrom: 'Pesquisou · Catálogo' }),
    at('10:00:20', { step: 4, action: 'Abriu livro', activeSeconds: 4, nextAction: 'Voltou à listagem · Catálogo' }),
    at('10:00:30', { step: 5, action: 'Respondeu pergunta', section: 'Mais ou menos' }),
    { ...base, id: 'd2', day: 'day2' as const, step: 1, action: 'Abriu a página' },
  ];
  const v = buildVisits(logs).find((x) => x.Dia === 'Dia 1')!;
  assert.equal(v['Voltas rápidas (livro < 10 s)'], 1);
  assert.equal(v['Buscas refeitas'], 1);
  assert.equal(v['Voltou no outro dia?'], 'sim');
  assert.equal(v['Resposta da pergunta'], 'Mais ou menos');
});

test('Visitas: visita de teste aparece como Teste e não conta na numeração', () => {
  const logs = parseCsvOrTsvText(asCsv(true), '05/12/2026', '06/12/2026');
  const test = logs.map((l) => ({ ...l, id: 't' + l.id, visitorId: 'teste_x', startedAt: '09:00:00' }));
  const visits = buildVisits([...test, ...logs]);
  assert.deepEqual(visits.map((v) => v.Pessoa), ['Teste', 'Pessoa 1']);
});
