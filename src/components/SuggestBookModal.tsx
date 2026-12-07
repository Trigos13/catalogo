import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface SuggestBookModalProps {
  // Texto da pesquisa sem resultado (vem preenchido) ou vazio, quando aberto pelo link fixo.
  initialTitle: string;
  onClose: () => void;
  onSubmit: (title: string, author: string) => void;
}

// Janela dentro do site (não abre aba nova, para não contar como "fora da aba").
// Não pede nome, e-mail nem nada que identifique a pessoa.
export const SuggestBookModal: React.FC<SuggestBookModalProps> = ({ initialTitle, onClose, onSubmit }) => {
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState('');
  const [sent, setSent] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="indicar-titulo"
        className="w-full sm:max-w-md bg-white rounded-2xl shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="indicar-titulo" className="text-base font-semibold text-slate-900">
            Indicar um livro para a biblioteca
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {sent ? (
          <div className="mt-4">
            <p className="text-sm text-slate-700">Obrigado! A sua indicação foi registrada.</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full min-h-[44px] text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl cursor-pointer"
            >
              Voltar ao catálogo
            </button>
          </div>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              onSubmit(title.trim(), author.trim());
              setSent(true);
            }}
          >
            <label className="block">
              <span className="text-sm text-slate-700">Título do livro</span>
              <input
                ref={titleRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={150}
                required
                className="mt-1 w-full min-h-[44px] px-3 border border-slate-300 rounded-xl text-base"
              />
            </label>
            <label className="block">
              <span className="text-sm text-slate-700">Autor (se souber)</span>
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={100}
                className="mt-1 w-full min-h-[44px] px-3 border border-slate-300 rounded-xl text-base"
              />
            </label>
            <p className="text-xs text-slate-500">Não precisa se identificar.</p>
            <button
              type="submit"
              disabled={!title.trim()}
              className="w-full min-h-[44px] text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-xl cursor-pointer"
            >
              Enviar indicação
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
