import type { ActivityLog, DayId, DaySummary, PageBreakdown } from '../types/monitoring';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatTimeOfDay(date: Date): string {
  return [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ].join(':');
}

export function formatBrDate(date: Date): string {
  return [
    String(date.getDate()).padStart(2, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    date.getFullYear(),
  ].join('/');
}

export function getDefaultTwoDayDates(referenceDate: Date = new Date()): {
  day1Date: string;
  day2Date: string;
} {
  const day2 = new Date(referenceDate);
  const day1 = new Date(referenceDate);
  day1.setDate(day1.getDate() - 1);
  return {
    day1Date: formatBrDate(day1),
    day2Date: formatBrDate(day2),
  };
}

export function normalizePageName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Livro';
  return trimmed;
}

export function summarizeDayLogs(logs: ActivityLog[]): DaySummary {
  if (logs.length === 0) {
    return {
      totalSeconds: 0,
      awaySeconds: 0,
      idleSeconds: 0,
      totalEvents: 0,
      uniquePages: 0,
      uniqueVisitors: 0,
      totalClicks: 0,
      avgScrollPct: 0,
      topPage: null,
      topPageSeconds: 0,
      pageBreakdown: [],
    };
  }

  let totalSeconds = 0;
  let awaySeconds = 0;
  let idleSeconds = 0;
  let totalClicks = 0;
  let scrollSum = 0;
  let scrollCount = 0;

  const visitors = new Set<string>();
  const pageMap = new Map<
    string,
    { visits: number; totalSeconds: number; visitors: Set<string> }
  >();

  for (const log of logs) {
    // "Saiu do site" já é a soma da visita (como na planilha): conta a pessoa, mas não soma o tempo de novo.
    if (log.action === 'Saiu do site') {
      if (log.visitorId.trim()) visitors.add(log.visitorId.trim());
      continue;
    }
    const secs = Math.max(0, log.activeSeconds);
    totalSeconds += secs;
    awaySeconds += Math.max(0, log.awaySeconds);
    idleSeconds += Math.max(0, log.idleSeconds);
    totalClicks += Math.max(0, log.clicks);

    if (log.maxScrollPct > 0) {
      scrollSum += Math.min(100, log.maxScrollPct);
      scrollCount += 1;
    }

    const vid = log.visitorId.trim();
    if (vid) visitors.add(vid);

    const existing = pageMap.get(log.page) ?? {
      visits: 0,
      totalSeconds: 0,
      visitors: new Set<string>(),
    };
    existing.visits += 1;
    existing.totalSeconds += secs;
    if (vid) existing.visitors.add(vid);
    pageMap.set(log.page, existing);
  }

  const pageBreakdown: PageBreakdown[] = Array.from(pageMap.entries())
    .map(([page, stats]) => ({
      page,
      visits: stats.visits,
      totalSeconds: Math.round(stats.totalSeconds * 10) / 10,
      uniqueVisitors: stats.visitors.size,
      sharePercent:
        totalSeconds > 0 ? Math.round((stats.totalSeconds / totalSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.totalSeconds - a.totalSeconds || b.visits - a.visits);

  const top = pageBreakdown[0] ?? null;

  return {
    totalSeconds: Math.round(totalSeconds * 10) / 10,
    awaySeconds: Math.round(awaySeconds * 10) / 10,
    idleSeconds: Math.round(idleSeconds * 10) / 10,
    totalEvents: logs.length,
    uniquePages: pageMap.size,
    uniqueVisitors: visitors.size,
    totalClicks,
    avgScrollPct: scrollCount > 0 ? Math.round(scrollSum / scrollCount) : 0,
    topPage: top ? top.page : null,
    topPageSeconds: top ? top.totalSeconds : 0,
    pageBreakdown,
  };
}

export function computeComparisonDelta(
  day1Seconds: number,
  day2Seconds: number
): { deltaSeconds: number; deltaPercent: number | null } {
  const deltaSeconds = Math.round((day2Seconds - day1Seconds) * 10) / 10;
  if (day1Seconds <= 0) {
    return { deltaSeconds, deltaPercent: null };
  }
  const deltaPercent = Math.round((deltaSeconds / day1Seconds) * 100);
  return { deltaSeconds, deltaPercent };
}

export function filterLogs(
  logs: ActivityLog[],
  query: string,
  day?: DayId,
  pageFilter?: string
): ActivityLog[] {
  const q = query.trim().toLowerCase();
  return logs.filter((log) => {
    if (day && log.day !== day) return false;
    if (pageFilter && pageFilter !== 'all' && log.page !== pageFilter) return false;
    if (!q) return true;
    return (
      log.page.toLowerCase().includes(q) ||
      log.visitorId.toLowerCase().includes(q) ||
      log.section.toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      log.condition.toLowerCase().includes(q) ||
      log.startedAt.toLowerCase().includes(q)
    );
  });
}

export function createSeedLogs(day1Date: string, day2Date: string): ActivityLog[] {
  return [
    {
      id: 'seed-d1-1',
      day: 'day1',
      date: day1Date,
      startedAt: '09:14:10',
      visitorId: 'a4f8c210',
      condition: 'dia1_alta_densidade',
      page: 'Livro',
      action: 'Ficou em',
      section: 'Sinopse',
      activeSeconds: 84,
      awaySeconds: 0,
      idleSeconds: 6,
      maxScrollPct: 45,
      clicks: 3,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d1-2',
      day: 'day1',
      date: day1Date,
      startedAt: '09:16:02',
      visitorId: 'a4f8c210',
      condition: 'dia1_alta_densidade',
      page: 'Livro',
      action: 'Abriu item',
      section: 'Enredo, parte por parte › 1. Infância e promessa',
      activeSeconds: 112,
      awaySeconds: 12,
      idleSeconds: 0,
      maxScrollPct: 72,
      clicks: 7,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d1-3',
      day: 'day1',
      date: day1Date,
      startedAt: '10:05:44',
      visitorId: 'b91e307d',
      condition: 'dia1_alta_densidade',
      page: 'Autor',
      action: 'Ficou em',
      section: 'Biografia de Machado de Assis',
      activeSeconds: 146,
      awaySeconds: 0,
      idleSeconds: 14,
      maxScrollPct: 88,
      clicks: 4,
      origin: 'totem',
      device: 'computador',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d1-4',
      day: 'day1',
      date: day1Date,
      startedAt: '11:28:19',
      visitorId: 'c32d819a',
      condition: 'dia1_alta_densidade',
      page: 'Gênero',
      action: 'Ficou em',
      section: 'Romance brasileiro · Realismo',
      activeSeconds: 68,
      awaySeconds: 5,
      idleSeconds: 0,
      maxScrollPct: 60,
      clicks: 2,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d1-5',
      day: 'day1',
      date: day1Date,
      startedAt: '14:42:51',
      visitorId: 'd704f551',
      condition: 'dia1_alta_densidade',
      page: 'Livro',
      action: 'Abriu item',
      section: 'Personagens › Capitu (Capitolina)',
      activeSeconds: 95,
      awaySeconds: 0,
      idleSeconds: 10,
      maxScrollPct: 92,
      clicks: 9,
      origin: 'totem',
      device: 'computador',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d2-1',
      day: 'day2',
      date: day2Date,
      startedAt: '08:52:14',
      visitorId: 'e12b9044',
      condition: 'dia2_media_densidade',
      page: 'Livro',
      action: 'Ficou em',
      section: 'Capa e título',
      activeSeconds: 58,
      awaySeconds: 0,
      idleSeconds: 0,
      maxScrollPct: 35,
      clicks: 2,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d2-2',
      day: 'day2',
      date: day2Date,
      startedAt: '09:18:30',
      visitorId: 'f88a1209',
      condition: 'dia2_media_densidade',
      page: 'Livro',
      action: 'Abriu painel',
      section: 'Painel do autor',
      activeSeconds: 175,
      awaySeconds: 8,
      idleSeconds: 12,
      maxScrollPct: 95,
      clicks: 6,
      origin: 'totem',
      device: 'computador',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d2-3',
      day: 'day2',
      date: day2Date,
      startedAt: '10:40:05',
      visitorId: 'e12b9044',
      condition: 'dia2_media_densidade',
      page: 'Livro',
      action: 'Abriu item',
      section: 'Curiosidades sobre a obra',
      activeSeconds: 124,
      awaySeconds: 0,
      idleSeconds: 5,
      maxScrollPct: 80,
      clicks: 5,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
    {
      id: 'seed-d2-4',
      day: 'day2',
      date: day2Date,
      startedAt: '11:12:47',
      visitorId: 'g44c7721',
      condition: 'dia2_media_densidade',
      page: 'Gênero',
      action: 'Abriu painel',
      section: 'Painel do gênero',
      activeSeconds: 108,
      awaySeconds: 4,
      idleSeconds: 0,
      maxScrollPct: 100,
      clicks: 4,
      origin: 'qr',
      device: 'celular',
      status: 'completed',
      source: 'spreadsheet',
    },
  ];
}
