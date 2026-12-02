import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenText,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  Trash2,
  Users,
} from 'lucide-react';
import type { BookItem } from '../data/books';
import type { DayId } from '../types/monitoring';
import { findConnectedCatalogBooks } from '../utils/authorConnections';
import {
  sanitizeExternalHttpUrl,
  type BookDossierCarouselItem,
  type BookDossierData,
} from '../utils/dossierParser';

interface BookDossierPanelsProps {
  book: BookItem;
  catalogBooks?: BookItem[];
  dossier: BookDossierData | null;
  isLoading: boolean;
  activeDay?: DayId;
  onSelectBook?: (bookId: string) => void;
  onFilterByAuthor?: (authorName: string) => void;
  onTrackCatalogEvent: (action: string, page: string, section: string) => void;
  onSaveSamplePdf?: (bookId: string, pdfUrl: string | undefined) => void;
}

const MiniBookCard: React.FC<{ item: BookDossierCarouselItem }> = ({ item }) => {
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
      <p className="text-xs font-medium text-slate-900 leading-snug line-clamp-2 group-hover:text-blue-700">
        {item.title}
      </p>
      {(item.year || item.authors) && (
        <p className="text-[11px] text-slate-500 truncate">
          {[item.authors?.split(';')[0], item.year].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  );

  if (item.infoUrl) {
    return (
      <a
        href={item.infoUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="block shrink-0 snap-start"
      >
        {inner}
      </a>
    );
  }

  return inner;
};

export const BookDossierPanels: React.FC<BookDossierPanelsProps> = ({
  book,
  catalogBooks = [],
  dossier,
  isLoading,
  activeDay,
  onSelectBook,
  onFilterByAuthor,
  onTrackCatalogEvent,
  onSaveSamplePdf,
}) => {
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({
    sample: true,
    author: true,
    story: true,
    context: true,
    genre: true,
  });
  const [isEmbedOpen, setIsEmbedOpen] = useState(false);
  const [pdfInput, setPdfInput] = useState(book.samplePdfUrl ?? '');
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setIsEmbedOpen(false);
    setPdfInput(book.samplePdfUrl ?? '');
    setPdfError(null);
  }, [book.id, book.samplePdfUrl]);

  const togglePanel = (key: string, label: string) => {
    const next = !openPanels[key];
    setOpenPanels((prev) => ({ ...prev, [key]: next }));
    onTrackCatalogEvent(next ? 'Abriu painel' : 'Recolheu painel', book.title, label);
  };

  const handleToggleEmbedReader = () => {
    const next = !isEmbedOpen;
    setIsEmbedOpen(next);
    onTrackCatalogEvent(
      next ? 'Abriu leitor de prévia' : 'Fechou leitor de prévia',
      book.title,
      'Primeiros capítulos'
    );
  };

  const handleSubmitCustomPdf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSamplePdf) return;
    const valid = sanitizeExternalHttpUrl(pdfInput);
    if (!valid) {
      setPdfError('Informe uma URL válida iniciando com http:// ou https://.');
      return;
    }
    setPdfError(null);
    onSaveSamplePdf(book.id, valid);
    onTrackCatalogEvent('Anexou PDF de amostra', book.title, 'Introdução em PDF');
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
    name: book.area,
    relatedBooks: [],
  };
  const sourcesChecked = dossier?.sourcesChecked ?? [];
  const sampleReading = dossier?.sampleReading;

  const allPdfLinks = [
    ...(book.samplePdfUrl
      ? [
          {
            label: 'Abrir PDF de introdução anexado (Editora / Site)',
            url: book.samplePdfUrl,
            source: 'Link salvo no catálogo',
            kind: 'publisher_pdf' as const,
          },
        ]
      : []),
    ...(sampleReading?.pdfLinks ?? []),
  ];

  const hasAuthorPanel = Boolean(
    hasLocalConnections ||
      authorProfile.bio ||
      authorProfile.otherBooks.length > 0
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
  const hasGenrePanel = !isDay2 && Boolean(
    dossier && (genreInfo.description || genreInfo.relatedBooks.length > 0)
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

      {!isDay2 && sourcesChecked.length > 0 && (
        <p className="text-xs text-slate-500 px-1">
          Fontes consultadas para este livro: {sourcesChecked.join(' · ')}
        </p>
      )}

      {/* 0. Amostra de leitura e primeiros capítulos (PDF / Prévia) */}
      {!isDay2 && sampleReading && (
        <section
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
              Amostra de leitura e introdução (PDF e prévia)
            </span>
            {openPanels.sample ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
          </button>

          {openPanels.sample && (
            <div className="p-5 sm:p-6 border-t border-slate-100 space-y-4 text-sm text-slate-700">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {sampleReading.availabilityNote}
              </p>

              {/* Verified PDFs + Saved Publisher PDF */}
              {allPdfLinks.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Arquivos PDF disponíveis
                  </h3>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
                    {allPdfLinks.map((pdf) => (
                      <a
                        key={`${pdf.source}-${pdf.url}`}
                        href={pdf.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          onTrackCatalogEvent('Abriu PDF', book.title, pdf.source)
                        }
                        className="inline-flex items-center justify-between sm:justify-start gap-2.5 px-4 min-h-[44px] text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-xl sm:rounded-lg transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{pdf.label}</span>
                        </span>
                        <span className="text-[11px] font-normal text-slate-300 shrink-0">
                          {[pdf.source, pdf.sizeLabel].filter(Boolean).join(' · ')}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Google Books interactive preview (Embed & External) */}
              {sampleReading.googlePreview && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {sampleReading.googlePreview.embedUrl && (
                      <button
                        type="button"
                        onClick={handleToggleEmbedReader}
                        className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                      >
                        <BookOpenText className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {isEmbedOpen
                            ? 'Fechar leitor de prévia'
                            : 'Ler primeiros capítulos aqui (Google Books)'}
                        </span>
                      </button>
                    )}

                    <a
                      href={sampleReading.googlePreview.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        onTrackCatalogEvent(
                          'Abriu prévia externa',
                          book.title,
                          'Google Books'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl sm:rounded-lg transition-colors"
                    >
                      <span>Abrir prévia no Google Books</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>

                    {sampleReading.openLibraryReadUrl && (
                      <a
                        href={sampleReading.openLibraryReadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] sm:min-h-[40px] text-xs font-medium text-blue-700 hover:underline"
                      >
                        <span>Ver acervo digital</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  {isEmbedOpen && sampleReading.googlePreview.embedUrl && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                      <iframe
                        title={`Prévia de leitura de ${book.title} no Google Books`}
                        src={sampleReading.googlePreview.embedUrl}
                        className="w-full h-[460px] sm:h-[560px] border-0 bg-white"
                        loading="lazy"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Wikisource Chapter I text excerpt when available */}
              {sampleReading.chapterExcerpt && (
                <div className="space-y-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                      {sampleReading.chapterExcerpt.heading}
                    </h3>
                    {sampleReading.chapterExcerpt.sourceUrl && (
                      <a
                        href={sampleReading.chapterExcerpt.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        <span>Continuar lendo na {sampleReading.chapterExcerpt.source}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                    {sampleReading.chapterExcerpt.text}
                  </p>
                </div>
              )}

              {/* Optional custom publisher chapter PDF link */}
              {onSaveSamplePdf && (
                <form
                  onSubmit={handleSubmitCustomPdf}
                  className="pt-3 border-t border-slate-100 space-y-2"
                >
                  <label
                    htmlFor={`sample-pdf-${book.id}`}
                    className="block text-xs font-medium text-slate-700"
                  >
                    Anexar PDF de introdução da editora ou site (opcional)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id={`sample-pdf-${book.id}`}
                      type="url"
                      value={pdfInput}
                      onChange={(e) => {
                        setPdfInput(e.target.value);
                        if (pdfError) setPdfError(null);
                      }}
                      placeholder="https://site-da-editora.../primeiros-capitulos.pdf"
                      className="flex-1 h-11 sm:h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-700"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-4 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Salvar PDF
                      </button>
                      {book.samplePdfUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setPdfInput('');
                            setPdfError(null);
                            onSaveSamplePdf(book.id, undefined);
                          }}
                          aria-label="Remover PDF anexado"
                          className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 border border-slate-200 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  {pdfError && (
                    <p role="alert" className="text-xs text-red-700">
                      {pdfError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </section>
      )}

      {/* 1. Sobre o autor + Conexão entre autores + Outros livros */}
      {hasAuthorPanel && (
        <section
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
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {connections.sameAuthorBooks.map(({ book: related, sharedNames }) => (
                          <button
                            key={related.id}
                            type="button"
                            onClick={() => {
                              onSelectBook?.(related.id);
                              window.scrollTo({ top: 0, behavior: 'auto' });
                            }}
                            className="text-left p-3 bg-white border border-slate-200 hover:border-blue-700 rounded-xl transition-colors flex items-start gap-3 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                {related.title}
                              </p>
                              <p className="text-[11px] text-slate-600 truncate">
                                Autor conectado: {sharedNames.join(', ')}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                Cód. {related.code} · {related.year}
                                {related.classification ? ` · ${related.classification}` : ''}
                              </p>
                            </div>
                          </button>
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
                                onSelectBook?.(related.id);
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
                                  Cód. {related.code} · {related.authors.split(';')[0]}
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
                              onSelectBook?.(related.id);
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
                    <p>{authorProfile.bio}</p>
                    {authorProfile.wikiUrl && (
                      <a
                        href={authorProfile.wikiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        <span>Ler biografia completa na Wikipedia</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {authorProfile.otherBooks.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Outros livros de {authorProfile.name} (Google Books)
                  </h3>
                  <div
                    className="flex gap-3 overflow-x-auto pb-2 snap-x"
                    tabIndex={0}
                    aria-label={`Carrossel de outros livros de ${authorProfile.name}`}
                  >
                    {authorProfile.otherBooks.map((item) => (
                      <MiniBookCard key={`${item.title}-${item.isbn ?? ''}`} item={item} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. Enredo, Personagens e Ambientação */}
      {hasStoryPanel && (
        <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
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
        <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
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
              {bookContext.wikiUrl && (
                <a
                  href={bookContext.wikiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  <span>Ver artigo completo da obra na Wikipedia</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </section>
      )}

      {/* 4. Sobre o gênero e livros relacionados */}
      {hasGenrePanel && (
        <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
          <button
            type="button"
            aria-expanded={openPanels.genre}
            onClick={() => togglePanel('genre', 'Painel do gênero')}
            className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="text-sm sm:text-base font-semibold text-slate-900">
              Sobre o gênero: {genreInfo.name}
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
                  {genreInfo.wikiUrl && (
                    <a
                      href={genreInfo.wikiUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <span>Saiba mais sobre {genreInfo.name} na Wikipedia</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}

              {genreInfo.relatedBooks.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Livros relacionados para ler em seguida
                  </h3>
                  <div
                    className="flex gap-3 overflow-x-auto pb-2 snap-x"
                    tabIndex={0}
                    aria-label="Carrossel de livros relacionados"
                  >
                    {genreInfo.relatedBooks.map((item) => (
                      <MiniBookCard key={`${item.title}-${item.isbn ?? ''}`} item={item} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
