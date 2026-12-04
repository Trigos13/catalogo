import type { ActivityLog } from '../types/monitoring';

// Uma linha no formato do Apps Script (HEADERS em AppsScriptModal). O `id` deixa o script
// atualizar a mesma linha em vez de duplicar quando o registro é enviado de novo.
export function logToSheetRow(log: ActivityLog): Record<string, string | number> {
  return {
    id: log.id,
    data: log.date,
    hora: log.startedAt,
    visitante: log.visitorId,
    dia: log.day === 'day2' ? 'Dia 2' : 'Dia 1',
    condicao: log.condition,
    pagina: log.page,
    origem: log.origin,
    acao: log.action,
    onde: log.section,
    duracao_s: log.activeSeconds,
    total_visivel_s: log.activeSeconds,
    total_fora_aba_s: log.awaySeconds,
    total_parado_s: log.idleSeconds,
    rolagem_max_pct: log.maxScrollPct,
    total_cliques: log.clicks,
    aparelho: log.device,
    passo: log.step ?? '',
    veio_de: log.cameFrom ?? '',
    destino: log.nextAction ?? '',
    itens_abertos: log.itemsOpened ?? '',
    posicao_pct: positionPct(log.section),
    tela: log.screenSize ?? (typeof screen === 'undefined' ? '' : `${screen.width}x${screen.height}`),
    teste: /^teste/i.test(log.visitorId) ? 'sim' : 'não',
    aberto_de: log.openedFrom ?? '',
    livros_vistos: log.booksSeen ?? '',
    tempo_por_parte: formatPartTimes(log.partTimes),
  };
}

// "Resumo 12s · Sobre o autor 35s", na ordem em que aparecem na ficha.
export function formatPartTimes(parts?: Record<string, number>): string {
  return Object.entries(parts ?? {})
    .filter(([, s]) => s > 0)
    .map(([name, s]) => `${name} ${s}s`)
    .join(' · ');
}

// Livro aberto na "posição 3 de 20" da lista: 15 (%). Nas outras ações fica vazio.
function positionPct(section: string): number | '' {
  const m = section.match(/posição (\d+) de (\d+)/);
  return m && Number(m[2]) > 0 ? Math.round((Number(m[1]) / Number(m[2])) * 100) : '';
}

// O que muda num registro enquanto ele está aberto: se não mudou desde o último envio, não manda.
export const sentKey = (log: ActivityLog) =>
  `${log.status}|${log.activeSeconds}|${log.awaySeconds}|${log.idleSeconds}|${log.section}|${log.maxScrollPct}|${log.clicks}|${log.nextAction ?? ''}|${formatPartTimes(log.partTimes)}`;

// sendBeacon sobrevive ao fechar a aba e não sofre bloqueio de CORS (não lê a resposta).
export function sendLogsToSheet(url: string, logs: ActivityLog[]): void {
  if (!url || logs.length === 0) return;
  const body = new Blob([JSON.stringify(logs.map(logToSheetRow))], { type: 'text/plain' });
  if (navigator.sendBeacon?.(url, body)) return;
  fetch(url, { method: 'POST', mode: 'no-cors', body, keepalive: true }).catch(() => {});
}
