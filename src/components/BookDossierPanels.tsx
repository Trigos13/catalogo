import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Users,
} from 'lucide-react';
import type { BookItem } from '../data/books';
import type { DayId } from '../types/monitoring';
import { findConnectedCatalogBooks, formatPersonDisplay } from '../utils/authorConnections';
import { bookArea } from '../utils/catalog';
import {
  type BookDossierCarouselItem,
  type BookDossierData,
} from '../utils/dossierParser';

interface BookDossierPanelsProps {
  book: BookItem;
  catalogBooks?: BookItem[];
  dossier: BookDossierData | null;
  isLoading: boolean;
  activeDay?: DayId;
  onSelectBook?: (bookId: string, from?: string) => void;
  onFilterByAuthor?: (authorName: string) => void;
  onTrackCatalogEvent: (action: string, page: string, section: string) => void;
  onSaveSamplePdf?: (bookId: string, pdfUrl: string | undefined) => void;
}

const MiniBookCard: React.FC<{ item: BookDossierCarouselItem; onClick?: () => void }> = ({
  item,
  onClick,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const inner = (
    <div className="w-28 shrink-0 snap-start space-y-1.5 group">
      <div className="relative w-28 aspect-[2/3] rounded-lg overflow-hidden bg-slate-800 text-white border border-slate-200 flex flex-col justify-end p-2">
        {item.coverUrl && !imgFailed ? (
          <img
            src={item.coverUrl}
            alt={`Capa de ${item.title}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <span className="text-[11px] font-display font-semibold leading-tight">
            {item.title}
          </span>
        )}
      </div>
      <p className="text-xs font-medium text-slate-900 leading-snug line-clamp-2">
        {item.title}
      </p>
      {(item.year || item.authors) && (
        <p className="text-[11px] text-slate-500 truncate">
          {[item.authors ? formatPersonDisplay(item.authors.split(';')[0]) : '', item.year].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  );

  return onClick ? (
    <button type="button" onClick={onClick} className="text-left shrink-0 snap-start cursor-pointer">
      {inner}
    </button>
  ) : (
    inner
  );
};

// Editora do livro: o campo próprio ou, sem ele, o trecho "Local: Editora, ano" da publicação.
function publisherOf(b: BookItem): string {
  const raw = b.publisher || (b.publication.split(':')[1] ?? '').split(',')[0];
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(editora|ed\.|ltda|s\.?a\.?)\b/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const firstAuthorKey = (b: BookItem) => formatPersonDisplay(b.authors.split(';')[0] ?? '').toLowerCase();

// Com capa primeiro, depois os mais novos.
const byCoverThenNewest = (a: BookItem, b: BookItem) =>
  Number(!a.coverUrl) - Number(!b.coverUrl) || (Number(b.year) || 0) - (Number(a.year) || 0);

// Seções do Dia 1 feitas só com o próprio acervo: existem para todo livro, sem depender de sites de fora.
const CatalogShelfSection: React.FC<{
  parte: string;
  title: string;
  hint?: string;
  books: BookItem[];
  isOpen: boolean;
  onToggle: () => void;
  from: string;
  onSelectBook?: (bookId: string, from?: string) => void;
}> = ({ parte, title, hint, books, isOpen, onToggle, from, onSelectBook }) => (
  <section data-parte={parte} className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={onToggle}
      className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
    >
      <span className="text-sm sm:text-base font-semibold text-slate-900">{title}</span>
      {isOpen ? (
        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      )}
    </button>
    {isOpen && (
      <div className="p-5 sm:p-6 border-t border-slate-100 space-y-3 text-sm text-slate-700">
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
        <div className="flex gap-3 overflow-x-auto pb-2 snap-x" tabIndex={0} aria-label={title}>
          {books.map((related) => (
            <MiniBookCard
              key={related.id}
              item={{
                title: related.title,
                authors: related.authors,
                year: related.year ? String(related.year) : undefined,
                coverUrl: related.coverUrl,
              }}
              onClick={() => {
                onSelectBook?.(related.id, from);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
            />
          ))}
        </div>
      </div>
    )}
  </section>
);

export const BookDossierPanels: React.FC<BookDossierPanelsProps> = ({
  book,
  catalogBooks = [],
  dossier,
  isLoading,
  activeDay,
  onSelectBook,
  onFilterByAuthor,
  onTrackCatalogEvent,
}) => {
  // No celular as seções começam fechadas (abrem ao tocar); no computador, abertas.
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>(() => {
    const open = !window.matchMedia('(max-width: 639px)').matches;
    return {
      sample: open, author: open, story: open, context: open, genre: open,
      publisher: open, sameYear: open, similarAuthors: open,
    };
  });
  const togglePanel = (key: string, label: string) => {
    const next = !openPanels[key];
    setOpenPanels((prev) => ({ ...prev, [key]: next }));
    onTrackCatalogEvent(next ? 'Abriu painel' : 'Recolheu painel', book.title, label);
  };

  const connections = useMemo(
    () => findConnectedCatalogBooks(book, catalogBooks),
    [book, catalogBooks]
  );

  const hasLocalConnections = Boolean(
    connections.sameAuthorBooks.length > 0 ||
      connections.sharedCollaboratorBooks.length > 0 ||
      connections.sameSeriesBooks.length > 0
  );

  const primaryAuthorDisplay =
    connections.authors[0]?.displayName ?? book.authors.split(';')[0] ?? book.authors;

  const isDay2 = activeDay === 'day2';
  const authorProfile = dossier?.authorProfile ?? {
    name: primaryAuthorDisplay,
    otherBooks: [],
  };
  const bookContext = dossier?.bookContext ?? {};
  const openLibraryDetails = dossier?.openLibraryDetails ?? {
    characters: [],
    places: [],
    timePeriods: [],
    themes: [],
  };
  const genreInfo = dossier?.genreInfo ?? {
    name: bookArea(book),
    relatedBooks: [],
  };
  const sampleReading = dossier?.sampleReading;

  const hasAuthorPanel = Boolean(
    hasLocalConnections ||
      authorProfile.bio
  );
  const hasStoryPanel = !isDay2 && Boolean(
    dossier &&
      (openLibraryDetails.firstSentence ||
        openLibraryDetails.characters.length > 0 ||
        openLibraryDetails.places.length > 0 ||
        openLibraryDetails.timePeriods.length > 0 ||
        openLibraryDetails.themes.length > 0 ||
        bookContext.plotText ||
        bookContext.charactersText)
  );
  const hasContextPanel = !isDay2 && Boolean(
    dossier &&
      (bookContext.wikiSummary || bookContext.themesText || bookContext.receptionText)
  );
  // Só livros do próprio acervo, nunca de sites de fora.
  const relatedCatalogBooks = catalogBooks
    .filter((b) => b.id !== book.id && bookArea(b) === bookArea(book))
    .sort(byCoverThenNewest)
    .slice(0, 9);

  // Prateleiras do Dia 1 (alta densidade), montadas com o próprio acervo.
  const shelves = useMemo(() => {
    if (isDay2) return { samePublisher: [], sameYear: [], similarAuthors: [] };
    const others = catalogBooks.filter((b) => b.id !== book.id);
    const pub = publisherOf(book);
    const samePublisher = pub
      ? others.filter((b) => publisherOf(b) === pub).sort(byCoverThenNewest).slice(0, 9)
      : [];
    const year = Number(book.year);
    const sameYear = Number.isFinite(year)
      ? others.filter((b) => Number(b.year) === year).sort(byCoverThenNewest).slice(0, 9)
      : [];
    // Outros autores da mesma área e da mesma época (5 anos para cada lado): um livro de cada.
    const me = firstAuthorKey(book);
    const seen = new Set<string>([me]);
    const similarAuthors = others
      .filter(
        (b) =>
          bookArea(b) === bookArea(book) &&
          Number.isFinite(year) &&
          Math.abs((Number(b.year) || 0) - year) <= 5
      )
      .sort(byCoverThenNewest)
      .filter((b) => {
        const k = firstAuthorKey(b);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 9);
    return { samePublisher, sameYear, similarAuthors };
  }, [book, catalogBooks, isDay2]);
  const publisherName = book.publisher || (book.publication.split(':')[1] ?? '').split(',')[0].trim();
  const hasGenrePanel = !isDay2 && Boolean(
    (dossier && genreInfo.description) || relatedCatalogBooks.length > 0
  );

  return (
    <div className="space-y-4">
      {isLoading && !dossier && (
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl px-5 py-4 flex items-center gap-2.5 text-xs text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" aria-hidden="true" />
          <span>
            Consultando informações complementares do autor e do livro...
          </span>
        </div>
      )}

      {/* 0. Trecho de leitura: o texto fica no site, só com o nome da fonte (sem links externos) */}
      {!isDay2 && sampleReading?.chapterExcerpt && (
        <section data-parte="Amostra de leitura"
          data-testid="sample-reading-panel"
          className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={openPanels.sample}
            onClick={() => togglePanel('sample', 'Amostra e capítulos iniciais')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Amostra de leitura
            </span>
            {openPanels.sample ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.sample && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-2 text-sm text-slate-700">
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                {sampleReading.chapterExcerpt.heading}
              </h3>
              <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                {sampleReading.chapterExcerpt.text}
              </p>
              <p className="text-xs text-slate-500">Fonte: {sampleReading.chapterExcerpt.source}</p>
            </div>
          )}
        </section>
      )}

      {/* 1. Sobre o autor + Conexão entre autores + Outros livros */}
      {hasAuthorPanel && (
        <section data-parte="Sobre o autor"
          data-testid="author-connections-panel"
          className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={openPanels.author}
            onClick={() => togglePanel('author', 'Painel do autor')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Sobre o autor e conexões: {authorProfile.name}
            </span>
            {openPanels.author ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.author && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-5">
              {/* Local catalog author & collaborator connections */}
              {hasLocalConnections && (
                <div className="space-y-3 bg-slate-50/80 border border-slate-200/80 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                        Conexão entre autores e colaboradores no acervo
                      </h3>
                    </div>
                    {onFilterByAuthor && primaryAuthorDisplay && (
                      <button
                        type="button"
                        onClick={() => onFilterByAuthor(primaryAuthorDisplay)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Ver todas as obras de {primaryAuthorDisplay}
                      </button>
                    )}
                  </div>

                  {connections.sameAuthorBooks.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-600">
                        Outros livros do mesmo autor neste catálogo ({connections.sameAuthorBooks.length}):
                      </p>
                      <div
                        className="flex gap-3 overflow-x-auto pb-2 snap-x"
                        tabIndex={0}
                        aria-label={`Carrossel de outros livros de ${primaryAuthorDisplay}`}
                      >
                        {connections.sameAuthorBooks.map(({ book: related }) => (
                          <MiniBookCard
                            key={related.id}
                            item={{
                              title: related.title,
                              authors: related.authors,
                              year: related.year ? String(related.year) : undefined,
                              coverUrl: related.coverUrl,
                            }}
                            onClick={() => {
                              onSelectBook?.(related.id, 'mesmo autor');
                              window.scrollTo({ top: 0, behavior: 'auto' });
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {connections.sharedCollaboratorBooks.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-medium text-slate-600">
                        Livros conectados pelo mesmo tradutor / colaborador ({connections.sharedCollaboratorBooks.length}):
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {connections.sharedCollaboratorBooks.map(
                          ({ book: related, sharedNames }) => (
                            <button
                              key={related.id}
                              type="button"
                              onClick={() => {
                                onSelectBook?.(related.id, 'mesmo colaborador');
                                window.scrollTo({ top: 0, behavior: 'auto' });
                              }}
                              className="text-left p-3 bg-white border border-slate-200 hover:border-blue-700 rounded-xl transition-colors flex items-start gap-3 cursor-pointer"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                  {related.title}
                                </p>
                                <p className="text-[11px] text-slate-600 truncate">
                                  Colaborador em comum: {sharedNames.join(', ')}
                                </p>
                                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                  Cód. {related.code} · {formatPersonDisplay(related.authors.split(';')[0])}
                                </p>
                              </div>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {connections.sameSeriesBooks.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-xs font-medium text-slate-600">
                        Mesma série ({book.series}):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {connections.sameSeriesBooks.map((related) => (
                          <button
                            key={related.id}
                            type="button"
                            onClick={() => {
                              onSelectBook?.(related.id, 'mesma série');
                              window.scrollTo({ top: 0, behavior: 'auto' });
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:border-blue-700 rounded-lg cursor-pointer"
                          >
                            {related.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {authorProfile.bio && (
                <div className="flex flex-col sm:flex-row items-start gap-4">
                  {authorProfile.photoUrl && (
                    <img
                      src={authorProfile.photoUrl}
                      alt={`Foto de ${authorProfile.name}`}
                      referrerPolicy="no-referrer"
                      className="w-20 h-24 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-2 text-sm leading-relaxed text-slate-700">
                    {authorProfile.description && (
                      <p className="text-xs font-medium text-slate-500">
                        {authorProfile.description}
                      </p>
                    )}
                    <p className="whitespace-pre-line">{authorProfile.bio.replace(/([a-zà-ú)])\.([A-ZÀ-Ú])/g, '$1. $2')}</p>
                    {(authorProfile.wikiUrl || authorProfile.bioSource) && (
                      <p className="text-xs text-slate-500">Fonte: {authorProfile.bioSource ?? 'Wikipédia'}</p>
                    )}
                  </div>
                </div>
              )}

            </div>
          )}
        </section>
      )}

      {/* 2. Enredo, Personagens e Ambientação */}
      {hasStoryPanel && (
        <section data-parte="Enredo e personagens" className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
          <button
            type="button"
            aria-expanded={openPanels.story}
            onClick={() => togglePanel('story', 'Enredo e personagens')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Enredo, personagens e ambientação
            </span>
            {openPanels.story ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.story && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-4 text-sm text-slate-700 leading-relaxed">
              {(openLibraryDetails.firstSentence ||
                openLibraryDetails.characters.length > 0 ||
                openLibraryDetails.places.length > 0 ||
                openLibraryDetails.timePeriods.length > 0 ||
                openLibraryDetails.themes.length > 0) && (
                <dl className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-y-2.5 gap-x-4 text-xs sm:text-sm">
                  {openLibraryDetails.firstSentence && (
                    <>
                      <dt className="font-semibold text-slate-600">Primeira frase:</dt>
                      <dd className="italic text-slate-800">
                        “{openLibraryDetails.firstSentence}”
                      </dd>
                    </>
                  )}
                  {openLibraryDetails.characters.length > 0 && (
                    <>
                      <dt className="font-semibold text-slate-600">Personagens:</dt>
                      <dd className="text-slate-800">
                        {openLibraryDetails.characters.join(', ')}
                      </dd>
                    </>
                  )}
                  {openLibraryDetails.places.length > 0 && (
                    <>
                      <dt className="font-semibold text-slate-600">Lugares:</dt>
                      <dd className="text-slate-800">
                        {openLibraryDetails.places.join(', ')}
                      </dd>
                    </>
                  )}
                  {openLibraryDetails.timePeriods.length > 0 && (
                    <>
                      <dt className="font-semibold text-slate-600">Época:</dt>
                      <dd className="text-slate-800">
                        {openLibraryDetails.timePeriods.join(', ')}
                      </dd>
                    </>
                  )}
                  {openLibraryDetails.themes.length > 0 && (
                    <>
                      <dt className="font-semibold text-slate-600">Temas indexados:</dt>
                      <dd className="text-slate-700">
                        {openLibraryDetails.themes.join(', ')}
                      </dd>
                    </>
                  )}
                </dl>
              )}

              {bookContext.plotText && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Enredo detalhado
                  </h3>
                  <p className="whitespace-pre-line">{bookContext.plotText}</p>
                </div>
              )}

              {bookContext.charactersText && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Personagens na obra
                  </h3>
                  <p className="whitespace-pre-line">{bookContext.charactersText}</p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. Contexto, Análise e Curiosidades */}
      {hasContextPanel && (
        <section data-parte="Sobre a obra" className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
          <button
            type="button"
            aria-expanded={openPanels.context}
            onClick={() => togglePanel('context', 'Curiosidades e contexto')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Contexto histórico, análise e curiosidades
            </span>
            {openPanels.context ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.context && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-4 text-sm text-slate-700 leading-relaxed">
              {bookContext.wikiSummary && (
                <p className="whitespace-pre-line">{bookContext.wikiSummary}</p>
              )}
              {bookContext.themesText && (
                <p className="whitespace-pre-line pt-2 border-t border-slate-100">
                  {bookContext.themesText}
                </p>
              )}
              {bookContext.receptionText && (
                <p className="whitespace-pre-line pt-2 border-t border-slate-100">
                  {bookContext.receptionText}
                </p>
              )}
              {bookContext.wikiUrl && <p className="text-xs text-slate-500">Fonte: Wikipédia</p>}
            </div>
          )}
        </section>
      )}

      {/* 4. Sobre o gênero e livros relacionados */}
      {hasGenrePanel && (
        <section data-parte="Sobre o gênero" className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
          <button
            type="button"
            aria-expanded={openPanels.genre}
            onClick={() => togglePanel('genre', 'Painel do gênero')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Sobre o gênero: {bookArea(book)}
            </span>
            {openPanels.genre ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.genre && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-5 text-sm text-slate-700 leading-relaxed">
              {genreInfo.description && (
                <div className="space-y-2">
                  <p>{genreInfo.description}</p>
                  {genreInfo.wikiUrl && <p className="text-xs text-slate-500">Fonte: Wikipédia</p>}
                </div>
              )}

              {relatedCatalogBooks.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Do mesmo gênero neste acervo
                  </h3>
                  <div
                    className="flex gap-3 overflow-x-auto pb-2 snap-x"
                    tabIndex={0}
                    aria-label="Carrossel de livros relacionados"
                  >
                    {relatedCatalogBooks.map((related) => (
                      <MiniBookCard
                        key={related.id}
                        item={{
                          title: related.title,
                          authors: related.authors,
                          year: related.year ? String(related.year) : undefined,
                          coverUrl: related.coverUrl,
                        }}
                        onClick={() => {
                          onSelectBook?.(related.id, 'mesmo gênero');
                          window.scrollTo({ top: 0, behavior: 'auto' });
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {shelves.similarAuthors.length > 0 && (
        <CatalogShelfSection
          parte="Autores parecidos"
          title="Outros autores que você pode gostar"
          hint={`Da mesma área (${bookArea(book)}) e da mesma época.`}
          books={shelves.similarAuthors}
          isOpen={Boolean(openPanels.similarAuthors)}
          onToggle={() => togglePanel('similarAuthors', 'Autores parecidos')}
          from="autores parecidos"
          onSelectBook={onSelectBook}
        />
      )}

      {shelves.samePublisher.length > 0 && (
        <CatalogShelfSection
          parte="Da mesma editora"
          title={`Da mesma editora${publisherName ? `: ${publisherName}` : ''}`}
          books={shelves.samePublisher}
          isOpen={Boolean(openPanels.publisher)}
          onToggle={() => togglePanel('publisher', 'Da mesma editora')}
          from="mesma editora"
          onSelectBook={onSelectBook}
        />
      )}

      {shelves.sameYear.length > 0 && (
        <CatalogShelfSection
          parte="Do mesmo ano"
          title={`Publicados em ${book.year}`}
          books={shelves.sameYear}
          isOpen={Boolean(openPanels.sameYear)}
          onToggle={() => togglePanel('sameYear', 'Publicados no mesmo ano')}
          from="mesmo ano"
          onSelectBook={onSelectBook}
        />
      )}
    </div>
  );
};
