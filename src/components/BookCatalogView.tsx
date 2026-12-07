import React, { useEffect, useMemo, useState } from 'react';
import { STATIC_SITE, dossierFileName } from '../utils/site';
import {
  ArrowLeft,
  BookOpen,
  BookPlus,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Filter,
  Pause,
  Play,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { BookItem } from '../data/books';
import type { ActivityStatus, DayId } from '../types/monitoring';
import {
  findConnectedCatalogBooks,
} from '../utils/authorConnections';
import type { BookDossierData } from '../utils/dossierParser';
import { sanitizeExternalHttpUrl } from '../utils/dossierParser';
import { formatClock } from '../utils/monitoring';
import {
  type CatalogFiltersState,
  type CatalogPageSize,
  type CatalogSortOption,
  type FacetKey,
  bookArea,
  bookSummary,
  bookAuthors,
  computeCatalogFacets,
  countActiveFilters,
  countAllMatchingBooks,
  filterAndSortBooks,
  toggleFacetValue,
  truncateSummary,
} from '../utils/catalog';
import { BookDossierPanels } from './BookDossierPanels';
import { CatalogFilterPanel } from './CatalogFilterPanel';
import { SuggestBookModal } from './SuggestBookModal';

interface BookCatalogViewProps {
  books: BookItem[];
  activeDay: DayId;
  isTracking: boolean;
  liveStatus: ActivityStatus;
  liveElapsedSeconds: number;
  filters: CatalogFiltersState;
  selectedBookId: string | null;
  onSelectBook: (bookId: string | null) => void;
  onChangeDay: (day: DayId) => void;
  onToggleTracking: () => void;
  onChangeFilters: (next: CatalogFiltersState) => void;
  onTrackCatalogEvent: (
    action: string,
    page: string,
    section: string,
    extra?: { openedFrom?: string }
  ) => void;
  onOpenIsbnLookup: () => void;
  onOpenBookImport: () => void;
  onClearDayBooks?: (day: DayId) => void;
  onRestoreDay1Seed?: () => void;
  onSaveSamplePdf: (bookId: string, pdfUrl: string | undefined) => void;
  onUpdateCover: (bookId: string, coverUrl: string | undefined, autoSource?: string) => void;
  /** Tela do participante: só o catálogo, sem dia, relógio, importação nem edição. */
  participantView?: boolean;
}

const BookCover: React.FC<{ book: BookItem; large?: boolean; small?: boolean }> = ({ book, large, small }) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const showImage = Boolean(book.coverUrl) && failedUrl !== book.coverUrl;
  const imageReady = showImage && loadedUrl === book.coverUrl;
  // Sem capa (ou enquanto a imagem carrega): uma capa feita na hora, com o título e o autor sobre a cor do livro.
  const author = bookAuthors(book)[0] ?? '';

  return (
    <div
      className={`relative shrink-0 overflow-hidden select-none ${
        small ? 'w-16' : large ? 'w-28 sm:w-52' : 'w-24 sm:w-32'
      } ${imageReady ? '' : 'aspect-[2/3]'}`}
      style={imageReady ? undefined : { backgroundColor: book.coverTone || '#334155' }}
    >
      {showImage && book.coverUrl && (
        <img
          key={book.coverUrl}
          src={book.coverUrl}
          alt={`Capa do livro ${book.title}`}
          referrerPolicy="no-referrer"
          onLoad={() => setLoadedUrl(book.coverUrl ?? null)}
          onError={() => setFailedUrl(book.coverUrl ?? null)}
          className={imageReady ? 'block w-full h-auto' : 'absolute inset-0 w-full h-full object-cover opacity-0'}
        />
      )}
      {!imageReady && (
        <div
          role={showImage ? undefined : 'img'}
          aria-label={showImage ? undefined : `Capa do livro ${book.title}`}
          aria-hidden={showImage || undefined}
          className={`absolute inset-0 flex flex-col justify-between text-white bg-gradient-to-b from-white/10 to-black/25 ${
            small ? 'p-1.5' : 'p-2.5 sm:p-3'
          }`}
        >
          <span
            className={`font-display font-semibold leading-tight break-words !text-white ${
              small ? 'text-[9px] line-clamp-4' : large ? 'text-sm sm:text-lg line-clamp-6' : 'text-xs sm:text-sm line-clamp-5'
            }`}
          >
            {book.title}
          </span>
          {author && (
            <span className={`leading-tight opacity-85 line-clamp-2 ${small ? 'text-[8px]' : 'text-[10px] sm:text-xs'}`}>
              {author}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const BookCatalogView: React.FC<BookCatalogViewProps> = ({
  books,
  activeDay,
  isTracking,
  liveStatus,
  liveElapsedSeconds,
  filters,
  selectedBookId,
  onSelectBook,
  onChangeDay,
  onToggleTracking,
  onChangeFilters,
  onTrackCatalogEvent,
  onOpenIsbnLookup,
  onOpenBookImport,
  onClearDayBooks,
  onRestoreDay1Seed,
  onSaveSamplePdf,
  onUpdateCover,
  participantView = false,
}) => {
  // Dia 1 = alta densidade: a lista mostra mais de cada livro. Dia 2 = média: só capa, título e autor.
  const isDay1List = activeDay !== 'day2';
  const listPublisher = (b: BookItem) =>
    b.publisher || (b.publication.split(':')[1] ?? '').split(',')[0].trim();
  const [expandedSummaries, setExpandedSummaries] = useState<Record<string, boolean>>({});
  // Indicar um livro: null = fechado; o texto = de onde veio (pesquisa sem resultado ou link fixo).
  const [suggest, setSuggest] = useState<{ title: string; from: string } | null>(null);
  const [isDetailSummaryOpen, setIsDetailSummaryOpen] = useState(true);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [isEditingCover, setIsEditingCover] = useState(false);
  const [coverInput, setCoverInput] = useState('');
  const [coverInputErr, setCoverInputErr] = useState<string | null>(null);
  const [dossierCache, setDossierCache] = useState<Record<string, BookDossierData>>({});
  const [isLoadingDossier, setIsLoadingDossier] = useState(false);
  const [isFichaOpen, setIsFichaOpen] = useState(false);

  const visibleBooks = useMemo(
    () => filterAndSortBooks(books, filters),
    [books, filters]
  );
  const totalMatching = useMemo(
    () => countAllMatchingBooks(books, filters),
    [books, filters]
  );
  const facets = useMemo(
    () => computeCatalogFacets(books, filters),
    [books, filters]
  );
  const activeFilterCount = countActiveFilters(filters);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? null,
    [books, selectedBookId]
  );

  useEffect(() => {
    setIsEditingCover(false);
    setCoverInput(selectedBook?.coverUrl ?? '');
    setCoverInputErr(null);
  }, [selectedBookId, selectedBook?.coverUrl]);

  const activeDossier = selectedBook ? dossierCache[selectedBook.id] ?? null : null;

  useEffect(() => {
    if (!selectedBook) return;
    if (dossierCache[selectedBook.id]) return;

    const controller = new AbortController();
    setIsLoadingDossier(true);

    const params = new URLSearchParams({
      title: selectedBook.title,
      author: selectedBook.authors,
      isbn: selectedBook.isbn === 'Não informado' ? '' : selectedBook.isbn,
      area: bookArea(selectedBook),
      documentType: selectedBook.documentType,
    });

    const dossierUrl = STATIC_SITE
      ? `dossie/${dossierFileName(selectedBook.id)}`
      : `/api/books/dossier?${params.toString()}`;
    fetch(dossierUrl, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BookDossierData | null) => {
        if (data && !controller.signal.aborted) {
          setDossierCache((prev) => ({ ...prev, [selectedBook.id]: data }));
          const fetchedCover = data.extraCatalogFields?.primaryCoverUrl;
          if (
            fetchedCover &&
            !selectedBook.coverUrl &&
            selectedBook.coverSource !== 'Personalizada'
          ) {
            onUpdateCover(
              selectedBook.id,
              fetchedCover,
              data.extraCatalogFields?.coverProvider ?? 'Busca automática'
            );
          }
        }
      })
      .catch(() => {
        // Ignore abort/network errors gracefully
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingDossier(false);
        }
      });

    return () => controller.abort();
  }, [selectedBook, dossierCache]);

  // `from`: de onde o livro foi aberto (lista, busca, carrossel do mesmo autor...).
  const handleOpenBook = (book: BookItem, from?: string) => {
    const openedFrom = from ?? (filters.query.trim() ? 'busca' : 'lista');
    onSelectBook(book.id);
    setIsDetailSummaryOpen(true);
    // Posição na lista de resultados (só quando veio da lista): mostra se a pessoa só abre os primeiros.
    const position = from ? -1 : visibleBooks.findIndex((b) => b.id === book.id);
    onTrackCatalogEvent(
      'Abriu livro',
      book.title,
      position >= 0 ? `Ficha técnica · posição ${position + 1} de ${totalMatching}` : 'Ficha técnica',
      { openedFrom }
    );
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // O que a pessoa pesquisou: grava 1,5 s depois que ela para de digitar, com o número de resultados.
  useEffect(() => {
    const query = filters.query.trim();
    if (!query) return;
    const timer = window.setTimeout(() => {
      onTrackCatalogEvent('Pesquisou', 'Catálogo', `"${query}" · ${totalMatching} resultado(s)`);
    }, 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só uma nova busca dispara o registro
  }, [filters.query]);

  const handleBackToList = () => {
    onSelectBook(null);
    onTrackCatalogEvent('Voltou à listagem', 'Catálogo', 'Resultados da busca');
  };

  const handleToggleInlineSummary = (book: BookItem) => {
    const nextOpen = !expandedSummaries[book.id];
    setExpandedSummaries((prev) => ({ ...prev, [book.id]: nextOpen }));
    onTrackCatalogEvent(
      nextOpen ? 'Expandiu resumo' : 'Recolheu resumo',
      book.title,
      'Resumo na listagem'
    );
  };

  const handleToggleDetailSummary = (book: BookItem) => {
    const nextOpen = !isDetailSummaryOpen;
    setIsDetailSummaryOpen(nextOpen);
    onTrackCatalogEvent(
      nextOpen ? 'Abriu item' : 'Recolheu item',
      book.title,
      'Resumo'
    );
  };

  const handleToggleFacet = (key: FacetKey, value: string) => {
    const next = toggleFacetValue(filters, key, value);
    onChangeFilters(next);
    onTrackCatalogEvent('Filtrou por', 'Catálogo', `${key}: ${value}`);
  };

  const handleChangeSort = (sortBy: CatalogSortOption) => {
    onChangeFilters({ ...filters, sortBy });
    onTrackCatalogEvent('Ordenou lista', 'Catálogo', `Ordem: ${sortBy}`);
  };

  const handleChangePageSize = (pageSize: CatalogPageSize) => {
    onChangeFilters({ ...filters, pageSize });
  };

  // Filtros ligados, mostrados logo acima da lista (ex.: depois de "Ver todas as obras de X" na ficha).
  const activeChips: { key: FacetKey | 'query'; value: string }[] = [
    ...(filters.query.trim() ? [{ key: 'query' as const, value: filters.query.trim() }] : []),
    ...(['authors', 'areas', 'years', 'documentTypes', 'languages', 'units'] as FacetKey[]).flatMap((key) =>
      filters[key].map((value) => ({ key, value }))
    ),
  ];
  const handleRemoveChip = (chip: { key: FacetKey | 'query'; value: string }) => {
    if (chip.key === 'query') {
      onChangeFilters({ ...filters, query: '' });
      onTrackCatalogEvent('Tirou filtro', 'Catálogo', `busca: ${chip.value}`);
    } else {
      handleToggleFacet(chip.key, chip.value);
    }
  };

  const handleClearFilters = () => {
    onChangeFilters({
      ...filters,
      query: '',
      documentTypes: [],
      years: [],
      areas: [],
      authors: [],
      languages: [],
      units: [],
    });
    onTrackCatalogEvent('Limpou filtros', 'Catálogo', 'Filtros');
  };

  const statusText = !isTracking
    ? 'Pausado'
    : liveStatus === 'away'
      ? 'Fora da aba'
      : liveStatus === 'idle'
        ? 'Parado'
        : 'Ativo';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Day Switcher & Real-Time Activity Strip */}
      <section
        aria-label="Controle do dia monitorado e busca"
        className="space-y-3"
      >
        {!participantView && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Alternar dia de monitoramento"
              className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl sm:rounded-lg"
            >
              <button
                type="button"
                onClick={() => onChangeDay('day1')}
                className={`min-h-[38px] sm:min-h-0 px-3.5 py-1.5 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                className={`min-h-[38px] sm:min-h-0 px-3.5 py-1.5 text-xs font-semibold rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeDay === 'day2'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dia 2
              </button>
            </div>
            <span className="hidden sm:inline text-xs text-slate-500">
              Filtros compartilhados nos dois dias
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 min-h-[40px] sm:min-h-[34px] bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg text-xs">
              <span
                className={`font-medium ${
                  isTracking && liveStatus === 'active'
                    ? 'text-emerald-700'
                    : 'text-slate-600'
                }`}
              >
                {statusText}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatClock(liveElapsedSeconds)}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleTracking}
              aria-label={isTracking ? 'Pausar monitoramento' : 'Retomar monitoramento'}
              className={`min-h-[40px] sm:min-h-[34px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isTracking
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              {isTracking ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Iniciar</span>
                </>
              )}
            </button>
          </div>
        </div>
        )}

        {/* Search + Mobile Filter Funnel Trigger */}
        {!selectedBook && (
          // A busca fica no cabeçalho (App), como no BNWeb; aqui só o total e as ações.
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span
              data-testid="catalog-count"
              className="order-first sm:order-none flex-1 text-sm sm:text-base text-slate-900 tabular-nums sm:text-center"
            >
              {totalMatching.toLocaleString('pt-BR')} {totalMatching === 1 ? 'livro' : 'livros'}
            </span>

            <div className="flex flex-wrap items-center gap-2.5">
              {!participantView && (
              <>
              <button
                type="button"
                onClick={onOpenIsbnLookup}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookPlus className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Buscar ISBN</span>
              </button>

              <button
                type="button"
                onClick={onOpenBookImport}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Importar Planilha</span>
              </button>
              </>
              )}

              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(true)}
                aria-label="Abrir filtros"
                className="lg:hidden inline-flex items-center gap-2 px-4 min-h-[44px] text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Filter className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>
                  Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>
            </div>

            {activeChips.length > 0 && (
              <div className="w-full flex flex-wrap items-center gap-2" aria-label="Filtros ativos">
                {activeChips.map((chip) => (
                  <button
                    key={`${chip.key}:${chip.value}`}
                    type="button"
                    onClick={() => handleRemoveChip(chip)}
                    aria-label={`Tirar o filtro ${chip.value}`}
                    className="inline-flex items-center gap-1.5 max-w-full pl-3 pr-2 min-h-[36px] text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-full transition-colors cursor-pointer"
                  >
                    <span className="truncate">{chip.key === 'query' ? `“${chip.value}”` : chip.value}</span>
                    <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ))}
                {activeChips.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="px-2 min-h-[36px] text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                  >
                    Limpar tudo
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Content: Either Book Detail or Sidebar + Listing */}
      {selectedBook ? (
        <article
          data-testid="book-detail-view"
          className="flex flex-col gap-4 sm:block sm:space-y-4"
        >
          {/* Celular: o essencial no topo (capa, título, autor, edição e chamada); a ficha completa abre ao tocar. */}
          <div className="sm:hidden order-1 space-y-3" data-parte="Ficha técnica">
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-sm text-blue-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Voltar à lista</span>
            </button>
            <div className="flex items-start gap-3">
              <div className="shrink-0">
                <BookCover book={selectedBook} small />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-normal text-slate-900 leading-snug">{selectedBook.title}</h2>
                <p className="mt-1 text-sm text-slate-700">{bookAuthors(selectedBook).join(', ') || selectedBook.authors}</p>
                <p className="mt-0.5 text-sm text-slate-500">
                  {[selectedBook.publisher, selectedBook.year, selectedBook.physicalDesc].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-2 inline-block px-2 py-0.5 rounded-md bg-blue-50 text-xs font-medium text-blue-800 tabular-nums">
                  Chamada {selectedBook.classification}
                </p>
              </div>
            </div>
          </div>

          {/* Breadcrumb + Back */}
          <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={handleBackToList}
                className="hover:text-blue-700 underline-offset-2 hover:underline cursor-pointer"
              >
                Pesquisa
              </button>
              <span aria-hidden="true">/</span>
              <span className="text-slate-800 font-medium truncate">
                {selectedBook.title}
              </span>
            </div>

            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar à listagem</span>
            </button>
          </div>

          {/* Book Technical Sheet Card (NO etiquetas, NO Reservar) */}
          <div data-parte="Ficha técnica" className="order-3 sm:order-none">
            <button
              type="button"
              aria-expanded={isFichaOpen}
              onClick={() => {
                setIsFichaOpen((v) => !v);
                onTrackCatalogEvent(isFichaOpen ? 'Recolheu painel' : 'Abriu painel', selectedBook.title, 'Ficha técnica completa');
              }}
              className="sm:hidden w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 border border-slate-200 rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-slate-900">Ficha técnica completa</span>
              {isFichaOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
              )}
            </button>
            <div className={`${isFichaOpen ? 'flex mt-2' : 'hidden'} sm:flex flex-col sm:flex-row items-start gap-5 sm:gap-6`}>
              <div className="hidden sm:block space-y-2.5 shrink-0">
                <BookCover book={selectedBook} large />
                {!participantView && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingCover((prev) => !prev);
                    setCoverInput(selectedBook.coverUrl ?? '');
                    setCoverInputErr(null);
                  }}
                  className="w-full text-center text-xs font-semibold text-blue-700 hover:underline py-1 cursor-pointer"
                >
                  {isEditingCover ? 'Cancelar alteração de capa' : '✏️ Alterar capa (Corrigir Google Books)'}
                </button>
                )}

                {isEditingCover && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const valid = sanitizeExternalHttpUrl(coverInput);
                      if (!coverInput.trim()) {
                        onUpdateCover(selectedBook.id, undefined);
                        setIsEditingCover(false);
                        return;
                      }
                      if (!valid) {
                        setCoverInputErr('Informe uma URL de imagem válida (http:// ou https://).');
                        return;
                      }
                      setCoverInputErr(null);
                      onUpdateCover(selectedBook.id, valid);
                      setIsEditingCover(false);
                    }}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 w-full sm:w-40"
                  >
                    <label
                      htmlFor={`cover-edit-${selectedBook.id}`}
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Nova URL da capa
                    </label>
                    <input
                      id={`cover-edit-${selectedBook.id}`}
                      type="url"
                      value={coverInput}
                      onChange={(e) => {
                        setCoverInput(e.target.value);
                        if (coverInputErr) setCoverInputErr(null);
                      }}
                      placeholder="https://..."
                      className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                    />
                    {coverInputErr && (
                      <p role="alert" className="text-[10px] text-red-700">
                        {coverInputErr}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="submit"
                        className="flex-1 h-7 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateCover(selectedBook.id, undefined);
                          setIsEditingCover(false);
                        }}
                        className="px-2 h-7 text-[11px] text-slate-600 hover:text-red-700 bg-white border border-slate-200 rounded-md cursor-pointer"
                        title="Remover capa personalizada"
                      >
                        Remover
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="min-w-0 flex-1 w-full space-y-4 bg-white shadow-xs p-4 sm:p-5">
                <div>
                  <h2 className="text-2xl font-normal text-slate-800 text-balance">
                    {selectedBook.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-900 tabular-nums">
                    ({selectedBook.documentType} - {selectedBook.classification},{' '}
                    <span className="text-slate-400">Cód. {selectedBook.code}</span>)
                  </p>
                </div>

                {/* Ficha no estilo BNWeb: rótulo em negrito e valor recuado na linha de baixo */}
                <dl className="grid grid-cols-1 text-sm sm:text-base [&>dt]:font-bold [&>dt]:text-slate-800 [&>dd]:pl-6 sm:[&>dd]:pl-9 [&>dd]:text-[#464646] [&>dd]:mb-1">
                  <dt className="font-semibold text-slate-600">Código:</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{selectedBook.code}</dd>

                  <dt className="font-semibold text-slate-600">Tipo:</dt>
                  <dd className="text-slate-900">{selectedBook.documentType}</dd>

                  <dt className="font-semibold text-slate-600">Chamada:</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{selectedBook.classification}</dd>

                  <dt className="font-semibold text-slate-600">Unidade:</dt>
                  <dd className="text-slate-900">{selectedBook.unit}</dd>

                  {selectedBook.originalTitle && (
                    <>
                      <dt className="font-semibold text-slate-600">Título Original:</dt>
                      <dd className="text-slate-900">{selectedBook.originalTitle}</dd>
                    </>
                  )}
                  <dt className="font-semibold text-slate-600">Autor(es):</dt>
                  <dd className="text-slate-900 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{selectedBook.authors}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const firstAuthor = selectedBook.authors.split(';')[0]?.replace(/\([^)]*\)/g, '').trim() ?? selectedBook.authors;
                        onChangeFilters({ ...filters, query: firstAuthor });
                        onSelectBook(null);
                        onTrackCatalogEvent('Filtrou por autor', selectedBook.title, firstAuthor);
                      }}
                      className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      Filtrar este autor no catálogo
                    </button>
                  </dd>

                  {selectedBook.collaborators && (
                    <>
                      <dt className="font-semibold text-slate-600">Colaboradores:</dt>
                      <dd className="text-slate-900">{selectedBook.collaborators}</dd>
                    </>
                  )}

                  {selectedBook.edition && (
                    <>
                      <dt className="font-semibold text-slate-600">Edição:</dt>
                      <dd className="text-slate-900">{selectedBook.edition}</dd>
                    </>
                  )}

                  {selectedBook.publicationLocation && (
                    <>
                      <dt className="font-semibold text-slate-600">Local:</dt>
                      <dd className="text-slate-900">{selectedBook.publicationLocation}</dd>
                    </>
                  )}

                  {selectedBook.publisher && (
                    <>
                      <dt className="font-semibold text-slate-600">Editora:</dt>
                      <dd className="text-slate-900">{selectedBook.publisher}</dd>
                    </>
                  )}

                  <dt className="font-semibold text-slate-600">Ano:</dt>
                  <dd className="text-slate-900 tabular-nums">{selectedBook.year}</dd>

                  <dt className="font-semibold text-slate-600">Publicação:</dt>
                  <dd className="text-slate-900">
                    {selectedBook.publication}
                  </dd>

                  {activeDossier?.openLibraryDetails.firstPublishYear && (
                    <>
                      <dt className="font-semibold text-slate-600">1ª Edição Original:</dt>
                      <dd className="text-slate-900 tabular-nums">
                        {activeDossier.openLibraryDetails.firstPublishYear}
                      </dd>
                    </>
                  )}

                  <dt className="font-semibold text-slate-600">Páginas / Desc. Física:</dt>
                  <dd className="text-slate-900 tabular-nums">
                    {selectedBook.physicalDesc}
                    {!selectedBook.dimensions &&
                    activeDossier?.extraCatalogFields.dimensions
                      ? ` ; ${activeDossier.extraCatalogFields.dimensions}`
                      : ''}
                    {/* "eBook" vem do Google e confunde: o exemplar da biblioteca é impresso. */}
                    {(() => {
                      const fmt = selectedBook.format ?? activeDossier?.extraCatalogFields.format;
                      return fmt && !/ebook|digital/i.test(fmt) ? ` · ${fmt}` : '';
                    })()}
                  </dd>

                  {selectedBook.series && (
                    <>
                      <dt className="font-semibold text-slate-600">Série:</dt>
                      <dd className="text-slate-900">{selectedBook.series}</dd>
                    </>
                  )}

                  <dt className="font-semibold text-slate-600">ISBN:</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {selectedBook.isbn}
                    {(selectedBook.relatedIsbns ??
                      activeDossier?.extraCatalogFields.relatedIsbns) &&
                    (
                      selectedBook.relatedIsbns ??
                      activeDossier?.extraCatalogFields.relatedIsbns ??
                      []
                    ).length > 0 ? (
                      <span className="block text-xs text-slate-500 mt-0.5">
                        Outros ISBNs:{' '}
                        {(
                          selectedBook.relatedIsbns ??
                          activeDossier?.extraCatalogFields.relatedIsbns ??
                          []
                        ).join(', ')}
                      </span>
                    ) : null}
                  </dd>

                  <dt className="font-semibold text-slate-600">Idioma:</dt>
                  <dd className="text-slate-900">{selectedBook.language}</dd>

                  {selectedBook.fullReference && (
                    <>
                      <dt className="font-semibold text-slate-600">Referência Completa:</dt>
                      <dd className="text-slate-900 leading-relaxed">{selectedBook.fullReference}</dd>
                    </>
                  )}

                  {selectedBook.coverSource && (
                    <>
                      <dt className="font-semibold text-slate-600">Origem da Capa:</dt>
                      <dd className="text-slate-900">{selectedBook.coverSource}</dd>
                    </>
                  )}

                  {(() => {
                    if (activeDay === 'day2') return null;
                    // Sem links para fora do site: só o nome de onde os dados vieram.
                    const sources = [
                      (selectedBook.googleBooksUrl ?? activeDossier?.extraCatalogFields.googleBooksUrl ??
                        selectedBook.googlePreviewUrl ?? activeDossier?.extraCatalogFields.googlePreviewUrl) && 'Google Books',
                      (selectedBook.openLibraryUrl ?? activeDossier?.openLibraryDetails.openLibraryUrl) && 'Open Library',
                      activeDossier?.bookContext.wikiUrl && 'Wikipédia',
                    ].filter(Boolean);
                    if (sources.length === 0) return null;
                    return (
                      <>
                        <dt className="font-semibold text-slate-600">Fonte dos dados:</dt>
                        <dd className="text-slate-700">{sources.join(' · ')}</dd>
                      </>
                    );
                  })()}
                </dl>
              </div>
            </div>
          </div>

          {/* Collapsible Resumo Section (NO Exemplares) */}
          {/* Sem resumo de verdade, a seção some: "Resumo não disponível" no topo da ficha não ajuda ninguém. */}
          {bookSummary(selectedBook) && (
          <section data-parte="Resumo" className="order-2 sm:order-none bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
            <button
              type="button"
              aria-expanded={isDetailSummaryOpen}
              onClick={() => handleToggleDetailSummary(selectedBook)}
              className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-semibold text-slate-900">
                Resumo
              </span>
              {isDetailSummaryOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
              )}
            </button>

            {isDetailSummaryOpen && (
              <div className="p-5 sm:p-6 border-t border-slate-100 space-y-3 text-sm sm:text-[15px] leading-relaxed text-slate-700">
                <p>{bookSummary(selectedBook)}</p>
                {selectedBook.summarySource && (
                  <p className="text-xs text-slate-500">
                    Fonte: {selectedBook.summarySource}
                  </p>
                )}
              </div>
            )}
          </section>
          )}

          <div className="order-4 sm:order-none">
          <BookDossierPanels
            book={selectedBook}
            catalogBooks={books}
            dossier={activeDossier}
            isLoading={isLoadingDossier}
            activeDay={activeDay}
            onSelectBook={(bookId, from) => {
              const target = books.find((b) => b.id === bookId);
              if (target) handleOpenBook(target, from);
            }}
            onFilterByAuthor={(authorName) => {
              onChangeFilters({ ...filters, query: authorName });
              onSelectBook(null);
              // A ficha costuma estar rolada para baixo: volta ao topo, onde aparece o filtro ligado.
              window.scrollTo({ top: 0 });
              onTrackCatalogEvent('Filtrou por autor conectado', selectedBook.title, authorName);
            }}
            onTrackCatalogEvent={onTrackCatalogEvent}
            onSaveSamplePdf={participantView ? undefined : onSaveSamplePdf}
          />
          </div>
        </article>
      ) : (
        <div className="flex flex-col lg:flex-row items-start gap-6">
          <CatalogFilterPanel
            filters={filters}
            facets={facets}
            totalResults={totalMatching}
            isMobileOpen={isMobileFilterOpen}
            onCloseMobile={() => setIsMobileFilterOpen(false)}
            onChangeSort={handleChangeSort}
            onChangePageSize={handleChangePageSize}
            onToggleFacet={handleToggleFacet}
            onClearFilters={handleClearFilters}
          />

          <div className="flex-1 min-w-0 w-full space-y-0 sm:space-y-4">
            {/* Spreadsheet banner when imported spreadsheet books are loaded on Dia 1 or Dia 2 */}
            {!participantView && books.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                  <span>
                    {activeDay === 'day1' ? 'Dia 1' : 'Dia 2'} com{' '}
                    <strong className="text-slate-900">{books.length}</strong> livro(s)
                    {books.some((b) => !b.importedFromSpreadsheet) ? ' (inclui livros de exemplo)' : ' da planilha importada'}.
                  </span>
                  {onClearDayBooks && (
                    <button
                      type="button"
                      onClick={() => onClearDayBooks(activeDay)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Limpar livros do {activeDay === 'day1' ? 'Dia 1' : 'Dia 2'}
                      </span>
                    </button>
                  )}
                </div>
              )}


            {books.length === 0 && participantView ? (
              <div className="bg-white shadow-xs p-8 text-center text-sm text-slate-600">
                Nenhum livro disponível no momento.
              </div>
            ) : books.length === 0 ? (
              <div
                data-testid={`${activeDay}-empty-spreadsheet`}
                className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-8 text-center space-y-3"
              >
                <FileSpreadsheet
                  className="w-10 h-10 text-blue-700 mx-auto"
                  aria-hidden="true"
                />
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="text-sm sm:text-base font-semibold text-slate-900">
                    {activeDay === 'day1' ? 'Dia 1' : 'Dia 2'} exibe apenas os livros da planilha enviada
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    Importe sua planilha (.xlsx ou .csv) com as colunas Código, Autor_Ref, Titulo_Ref, Colaboradores, Edicao, Local, Editora, Ano, Paginas, Serie, ISBN, Referencia_Completa e Chamada para carregar os livros no Dia 1 e Dia 2, preencher dados faltantes e conectar os autores.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenBookImport}
                    className="inline-flex items-center gap-2 px-5 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                    <span>Importar Planilha ({activeDay === 'day1' ? 'Dia 1 e Dia 2' : 'Dia 2'})</span>
                  </button>

                  {activeDay === 'day1' && onRestoreDay1Seed && (
                    <button
                      type="button"
                      onClick={onRestoreDay1Seed}
                      className="inline-flex items-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                    >
                      <span>Restaurar livros de exemplo</span>
                    </button>
                  )}
                </div>
              </div>
            ) : visibleBooks.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-8 text-center">
                <BookOpen
                  className="w-8 h-8 text-slate-300 mx-auto mb-2"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-slate-800">
                  Nenhum livro encontrado com os filtros selecionados
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Ajuste os termos da busca ou limpe as opções do painel de filtros.
                </p>
                <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
                  {filters.query.trim() && (
                    <button
                      type="button"
                      onClick={() => setSuggest({ title: filters.query.trim(), from: 'pesquisa sem resultado' })}
                      className="px-4 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-blue-700 bg-white border border-blue-700 hover:bg-blue-50 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                    >
                      Indicar este livro para a biblioteca
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="px-4 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                  >
                    Limpar filtros
                  </button>
                </div>
              </div>
            ) : (
              visibleBooks.map((book) => {
                const isExpanded = Boolean(expandedSummaries[book.id]);
                const summaryText = bookSummary(book);
                const { preview, truncated } = truncateSummary(summaryText, 150);
                const bookConnections = findConnectedCatalogBooks(book, books);
                const totalConnected =
                  bookConnections.sameAuthorBooks.length +
                  bookConnections.sharedCollaboratorBooks.length;

                return (
                  <article
                    key={book.id}
                    data-testid={`book-card-${book.id}`}
                    data-livro-na-lista={book.id}
                    data-titulo={book.title}
                    className="sm:flex items-start gap-4 sm:gap-6"
                  >
                    {/* Celular: cartão compacto (3 a 4 livros por tela); o cartão inteiro abre o livro. */}
                    <button
                      type="button"
                      onClick={() => handleOpenBook(book)}
                      className="sm:hidden w-full flex items-start gap-3 py-3 border-b border-slate-200 text-left cursor-pointer"
                    >
                      <BookCover book={book} small />
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-medium text-slate-900 leading-snug">{book.title}</span>
                        <span className="block mt-0.5 text-sm text-slate-600">
                          {bookAuthors(book).join(', ') || book.authors}
                          {isDay1List && ` · ${book.year}`}
                        </span>
                        {/* Dia 1 (alta densidade): editora, área e 3 linhas de resumo. Dia 2: só título e autor. */}
                        {isDay1List && (
                          <span className="block mt-0.5 text-xs text-slate-500">
                            {[listPublisher(book), bookArea(book)].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {isDay1List && summaryText && (
                          <span className="mt-1 text-sm text-[#464646] leading-snug line-clamp-3">
                            {summaryText}
                          </span>
                        )}
                      </span>
                    </button>

                    <div className="hidden sm:block">
                      <BookCover book={book} />
                    </div>

                    {/* Cartão no estilo BNWeb: sombra leve, rótulos em negrito e valor recuado na linha de baixo */}
                    <div className="hidden sm:block min-w-0 flex-1 bg-white shadow-xs p-4 space-y-2">
                      <div>
                        <h3 className="text-lg sm:text-xl font-normal text-slate-800 leading-snug">
                          <button
                            type="button"
                            onClick={() => handleOpenBook(book)}
                            className="text-left hover:text-blue-700 transition-colors cursor-pointer"
                          >
                            {book.title}
                          </button>
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-900 tabular-nums">
                          ({book.documentType} - {book.classification},{' '}
                          <span className="text-slate-400">Cód. {book.code}</span>)
                        </p>
                      </div>

                      <dl className="text-sm">
                        <dt className="font-bold text-slate-800">Autor(es):</dt>
                        <dd className="pl-6 sm:pl-9 text-[#464646]">{bookAuthors(book).join('; ') || book.authors}</dd>

                        {book.collaborators && (
                          <>
                            <dt className="font-bold text-slate-800">Colaboradores:</dt>
                            <dd className="pl-6 sm:pl-9 text-[#464646]">{book.collaborators}</dd>
                          </>
                        )}

                        {isDay1List && (
                          <>
                            <dt className="font-bold text-slate-800">Publicação:</dt>
                            <dd className="pl-6 sm:pl-9 text-[#464646]">
                              {book.publication}
                              {book.edition ? ` · ${book.edition}` : ''}
                              {book.series ? ` · Série: ${book.series}` : ''}
                            </dd>
                            <dt className="font-bold text-slate-800">Área:</dt>
                            <dd className="pl-6 sm:pl-9 text-[#464646]">{bookArea(book)}</dd>
                          </>
                        )}

                        {isDay1List && summaryText && (
                        <div>
                          <dt className="font-bold text-slate-800">Resumo:</dt>
                          <dd className="pl-6 sm:pl-9 text-[#464646] leading-relaxed">
                            {isExpanded ? summaryText : preview}{' '}
                            {truncated && (
                              <button
                                type="button"
                                onClick={() => handleToggleInlineSummary(book)}
                                className="text-sm text-blue-700 hover:underline cursor-pointer"
                              >
                                {isExpanded ? '[ocultar]' : '[leia mais »]'}
                              </button>
                            )}
                          </dd>
                        </div>
                        )}
                      </dl>

                      <div className="pt-1 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenBook(book)}
                          className="inline-flex items-center justify-center px-8 min-h-[44px] sm:min-h-10 text-base uppercase text-white bg-blue-700 hover:bg-blue-600 transition-colors cursor-pointer"
                        >
                          Detalhes
                        </button>

                        {totalConnected > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenBook(book)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Conexão de autor: +{totalConnected}{' '}
                              {totalConnected === 1 ? 'livro relacionado' : 'livros relacionados'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
            {/* Sem isto, quem não abre os filtros só vê os 12 primeiros livros. */}
            {visibleBooks.length > 0 && totalMatching > visibleBooks.length && (
              <button
                type="button"
                onClick={() => {
                  const next = ([24, 48] as CatalogPageSize[]).find((n) => n >= totalMatching) ?? 48;
                  handleChangePageSize(next);
                  onTrackCatalogEvent('Mostrou mais livros', 'Catálogo', `${visibleBooks.length} → ${Math.min(next, totalMatching)} de ${totalMatching}`);
                }}
                className="w-full mt-4 min-h-[48px] inline-flex items-center justify-center px-6 text-base uppercase text-blue-700 bg-white border border-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
              >
                Mostrar mais livros ({totalMatching - visibleBooks.length})
              </button>
            )}
            {books.length > 0 && (
              <p className="mt-6 mb-2 text-center text-sm text-slate-600">
                Não achou o que procurava?{' '}
                <button
                  type="button"
                  onClick={() => setSuggest({ title: '', from: 'link fixo' })}
                  className="font-semibold text-blue-700 underline underline-offset-2 cursor-pointer"
                >
                  Indique um livro
                </button>
              </p>
            )}
            {books.length > 0 && (
              <p className="mb-4 text-center text-[11px] leading-snug text-slate-400">
                Capas e resumos: Google Books, Amazon, Open Library e BrasilAPI, apenas para identificar os livros.
                Direitos das respectivas editoras.
              </p>
            )}
            {suggest && (
              <SuggestBookModal
                initialTitle={suggest.title}
                onClose={() => setSuggest(null)}
                onSubmit={(title, author) =>
                  onTrackCatalogEvent('Indicou livro', 'Catálogo', `${title}${author ? ` — ${author}` : ''} (${suggest.from})`)
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
