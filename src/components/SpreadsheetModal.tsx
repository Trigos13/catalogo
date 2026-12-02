import React, { useRef, useState } from 'react';
import {
  X,
  Upload,
  Link2,
  Download,
  ClipboardPaste,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { BookItem } from '../data/books';
import type { ActivityLog } from '../types/monitoring';
import {
  parseBookFileTextWithDiagnostics,
  parseBookUploadWithDiagnostics,
} from '../utils/bookSpreadsheet';
import {
  buildExcelWorkbook,
  parseCsvOrTsvText,
  parseExcelArrayBuffer,
  parseGoogleSheetCsvUrl,
} from '../utils/spreadsheet';

interface SpreadsheetModalProps {
  isOpen: boolean;
  day1Date: string;
  day2Date: string;
  sampleLogs: ActivityLog[];
  sheetSyncUrl: string;
  syncIntervalSec: number;
  onClose: () => void;
  onImportLogs: (logs: ActivityLog[], mode: 'replace' | 'merge', sourceLabel: string) => void;
  onConfigureSheetSync: (url: string, intervalSec: number) => void;
  onSwitchToBookImport?: (preloadedBooks?: BookItem[], sourceLabel?: string) => void;
}

type ModalTab = 'file' | 'gsheets' | 'paste';

export const SpreadsheetModal: React.FC<SpreadsheetModalProps> = ({
  isOpen,
  day1Date,
  day2Date,
  sampleLogs,
  sheetSyncUrl,
  syncIntervalSec,
  onClose,
  onImportLogs,
  onConfigureSheetSync,
  onSwitchToBookImport,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('file');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [sheetUrl, setSheetUrl] = useState(sheetSyncUrl);
  const [pollingInterval, setPollingInterval] = useState<number>(syncIntervalSec || 0);
  const [pasteText, setPasteText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      let parsed: ActivityLog[] = [];
      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const text = await file.text();
        parsed = parseCsvOrTsvText(text, day1Date, day2Date);
      } else {
        parsed = parseExcelArrayBuffer(buffer, day1Date, day2Date);
      }

      if (parsed.length === 0 && onSwitchToBookImport) {
        const bookResult = parseBookUploadWithDiagnostics(buffer, file.name);
        if (bookResult.books.length > 0) {
          onSwitchToBookImport(bookResult.books, file.name);
          return;
        }
      }

      if (parsed.length === 0) {
        setErrorMsg(
          'Nenhuma linha válida encontrada. Para logs use colunas como pagina, visitante, dia e duracao_s; para livros do catálogo use o botão "Importar Livros do Catálogo" abaixo.'
        );
        return;
      }

      onImportLogs(parsed, importMode, file.name);
      onClose();
    } catch {
      setErrorMsg('Não foi possível ler o arquivo. Use um arquivo .xlsx, .xls ou .csv válido.');
    } finally {
      setIsLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    const wb = buildExcelWorkbook(sampleLogs, day1Date, day2Date);
    XLSX.writeFile(wb, 'modelo_logs_2_dias.xlsx');
  };

  const handleImportGoogleSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const csvUrl = parseGoogleSheetCsvUrl(sheetUrl);
    if (!csvUrl) {
      setErrorMsg(
        'Link inválido. Cole a URL completa de uma planilha do Google Sheets (ex: https://docs.google.com/spreadsheets/d/.../edit).'
      );
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(csvUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const csvText = await response.text();
      if (csvText.trim().startsWith('<!doctype html') || csvText.trim().startsWith('<html')) {
        setErrorMsg(
          'A planilha está privada. No Google Sheets, clique em Compartilhar e mude para "Qualquer pessoa com o link" (ou Arquivo > Compartilhar > Publicar na Web como CSV).'
        );
        return;
      }

      const parsed = parseCsvOrTsvText(csvText, day1Date, day2Date);
      if (parsed.length === 0 && onSwitchToBookImport) {
        const bookResult = parseBookFileTextWithDiagnostics(csvText);
        if (bookResult.books.length > 0) {
          onSwitchToBookImport(bookResult.books, 'Google Sheets');
          return;
        }
      }

      if (parsed.length === 0) {
        setErrorMsg(
          'Planilha conectada, mas nenhuma linha com dados de página/atividade foi encontrada.'
        );
        return;
      }

      onConfigureSheetSync(sheetUrl.trim(), pollingInterval);
      onImportLogs(parsed, importMode, 'Google Sheets');
      onClose();
    } catch {
      setErrorMsg(
        'Não foi possível acessar o Google Sheets diretamente (verifique se a planilha está pública ou publicada na Web como CSV). Você também pode copiar as células e colar na aba "Colar Dados".'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportPaste = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!pasteText.trim()) {
      setErrorMsg('Cole os dados da planilha (com cabeçalho na primeira linha) antes de importar.');
      return;
    }

    const parsed = parseCsvOrTsvText(pasteText, day1Date, day2Date);
    if (parsed.length === 0 && onSwitchToBookImport) {
      const bookResult = parseBookFileTextWithDiagnostics(pasteText);
      if (bookResult.books.length > 0) {
        onSwitchToBookImport(bookResult.books, 'Dados colados');
        return;
      }
    }

    if (parsed.length === 0) {
      setErrorMsg(
        'Não foi possível identificar registros válidos. Inclua a linha de cabeçalho (ex: dia, pagina, visitante, duracao_s).'
      );
      return;
    }

    onImportLogs(parsed, importMode, 'Dados colados');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="import-modal-title" className="text-base font-semibold text-slate-900">
              Importar Planilha (Excel ou Google Sheets)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compatível com as colunas do seu script (dia, data, hora, visitante, pagina, acao, onde, duracao_s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de importação"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {onSwitchToBookImport && (
          <div className="mx-5 sm:mx-6 mt-4 p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-700">
              Quer importar a planilha base de <strong>Livros do Catálogo</strong> (Dia 1 e Dia 2)?
            </span>
            <button
              type="button"
              onClick={() => onSwitchToBookImport()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importar Livros do Catálogo</span>
            </button>
          </div>
        )}

        {/* Mode & Tabs */}
        <div className="px-6 pt-4 pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setActiveTab('file');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'file'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('gsheets');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'gsheets'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Link Google Sheets</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('paste');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'paste'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Colar Dados</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Ao importar:</span>
            <select
              aria-label="Modo de importação"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'replace' | 'merge')}
              className="h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-blue-700"
            >
              <option value="replace">Substituir logs atuais</option>
              <option value="merge">Mesclar com logs atuais</option>
            </select>
          </div>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {activeTab === 'file' && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-blue-600 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50">
                <Upload className="w-6 h-6 text-slate-500 mb-2" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-900">
                  {isLoading
                    ? 'Lendo planilha...'
                    : 'Clique para selecionar um arquivo .xlsx, .xls ou .csv'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Abas chamadas "Dia 1" e "Dia 2" ou coluna "dia" são separadas automaticamente
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-500">
                  Precisa de um exemplo pronto para testar?
                </span>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Baixar Planilha Modelo (.xlsx)</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'gsheets' && (
            <form onSubmit={handleImportGoogleSheet} className="space-y-4">
              <div>
                <label
                  htmlFor="gsheet-url"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  URL da planilha do Google Sheets
                </label>
                <input
                  id="gsheet-url"
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/SEU_ID/edit#gid=0"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Configure a planilha como "Qualquer pessoa com o link (Leitor)" ou publique na Web como CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <label htmlFor="sync-interval" className="text-xs font-medium text-slate-700">
                    Atualização automática:
                  </label>
                  <select
                    id="sync-interval"
                    value={pollingInterval}
                    onChange={(e) => setPollingInterval(Number(e.target.value))}
                    className="h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800"
                  >
                    <option value={0}>Apenas manual</option>
                    <option value={10}>A cada 10 segundos</option>
                    <option value={30}>A cada 30 segundos</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isLoading ? 'Carregando...' : 'Conectar e Importar'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'paste' && (
            <form onSubmit={handleImportPaste} className="space-y-4">
              <div>
                <label
                  htmlFor="paste-data"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Cole as linhas copiadas do Google Sheets ou Excel (CSV / TSV)
                </label>
                <textarea
                  id="paste-data"
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'dia\tdata\thora\tvisitante\tpagina\tacao\tonde\tduracao_s\nDia 1\t29/11/2026\t09:15:00\ta1b2c3d4\tLivro\tFicou em\tSinopse\t42'}
                  className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Processar Linhas Coladas
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
