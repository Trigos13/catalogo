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
