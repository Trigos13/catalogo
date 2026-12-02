import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildExcelWorkbook,
  logsToTabularText,
  parseCsvOrTsvText,
  parseDurationInput,
  parseExcelArrayBuffer,
  parseGoogleSheetCsvUrl,
} from './spreadsheet';
import { createSeedLogs } from './monitoring';

test('parseGoogleSheetCsvUrl converts standard edit URLs to CSV export URLs', () => {
  const url =
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=123456';
  assert.equal(
    parseGoogleSheetCsvUrl(url),
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=csv&gid=123456'
  );
  assert.equal(parseGoogleSheetCsvUrl('https://example.com/sheet'), null);
  assert.equal(parseGoogleSheetCsvUrl('not a url'), null);
});

test('parseDurationInput parses seconds, MM:SS, HH:MM:SS, and Portuguese durations', () => {
  assert.equal(parseDurationInput(90), 90);
  assert.equal(parseDurationInput('42.5'), 42.5);
  assert.equal(parseDurationInput('02:30'), 150);
  assert.equal(parseDurationInput('01:01:05'), 3665);
  assert.equal(parseDurationInput('3m 15s'), 195);
});

test('parseCsvOrTsvText imports Dia 1 and Dia 2 rows with PESQUISA columns', () => {
  const csv = [
    'data,hora,visitante,dia,condicao,pagina,acao,onde,duracao_s,total_fora_aba_s,total_parado_s,rolagem_max_pct,total_cliques,origem,aparelho',
    '29/11/2026,10:00:00,u1,Dia 1,dia1_alta_densidade,Livro,Ficou em,Sinopse,45.5,0,2,50,3,qr,celular',
    '30/11/2026,11:00:00,u2,Dia 2,dia2_media_densidade,Autor,Abriu painel,Painel do autor,80,4,0,90,5,totem,computador',
  ].join('\n');

  const logs = parseCsvOrTsvText(csv, '29/11/2026', '30/11/2026');
  assert.equal(logs.length, 2);
  assert.equal(logs[0].day, 'day1');
  assert.equal(logs[0].activeSeconds, 45.5);
  assert.equal(logs[0].section, 'Sinopse');
  assert.equal(logs[1].day, 'day2');
  assert.equal(logs[1].page, 'Autor');
  assert.equal(logs[1].clicks, 5);
});

test('buildExcelWorkbook and parseExcelArrayBuffer round-trip Dia 1 and Dia 2 logs', () => {
  const seed = createSeedLogs('29/11/2026', '30/11/2026');
  const wb = buildExcelWorkbook(seed, '29/11/2026', '30/11/2026');
  assert.deepEqual(wb.SheetNames, ['Dia 1', 'Dia 2', 'Resumo 2 Dias']);

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const reimported = parseExcelArrayBuffer(buf, '29/11/2026', '30/11/2026');

  assert.equal(reimported.length, seed.length);
  assert.equal(reimported.filter((l) => l.day === 'day1').length, 5);
  assert.equal(reimported.filter((l) => l.day === 'day2').length, 4);
});

test('logsToTabularText exports TSV rows for Google Sheets pasting', () => {
  const seed = createSeedLogs('29/11/2026', '30/11/2026').slice(0, 1);
  const tsv = logsToTabularText(seed, '\t');
  const lines = tsv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('dia\tdata\thora\tvisitante'));
  assert.ok(lines[1].startsWith('Dia 1\t29/11/2026'));
});
