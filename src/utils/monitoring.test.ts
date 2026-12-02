import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeComparisonDelta,
  createSeedLogs,
  filterLogs,
  formatClock,
  formatDuration,
  summarizeDayLogs,
} from './monitoring';

test('formatDuration formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(125), '2m 05s');
  assert.equal(formatDuration(3661), '1h 01m 01s');
});

test('formatClock formats HH:MM:SS', () => {
  assert.equal(formatClock(0), '00:00:00');
  assert.equal(formatClock(65), '00:01:05');
  assert.equal(formatClock(3723), '01:02:03');
});

test('summarizeDayLogs computes totals, unique visitors, and page breakdown', () => {
  const logs = createSeedLogs('29/11/2026', '30/11/2026').filter((l) => l.day === 'day1');
  const summary = summarizeDayLogs(logs);

  assert.equal(summary.totalEvents, 5);
  assert.equal(summary.uniquePages, 3);
  assert.equal(summary.uniqueVisitors, 4);
  assert.equal(summary.totalSeconds, 84 + 112 + 146 + 68 + 95);
  assert.equal(summary.topPage, 'Livro');
  assert.equal(summary.pageBreakdown[0].page, 'Livro');
});

test('computeComparisonDelta calculates seconds and percentage delta', () => {
  assert.deepEqual(computeComparisonDelta(100, 125), {
    deltaSeconds: 25,
    deltaPercent: 25,
  });
  assert.deepEqual(computeComparisonDelta(0, 50), {
    deltaSeconds: 50,
    deltaPercent: null,
  });
});

test('filterLogs filters by day, page, and search query', () => {
  const logs = createSeedLogs('29/11/2026', '30/11/2026');
  const day1Autor = filterLogs(logs, 'Machado', 'day1');
  assert.equal(day1Autor.length, 1);
  assert.equal(day1Autor[0].page, 'Autor');

  const onlyGenero = filterLogs(logs, '', undefined, 'Gênero');
  assert.equal(onlyGenero.length, 2);
});
