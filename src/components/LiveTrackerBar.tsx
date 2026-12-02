import React, { useState } from 'react';
import { Play, Pause, ArrowRight, RotateCcw } from 'lucide-react';
import type { ActivityStatus, DayId } from '../types/monitoring';
import { formatClock } from '../utils/monitoring';

interface LiveTrackerBarProps {
  isTracking: boolean;
  liveStatus: ActivityStatus;
  activeDay: DayId;
  visitorId: string;
  currentPage: string;
  currentSection: string;
  liveElapsedSeconds: number;
  onToggleTracking: () => void;
  onChangeDay: (day: DayId) => void;
  onChangeVisitor: (visitor: string) => void;
  onVisitPage: (page: string, section?: string) => void;
  onChangeSection: (section: string) => void;
  onResetSession: () => void;
}

const PRESET_PAGES = ['Livro', 'Autor', 'Gênero'];

const DAY1_SECTIONS = [
  'Capa e título',
  'Sinopse',
  'Ficha técnica',
  'Enredo, parte por parte',
  'Personagens',
  'Outros livros do autor',
];

const DAY2_SECTIONS = [
  'Capa e título',
  'Painel do autor',
  'Painel do gênero',
  'Sinopse',
  'Curiosidades sobre a obra',
  'Adaptações',
];

export const LiveTrackerBar: React.FC<LiveTrackerBarProps> = ({
  isTracking,
  liveStatus,
  activeDay,
  visitorId,
  currentPage,
  currentSection,
  liveElapsedSeconds,
  onToggleTracking,
  onChangeDay,
  onChangeVisitor,
  onVisitPage,
  onChangeSection,
  onResetSession,
}) => {
  const [customPageInput, setCustomPageInput] = useState('');

  const sections = activeDay === 'day1' ? DAY1_SECTIONS : DAY2_SECTIONS;

  const statusLabel = !isTracking
    ? 'Pausado'
    : liveStatus === 'away'
      ? 'Fora da aba'
      : liveStatus === 'idle'
        ? 'Parado (10s sem ação)'
        : 'Ativo em tempo real';

  const statusTextColor = !isTracking
    ? 'text-slate-600'
    : liveStatus === 'away'
      ? 'text-amber-700'
      : liveStatus === 'idle'
        ? 'text-amber-700'
        : 'text-emerald-700';

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customPageInput.trim();
    if (!trimmed) return;
    onVisitPage(trimmed);
    setCustomPageInput('');
  };

  return (
    <section
      id="rastreador"
      aria-label="Rastreador em tempo real"
      className="bg-white shadow-xs p-4 sm:p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-xl font-normal text-slate-800">
            Rastreador em Tempo Real
          </h2>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            ·
          </span>
          <div className={`flex items-center gap-2 text-xs font-medium ${statusTextColor}`}>
            {isTracking && liveStatus === 'active' && (
              <span
                className="inline-block w-2 h-2 rounded-full bg-emerald-600"
                aria-hidden="true"
              />
            )}
            <span>{statusLabel}</span>
          </div>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs text-slate-500">
            Detecta troca de aba e inatividade (10s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 px-3 min-h-[44px] sm:min-h-0 sm:py-1.5 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg">
            <span className="text-xs text-slate-500">Ativo</span>
            <span
              data-testid="live-timer"
              className="font-mono text-base font-semibold text-slate-900 tabular-nums"
            >
              {formatClock(liveElapsedSeconds)}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTracking}
            className={`inline-flex items-center justify-center gap-2 px-4 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-semibold rounded-xl sm:rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              isTracking
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            {isTracking ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Iniciar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onResetSession}
            aria-label="Reiniciar cronômetro da sessão atual"
            className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nova Sessão</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4 items-end">
        {/* Target Day */}
        <div className="md:col-span-3">
          <span className="block text-xs font-medium text-slate-600 mb-1.5">
            Destino dos eventos
          </span>
          <div
            role="group"
            aria-label="Selecionar dia para rastreamento"
            className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl sm:rounded-lg"
          >
            <button
              type="button"
              onClick={() => onChangeDay('day1')}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeDay === 'day1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dia 1
            </button>
            <button
              type="button"
              onClick={() => onChangeDay('day2')}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeDay === 'day2'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dia 2
            </button>
          </div>
        </div>

        {/* Visitor ID */}
        <div className="md:col-span-2">
          <label
            htmlFor="tracker-visitor"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Visitante (ID)
          </label>
          <input
            id="tracker-visitor"
            type="text"
            value={visitorId}
            onChange={(e) => onChangeVisitor(e.target.value)}
            placeholder="Ex: user_01"
            className="w-full h-11 sm:h-9 px-3 text-sm font-mono bg-slate-50 border-b border-slate-300 text-slate-900 focus:outline-none focus:border-blue-700"
          />
        </div>

        {/* Section (`onde`) */}
        <div className="md:col-span-3">
          <label
            htmlFor="tracker-section"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Seção atual (onde)
          </label>
          <select
            id="tracker-section"
            value={currentSection}
            onChange={(e) => onChangeSection(e.target.value)}
            className="w-full h-11 sm:h-9 px-3 text-sm bg-slate-50 border-b border-slate-300 text-slate-900 focus:outline-none focus:border-blue-700"
          >
            {sections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>

        {/* Pages visited */}
        <div className="md:col-span-4 min-w-0">
          <span className="block text-xs font-medium text-slate-600 mb-1.5">
            Visitar página (atual: {currentPage})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg shrink-0">
              {PRESET_PAGES.map((page) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => onVisitPage(page)}
                  className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    currentPage === page
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {page}
                </button>
              ))}
            </div>

            <form onSubmit={handleCustomSubmit} className="flex items-center gap-1.5 flex-1 min-w-[140px]">
              <input
                type="text"
                aria-label="Nome de outra página"
                value={customPageInput}
                onChange={(e) => setCustomPageInput(e.target.value)}
                placeholder="/outra-pagina"
                className="w-full min-w-0 h-11 sm:h-9 px-3 text-xs bg-slate-50 border-b border-slate-300 text-slate-900 focus:outline-none focus:border-blue-700"
              />
              <button
                type="submit"
                aria-label="Visitar página digitada"
                className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center bg-slate-900 text-white rounded-xl sm:rounded-lg hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
