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
  };
}

// O que muda num registro enquanto ele está aberto: se não mudou desde o último envio, não manda.
export const sentKey = (log: ActivityLog) =>
  `${log.status}|${log.activeSeconds}|${log.awaySeconds}|${log.idleSeconds}|${log.section}|${log.maxScrollPct}|${log.clicks}`;

// sendBeacon sobrevive ao fechar a aba e não sofre bloqueio de CORS (não lê a resposta).
export function sendLogsToSheet(url: string, logs: ActivityLog[]): void {
  if (!url || logs.length === 0) return;
  const body = new Blob([JSON.stringify(logs.map(logToSheetRow))], { type: 'text/plain' });
  if (navigator.sendBeacon?.(url, body)) return;
  fetch(url, { method: 'POST', mode: 'no-cors', body, keepalive: true }).catch(() => {});
}
