import type { ActivityLog } from '../types/monitoring';

// As colunas da planilha, na ordem gravada pelo Apps Script (o `id` fica por último: o script acha a linha por ele).
// A mesma lista gera o código do Apps Script (AppsScriptModal) e os nomes que o painel mostra e lê.
export const SHEET_COLUMNS: { key: string; label: string; description: string }[] = [
  { key: 'data', label: 'Data', description: 'Dia do mês em que a ação aconteceu.' },
  { key: 'hora', label: 'Hora', description: 'Hora em que a ação começou.' },
  { key: 'visitante', label: 'Participante', description: 'Código sorteado no aparelho da pessoa. Todas as linhas com o mesmo código são da mesma pessoa. Não identifica quem é.' },
  { key: 'dia', label: 'Dia', description: 'Dia 1 (mais conteúdo) ou Dia 2 (menos conteúdo).' },
  { key: 'condicao', label: 'Condição', description: 'Nome técnico do dia: dia1_alta_densidade ou dia2_media_densidade.' },
  { key: 'pagina', label: 'Livro ou tela', description: 'O livro aberto, ou "Catálogo" quando a pessoa estava na lista.' },
  { key: 'origem', label: 'Entrou por', description: 'qr (QR code), nfc (etiqueta) ou link (mandado por mensagem).' },
  { key: 'passo', label: 'Nº da ação', description: 'Ordem da ação dentro da visita: 1 é a primeira coisa que a pessoa fez.' },
  { key: 'acao', label: 'O que fez', description: 'Ex.: Abriu a página, Abriu livro, Abriu item, Pesquisou, Filtrou por, Saiu do site.' },
  { key: 'onde', label: 'Detalhe', description: 'Onde ou o quê: a seção aberta, o texto pesquisado e quantos resultados trouxe, a posição do livro na lista.' },
  { key: 'duracao_s', label: 'Tempo ativo (s)', description: 'Segundos com a página na tela e a pessoa mexendo (até 1 min sem mexer ainda conta).' },
  { key: 'posicao_pct', label: 'Posição na lista (%)', description: 'Ao abrir um livro: onde ele estava na lista (10% = perto do topo).' },
  { key: 'itens_abertos', label: 'Livros abertos até aqui', description: 'Quantos livros a pessoa já tinha aberto nesta visita.' },
  { key: 'destino', label: 'O que fez depois', description: 'A ação seguinte.' },
  { key: 'veio_de', label: 'O que fez antes', description: 'A ação anterior.' },
  { key: 'tela', label: 'Tamanho da tela', description: 'Largura x altura da tela do aparelho.' },
  { key: 'aparelho', label: 'Aparelho', description: 'celular ou computador.' },
  { key: 'teste', label: 'É teste?', description: 'sim = visita de teste (fica fora do Resumo).' },
  { key: 'total_visivel_s', label: 'Tempo ativo (repetido)', description: 'Igual à coluna Tempo ativo (fica escondida).' },
  { key: 'total_fora_aba_s', label: 'Tempo fora da aba (s)', description: 'Segundos com o site aberto, mas em outra aba ou app.' },
  { key: 'total_parado_s', label: 'Tempo parado (s)', description: 'Segundos com a página na tela, mas mais de 1 min sem mexer.' },
  { key: 'rolagem_max_pct', label: 'Quanto rolou (%)', description: 'Até onde a pessoa desceu a página (100% = viu tudo).' },
  { key: 'total_cliques', label: 'Cliques', description: 'Quantos cliques ou toques nesta ação.' },
  { key: 'aberto_de', label: 'Livro aberto a partir de', description: 'De onde o livro foi aberto: lista, pesquisa, livros relacionados...' },
  { key: 'livros_vistos', label: 'Capas vistas antes', description: 'Quantas capas a pessoa viu na lista antes de abrir este livro.' },
  { key: 'tempo_por_parte', label: 'Tempo em cada parte', description: 'Segundos lendo cada parte da ficha do livro. Ex.: Resumo 12s · Sobre o autor 35s.' },
  { key: 'id', label: 'id (técnico)', description: 'Usado só pelo script para atualizar a linha (fica escondida).' },
  { key: 'capas_na_tela', label: 'Capas na tela (s)', description: 'Livros que apareceram na lista durante esta ação e quantos segundos cada um ficou na tela (os 30 que mais ficaram). Mostra o que a pessoa viu e não abriu.' },
];

export const HIDDEN_SHEET_COLUMNS = ['total_visivel_s', 'id'];

// Colunas que o painel mostra no detalhe de cada ação: as da planilha, sem as escondidas.
export const VISIBLE_SHEET_COLUMNS = SHEET_COLUMNS.filter((c) => !HIDDEN_SHEET_COLUMNS.includes(c.key));

// "Tempo ativo (s)" → "tempo_ativo_s": a mesma forma para o nome técnico e o nome claro.
export function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/º/g, 'o')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Nome técnico → nomes aceitos na leitura (o técnico e o claro).
export function headerAliases(key: string): string[] {
  const col = SHEET_COLUMNS.find((c) => c.key === key);
  return col ? [key, normalizeHeader(col.label)] : [key];
}

// "Resumo 12s · Sobre o autor 35s" → { Resumo: 12, 'Sobre o autor': 35 } (o inverso do formatPartTimes).
export function parsePartTimes(raw: unknown): Record<string, number> | undefined {
  const parts: Record<string, number> = {};
  for (const piece of String(raw ?? '').split(' · ')) {
    const m = piece.trim().match(/^(.*) (\d+(?:\.\d+)?)s?$/);
    if (m) parts[m[1]] = (parts[m[1]] ?? 0) + Number(m[2]);
  }
  return Object.keys(parts).length > 0 ? parts : undefined;
}

// Aba "Visitas": uma linha por participante em cada dia (mesma conta do Apps Script).
export const VISIT_COLUMNS = [
  'Pessoa', 'Participante', 'Visita nº', 'Dia', 'Data', 'Entrou por', 'Aparelho', 'Entrada', 'Saída',
  'Tempo ativo (s)', 'Tempo parado (s)', 'Tempo fora da aba (s)', 'Até abrir o 1º livro (s)',
  'Livros abertos', 'Livros diferentes', 'Pesquisas', 'Pesquisas sem resultado', 'Filtros usados',
  'Tempo em cada parte (s)', 'Voltas rápidas (livro < 10 s)', 'Buscas refeitas', 'Voltou no outro dia?',
  'Livros indicados', 'Resposta da pergunta', 'Saída registrada?', 'É teste?',
] as const;

export type VisitRow = Record<(typeof VISIT_COLUMNS)[number], string | number>;

const round1 = (n: number) => Math.round(n * 10) / 10;

// "03/12/2026" + "13:37:22" → número que dá para ordenar.
const whenKey = (log: ActivityLog) => {
  const [d, m, y] = log.date.split('/').map(Number);
  const [h, mi, se] = log.startedAt.split(':').map(Number);
  return ((y || 0) * 10000 + (m || 0) * 100 + (d || 0)) * 100000 + (h || 0) * 3600 + (mi || 0) * 60 + (se || 0);
};

// "16:15:31" + 430 s → "16:22:41".
export function addSeconds(time: string, seconds: number): string {
  const [h, m, s] = time.split(':').map(Number);
  const t = Math.round((h || 0) * 3600 + (m || 0) * 60 + (s || 0) + (seconds || 0)) % 86400;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(t / 3600))}:${two(Math.floor((t % 3600) / 60))}:${two(t % 60)}`;
}

export function buildVisits(logs: ActivityLog[]): VisitRow[] {
  const groups = new Map<string, ActivityLog[]>();
  const daysOf = new Map<string, Set<string>>();
  for (const log of logs) {
    if (!/^teste/i.test(log.visitorId)) daysOf.set(log.visitorId, (daysOf.get(log.visitorId) ?? new Set()).add(log.day));
    const key = `${log.visitorId}|${log.day}`;
    groups.set(key, [...(groups.get(key) ?? []), log]);
  }
  // Cada vez que o site é aberto a contagem de ações recomeça do 1: é uma visita nova.
  const visits: ActivityLog[][] = [];
  for (const rs of groups.values()) {
    const sorted = [...rs].sort((a, b) => whenKey(a) - whenKey(b) || (b.step ?? 0) - (a.step ?? 0));
    let current: ActivityLog[] | null = null;
    for (const r of sorted) {
      // Reabrir o site em até 30 s (recarregar a página) continua a mesma visita.
      if (!current || (r.step === 1 && whenKey(r) - whenKey(current[current.length - 1]) > 30)) visits.push((current = []));
      current.push(r);
    }
  }
  visits.sort((a, b) => whenKey(a[0]) - whenKey(b[0]));
  const seen = new Map<string, number>();
  const people = new Map<string, string>();
  return visits.map((rs) => {
    const isTest = /^teste/i.test(rs[0].visitorId);
    // Visitas de teste não entram na numeração das pessoas.
    if (!isTest && !people.has(rs[0].visitorId)) people.set(rs[0].visitorId, `Pessoa ${people.size + 1}`);
    const key = `${rs[0].visitorId}|${rs[0].day}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    // A linha "Saiu do site" já é a soma da visita: fica fora das somas.
    const acts = rs.filter((r) => r.action !== 'Saiu do site');
    const sum = (f: (r: ActivityLog) => number) => round1(acts.reduce((s, r) => s + (f(r) || 0), 0));
    const firstBook = acts.findIndex((r) => r.action === 'Abriu livro');
    const opened = acts.filter((r) => r.action === 'Abriu livro');
    const searches = acts.filter((r) => r.action === 'Pesquisou');
    const parts: Record<string, number> = {};
    acts.forEach((r) => Object.entries(r.partTimes ?? {}).forEach(([n, s]) => { parts[n] = (parts[n] ?? 0) + s; }));
    const first = rs[0];
    const last = rs[rs.length - 1];
    return {
      Pessoa: isTest ? 'Teste' : people.get(first.visitorId)!,
      Participante: first.visitorId,
      'Visita nº': seen.get(key)!,
      Dia: first.day === 'day2' ? 'Dia 2' : 'Dia 1',
      Data: first.date,
      'Entrou por': first.origin,
      Aparelho: first.device,
      Entrada: first.startedAt,
      // Sem "Saiu do site" (o celular fechou sem avisar): hora da última ação mais o tempo dela.
      Saída: last.action === 'Saiu do site' ? last.startedAt : addSeconds(last.startedAt, last.activeSeconds),
      'Tempo ativo (s)': sum((r) => r.activeSeconds),
      'Tempo parado (s)': sum((r) => r.idleSeconds),
      'Tempo fora da aba (s)': sum((r) => r.awaySeconds),
      'Até abrir o 1º livro (s)': firstBook < 0 ? '' : round1(acts.slice(0, firstBook).reduce((s, r) => s + r.activeSeconds, 0)),
      'Livros abertos': opened.length,
      'Livros diferentes': new Set(opened.map((r) => r.page)).size,
      Pesquisas: searches.length,
      'Pesquisas sem resultado': searches.filter((r) => /· 0 resultado/.test(r.section)).length,
      'Filtros usados': acts.filter((r) => r.action === 'Filtrou por').length,
      'Tempo em cada parte (s)': Object.entries(parts).map(([n, s]) => `${n} ${s}`).join(' · '),
      'Voltas rápidas (livro < 10 s)': opened.filter((r) => r.activeSeconds < 10 && !!r.nextAction && !r.nextAction.startsWith('Saiu do site')).length,
      'Buscas refeitas': searches.filter((r) => (r.cameFrom ?? '').startsWith('Pesquisou')).length,
      'Voltou no outro dia?': (daysOf.get(first.visitorId)?.size ?? 0) > 1 ? 'sim' : 'não',
      'Livros indicados': acts.filter((r) => r.action === 'Indicou livro').length,
      'Resposta da pergunta': acts.filter((r) => r.action === 'Respondeu pergunta').map((r) => r.section).pop() ?? '',
      'Saída registrada?': last.action === 'Saiu do site' ? 'sim' : 'não',
      'É teste?': /^teste/i.test(first.visitorId) ? 'sim' : 'não',
    };
  });
}
