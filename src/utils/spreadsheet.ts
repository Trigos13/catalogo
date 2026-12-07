import * as XLSX from 'xlsx';
import type { ActivityLog, ActivityStatus, DayId } from '../types/monitoring';
import { formatDuration, normalizePageName, summarizeDayLogs } from './monitoring';
import { headerAliases, normalizeHeader, parsePartTimes } from './sheetColumns';

export const SPREADSHEET_HEADERS = [
  'dia',
  'data',
  'hora',
  'visitante',
  'condicao',
  'pagina',
  'acao',
  'onde',
  'duracao_s',
  'tempo_formatado',
  'total_fora_aba_s',
  'total_parado_s',
  'rolagem_max_pct',
  'total_cliques',
  'origem',
  'aparelho',
  'status',
] as const;

export function parseGoogleSheetCsvUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (!parsed.hostname.includes('docs.google.com')) {
    return null;
  }

  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return null;

  const spreadsheetId = match[1];

  if (parsed.pathname.endsWith('/export') && parsed.searchParams.get('format') === 'csv') {
    return parsed.toString();
  }

  if (parsed.pathname.endsWith('/gviz/tq') && parsed.searchParams.get('tqx')?.includes('csv')) {
    return parsed.toString();
  }

  let gid = parsed.searchParams.get('gid');
  if (!gid && parsed.hash) {
    const hashMatch = parsed.hash.match(/gid=(\d+)/);
    if (hashMatch) gid = hashMatch[1];
  }

  const gidParam = gid ? `&gid=${encodeURIComponent(gid)}` : '';
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv${gidParam}`;
}

// As abas "Dia 1" e "Dia 2" da mesma planilha, a partir de qualquer link dela (o link de uma aba só traz aquela aba).
export function googleSheetDayTabUrls(rawUrl: string): string[] {
  const match = rawUrl.trim().match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match || /\/d\/e\//.test(rawUrl)) return [];
  return ['Dia 1', 'Dia 2'].map(
    (tab) => `https://docs.google.com/spreadsheets/d/${match[1]}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`
  );
}

export function parseDurationInput(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.round(value * 10) / 10);
  }
  if (typeof value !== 'string') return 0;

  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return 0;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.round(Number(trimmed) * 10) / 10);
  }

  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  let total = 0;
  const hMatch = trimmed.match(/(\d+)\s*h/i);
  const mMatch = trimmed.match(/(\d+)\s*m/i);
  const sMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*s/i);
  if (hMatch || mMatch || sMatch) {
    if (hMatch) total += Number(hMatch[1]) * 3600;
    if (mMatch) total += Number(mMatch[1]) * 60;
    if (sMatch) total += Number(sMatch[1]);
    return Math.round(total * 10) / 10;
  }

  return 0;
}

export function normalizeDayColumn(
  rawDay: unknown,
  rawDate: unknown,
  day1Date: string,
  day2Date: string,
  sheetNameHint?: string
): { day: DayId; date: string } {
  const dayStr = String(rawDay ?? '').trim().toLowerCase();
  const dateStr = String(rawDate ?? '').trim();
  const sheetHint = (sheetNameHint ?? '').trim().toLowerCase();

  if (
    dayStr === 'day1' ||
    dayStr === 'dia 1' ||
    dayStr === 'dia1' ||
    dayStr === 'dia 01' ||
    dayStr === '1' ||
    dayStr === '01' ||
    dayStr === 'ontem'
  ) {
    return { day: 'day1', date: dateStr || day1Date };
  }

  if (
    dayStr === 'day2' ||
    dayStr === 'dia 2' ||
    dayStr === 'dia2' ||
    dayStr === 'dia 02' ||
    dayStr === '2' ||
    dayStr === '02' ||
    dayStr === 'hoje'
  ) {
    return { day: 'day2', date: dateStr || day2Date };
  }

  if (dateStr) {
    if (dateStr === day1Date) return { day: 'day1', date: dateStr };
    if (dateStr === day2Date) return { day: 'day2', date: dateStr };
  }

  if (sheetHint.includes('1') && !sheetHint.includes('2')) {
    return { day: 'day1', date: dateStr || day1Date };
  }
  if (sheetHint.includes('2')) {
    return { day: 'day2', date: dateStr || day2Date };
  }

  return { day: 'day2', date: dateStr || day2Date };
}

// Aceita o nome técnico (duracao_s) e o nome claro da planilha (Tempo ativo (s)) de cada coluna.
function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  const targets = candidates.flatMap(headerAliases);
  const entries = Object.entries(row).map(([key, value]) => [normalizeHeader(key), value] as const);
  for (const target of targets) {
    const hit = entries.find(([key]) => key === target);
    if (hit) return hit[1];
  }
  return undefined;
}

const optionalText = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s ? s : undefined;
};
const optionalNumber = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s !== '' && Number.isFinite(Number(s)) ? Number(s) : undefined;
};

function normalizeStatus(raw: unknown, action: string): ActivityStatus {
  const str = String(raw ?? '').trim().toLowerCase();
  if (str === 'active' || str === 'ativo' || str === 'em foco') return 'active';
  if (str === 'idle' || str === 'ausente' || str === 'ocioso' || str === 'parado') return 'idle';
  if (str === 'away' || str === 'fora da aba') return 'away';
  if (action.toLowerCase().includes('parado')) return 'idle';
  if (action.toLowerCase().includes('saiu da aba')) return 'away';
  return 'completed';
}

// No Excel baixado do Google Sheets, data e hora vêm como número (dias desde 30/12/1899).
const pad2 = (n: number) => String(n).padStart(2, '0');
function excelDateText(v: unknown): unknown {
  if (typeof v !== 'number' || v < 1) return v;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
function excelTimeText(v: unknown): unknown {
  if (typeof v !== 'number' || v < 0) return v;
  const secs = Math.round((v % 1) * 86400) % 86400;
  return `${pad2(Math.floor(secs / 3600))}:${pad2(Math.floor((secs % 3600) / 60))}:${pad2(secs % 60)}`;
}

function pickDefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export function parseSpreadsheetRows(
  rows: Record<string, unknown>[],
  day1Date: string,
  day2Date: string,
  sheetNameHint?: string
): ActivityLog[] {
  const parsed: ActivityLog[] = [];
  const distinctDates = Array.from(
    new Set(
      rows
        .map((r) => String(excelDateText(getField(r, ['data', 'date'])) ?? '').trim())
        .filter(Boolean)
    )
  ).sort();

  rows.forEach((row, index) => {
    const rawPage = getField(row, ['pagina', 'page', 'url', 'rota', 'path', 'pagina_visitada']);
    const rawVisitor = getField(row, ['visitante', 'usuario', 'user', 'nome', 'visitor', 'sid']);
    const rawCondition = getField(row, ['condicao', 'condition']);
    const rawAction = getField(row, ['acao', 'action', 'evento']);
    const rawSection = getField(row, ['onde', 'secao', 'section', 'parte']);
    const rawDuration = getField(row, [
      'duracao_s',
      'total_visivel_s',
      'tempo_ativo_segundos',
      'active_seconds',
      'segundos',
      'tempo_ativo',
      'duracao',
      'duration',
      'tempo_formatado',
    ]);
    const rawAway = getField(row, ['total_fora_aba_s', 'fora_aba_s']);
    const rawIdle = getField(row, ['total_parado_s', 'parado_s']);
    const rawScroll = getField(row, ['rolagem_max_pct', 'scroll_pct']);
    const rawClicks = getField(row, ['total_cliques', 'cliques', 'clicks']);
    const rawOrigin = getField(row, ['origem', 'origin', 'src']);
    const rawDevice = getField(row, ['aparelho', 'device']);
    const rawStart = excelTimeText(getField(row, ['hora', 'inicio', 'started_at', 'horario', 'time']));
    const rawDay = getField(row, ['dia', 'day', 'periodo']);
    const rawDate = excelDateText(getField(row, ['data', 'date']));
    const rawStatus = getField(row, ['status', 'estado']);
    const rawStep = Number(getField(row, ['passo', 'step']));
    const rawId = optionalText(getField(row, ['id']));

    const pageStr = String(rawPage ?? '').trim();
    const actionStr = String(rawAction ?? 'Ficou em').trim() || 'Ficou em';
    if (!pageStr && !rawSection && !rawVisitor) return;

    let dayInfo = normalizeDayColumn(rawDay, rawDate, day1Date, day2Date, sheetNameHint);

    if (!rawDay && distinctDates.length >= 2) {
      const dStr = String(rawDate ?? '').trim();
      if (dStr === distinctDates[0]) dayInfo = { day: 'day1', date: dStr };
      else if (dStr === distinctDates[1]) dayInfo = { day: 'day2', date: dStr };
    }

    const activeSeconds = parseDurationInput(rawDuration);
    const awaySeconds = parseDurationInput(rawAway);
    const idleSeconds = parseDurationInput(rawIdle);
    const maxScrollPct = Math.min(100, Math.max(0, Math.round(Number(rawScroll) || 0)));
    const clicks = Math.max(0, Math.round(Number(rawClicks) || 0));

    parsed.push({
      // O id da planilha (coluna escondida) mantém a mesma ação com a mesma chave a cada sincronização.
      id: rawId ?? `imp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      day: dayInfo.day,
      date: dayInfo.date,
      startedAt: String(rawStart ?? '00:00:00').trim() || '00:00:00',
      visitorId: String(rawVisitor ?? 'visitante').trim() || 'visitante',
      condition:
        String(rawCondition ?? '').trim() ||
        (dayInfo.day === 'day1' ? 'dia1_alta_densidade' : 'dia2_compacto'),
      page: normalizePageName(pageStr || 'Livro'),
      action: actionStr,
      section: String(rawSection ?? '').trim() || '-',
      activeSeconds,
      awaySeconds,
      idleSeconds,
      maxScrollPct,
      clicks,
      origin: String(rawOrigin ?? 'desconhecido').trim() || 'desconhecido',
      device: String(rawDevice ?? 'computador').trim() || 'computador',
      status: normalizeStatus(rawStatus, actionStr),
      source: 'spreadsheet',
      ...(rawStep > 0 ? { step: rawStep } : {}),
      ...pickDefined({
        cameFrom: optionalText(getField(row, ['veio_de'])),
        nextAction: optionalText(getField(row, ['destino'])),
        itemsOpened: optionalNumber(getField(row, ['itens_abertos'])),
        openedFrom: optionalText(getField(row, ['aberto_de'])),
        booksSeen: optionalNumber(getField(row, ['livros_vistos'])),
        partTimes: parsePartTimes(getField(row, ['tempo_por_parte'])),
        coversSeen: parsePartTimes(getField(row, ['capas_na_tela'])),
        screenSize: optionalText(getField(row, ['tela'])),
      }),
    });
  });

  return parsed;
}

export function parseCsvOrTsvText(
  text: string,
  day1Date: string,
  day2Date: string
): ActivityLog[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const firstLine = trimmed.split(/\r?\n/)[0] ?? '';
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';') && !firstLine.includes(',')
      ? ';'
      : ',';

  // raw: o texto fica como veio (sem isso, "05/12/2026" virava um número de data do Excel).
  const workbook = XLSX.read(trimmed, {
    type: 'string',
    FS: delimiter,
    raw: true,
  });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    workbook.Sheets[firstSheet],
    { defval: '' }
  );
  return parseSpreadsheetRows(rows, day1Date, day2Date, firstSheet);
}

const looksLikeHtml = (text: string) => /^\s*<(!doctype html|html)/i.test(text);

// Lê as duas abas de ações (Dia 1 e Dia 2) da planilha; se não der, lê só a aba do link.
// `privateSheet` = a planilha respondeu com a página de login (não está aberta para quem tem o link).
export async function fetchSheetLogs(
  url: string,
  day1Date: string,
  day2Date: string
): Promise<{ logs: ActivityLog[]; tabs: number; privateSheet: boolean; rawText: string }> {
  const read = async (u: string) => {
    const res = await fetch(u, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  // 1º: a planilha inteira em Excel (todas as abas, valores certos). O CSV por aba às vezes perde linhas
  // e transforma horas em datas, então fica só de reserva.
  const id = url.trim().match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)?.[1];
  if (id && id !== 'e') {
    try {
      const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { cache: 'no-store' });
      const buf = res.ok ? await res.arrayBuffer() : null;
      // Arquivo Excel começa com "PK" (é um zip); a página de login, não.
      if (buf && new Uint8Array(buf.slice(0, 2)).join() === '80,75') {
        const logs = parseExcelArrayBuffer(buf, day1Date, day2Date);
        if (logs.length > 0) return { logs, tabs: 2, privateSheet: false, rawText: '' };
      }
    } catch {
      // segue para o CSV
    }
  }
  const tabUrls = googleSheetDayTabUrls(url);
  const tabTexts = await Promise.all(tabUrls.map((u) => read(u).catch(() => '')));
  const okTabs = tabTexts.filter((t) => t.trim() && !looksLikeHtml(t));
  const tabLogs = okTabs.flatMap((t) => parseCsvOrTsvText(t, day1Date, day2Date));
  if (tabLogs.length > 0) return { logs: tabLogs, tabs: okTabs.length, privateSheet: false, rawText: okTabs[0] };

  const csvUrl = parseGoogleSheetCsvUrl(url);
  if (!csvUrl) return { logs: [], tabs: 0, privateSheet: false, rawText: '' };
  const text = await read(csvUrl);
  if (looksLikeHtml(text)) return { logs: [], tabs: 0, privateSheet: true, rawText: '' };
  return { logs: parseCsvOrTsvText(text, day1Date, day2Date), tabs: 1, privateSheet: false, rawText: text };
}

export function parseExcelArrayBuffer(
  buffer: ArrayBuffer,
  day1Date: string,
  day2Date: string
): ActivityLog[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const allLogs: ActivityLog[] = [];

  for (const sheetName of workbook.SheetNames) {
    // Só as abas de ações (Dia 1, Dia 2): Resumo, Legenda e Visitas são contas feitas a partir delas.
    if (/resumo|legenda|visitas/i.test(sheetName)) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[sheetName],
      { defval: '' }
    );
    const parsed = parseSpreadsheetRows(rows, day1Date, day2Date, sheetName);
    allLogs.push(...parsed);
  }

  return allLogs;
}

function statusToLabel(status: ActivityStatus): string {
  if (status === 'active') return 'Ativo';
  if (status === 'idle') return 'Parado';
  if (status === 'away') return 'Fora da aba';
  return 'Concluído';
}

function logToSheetRow(log: ActivityLog) {
  return {
    dia: log.day === 'day1' ? 'Dia 1' : 'Dia 2',
    data: log.date,
    hora: log.startedAt,
    visitante: log.visitorId,
    passo: log.step ?? '',
    condicao: log.condition,
    pagina: log.page,
    acao: log.action,
    onde: log.section,
    duracao_s: log.activeSeconds,
    tempo_formatado: formatDuration(log.activeSeconds),
    total_fora_aba_s: log.awaySeconds,
    total_parado_s: log.idleSeconds,
    rolagem_max_pct: log.maxScrollPct,
    total_cliques: log.clicks,
    origem: log.origin,
    aparelho: log.device,
    status: statusToLabel(log.status),
  };
}

export function logsToTabularText(logs: ActivityLog[], delimiter: ',' | '\t' = ','): string {
  const escapeCell = (val: string | number) => {
    const str = String(val);
    if (delimiter === ',' && (str.includes(',') || str.includes('"') || str.includes('\n'))) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str.replace(/\t/g, ' ');
  };

  const lines = [SPREADSHEET_HEADERS.join(delimiter)];
  for (const log of logs) {
    const row = logToSheetRow(log);
    lines.push(
      SPREADSHEET_HEADERS.map((h) => row[h])
        .map(escapeCell)
        .join(delimiter)
    );
  }
  return lines.join('\n');
}

export function buildExcelWorkbook(
  logs: ActivityLog[],
  day1Date: string,
  day2Date: string
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const day1Logs = logs.filter((l) => l.day === 'day1');
  const day2Logs = logs.filter((l) => l.day === 'day2');

  const day1Sheet = XLSX.utils.json_to_sheet(
    day1Logs.length > 0 ? day1Logs.map(logToSheetRow) : [],
    { header: [...SPREADSHEET_HEADERS] }
  );
  const day2Sheet = XLSX.utils.json_to_sheet(
    day2Logs.length > 0 ? day2Logs.map(logToSheetRow) : [],
    { header: [...SPREADSHEET_HEADERS] }
  );

  const s1 = summarizeDayLogs(day1Logs);
  const s2 = summarizeDayLogs(day2Logs);

  const summaryRows = [
    {
      dia: 'Dia 1',
      data: day1Date,
      eventos: s1.totalEvents,
      visitantes_unicos: s1.uniqueVisitors,
      paginas_unicas: s1.uniquePages,
      tempo_ativo_s: s1.totalSeconds,
      tempo_formatado: formatDuration(s1.totalSeconds),
      fora_da_aba_s: s1.awaySeconds,
      tempo_parado_s: s1.idleSeconds,
      cliques_totais: s1.totalClicks,
      rolagem_media_pct: s1.avgScrollPct,
      pagina_mais_acessada: s1.topPage ?? '-',
    },
    {
      dia: 'Dia 2',
      data: day2Date,
      eventos: s2.totalEvents,
      visitantes_unicos: s2.uniqueVisitors,
      paginas_unicas: s2.uniquePages,
      tempo_ativo_s: s2.totalSeconds,
      tempo_formatado: formatDuration(s2.totalSeconds),
      fora_da_aba_s: s2.awaySeconds,
      tempo_parado_s: s2.idleSeconds,
      cliques_totais: s2.totalClicks,
      rolagem_media_pct: s2.avgScrollPct,
      pagina_mais_acessada: s2.topPage ?? '-',
    },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);

  XLSX.utils.book_append_sheet(wb, day1Sheet, 'Dia 1');
  XLSX.utils.book_append_sheet(wb, day2Sheet, 'Dia 2');
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Resumo 2 Dias');

  return wb;
}
