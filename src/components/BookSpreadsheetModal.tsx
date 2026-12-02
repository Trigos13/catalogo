import React, { useEffect, useMemo, useState } from 'react';
import {
  BookPlus,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { BookItem } from '../data/books';
import type { DayId } from '../types/monitoring';
import { buildAuthorConnectionClusters } from '../utils/authorConnections';
import {
  BOOK_SPREADSHEET_COLUMNS,
  parseBookFileTextWithDiagnostics,
  parseBookUploadWithDiagnostics,
} from '../utils/bookSpreadsheet';

export type SpreadsheetTargetDay = 'day2' | 'day1' | 'both';

interface BookSpreadsheetModalProps {
  isOpen: boolean;
  activeDay: DayId;
  preloadedBooks?: BookItem[] | null;
  preloadedSourceLabel?: string | null;
  onClose: () => void;
  onImportBooks: (
    books: BookItem[],
    mode: 'replace' | 'merge',
    targetDay: SpreadsheetTargetDay
  ) => void;
}

export const BookSpreadsheetModal: React.FC<BookSpreadsheetModalProps> = ({
  isOpen,
  activeDay,
  preloadedBooks = null,
  preloadedSourceLabel = null,
  onClose,
  onImportBooks,
}) => {
  const [activeTab, setActiveTab] = useState<'upload' | 'template'>('upload');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<BookItem[] | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [targetDay, setTargetDay] = useState<SpreadsheetTargetDay>('both');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');

  useEffect(() => {
    if (isOpen) {
      setTargetDay('both');
      setImportMode('replace');
      setErrorMsg(null);
      if (preloadedBooks && preloadedBooks.length > 0) {
        setParsedPreview(preloadedBooks);
        setSuccessMsg(
          `${preloadedBooks.length} livro(s) identificado(s)${
            preloadedSourceLabel ? ` em "${preloadedSourceLabel}"` : ''
          }. Escolha o destino e confirme a importação.`
        );
      } else {
        setSuccessMsg(null);
      }
    }
  }, [isOpen, activeDay, preloadedBooks, preloadedSourceLabel]);

  const previewConnections = useMemo(
    () => (parsedPreview ? buildAuthorConnectionClusters(parsedPreview) : []),
    [parsedPreview]
  );

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const sampleRows = [
      {
        Código: '17.016',
        Autor_Ref: 'BOYCE, Kristy',
        Titulo_Ref: 'Dados & disputas',
        Colaboradores: 'Ana Beatriz Omuro (Tradutor)',
        Edicao: '1ª ed.',
        Local: 'Rio de Janeiro',
        Editora: 'Pitaya',
        Ano: '2026',
        Paginas: '334 p.',
        Serie: 'RPG & Romance',
        ISBN: '9786551840319',
        Referencia_Completa:
          'BOYCE, Kristy. Dados & disputas. Tradução de Ana Beatriz Omuro. Rio de Janeiro: Pitaya, 2026. 334 p.',
        Chamada: 'J810 B789dad',
      },
      {
        Código: '14.638',
        Autor_Ref: 'BOYCE, Kristy',
        Titulo_Ref: 'Dungeons & drama',
        Colaboradores: 'Ana Beatriz Omuro (Tradutor)',
        Edicao: '1ª ed.',
        Local: 'Rio de Janeiro',
        Editora: 'Pitaya',
        Ano: '2024',
        Paginas: '288 p.',
        Serie: 'RPG & Romance',
        ISBN: '9786583175007',
        Referencia_Completa:
          'BOYCE, Kristy. Dungeons & drama. Tradução de Ana Beatriz Omuro. Rio de Janeiro: Pitaya, 2024. 288 p.',
        Chamada: 'J810 B789d',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows, {
      header: [...BOOK_SPREADSHEET_COLUMNS],
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Livros Base');
    XLSX.writeFile(wb, 'modelo_base_livros.xlsx');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      const buffer = await file.arrayBuffer();
      const { books, detectedHeaders } = parseBookUploadWithDiagnostics(buffer, file.name);

      if (books.length === 0) {
        const headersHint =
          detectedHeaders.length > 0
            ? ` Colunas encontradas no arquivo: ${detectedHeaders.slice(0, 14).join(', ')}.`
            : '';
        throw new Error(
          `Nenhum livro válido encontrado em "${file.name}". Verifique se o arquivo possui as colunas esperadas (Código, Autor_Ref, Titulo_Ref, Colaboradores, Edicao, Local, Editora, Ano, Paginas, Serie, ISBN, Referencia_Completa, Chamada).${headersHint}`
        );
      }

      setParsedPreview(books);
      setSuccessMsg(
        `Arquivo "${file.name}" lido com sucesso! ${books.length} livro(s) encontrado(s). Campos em falta serão buscados automaticamente.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao processar arquivo.');
    } finally {
      setIsLoading(false);
      inputEl.value = '';
    }
  };

  const handleParsePasted = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const { books, detectedHeaders } = parseBookFileTextWithDiagnostics(pasteText);
    if (books.length === 0) {
      const headersHint =
        detectedHeaders.length > 0
          ? ` Colunas detectadas: ${detectedHeaders.slice(0, 14).join(', ')}.`
          : '';
      setErrorMsg(
        `Não foi possível identificar linhas válidas. Inclua o cabeçalho com as colunas (ex.: Código, Autor_Ref, Titulo_Ref, ISBN...) e pelo menos 1 linha.${headersHint}`
      );
      return;
    }
    setParsedPreview(books);
    setSuccessMsg(
      `${books.length} livro(s) lido(s) do texto colado. Os dados faltantes serão preenchidos automaticamente após confirmar.`
    );
  };

  const handleConfirmImport = () => {
    if (!parsedPreview || parsedPreview.length === 0) return;
    onImportBooks(parsedPreview, importMode, targetDay);
    setParsedPreview(null);
    setPasteText('');
    setSuccessMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-import-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 bg-slate-300 rounded-full" aria-hidden="true" />
        </div>

        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="book-import-modal-title" className="text-base font-semibold text-slate-900">
              Importar Planilha Base de Livros
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mantém todas as colunas da planilha, conecta autores e completa capas/dados faltantes automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar importação"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center sm:p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 px-5 bg-slate-50/50">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'upload'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Importar Arquivo ou Colar (.xlsx / .csv)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('template')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'template'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Colunas e Modelo Oficial
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {activeTab === 'upload' ? (
            <div className="space-y-4">
              {/* Target Day Selection */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <p className="text-xs font-semibold text-slate-800">
                  Destino dos livros importados:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      targetDay === 'both'
                        ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetDay"
                      checked={targetDay === 'both'}
                      onChange={() => setTargetDay('both')}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block">Dia 1 e Dia 2</strong>
                      <span className="text-[11px] text-slate-500">
                        Aplicar nos dois dias
                      </span>
                    </span>
                  </label>

                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      targetDay === 'day1'
                        ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetDay"
                      checked={targetDay === 'day1'}
                      onChange={() => setTargetDay('day1')}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block">Somente Dia 1</strong>
                      <span className="text-[11px] text-slate-500">
                        Aplicar apenas no Dia 1
                      </span>
                    </span>
                  </label>

                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      targetDay === 'day2'
                        ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetDay"
                      checked={targetDay === 'day2'}
                      onChange={() => setTargetDay('day2')}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block">Somente Dia 2</strong>
                      <span className="text-[11px] text-slate-500">
                        Aplicar apenas no Dia 2
                      </span>
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <span className="text-xs font-medium text-slate-700">Modo:</span>
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                    />
                    <span>Exibir somente os livros desta planilha</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                    />
                    <span>Mesclar com os livros existentes</span>
                  </label>
                </div>
              </div>

              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-5 text-center space-y-3">
                <FileSpreadsheet className="w-9 h-9 text-blue-700 mx-auto" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-slate-800">
                    Selecione sua planilha (.xlsx, .xls, .csv ou .tsv)
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Colunas suportadas: Código, Autor_Ref, Titulo_Ref, Colaboradores, Edicao, Local, Editora, Ano, Paginas, Serie, ISBN, Referencia_Completa, Chamada
                  </p>
                </div>
                <label className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors cursor-pointer">
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Carregar arquivo (.xlsx ou .csv)</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Quick Paste Option */}
              <div className="space-y-2">
                <label
                  htmlFor="paste-books-tsv"
                  className="block text-xs font-medium text-slate-700"
                >
                  Ou cole diretamente linhas copiadas do Excel / Google Sheets:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    id="paste-books-tsv"
                    rows={3}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Código	Autor_Ref	Titulo_Ref	Colaboradores	Edicao	Local	Editora	Ano	Paginas	Serie	ISBN	Referencia_Completa	Chamada"
                    className="flex-1 p-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-blue-700"
                  />
                  <button
                    type="button"
                    onClick={handleParsePasted}
                    disabled={!pasteText.trim()}
                    className="px-4 min-h-[44px] sm:self-end text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Ler texto colado
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5"
                >
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5"
                >
                  {successMsg}
                </div>
              )}

              {parsedPreview && parsedPreview.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                      Prévia dos livros ({parsedPreview.length})
                    </h3>
                    {previewConnections.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                        <Users className="w-3.5 h-3.5" aria-hidden="true" />
                        {previewConnections.length} conexão(ões) entre autores/colaboradores detectada(s)
                      </span>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                    {parsedPreview.map((b) => (
                      <div key={b.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-slate-900">{b.title}</p>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            Cód. {b.code} · {b.classification}
                          </span>
                        </div>
                        <p className="text-slate-700">
                          Autor: {b.authors}
                          {b.collaborators ? ` · Colab.: ${b.collaborators}` : ''}
                        </p>
                        <p className="text-slate-500">
                          {b.publication} · {b.physicalDesc}
                          {b.edition ? ` · ${b.edition}` : ''}
                          {b.series ? ` · Série: ${b.series}` : ''} · ISBN: {b.isbn}
                        </p>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
                  >
                    <BookPlus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {targetDay === 'both'
                        ? `Importar ${parsedPreview.length} livro(s) para Dia 1 e Dia 2`
                        : targetDay === 'day2'
                          ? `Importar ${parsedPreview.length} livro(s) para o Dia 2`
                          : `Importar ${parsedPreview.length} livro(s) para o Dia 1`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <p>
                Colunas reconhecidas exatamente conforme o seu arquivo base. Todos esses campos são preservados e exibidos na ficha técnica, e qualquer informação faltante (capa, sinopse ou metadados adicionais) será completada automaticamente:
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 font-mono text-xs text-slate-900 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BOOK_SPREADSHEET_COLUMNS.map((col) => (
                  <div
                    key={col}
                    className="flex items-center gap-1.5 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg"
                  >
                    <span
                      className="w-1.5 h-1.5 bg-blue-700 rounded-full shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{col}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Baixe o modelo oficial com essas 13 colunas prontas para uso.
                </p>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Baixar Planilha Modelo (.xlsx)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
