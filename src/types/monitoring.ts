export type DayId = 'day1' | 'day2';

export type ActivityStatus = 'active' | 'idle' | 'away' | 'completed';

export type LogSource = 'realtime' | 'spreadsheet';

export type LayoutMode = 'split' | 'day1' | 'day2';

export interface ActivityLog {
  id: string;
  day: DayId;
  date: string; // DD/MM/YYYY
  startedAt: string; // HH:MM:SS
  visitorId: string; // e.g. 'Ana Silva' or 'a8f31c02'
  condition: string; // e.g. 'dia1_alta_densidade' | 'dia2_baixa_densidade'
  page: string; // e.g. 'Livro', 'Autor', 'Gênero', '/catalogo'
  action: string; // e.g. 'Ficou em', 'Abriu a página', 'Abriu item', 'Saiu da página'
  section: string; // `onde` e.g. 'Sinopse', 'Enredo, parte por parte'
  activeSeconds: number; // `duracao_s` or `total_visivel_s`
  awaySeconds: number; // `total_fora_aba_s`
  idleSeconds: number; // `total_parado_s`
  maxScrollPct: number; // `rolagem_max_pct`
  clicks: number; // `total_cliques`
  origin: string; // `origem` e.g. 'qr', 'totem', 'web'
  device: string; // `aparelho` e.g. 'computador' | 'celular'
  status: ActivityStatus;
  source: LogSource;
  step?: number; // `passo`: ordem da ação na visita (1, 2, 3...)
  cameFrom?: string; // `veio_de`: a ação anterior da visita
  nextAction?: string; // `destino`: a ação seguinte da visita
  itemsOpened?: number; // `itens_abertos`: livros abertos na visita até aqui
  openedFrom?: string; // `aberto_de`: de onde o livro foi aberto (lista, busca, mesmo autor...)
  booksSeen?: number; // `livros_vistos`: capas vistas na lista antes de abrir (na saída: total da visita)
  coversSeen?: Record<string, number>; // `capas_na_tela`: segundos de cada capa da lista na tela
  partTimes?: Record<string, number>; // `tempo_por_parte`: segundos de cada parte da ficha na tela
  screenSize?: string; // `tela`: largura x altura (lida da planilha; ao vivo, vem da tela no envio)
}

export interface PageBreakdown {
  page: string;
  visits: number;
  totalSeconds: number;
  sharePercent: number;
  uniqueVisitors: number;
}

export interface DaySummary {
  totalSeconds: number;
  awaySeconds: number;
  idleSeconds: number;
  totalEvents: number;
  uniquePages: number;
  uniqueVisitors: number;
  totalClicks: number;
  avgScrollPct: number;
  topPage: string | null;
  topPageSeconds: number;
  pageBreakdown: PageBreakdown[];
}
