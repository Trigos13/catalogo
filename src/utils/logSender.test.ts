import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logToSheetRow, sentKey } from './logSender';
import { parseSpreadsheetRows } from './spreadsheet';
import type { ActivityLog } from '../types/monitoring';

const log: ActivityLog = {
  id: 'live-1', day: 'day2', date: '02/12/2026', startedAt: '10:00:00', visitorId: 'p_abc',
  condition: 'dia2_media_densidade', page: 'Livro', action: 'Abriu a página', section: 'Sinopse',
  activeSeconds: 42, awaySeconds: 3, idleSeconds: 5, maxScrollPct: 0, clicks: 1,
  origin: 'web', device: 'celular', status: 'completed', source: 'realtime', step: 3,
};

test('linha enviada volta igual pela importação da planilha', () => {
  const row = logToSheetRow(log);
  assert.equal(row.id, 'live-1');
  assert.equal(row.dia, 'Dia 2');
  const [back] = parseSpreadsheetRows([row], '01/12/2026', '02/12/2026');
  assert.equal(back.day, 'day2');
  assert.equal(back.visitorId, 'p_abc');
  assert.equal(back.activeSeconds, 42);
  assert.equal(back.awaySeconds, 3);
  assert.equal(back.idleSeconds, 5);
  assert.equal(back.section, 'Sinopse');
  assert.equal(back.step, 3);
});

test('sentKey muda quando o tempo muda', () => {
  assert.notEqual(sentKey(log), sentKey({ ...log, activeSeconds: 43 }));
  assert.equal(sentKey(log), sentKey({ ...log }));
  assert.notEqual(sentKey(log), sentKey({ ...log, maxScrollPct: 80 }));
  assert.notEqual(sentKey(log), sentKey({ ...log, clicks: 2 }));
});

test('colunas extras: posição do livro, teste, veio_de e destino', () => {
  const base = {
    id: 'x', day: 'day1', date: '03/12/2026', startedAt: '10:00:00', visitorId: 'teste-ana',
    condition: 'c', page: 'Dom Casmurro', action: 'Abriu livro', section: 'Ficha técnica · posição 3 de 20',
    activeSeconds: 1, awaySeconds: 0, idleSeconds: 0, maxScrollPct: 10, clicks: 1, origin: 'qr',
    device: 'celular', status: 'active', source: 'realtime',
    cameFrom: 'Pesquisou · Catálogo', nextAction: 'Saiu do site · Livro', itemsOpened: 1,
  } as const;
  const row = logToSheetRow(base);
  assert.equal(row.posicao_pct, 15);
  assert.equal(row.teste, 'sim');
  assert.equal(row.veio_de, 'Pesquisou · Catálogo');
  assert.equal(row.destino, 'Saiu do site · Livro');
  assert.equal(row.itens_abertos, 1);
  assert.equal(logToSheetRow({ ...base, visitorId: 'p_ab12', section: 'Sinopse' }).posicao_pct, '');
  assert.equal(logToSheetRow({ ...base, visitorId: 'p_ab12' }).teste, 'não');
});

test('colunas aberto_de, livros_vistos e tempo_por_parte', () => {
  const row = logToSheetRow({
    id: 'y', day: 'day1', date: '03/12/2026', startedAt: '10:00:00', visitorId: 'p_1',
    condition: 'c', page: 'Dom Casmurro', action: 'Abriu livro', section: 'Ficha técnica',
    activeSeconds: 1, awaySeconds: 0, idleSeconds: 0, maxScrollPct: 10, clicks: 1, origin: 'qr',
    device: 'celular', status: 'active', source: 'realtime',
    openedFrom: 'mesmo autor', booksSeen: 7, partTimes: { Resumo: 12, 'Sobre o autor': 35, 'Sobre a obra': 0 },
  });
  assert.equal(row.aberto_de, 'mesmo autor');
  assert.equal(row.livros_vistos, 7);
  assert.equal(row.tempo_por_parte, 'Resumo 12s · Sobre o autor 35s');
});
