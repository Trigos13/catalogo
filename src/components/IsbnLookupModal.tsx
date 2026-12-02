import React, { useState } from 'react';
import { BookPlus, ChevronDown, ChevronUp, ExternalLink, Loader2, Search, X } from 'lucide-react';
import type { BookItem } from '../data/books';
import { truncateSummary } from '../utils/catalog';
import { sanitizeExternalHttpUrl } from '../utils/dossierParser';
import { lookupBookByIsbn, type IsbnLookupResult } from '../utils/isbnLookup';

interface IsbnLookupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBook: (book: BookItem) => void;
}

export const IsbnLookupModal: React.FC<IsbnLookupModalProps> = ({
  isOpen,
  onClose,
  onAddBook,
}) => {
  const [isbnInput, setIsbnInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<IsbnLookupResult | null>(null);
  const [customCoverUrl, setCustomCoverUrl] = useState('');
  const [customPdfUrl, setCustomPdfUrl] = useState('');
  const [showSiteDetails, setShowSiteDetails] = useState(true);

  if (!isOpen) return null;

  const handleLookup = async (rawQuery?: string) => {
    const query = rawQuery ?? isbnInput;
    if (rawQuery) setIsbnInput(rawQuery);
    setErrorMsg(null);
    setResult(null);
    setIsLoading(true);
    try {
      const res = await lookupBookByIsbn(query);
      setResult(res);
      setCustomCoverUrl(res.book.coverUrl ?? '');
      setCustomPdfUrl(res.book.samplePdfUrl ?? '');
      setShowSiteDetails(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar livro.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmAdd = () => {
    if (!result) return;
    const finalCover = sanitizeExternalHttpUrl(customCoverUrl) ?? result.book.coverUrl;
    const finalPdf = sanitizeExternalHttpUrl(customPdfUrl) ?? result.book.samplePdfUrl;
    onAddBook({
      ...result.book,
      coverUrl: finalCover || undefined,
      samplePdfUrl: finalPdf || undefined,
    });
    setIsbnInput('');
    setResult(null);
    setCustomCoverUrl('');
    setCustomPdfUrl('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="isbn-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 bg-slate-300 rounded-full" aria-hidden="true" />
        </div>

        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="isbn-modal-title" className="text-base font-semibold text-slate-900">
              Buscar livro por ISBN ou Título
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tenta capa pela Amazon e usa Google Books automaticamente se não achar, reunindo ficha e sinopse dos sites.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca por ISBN"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center sm:p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              aria-label="Código ISBN ou título do livro"
              value={isbnInput}
              onChange={(e) => setIsbnInput(e.target.value)}
              placeholder="Ex: 9786551840319, 9788535914849 ou Dates & Dragons"
              className="flex-1 h-11 sm:h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-700"
            />
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Buscar</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>Exemplos rápidos:</span>
            <button
              type="button"
              onClick={() => handleLookup('9786551840319')}
              className="text-blue-700 hover:underline font-mono cursor-pointer"
            >
              9786551840319
            </button>
            <button
              type="button"
              onClick={() => handleLookup('9788535914849')}
              className="text-blue-700 hover:underline font-mono cursor-pointer"
            >
              9788535914849
            </button>
            <button
              type="button"
              onClick={() => handleLookup('Dates & Dragons')}
              className="text-blue-700 hover:underline cursor-pointer"
            >
              Dates &amp; Dragons
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5"
            >
              {errorMsg}
            </div>
          )}

          {result && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-4 bg-slate-50/50">
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 font-medium">
                  <span>
                    Dados: {result.provider} · Capa: {result.coverProvider}
                  </span>
                </div>
                {result.amazonNote && (
                  <p className="text-slate-600">{result.amazonNote}</p>
                )}
              </div>

              <div className="flex items-start gap-4">
                <div className="w-20 aspect-[2/3] rounded-lg overflow-hidden bg-slate-800 text-white shrink-0 flex flex-col justify-end p-2 border border-slate-200 relative">
                  {customCoverUrl.trim() ? (
                    <img
                      key={customCoverUrl.trim()}
                      src={customCoverUrl.trim()}
                      alt={`Capa de ${result.book.title}`}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] font-semibold leading-tight">
                      {result.book.title}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <p className="text-sm font-bold text-slate-900">{result.book.title}</p>
                  {result.book.originalTitle && (
                    <p className="text-slate-600">{result.book.originalTitle}</p>
                  )}
                  <p className="text-slate-700">{result.book.authors}</p>
                  <p className="text-slate-600">{result.book.publication}</p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    ISBN {result.book.isbn} · {result.book.physicalDesc}
                    {result.book.format ? ` · ${result.book.format}` : ''}
                  </p>
                  {result.book.summary && (
                    <p className="pt-1 text-slate-600 leading-relaxed">
                      {truncateSummary(result.book.summary, 165).preview}
                    </p>
                  )}
                </div>
              </div>

              {/* Site-by-site extracted fields breakdown */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showSiteDetails}
                  onClick={() => setShowSiteDetails((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span>Informações obtidas nos sites</span>
                  {showSiteDetails ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  )}
                </button>

                {showSiteDetails && (
                  <div className="border-t border-slate-100 divide-y divide-slate-100 text-xs">
                    {result.siteBreakdown.map((item) => (
                      <div key={item.site} className="px-3.5 py-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{item.site}</span>
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                item.status === 'encontrado'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-slate-500'
                              }
                            >
                              {item.status === 'encontrado'
                                ? 'Encontrado'
                                : item.status === 'sem_capa'
                                  ? 'Sem capa direta'
                                  : 'Sem registro'}
                            </span>
                            {item.url && (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                              >
                                <span>Abrir</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                        <p className="text-slate-600">{item.summary}</p>
                        {item.details.length > 0 && (
                          <p className="text-slate-500">{item.details.join(' · ')}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="isbn-cover-url"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  URL da imagem de capa (preenchida automaticamente pela Amazon ou Google Books)
                </label>
                <input
                  id="isbn-cover-url"
                  type="url"
                  value={customCoverUrl}
                  onChange={(e) => setCustomCoverUrl(e.target.value)}
                  placeholder="https://... (opcional se desejar trocar a capa)"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="isbn-sample-pdf-url"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  URL de PDF de introdução / primeiros capítulos (opcional)
                </label>
                <input
                  id="isbn-sample-pdf-url"
                  type="url"
                  value={customPdfUrl}
                  onChange={(e) => setCustomPdfUrl(e.target.value)}
                  placeholder="https://editora.../trecho.pdf"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>

              <button
                type="button"
                onClick={handleConfirmAdd}
                className="w-full h-11 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
              >
                <BookPlus className="w-4 h-4" aria-hidden="true" />
                <span>Adicionar livro ao Catálogo</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
