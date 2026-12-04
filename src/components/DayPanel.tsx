import React, { useMemo, useState } from 'react';
import { Trash2, Play, ChevronDown } from 'lucide-react';
import type { ActivityLog, DayId, DaySummary } from '../types/monitoring';
import { formatDuration } from '../utils/monitoring';
import { logToSheetRow } from '../utils/logSender';
import { VISIBLE_SHEET_COLUMNS, VISIT_COLUMNS, buildVisits } from '../utils/sheetColumns';

// Todas as colunas da planilha para uma ação, com os mesmos nomes e valores que ela grava.
const LogDetails: React.FC<{ log: ActivityLog }> = ({ log }) => {
  const row = logToSheetRow(log);
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-1.5 text-xs">
      {VISIBLE_SHEET_COLUMNS.map((c) => (
        <div key={c.key} className="flex gap-2 min-w-0" title={c.description}>
          <dt className="text-slate-500 shrink-0">{c.label}:</dt>
          <dd className="text-slate-900 font-medium break-words min-w-0">
            {row[c.key] === '' || row[c.key] === undefined ? '—' : String(row[c.key])}
          </dd>
        </div>
      ))}
    </dl>
  );
};

interface DayPanelProps {
  day: DayId;
  title: string;
  subtitle: string;
  date: string;
  logs: ActivityLog[];
  summary: DaySummary;
  isLiveTarget: boolean;
  isTracking: boolean;
  onDeleteLog: (id: string) => void;
  onClearDay: (day: DayId) => void;
  onStartTrackingDay: (day: DayId) => void;
}

const STATUS_TEXT: Record<ActivityLog['status'], { label: string; className: string }> = {
  active: { label: 'Ativo', className: 'text-emerald-700 font-medium' },
  idle: { label: 'Parado', className: 'text-amber-700 font-medium' },
  away: { label: 'Fora da aba', className: 'text-amber-700 font-medium' },
  completed: { label: 'Concluído', className: 'text-slate-500' },
};

export const DayPanel: React.FC<DayPanelProps> = ({
  day,
  title,
  subtitle,
  date,
  logs,
  summary,
  isLiveTarget,
  isTracking,
  onDeleteLog,
  onClearDay,
  onStartTrackingDay,
}) => {
  const maxPageSeconds = summary.pageBreakdown[0]?.totalSeconds || 1;
  const [view, setView] = useState<'acoes' | 'visitas'>('acoes');
  const [openId, setOpenId] = useState<string | null>(null);
  const visits = useMemo(() => (view === 'visitas' ? buildVisits(logs) : []), [view, logs]);
  const toggle = (id: string) => setOpenId((cur) => (cur === id ? null : id));

  return (
    <section
      data-testid={`panel-${day}`}
      aria-label={`${title} - ${subtitle}`}
      className="bg-white shadow-xs flex flex-col min-w-0 w-full overflow-hidden"
    >
      {/* Day Header */}
      <div className="p-5 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="text-2xl font-normal text-slate-800">{title}</h2>
            {isLiveTarget && isTracking && (
              <span className="text-xs font-medium text-emerald-700">
                · Recebendo em tempo real
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {date} · {subtitle} · {summary.uniqueVisitors} visitantes · {summary.totalClicks} cliques
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <span className="block text-[11px] font-medium text-slate-500">
              Tempo ativo
            </span>
            <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {formatDuration(summary.totalSeconds)}
            </span>
          </div>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => onClearDay(day)}
              aria-label={`Limpar registros do ${title}`}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Page Breakdown Bars */}
      <div className="px-5 py-4 border-b border-slate-100 xl:min-h-[144px]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-800">
            Páginas visitadas e tempo de atividade
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            Rolagem média: {summary.avgScrollPct}%
          </span>
        </div>

        {summary.pageBreakdown.length === 0 ? (
          <p className="text-xs text-slate-400 py-1">
            Nenhuma página registrada neste dia.
          </p>
        ) : (
          <div className="space-y-2.5">
            {summary.pageBreakdown.slice(0, 5).map((item) => {
              const widthPct = Math.max(
                4,
                Math.round((item.totalSeconds / maxPageSeconds) * 100)
              );
              return (
                <div key={item.page} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-800 truncate">
                      {item.page}
                    </span>
                    <span className="text-slate-500 font-mono tabular-nums shrink-0">
                      {item.visits} {item.visits === 1 ? 'visita' : 'visitas'} ·{' '}
                      {formatDuration(item.totalSeconds)} ({item.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        day === 'day1' ? 'bg-slate-800' : 'bg-blue-700'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Log Table or Empty State */}
      {logs.length === 0 ? (
        <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
          <p className="text-sm font-medium text-slate-700">
            Nenhum log exibido para {title}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-xs">
            Inicie o rastreamento em tempo real para este dia ou importe dados de uma planilha Excel ou Google Sheets.
          </p>
          <button
            type="button"
            onClick={() => onStartTrackingDay(day)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rastrear no {title}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="px-5 pt-3 pb-2 flex items-center gap-1" role="tablist" aria-label="Como ver os registros">
            {([['acoes', `Ações (${logs.length})`], ['visitas', 'Visitas por participante']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  view === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
            {view === 'acoes' && (
              <span className="ml-auto text-[11px] text-slate-500 hidden sm:inline">Clique numa linha para ver todas as colunas da planilha</span>
            )}
          </div>
          {view === 'visitas' ? (
            <div className="w-full min-w-0 overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-bold text-slate-800">
                    {VISIT_COLUMNS.map((c) => (
                      <th key={c} scope="col" className="py-2.5 px-2 first:pl-5 align-bottom leading-tight min-w-[64px]">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visits.map((v) => (
                    <tr key={`${v.Participante}|${v.Dia}`} className={v['É teste?'] === 'sim' ? 'text-slate-400' : 'text-slate-800'}>
                      {VISIT_COLUMNS.map((c) => (
                        <td key={c} className={`py-2.5 px-2 first:pl-5 tabular-nums ${c === 'Tempo em cada parte (s)' ? 'min-w-[200px]' : 'whitespace-nowrap'} ${c === 'Participante' ? 'font-mono' : ''}`}>
                          {v[c] === '' ? '—' : String(v[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <>
          {/* Mobile compact list (< 640px) */}
          <ul className="sm:hidden divide-y divide-slate-100 text-xs">
            {logs.map((log) => {
              const st = STATUS_TEXT[log.status];
              return (
                <li key={log.id} className="px-4 py-3.5 min-h-[60px]">
                  <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(log.id)}
                    aria-expanded={openId === log.id}
                    className="min-w-0 flex-1 space-y-1 text-left cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-slate-500 tabular-nums">
                        {log.startedAt}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-slate-700 truncate max-w-[110px]">
                        {log.visitorId}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-900">{log.page}</span>
                    </div>
                    <p className="text-slate-600 truncate">
                      <span className="text-slate-800 font-medium">{log.action}</span>
                      {log.section && log.section !== '-' ? ` · ${log.section}` : ''}
                    </p>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right">
                      <span className="block font-mono font-medium text-slate-900 tabular-nums">
                        {formatDuration(log.activeSeconds)}
                      </span>
                      <span className={`block text-[11px] ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteLog(log.id)}
                      aria-label={`Remover registro de ${log.visitorId} em ${log.page} às ${log.startedAt}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  </div>
                  {openId === log.id && (
                    <div className="mt-3 p-3 bg-slate-50 rounded-lg">
                      <LogDetails log={log} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Desktop & tablet table (>= 640px) */}
          <div className="hidden sm:block w-full min-w-0 overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-800">
                  <th scope="col" className="py-2.5 pl-5 pr-3 whitespace-nowrap">
                    Hora
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Visitante
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Página
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Ação / Seção (onde)
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">
                    Tempo
                  </th>
                  <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                    Estado
                  </th>
                  <th scope="col" className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((log) => {
                  const st = STATUS_TEXT[log.status];
                  const isOpen = openId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                    <tr
                      onClick={() => toggle(log.id)}
                      className={`cursor-pointer transition-colors ${isOpen ? 'bg-slate-50' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className="py-2.5 pl-5 pr-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggle(log.id); }}
                          aria-expanded={isOpen}
                          aria-label={`Ver todas as colunas da ação das ${log.startedAt}`}
                          className="inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                          {log.startedAt}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {log.visitorId}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {log.page}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate" title={`${log.action}: ${log.section}`}>
                        <span className="text-slate-900 font-medium">{log.action}</span>
                        {log.section && log.section !== '-' ? (
                          <span className="text-slate-500"> · {log.section}</span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatDuration(log.activeSeconds)}
                      </td>
                      <td className={`py-2.5 px-3 whitespace-nowrap ${st.className}`}>
                        {st.label}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onDeleteLog(log.id); }}
                          aria-label={`Remover registro de ${log.visitorId} em ${log.page} às ${log.startedAt}`}
                          className="p-1 text-slate-400 hover:text-red-700 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-slate-50">
                        <td colSpan={7} className="px-5 pb-4 pt-1">
                          <LogDetails log={log} />
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
          )}
        </>
      )}
    </section>
  );
};
