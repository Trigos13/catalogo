import React, { useState } from 'react';
import { X, Copy, Check } from 'lucide-react';

interface AppsScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const APPS_SCRIPT_CODE = `// Cole no Google Apps Script vinculado à sua planilha do Google Sheets
// Publicar como Aplicativo da Web (Acesso: Qualquer pessoa)

const HEADERS = [
  'data', 'hora', 'visitante', 'dia', 'condicao', 'pagina', 'origem',
  'passo', 'acao', 'onde', 'duracao_s', 'posicao_pct', 'itens_abertos',
  'destino', 'veio_de', 'tela', 'aparelho', 'teste',
  'total_visivel_s', 'total_fora_aba_s', 'total_parado_s',
  'rolagem_max_pct', 'total_cliques', 'aberto_de', 'livros_vistos', 'tempo_por_parte', 'id'
];

// Recebe um registro ou uma lista. Registro com o mesmo id atualiza a linha (não duplica).
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const data = JSON.parse(e.postData.contents);
    (Array.isArray(data) ? data : [data]).forEach((payload) => {
      const sheetName = payload.dia === 'Dia 2' ? 'Dia 2' : 'Dia 1';
      const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
      if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
      const row = HEADERS.map((key) => payload[key] ?? '');
      const found = payload.id
        ? sheet.getRange(1, HEADERS.length, sheet.getLastRow(), 1)
            .createTextFinder(String(payload.id)).matchEntireCell(true).findNext()
        : null;
      if (found) sheet.getRange(found.getRow(), 1, 1, row.length).setValues([row]);
      else sheet.appendRow(row);
    });
  } finally {
    lock.releaseLock();
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
// Aba "Resumo": livros mais abertos e pesquisas mais feitas, somando os dois dias, sem as visitas de teste.
// Atualiza sozinha ao abrir a planilha; com ela aberta, use o menu Pesquisa → Atualizar resumo.
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Pesquisa').addItem('Atualizar resumo', 'atualizarResumo').addToUi();
  atualizarResumo();
}

function atualizarResumo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const livros = {};
  const pesquisas = {};
  ['Dia 1', 'Dia 2'].forEach((nome) => {
    const sheet = ss.getSheetByName(nome);
    if (!sheet || sheet.getLastRow() < 2) return;
    const [head, ...rows] = sheet.getDataRange().getValues();
    const [acao, pagina, onde, teste] = ['acao', 'pagina', 'onde', 'teste'].map((k) => head.indexOf(k));
    rows.forEach((r) => {
      if (r[teste] === 'sim') return;
      if (r[acao] === 'Abriu livro') livros[r[pagina]] = (livros[r[pagina]] || 0) + 1;
      if (r[acao] === 'Pesquisou') {
        const m = String(r[onde]).match(/^"(.*)"/);
        const termo = (m ? m[1] : String(r[onde])).trim().toLowerCase();
        if (termo) pesquisas[termo] = (pesquisas[termo] || 0) + 1;
      }
    });
  });
  const resumo = ss.getSheetByName('Resumo') || ss.insertSheet('Resumo');
  resumo.clearContents();
  const tabela = (coluna, titulo, contagem) => {
    const lista = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
    resumo.getRange(1, coluna, lista.length + 1, 2).setValues([[titulo, 'Vezes'], ...lista]);
  };
  tabela(1, 'Livro mais aberto', livros);
  tabela(4, 'Pesquisa', pesquisas);
  resumo.getRange(1, 7, 2, 1).setValues([['Atualizado em'], [new Date()]]);
}`;

export const AppsScriptModal: React.FC<AppsScriptModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="script-modal-title" className="text-base font-semibold text-slate-900">
              Integração com as Páginas Dia 1 e Dia 2
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estrutura compatível com o objeto window.PESQUISA das suas páginas HTML
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de integração"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Suas páginas HTML de <strong>Dia 1</strong> (<code>dia1_alta_densidade</code>) e{' '}
            <strong>Dia 2</strong> (<code>dia2_media_densidade</code>) já enviam os eventos de
            tempo visível, troca de aba, inatividade e cliques para o seu Apps Script. O script abaixo
            separa automaticamente os registros nas abas <strong>Dia 1</strong> e <strong>Dia 2</strong> da planilha,
            que podem ser importadas ou sincronizadas neste painel.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Para este catálogo enviar os logs dos participantes: publique o script como Aplicativo da Web
            (executar como você, acesso: qualquer pessoa), copie a URL que termina em <code>/exec</code> para{' '}
            <code>VITE_LOGS_SCRIPT_URL</code> no arquivo <code>.env.local</code> e reinicie o servidor.
            Cada registro tem um <code>id</code>: reenviar atualiza a mesma linha.
          </p>

          <div className="relative">
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
              {APPS_SCRIPT_CODE}
            </pre>
            <button
              type="button"
              onClick={handleCopy}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar código</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
