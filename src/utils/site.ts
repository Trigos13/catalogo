// Site publicado (GitHub Pages): só a tela do participante, sem servidor e sem painel.
// O catálogo e os dados de cada livro vêm de arquivos gerados pelo botão "Publicar catálogo".
export const STATIC_SITE = import.meta.env.VITE_SITE_ESTATICO === '1';

// Nome do arquivo de dados extras de um livro (dossie/<id>.json).
export const dossierFileName = (bookId: string) => `${bookId.replace(/[^\w-]/g, '_')}.json`;
