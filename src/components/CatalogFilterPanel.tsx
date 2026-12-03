import React, { useState } from 'react';
import { Minus, Plus, X, RotateCcw } from 'lucide-react';
import type {
  CatalogFiltersState,
  CatalogPageSize,
  CatalogSortOption,
  FacetGroup,
  FacetKey,
} from '../utils/catalog';
import { countActiveFilters } from '../utils/catalog';

interface CatalogFilterPanelProps {
  filters: CatalogFiltersState;
  facets: FacetGroup[];
  totalResults: number;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onChangeSort: (sort: CatalogSortOption) => void;
  onChangePageSize: (size: CatalogPageSize) => void;
  onToggleFacet: (key: FacetKey, value: string) => void;
  onClearFilters: () => void;
}

export const CatalogFilterPanel: React.FC<CatalogFilterPanelProps> = ({
  filters,
  facets,
  totalResults,
  isMobileOpen,
  onCloseMobile,
  onChangeSort,
  onChangePageSize,
  onToggleFacet,
  onClearFilters,
}) => {
  const [openGroups, setOpenGroups] = useState<Record<FacetKey, boolean>>({
    documentTypes: true,
    years: true,
    areas: true,
    authors: true,
    languages: true,
    units: true,
  });

  const activeCount = countActiveFilters(filters);

  const toggleGroup = (key: FacetKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderFilterBody = (idPrefix: string) => (
    <div className="space-y-4">
      {/* Page size + Sort controls (matching BNWeb top filter bar) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-pagesize`} className="sr-only">
            Itens por página
          </label>
          <select
            id={`${idPrefix}-pagesize`}
            value={filters.pageSize}
            onChange={(e) => onChangePageSize(Number(e.target.value) as CatalogPageSize)}
            className="w-full h-11 sm:h-9 px-2.5 text-sm bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-700"
          >
            <option value={12}>12 p/ pág.</option>
            <option value={24}>24 p/ pág.</option>
            <option value={48}>48 p/ pág.</option>
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-sort`} className="sr-only">
            Ordenar resultados
          </label>
          <select
            id={`${idPrefix}-sort`}
            value={filters.sortBy}
            onChange={(e) => onChangeSort(e.target.value as CatalogSortOption)}
            className="w-full h-11 sm:h-9 px-2.5 text-sm bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-700"
          >
            <option value="newest">Novos</option>
            <option value="oldest">Antigos</option>
            <option value="title">Por Título</option>
          </select>
        </div>
      </div>

      {/* Collapsible Facet Groups (same for Dia 1 and Dia 2) */}
      <div className="space-y-3">
        {facets.map((group) => {
          const isOpen = openGroups[group.key];
          return (
            <div key={group.key} className="py-2">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleGroup(group.key)}
                className="w-full min-h-[44px] sm:min-h-[36px] flex items-center justify-between gap-2 text-left text-lg sm:text-xl font-normal text-slate-800 hover:text-blue-700 transition-colors cursor-pointer"
              >
                <span>{group.label}</span>
                {isOpen ? (
                  <Minus className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {isOpen && (
                <ul className="mt-1 space-y-0.5 pb-1">
                  {group.options.map((opt) => (
                    <li key={opt.value}>
                      <label className="min-h-[44px] sm:min-h-[34px] px-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer">
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={opt.selected}
                            onChange={() => onToggleFacet(group.key, opt.value)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 shrink-0 cursor-pointer"
                          />
                          <span className="text-sm sm:text-base text-[#464646] truncate">
                            {opt.value}
                          </span>
                        </span>
                        <span className="min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-full bg-blue-700 text-white text-sm tabular-nums shrink-0">
                          {opt.count}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {(activeCount > 0 || filters.query.trim().length > 0) && (
        <button
          type="button"
          onClick={onClearFilters}
          className="w-full min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Limpar filtros</span>
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Filtros do catálogo"
        className="hidden lg:block w-72 shrink-0 self-start"
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-2xl font-normal text-slate-800">Filtros</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {activeCount > 0 ? `${activeCount} ativo(s)` : ''}
          </span>
        </div>
        {renderFilterBody('desktop-filter')}
      </aside>

      {/* Mobile Slide-Over Drawer (opened via funnel button) */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex justify-end bg-slate-900/50"
          role="dialog"
          aria-modal="true"
          aria-label="Filtros do catálogo"
        >
          <button
            type="button"
            aria-label="Fechar painel de filtros"
            onClick={onCloseMobile}
            className="flex-1 cursor-default"
          />
          <div className="w-[86vw] max-w-[340px] h-full bg-white shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Filtros</h2>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar filtros"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {renderFilterBody('mobile-filter')}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white">
              <button
                type="button"
                onClick={onCloseMobile}
                className="w-full h-12 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer"
              >
                Ver {totalResults} {totalResults === 1 ? 'resultado' : 'resultados'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
