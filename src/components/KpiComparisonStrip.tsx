import React from 'react';
import type { DaySummary } from '../types/monitoring';
import { computeComparisonDelta, formatDuration } from '../utils/monitoring';

interface KpiComparisonStripProps {
  day1Summary: DaySummary;
  day2Summary: DaySummary;
  day1Date: string;
  day2Date: string;
}

export const KpiComparisonStrip: React.FC<KpiComparisonStripProps> = ({
  day1Summary,
  day2Summary,
  day1Date,
  day2Date,
}) => {
  const { deltaSeconds, deltaPercent } = computeComparisonDelta(
    day1Summary.totalSeconds,
    day2Summary.totalSeconds
  );

  const deltaLabel =
    deltaPercent === null
      ? deltaSeconds > 0
        ? `+${formatDuration(deltaSeconds)} vs Dia 1`
        : 'Sem base no Dia 1'
      : `${deltaPercent >= 0 ? '+' : ''}${deltaPercent}% vs Dia 1`;

  const deltaTone =
    deltaPercent !== null && deltaPercent < 0 ? 'text-amber-700' : 'text-emerald-700';

  const topCombinedPage =
    day2Summary.topPageSeconds >= day1Summary.topPageSeconds
      ? day2Summary.topPage
      : day1Summary.topPage;
  const topCombinedSeconds = Math.max(
    day1Summary.topPageSeconds,
    day2Summary.topPageSeconds
  );

  return (
    <section
      id="comparativo"
      aria-label="Resumo comparativo dos dois dias"
      className="bg-white shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 overflow-hidden"
    >
      <div className="p-4 sm:p-5">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500">
          Dia 1 · {day1Date}
        </p>
        <p
          data-testid="kpi-day1-time"
          className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums"
        >
          {formatDuration(day1Summary.totalSeconds)}
        </p>
        <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums">
          {day1Summary.uniqueVisitors} visit. · {day1Summary.totalEvents} ev.
        </p>
      </div>

      <div className="p-4 sm:p-5">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500">
          Dia 2 · {day2Date}
        </p>
        <p
          data-testid="kpi-day2-time"
          className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums"
        >
          {formatDuration(day2Summary.totalSeconds)}
        </p>
        <p className={`mt-1 text-[11px] sm:text-xs font-medium tabular-nums ${deltaTone}`}>
          {deltaLabel}
        </p>
      </div>

      <div className="p-4 sm:p-5">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500">
          Páginas (2 Dias)
        </p>
        <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
          {day1Summary.totalEvents + day2Summary.totalEvents}
        </p>
        <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums">
          D1: {day1Summary.uniquePages} · D2: {day2Summary.uniquePages} únicas
        </p>
      </div>

      <div className="p-4 sm:p-5">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500">
          Página Principal
        </p>
        <p className="mt-1 font-display text-xl sm:text-2xl font-semibold text-slate-900 truncate">
          {topCombinedPage ?? '—'}
        </p>
        <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums">
          {topCombinedPage
            ? `${formatDuration(topCombinedSeconds)} no maior dia`
            : 'Sem registros'}
        </p>
      </div>
    </section>
  );
};
