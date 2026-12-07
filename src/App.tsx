import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Copy,
  Check,
  Download,
  RotateCcw,
  Search,
  RefreshCw,
  BookOpen,
  Calendar,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { ActivityLog, ActivityStatus, DayId, LayoutMode } from './types/monitoring';
import { CATALOG_BOOKS, type BookItem } from './data/books';
import { DEFAULT_CATALOG_FILTERS, type CatalogFiltersState } from './utils/catalog';
import {
  createSeedLogs,
  filterLogs,
  formatTimeOfDay,
  getDefaultTwoDayDates,
  normalizePageName,
  summarizeDayLogs,
} from './utils/monitoring';
import {
  buildExcelWorkbook,
  logsToTabularText,
  fetchSheetLogs,
} from './utils/spreadsheet';
import { LiveTrackerBar } from './components/LiveTrackerBar';
import { KpiComparisonStrip } from './components/KpiComparisonStrip';
import { DayPanel } from './components/DayPanel';
import { SpreadsheetModal } from './components/SpreadsheetModal';
import { AppsScriptModal } from './components/AppsScriptModal';
import { BookCatalogView } from './components/BookCatalogView';
import { IsbnLookupModal } from './components/IsbnLookupModal';
import {
  BookSpreadsheetModal,
  type SpreadsheetTargetDay,
} from './components/BookSpreadsheetModal';
import { formatPersonDisplay } from './utils/authorConnections';
import {
  enrichBookWithLookup,
  isTitleCompatible,
} from './utils/bookSpreadsheet';
import { lookupBookByIsbn } from './utils/isbnLookup';
import { sendLogsToSheet, sentKey } from './utils/logSender';import { STATIC_SITE } from './utils/site';

const STORAGE_KEY = 'monitor_pesquisa_logs_v1';
const BOOKS_DAY1_STORAGE_KEY = 'monitor_pesquisa_books_day1_v1';
const BOOKS_DAY2_STORAGE_KEY = 'monitor_pesquisa_books_day2_v1';
const LEGACY_BOOKS_STORAGE_KEY = 'monitor_pesquisa_books_v1';
// Sem mexer o mouse, teclado ou tela por 1 minuto conta como "parado". Com 10 s, quem lia sem mexer
// o mouse (no computador) parava de contar tempo.
const IDLE_THRESHOLD_MS = 60000;

// Duas telas: o endereço normal é do participante; ".../#painel" é do pesquisador.
const isPanelHash = () => !STATIC_SITE && window.location.hash === '#painel';
// O participante não escolhe o dia: vem do link (".../?dia=2"); sem ele, Dia 1.
const dayFromUrl = (): DayId =>
  new URLSearchParams(window.location.search).get('dia') === '2' ? 'day2' : 'day1';
// shortcut: senha do .env.local embutida no navegador; só afasta curiosos, não é segurança. Trocar por login no servidor se os dados forem sensíveis.
// No site publicado a senha não entra no código (o painel nem existe lá).
const PANEL_PASSWORD = STATIC_SITE ? '' : String(import.meta.env.VITE_PAINEL_SENHA ?? '');
const PANEL_SESSION_KEY = 'monitor_painel_liberado';
// URL do Apps Script publicado (.env.local); sem ela, os logs ficam só no navegador.
const LOGS_SCRIPT_URL = String(import.meta.env.VITE_LOGS_SCRIPT_URL ?? '').trim();
const SENT_LOGS_KEY = 'monitor_logs_enviados';
// De onde o participante veio: o link do QR code leva "&origem=qr", o da etiqueta NFC "&origem=nfc".
// Sem o parâmetro, "link" (ex.: mandado por mensagem).
const ORIGIN_FROM_URL =
  (new URLSearchParams(window.location.search).get('origem') ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 20) || 'link';
// Código do participante: sorteado no próprio aparelho na primeira visita e guardado lá (nada a preencher).
// Não vem de nada da pessoa, então ninguém consegue saber quem ela é. O link não leva nome nem código,
// a não ser nos testes ("?p=teste-...").
const PARTICIPANT_CODE_KEY = 'monitor_codigo_v2';
const participantId = (): string => {
  const fromUrl = new URLSearchParams(window.location.search).get('p')?.trim().slice(0, 40) ?? '';
  if (/^teste/i.test(fromUrl)) return fromUrl;
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const random = `p_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try {
    localStorage.removeItem('monitor_participante'); // versões antigas
    localStorage.removeItem('monitor_codigo_v1');
    const saved = localStorage.getItem(PARTICIPANT_CODE_KEY) ?? '';
    if (/^p_[0-9a-f]{12}$/.test(saved)) return saved;
    localStorage.setItem(PARTICIPANT_CODE_KEY, random);
  } catch {
    // Sem armazenamento: código só desta visita
  }
  return random;
};

export default function App() {
  const { day1Date, day2Date } = useMemo(() => getDefaultTwoDayDates(), []);

  const [isPanel, setIsPanel] = useState(isPanelHash);
  const [panelUnlocked, setPanelUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(PANEL_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [panelPasswordInput, setPanelPasswordInput] = useState('');
  const [panelPasswordError, setPanelPasswordError] = useState(false);
  const isResearcher = isPanel && panelUnlocked;

  useEffect(() => {
    const onHash = () => setIsPanel(isPanelHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = isPanel ? 'Monitor de Atividade — Painel' : 'Catálogo do Acervo';
  }, [isPanel]);

  const [logs, setLogs] = useState<ActivityLog[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return createSeedLogs(day1Date, day2Date);
  });

  // Live tracker state
  const [isTracking, setIsTracking] = useState(true);
  const [liveStatus, setLiveStatus] = useState<ActivityStatus>('active');
  const [activeDay, setActiveDay] = useState<DayId>(dayFromUrl);
  const [visitorId, setVisitorId] = useState(() =>
    isPanelHash() ? 'sessao_atual' : participantId()
  );
  const [currentPage, setCurrentPage] = useState('Livro');
  const [currentSection, setCurrentSection] = useState('Sinopse');
  const [liveElapsedSeconds, setLiveElapsedSeconds] = useState(0);

  // Workspace & filter controls
  // Participante não usa livros guardados no aparelho (podiam ser de um catálogo antigo): espera o publicado.
  const [day1Books, setDay1Books] = useState<BookItem[]>(() => {
    if (!isPanelHash()) return [];
    try {
      const saved =
        localStorage.getItem(BOOKS_DAY1_STORAGE_KEY) ??
        localStorage.getItem(LEGACY_BOOKS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    // Participante não vê os livros de exemplo: espera o catálogo do servidor.
    return isPanelHash() ? CATALOG_BOOKS : [];
  });

  const [day2Books, setDay2Books] = useState<BookItem[]>(() => {
    if (!isPanelHash()) return [];
    try {
      const saved = localStorage.getItem(BOOKS_DAY2_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const activeBooks = activeDay === 'day1' ? day1Books : day2Books;
  const [workspaceView, setWorkspaceView] = useState<'catalog' | 'logs'>('catalog');
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFiltersState>(
    DEFAULT_CATALOG_FILTERS
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [pageFilter, setPageFilter] = useState('all');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('split');

  // Modals & feedback
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isBookImportOpen, setIsBookImportOpen] = useState(false);
  const [preloadedBookImport, setPreloadedBookImport] = useState<{
    books: BookItem[];
    sourceLabel?: string;
  } | null>(null);
  const [isScriptOpen, setIsScriptOpen] = useState(false);
  const [isIsbnOpen, setIsIsbnOpen] = useState(false);
  const [copiedSheets, setCopiedSheets] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Pergunta rápida: aparece uma vez por visita, depois de 1 min e meio de uso.
  const [questionState, setQuestionState] = useState<'waiting' | 'open' | 'done'>('waiting');

  // Optional Google Sheets polling
  const [sheetSyncUrl, setSheetSyncUrl] = useState('');
  const [syncIntervalSec, setSyncIntervalSec] = useState(0);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  const activeLogIdRef = useRef<string | null>(null);
  // Ordem das ações nesta visita e maior rolagem (%) desde a última ação.
  const stepRef = useRef(0);
  const maxScrollRef = useRef(0);
  const clickCountRef = useRef(0);
  const sessionLogIdsRef = useRef<Set<string>>(new Set());
  const lastActionRef = useRef('');
  const seenSinceOpenRef = useRef<Set<string>>(new Set());
  const seenInVisitRef = useRef<Set<string>>(new Set());
  const openedCountRef = useRef(0);
  const exitLogIdRef = useRef(`saida-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const lastActivityRef = useRef<number>(Date.now());
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
  }, []);

  // Persist logs & day-specific books to localStorage
  useEffect(() => {
    try {
      // No aparelho do participante fica só o que ainda não chegou à planilha (e o registro aberto agora).
      const toKeep = isPanel
        ? logs
        : logs.filter(
            (l) =>
              l.source === 'realtime' &&
              (l.id === activeLogIdRef.current || sentLogsRef.current[l.id] !== sentKey(l))
          );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toKeep));
    } catch {
      // Ignore quota errors
    }
  }, [logs, isPanel]);

  // Só o painel guarda os livros no aparelho; o participante apaga cópias antigas.
  useEffect(() => {
    try {
      if (!isPanel) {
        [BOOKS_DAY1_STORAGE_KEY, BOOKS_DAY2_STORAGE_KEY, LEGACY_BOOKS_STORAGE_KEY].forEach((k) => localStorage.removeItem(k));
        return;
      }
      localStorage.setItem(BOOKS_DAY1_STORAGE_KEY, JSON.stringify(day1Books));
    } catch {
      // Ignore quota errors
    }
  }, [day1Books, isPanel]);

  useEffect(() => {
    try {
      if (isPanel) localStorage.setItem(BOOKS_DAY2_STORAGE_KEY, JSON.stringify(day2Books));
    } catch {
      // Ignore quota errors
    }
  }, [day2Books, isPanel]);

  // Catálogo no servidor. Participante: só lê. Painel: lê ao entrar (o servidor manda) e grava cada mudança.
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  useEffect(() => {
    if (isPanel && !panelUnlocked) return;
    setCatalogLoaded(false);
    let cancelled = false;
    // Site publicado: só o arquivo do dia do link (metade do tamanho); sem ele (publicação antiga), o catálogo inteiro.
    const load = STATIC_SITE
      ? fetch(`catalogo-dia${activeDay === 'day2' ? 2 : 1}.json`, { cache: 'no-cache' }).then((res) =>
          res.ok ? res : fetch('catalogo.json', { cache: 'no-cache' })
        )
      : fetch('/api/catalog', { cache: 'no-cache' });
    load
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { day1?: BookItem[]; day2?: BookItem[]; updatedAt?: string | null } | null) => {
        if (cancelled || !data || !Array.isArray(data.day1) || !Array.isArray(data.day2)) return;
        // Servidor nunca gravou (sem catálogo salvo): o painel sobe os dele. Um catálogo salvo vazio vale (foi limpo).
        if (!data.updatedAt && isPanel) return;
        setDay1Books(data.day1);
        setDay2Books(data.day2);
      })
      .catch(() => {
        // Sem servidor: fica o que estava salvo no aparelho
      })
      .finally(() => {
        if (!cancelled) setCatalogLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isPanel, panelUnlocked]);

  const lastCatalogSaveRef = useRef(Date.now());
  useEffect(() => {
    if (!isPanel || !panelUnlocked || !catalogLoaded) return;
    // Espera as mudanças pararem (a busca nos portais completa vários livros seguidos),
    // mas grava pelo menos a cada 20 s, para não perder a busca se o painel fechar no meio.
    const waited = Date.now() - lastCatalogSaveRef.current;
    const timer = window.setTimeout(() => {
      lastCatalogSaveRef.current = Date.now();
      fetch('/api/catalog', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-painel-senha': PANEL_PASSWORD },
        body: JSON.stringify({ day1: day1Books, day2: day2Books }),
      })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
        })
        .catch(() => showNotice('Não consegui salvar o catálogo no servidor; os celulares não vão ver esta mudança.'));
    }, waited > 20000 ? 0 : 1500);
    return () => window.clearTimeout(timer);
  }, [day1Books, day2Books, isPanel, panelUnlocked, catalogLoaded, showNotice]);

  // CDD 869: busca no servidor a nacionalidade dos autores ainda sem ela (BR = brasileira, PT = portuguesa).
  // Os nomes já buscados ficam guardados no servidor (data/autores.json); uma troca no meio só refaz o pedido.
  // Também pergunta de novo, uma vez por abertura do painel, os que ficaram sem (''): o servidor responde do cache.
  const askedNationalityRef = useRef(new Set<string>());
  useEffect(() => {
    if (!isPanel || !panelUnlocked || !catalogLoaded) return;
    const firstAuthor = (b: BookItem) => formatPersonDisplay(b.authors.split(';')[0] ?? '');
    const pending = [...day1Books, ...day2Books].filter(
      (b) => !b.authorNationality && /^[A-Za-z]*\s*869/.test(b.classification.trim())
    );
    const names = [...new Set(pending.map(firstAuthor).filter(Boolean))].filter(
      (n) => !askedNationalityRef.current.has(n)
    );
    if (names.length === 0) return;
    names.forEach((n) => askedNationalityRef.current.add(n));
    // A resposta vale mesmo se a lista mudou no meio (a busca de capas muda a toda hora): aplica pelo nome.
    fetch('/api/author-nationality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-painel-senha': PANEL_PASSWORD },
      body: JSON.stringify({ names }),
    })
      .then((res) => (res.ok ? res.json() : {}))
      .then((found: Record<string, 'BR' | 'PT' | ''>) => {
        if (Object.keys(found).length === 0) return;
        const update = (b: BookItem) => {
          const nat = found[firstAuthor(b)];
          return !b.authorNationality && nat !== undefined && nat !== b.authorNationality;
        };
        // Só troca a lista se algum livro mudou (senão o efeito rodaria de novo sem parar).
        const apply = (books: BookItem[]) =>
          books.some(update)
            ? books.map((b) => (update(b) ? { ...b, authorNationality: found[firstAuthor(b)] } : b))
            : books;
        setDay1Books(apply);
        setDay2Books(apply);
      })
      .catch(() => {
        // Sem internet: fica "Literatura em língua portuguesa" até a próxima vez
        names.forEach((n) => askedNationalityRef.current.delete(n));
      });
  }, [day1Books, day2Books, isPanel, panelUnlocked, catalogLoaded]);

  // "Publicar site": grava o catálogo atual e pede ao servidor os arquivos do site (e o envio ao GitHub).
  const [publishInfo, setPublishInfo] = useState<{ running: boolean; done: number; total: number } | null>(null);
  const handlePublish = async () => {
    const headers = { 'Content-Type': 'application/json', 'x-painel-senha': PANEL_PASSWORD };
    try {
      await fetch('/api/catalog', { method: 'PUT', headers, body: JSON.stringify({ day1: day1Books, day2: day2Books }) });
      const res = await fetch('/api/publish', { method: 'POST', headers });
      let st = await res.json();
      if (!res.ok) throw new Error(st.error);
      setPublishInfo(st);
      while (st.running) {
        await new Promise((r) => setTimeout(r, 2000));
        st = await (await fetch('/api/publish')).json();
        setPublishInfo(st);
      }
      showNotice(st.message);
    } catch (err) {
      showNotice(`Não consegui publicar: ${err instanceof Error && err.message ? err.message : 'o servidor não respondeu.'}`);
    } finally {
      setPublishInfo(null);
    }
  };

  const createLiveLogEntry = useCallback(
    (day: DayId, page: string, section: string, action: string, extra?: Partial<ActivityLog>): string => {
      // Segurança: participante sem código não registra nada.
      if (!isPanel && !visitorId.trim()) return '';
      const id = `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date();
      const entry: ActivityLog = {
        id,
        day,
        date: day === 'day1' ? day1Date : day2Date,
        startedAt: formatTimeOfDay(now),
        visitorId: visitorId.trim() || 'sessao_atual',
        condition: day === 'day1' ? 'dia1_alta_densidade' : 'dia2_media_densidade',
        page: normalizePageName(page),
        action,
        section: section || '-',
        activeSeconds: 0,
        awaySeconds: 0,
        idleSeconds: 0,
        maxScrollPct: 0,
        clicks: 0,
        step: ++stepRef.current,
        cameFrom: lastActionRef.current || 'início da visita',
        // Capas vistas na lista desde o último livro aberto (zera a cada livro aberto).
        booksSeen: action === 'Abriu livro' ? seenSinceOpenRef.current.size : undefined,
        partTimes: {},
        coversSeen: {},
        ...extra,
        itemsOpened: (openedCountRef.current += action === 'Abriu livro' ? 1 : 0),
        origin: ORIGIN_FROM_URL,
        device: /Mobi|Android|iPhone/i.test(navigator.userAgent)
          ? 'celular'
          : 'computador',
        status: 'active',
        source: 'realtime',
      };

      const label = `${action} · ${entry.page}`;
      const previousId = activeLogIdRef.current;
      setLogs((prev) => [
        entry,
        ...prev.map((item) => {
          const closed =
            item.status === 'active' || item.status === 'idle' || item.status === 'away'
              ? { ...item, status: 'completed' as const }
              : item;
          return item.id === previousId ? { ...closed, nextAction: label } : closed;
        }),
      ]);
      lastActionRef.current = label;
      if (action === 'Abriu livro') seenSinceOpenRef.current = new Set();

      activeLogIdRef.current = id;
      sessionLogIdsRef.current.add(id);
      maxScrollRef.current = 0;
      clickCountRef.current = 0;
      return id;
    },
    [day1Date, day2Date, visitorId, isPanel]
  );

  // Initialize first live entry when tracking starts if none exists
  useEffect(() => {
    if (isTracking && !activeLogIdRef.current) {
      // Quem entra no site cai na lista do catálogo (não numa ficha de livro).
      createLiveLogEntry(activeDay, 'Catálogo', 'Lista de livros', 'Abriu a página');
    }
  }, [isTracking, activeDay, createLiveLogEntry]);

  // Listen to browser visibility & user activity (matching user's PESQUISA logic)
  useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      if (!document.hidden && isTracking) {
        setLiveStatus('active');
      }
    };

    const handleVisibility = () => {
      if (!isTracking) return;
      if (document.hidden) {
        setLiveStatus('away');
      } else {
        lastActivityRef.current = Date.now();
        setLiveStatus('active');
      }
    };

    const events = ['pointermove', 'keydown', 'scroll', 'click', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isTracking]);

  // Cliques reais: cada clique conta na ação que está aberta. O clique que abre um livro conta no livro
  // (o React cria o registro novo antes deste ouvinte, que fica na janela).
  useEffect(() => {
    const onClick = () => {
      const activeId = activeLogIdRef.current;
      if (!activeId) return;
      const count = ++clickCountRef.current;
      setLogs((prev) => prev.map((log) => (log.id === activeId ? { ...log, clicks: count } : log)));
    };
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, []);

  // Real-time 1s tick
  useEffect(() => {
    if (!isTracking) return;

    // Aba escondida: o navegador espaça o timer (até 1x/min), então soma o tempo real passado.
    let lastTick = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.floor((now - lastTick) / 1000);
      if (elapsed < 1) return;
      lastTick += elapsed * 1000;
      const hidden = document.hidden;
      const isIdle = !hidden && now - lastActivityRef.current >= IDLE_THRESHOLD_MS;
      const nextStatus: ActivityStatus = hidden ? 'away' : isIdle ? 'idle' : 'active';
      setLiveStatus(nextStatus);

      if (nextStatus === 'active') {
        setLiveElapsedSeconds((s) => s + elapsed);
      }

      const activeId = activeLogIdRef.current;
      if (!activeId) return;
      // Até onde a pessoa já viu da página (100% quando ela cabe inteira na tela).
      const doc = document.documentElement;
      const seenPct = Math.min(100, Math.round(((window.scrollY + window.innerHeight) / Math.max(1, doc.scrollHeight)) * 100));
      maxScrollRef.current = Math.max(maxScrollRef.current, seenPct);
      const scrollPct = maxScrollRef.current;

      // O que está na tela agora: capas da lista (metade visível) e partes da ficha (que ocupam a tela).
      const viewH = window.innerHeight;
      const visiblePx = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { px: Math.max(0, Math.min(r.bottom, viewH) - Math.max(r.top, 0)), h: r.height };
      };
      const coversOnScreen: string[] = [];
      if (!hidden) {
        document.querySelectorAll('[data-livro-na-lista]').forEach((el) => {
          const { px, h } = visiblePx(el);
          if (h > 0 && px >= h / 2) {
            const id = el.getAttribute('data-livro-na-lista')!;
            if (nextStatus === 'active') coversOnScreen.push(el.getAttribute('data-titulo') || id);
            seenSinceOpenRef.current.add(id);
            seenInVisitRef.current.add(id);
          }
        });
      }
      const partsOnScreen =
        nextStatus === 'active'
          ? [...new Set([...document.querySelectorAll('[data-parte]')].filter((el) => {
              // Seção fechada (só o título na tela) não está sendo lida.
              if (el.querySelector(':scope > button[aria-expanded="false"]')) return false;
              const { px, h } = visiblePx(el);
              return h > 0 && (px >= viewH * 0.4 || px >= h * 0.6);
            }).map((el) => el.getAttribute('data-parte')!))]
          : [];

      setLogs((prev) =>
        prev.map((log) => {
          if (log.id !== activeId) return log;
          const partTimes = { ...(log.partTimes ?? {}) };
          partsOnScreen.forEach((name) => (partTimes[name] = (partTimes[name] ?? 0) + elapsed));
          const coversSeen = { ...(log.coversSeen ?? {}) };
          coversOnScreen.forEach((name) => (coversSeen[name] = (coversSeen[name] ?? 0) + elapsed));
          return {
            ...log,
            partTimes,
            coversSeen,
            status: nextStatus,
            activeSeconds:
              nextStatus === 'active' ? log.activeSeconds + elapsed : log.activeSeconds,
            awaySeconds:
              nextStatus === 'away' ? log.awaySeconds + elapsed : log.awaySeconds,
            idleSeconds:
              nextStatus === 'idle' ? log.idleSeconds + elapsed : log.idleSeconds,
            maxScrollPct: Math.max(log.maxScrollPct, scrollPct),
          };
        })
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isTracking]);

  // Envio dos logs do participante para a planilha. O painel não envia (os testes do pesquisador não sujam a planilha).
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const sentLogsRef = useRef<Record<string, string>>(
    (() => {
      try {
        return JSON.parse(localStorage.getItem(SENT_LOGS_KEY) || '{}');
      } catch {
        return {};
      }
    })()
  );

  const flushLogs = useCallback(
    (includeLive: boolean) => {
      if (!LOGS_SCRIPT_URL || isPanel) return;
      const sent = sentLogsRef.current;
      const pending = logsRef.current.filter(
        (l) =>
          l.source === 'realtime' &&
          // A ação em andamento vai uma vez logo que começa (para não sumir se o celular fechar) e de novo ao terminar.
          (includeLive || l.id !== activeLogIdRef.current || !(l.id in sent)) &&
          sent[l.id] !== sentKey(l)
      );
      if (pending.length === 0) return;
      sendLogsToSheet(LOGS_SCRIPT_URL, pending);
      pending.forEach((l) => (sent[l.id] = sentKey(l)));
      try {
        localStorage.setItem(SENT_LOGS_KEY, JSON.stringify(sent));
      } catch {
        // Ignore quota errors
      }
    },
    [isPanel]
  );

  // Registro fechado (trocou de página, pausou) vai na hora.
  useEffect(() => flushLogs(false), [logs, flushLogs]);

  // O registro aberto vai ao esconder/fechar a aba e a cada minuto, para não perder se o aparelho desligar.
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) flushLogs(true);
    };
    // Ao fechar o site: uma linha "Saiu do site" com o total da visita. Mesmo id na visita: reenviar só atualiza.
    const onPageHide = () => {
      flushLogs(true);
      const live = logsRef.current.find((l) => l.id === activeLogIdRef.current);
      if (!LOGS_SCRIPT_URL || isPanel || !live) return;
      const visit = logsRef.current.filter((l) => sessionLogIdsRef.current.has(l.id));
      const total = (key: 'activeSeconds' | 'awaySeconds' | 'idleSeconds' | 'clicks') =>
        visit.reduce((sum, l) => sum + l[key], 0);
      sendLogsToSheet(LOGS_SCRIPT_URL, [
        {
          ...live,
          id: exitLogIdRef.current,
          startedAt: formatTimeOfDay(new Date()),
          action: 'Saiu do site',
          cameFrom: lastActionRef.current,
          nextAction: 'fora do site',
          itemsOpened: openedCountRef.current,
          booksSeen: seenInVisitRef.current.size,
          partTimes: {},
          coversSeen: {},
          section: `${visit.length} ações nesta visita`,
          activeSeconds: total('activeSeconds'),
          awaySeconds: total('awaySeconds'),
          idleSeconds: total('idleSeconds'),
          clicks: total('clicks'),
          maxScrollPct: 0,
          step: stepRef.current + 1,
          status: 'completed',
        },
      ]);
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);
    const timer = window.setInterval(() => flushLogs(true), 60000);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      window.clearInterval(timer);
    };
  }, [flushLogs, isPanel]);

  // Google Sheets periodic sync if configured
  const syncFromGoogleSheet = useCallback(
    async (url: string, silent = false) => {
      try {
        const { logs: parsed } = await fetchSheetLogs(url, day1Date, day2Date);
        if (parsed.length > 0) {
          // Mantém o log ao vivo: sem ele o relógio para de gravar até trocar de página.
          setLogs((prev) => {
            const live = prev.find((l) => l.id === activeLogIdRef.current);
            return live ? [live, ...parsed.filter((l) => l.id !== live.id)] : parsed;
          });
          setLastSyncTime(formatTimeOfDay(new Date()));
          if (!silent) showNotice(`Sincronizado com Google Sheets (${parsed.length} registros).`);
        }
      } catch {
        if (!silent) showNotice('Falha ao atualizar do Google Sheets.');
      }
    },
    [day1Date, day2Date, showNotice]
  );

  useEffect(() => {
    if (!sheetSyncUrl || syncIntervalSec <= 0) return;
    const timer = window.setInterval(() => {
      syncFromGoogleSheet(sheetSyncUrl, true);
    }, syncIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [sheetSyncUrl, syncIntervalSec, syncFromGoogleSheet]);

  const handleToggleTracking = () => {
    if (isTracking) {
      setIsTracking(false);
      setLogs((prev) =>
        prev.map((log) =>
          log.id === activeLogIdRef.current ? { ...log, status: 'completed' } : log
        )
      );
      activeLogIdRef.current = null;
    } else {
      lastActivityRef.current = Date.now();
      setLiveStatus('active');
      setIsTracking(true);
      createLiveLogEntry(activeDay, currentPage, currentSection, 'Abriu a página');
    }
  };

  const handleChangeDay = (nextDay: DayId) => {
    setActiveDay(nextDay);
    const nextList = nextDay === 'day1' ? day1Books : day2Books;
    if (selectedBookId && !nextList.some((b) => b.id === selectedBookId)) {
      setSelectedBookId(null);
    }
    const defaultSec = nextDay === 'day1' ? 'Sinopse' : 'Painel do autor';
    setCurrentSection(defaultSec);
    if (isTracking) {
      createLiveLogEntry(nextDay, currentPage, defaultSec, 'Abriu a página');
    }
  };

  const updateBookInLists = useCallback(
    (bookId: string, updater: (book: BookItem) => BookItem) => {
      setDay1Books((prev) => prev.map((b) => (b.id === bookId ? updater(b) : b)));
      setDay2Books((prev) => prev.map((b) => (b.id === bookId ? updater(b) : b)));
    },
    []
  );

  const enrichImportedBooks = useCallback(
    async (importedBooks: BookItem[]) => {
      if (importedBooks.length === 0) return;
      let enrichedCount = 0;
      let quotaHit = false;
      const queue = [...importedBooks];
      const concurrency = 3;

      const worker = async () => {
        while (queue.length > 0) {
          const book = queue.shift();
          if (!book) break;
          const hasIsbn = Boolean(book.isbn && book.isbn !== 'Não informado');
          const titleAuthorQuery = [
            book.title && !book.title.startsWith('ISBN ') ? book.title : '',
            book.authors && book.authors !== 'Autor não informado'
              ? formatPersonDisplay(book.authors.split(';')[0] ?? '')
              : '',
          ]
            .filter(Boolean)
            .join(' ')
            .trim();

          if (!hasIsbn && !titleAuthorQuery) {
            updateBookInLists(book.id, (b) => ({ ...b, enrichmentPending: false }));
            continue;
          }

          // Título e autor do catálogo: o servidor usa para buscar a sinopse na API atual do Google Books.
          const hints = { title: book.title, author: (book.authors ?? '').split(';')[0] };
          let v1Status: string | undefined;
          let matchedBook: BookItem | null = null;
          if (hasIsbn) {
            try {
              const res = await lookupBookByIsbn(book.isbn, hints);
              v1Status = res.googleV1Status;
              if (isTitleCompatible(book.title, res.book.title)) {
                matchedBook = res.book;
              }
            } catch {
              // Fall back to title + author query
            }
          }

          if (!matchedBook && titleAuthorQuery && v1Status !== 'quota') {
            try {
              const res = await lookupBookByIsbn(titleAuthorQuery, v1Status ? undefined : hints);
              v1Status ??= res.googleV1Status;
              if (isTitleCompatible(book.title, res.book.title)) {
                matchedBook = res.book;
              }
            } catch {
              // Leave spreadsheet record intact
            }
          }

          if (v1Status === 'quota') {
            // Cota do dia acabou: este livro e os seguintes ficam para a próxima vez que o painel abrir.
            quotaHit = true;
            queue.length = 0;
            break;
          }
          const checked = v1Status === 'off' ? {} : { googleV1Checked: true };

          if (matchedBook) {
            updateBookInLists(book.id, (current) => ({
              ...enrichBookWithLookup(current, matchedBook),
              ...checked,
            }));
            enrichedCount += 1;
          } else {
            updateBookInLists(book.id, (b) => ({ ...b, enrichmentPending: false, ...checked }));
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, importedBooks.length) }, () => worker())
      );

      if (quotaHit) {
        showNotice(
          `A cota do dia do Google Books acabou (${enrichedCount} livro(s) completados). O resto continua quando o painel abrir de novo amanhã.`
        );
      } else if (enrichedCount > 0) {
        showNotice(
          `Dados faltantes e capas preenchidos automaticamente para ${enrichedCount} livro(s).`
        );
      }
    },
    [showNotice, updateBookInLists]
  );

  // Ao abrir o painel, retoma a busca dos livros que ficaram pendentes (painel fechado ou recarregado no meio)
  // e busca de novo, uma vez, os que ainda estão sem resumo ou sem capa (agora com a API atual do Google Books).
  const resumedEnrichmentRef = useRef(false);
  useEffect(() => {
    if (!isPanel || !panelUnlocked || !catalogLoaded || resumedEnrichmentRef.current) return;
    resumedEnrichmentRef.current = true;
    const seen = new Set<string>();
    const pending = [...day1Books, ...day2Books].filter((b) => {
      const missing =
        !b.coverUrl ||
        b.summarySource === 'Planilha Importada' ||
        (b.summary ?? '').startsWith('Resumo não disponível');
      if (seen.has(b.id) || !(b.enrichmentPending || (missing && !b.googleV1Checked))) return false;
      seen.add(b.id);
      return true;
    });
    if (pending.length === 0) return;
    showNotice(`Buscando capa e resumo de ${pending.length} livro(s) que ainda estão sem eles...`);
    void enrichImportedBooks(pending);
  }, [isPanel, panelUnlocked, catalogLoaded, day1Books, day2Books, enrichImportedBooks, showNotice]);

  const handleVisitPage = (page: string, sectionOverride?: string) => {
    const normalized = normalizePageName(page);
    setCurrentPage(normalized);
    const nextSection = sectionOverride ?? currentSection;
    if (sectionOverride) setCurrentSection(sectionOverride);
    lastActivityRef.current = Date.now();
    if (!isTracking) setIsTracking(true);
    setLiveStatus('active');
    createLiveLogEntry(activeDay, normalized, nextSection, 'Visitou página');
  };

  const handleChangeSection = (section: string) => {
    setCurrentSection(section);
    lastActivityRef.current = Date.now();
    if (isTracking) {
      createLiveLogEntry(activeDay, currentPage, section, 'Ficou em');
    }
  };

  useEffect(() => {
    if (!isResearcher && questionState === 'waiting' && liveElapsedSeconds >= 90) setQuestionState('open');
  }, [isResearcher, questionState, liveElapsedSeconds]);

  const handleTrackCatalogEvent = (
    action: string,
    page: string,
    section: string,
    extra?: { openedFrom?: string }
  ) => {
    const normalized = normalizePageName(page);
    setCurrentPage(normalized);
    setCurrentSection(section);
    lastActivityRef.current = Date.now();
    if (!isTracking) setIsTracking(true);
    setLiveStatus('active');
    createLiveLogEntry(activeDay, normalized, section, action, extra);
  };

  const handleResetSession = () => {
    setLiveElapsedSeconds(0);
    lastActivityRef.current = Date.now();
    if (isTracking) {
      createLiveLogEntry(activeDay, currentPage, currentSection, 'Nova sessão');
    }
  };

  const handleDeleteLog = (id: string) => {
    if (activeLogIdRef.current === id) {
      activeLogIdRef.current = null;
    }
    setLogs((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearDay = (day: DayId) => {
    activeLogIdRef.current = null;
    setLogs((prev) => prev.filter((item) => item.day !== day));
    showNotice(`Registros do ${day === 'day1' ? 'Dia 1' : 'Dia 2'} removidos.`);
  };

  const handleStartTrackingDay = (day: DayId) => {
    setActiveDay(day);
    setIsTracking(true);
    setLiveStatus('active');
    lastActivityRef.current = Date.now();
    createLiveLogEntry(day, currentPage, currentSection, 'Abriu a página');
  };

  const handleExportExcel = () => {
    const wb = buildExcelWorkbook(logs, day1Date, day2Date);
    XLSX.writeFile(wb, 'monitoramento_logs_2_dias.xlsx');
    showNotice('Arquivo Excel (.xlsx) exportado com as abas Dia 1, Dia 2 e Resumo.');
  };

  const handleExportCsv = () => {
    const csv = logsToTabularText(logs, ',');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'monitoramento_logs_2_dias.csv';
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Arquivo .csv exportado.');
  };

  const handleCopyForGoogleSheets = async () => {
    const tsv = logsToTabularText(logs, '\t');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopiedSheets(true);
      showNotice('Tabela copiada! Abra o Google Sheets e pressione Ctrl+V.');
      setTimeout(() => setCopiedSheets(false), 2500);
    } catch {
      showNotice('Não foi possível acessar a área de transferência.');
    }
  };

  const handleImportLogs = (
    imported: ActivityLog[],
    mode: 'replace' | 'merge',
    sourceLabel: string
  ) => {
    if (mode === 'replace') {
      activeLogIdRef.current = null;
      setLogs(imported);
    } else {
      setLogs((prev) => [...imported, ...prev]);
    }
    showNotice(`${imported.length} registros importados de "${sourceLabel}".`);
  };

  const handleRestoreSeed = () => {
    activeLogIdRef.current = null;
    setLogs(createSeedLogs(day1Date, day2Date));
    setSearchQuery('');
    setPageFilter('all');
    showNotice('Dados de exemplo restaurados.');
  };

  // Filtered logs & summaries
  const availablePages = useMemo(() => {
    const set = new Set<string>(['Livro', 'Autor', 'Gênero']);
    logs.forEach((l) => set.add(l.page));
    return Array.from(set);
  }, [logs]);

  const day1AllLogs = useMemo(() => logs.filter((l) => l.day === 'day1'), [logs]);
  const day2AllLogs = useMemo(() => logs.filter((l) => l.day === 'day2'), [logs]);

  const day1Filtered = useMemo(
    () => filterLogs(logs, searchQuery, 'day1', pageFilter),
    [logs, searchQuery, pageFilter]
  );
  const day2Filtered = useMemo(
    () => filterLogs(logs, searchQuery, 'day2', pageFilter),
    [logs, searchQuery, pageFilter]
  );

  const day1Summary = useMemo(() => summarizeDayLogs(day1AllLogs), [day1AllLogs]);
  const day2Summary = useMemo(() => summarizeDayLogs(day2AllLogs), [day2AllLogs]);

  if (isPanel && !panelUnlocked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (PANEL_PASSWORD && panelPasswordInput === PANEL_PASSWORD) {
              try {
                sessionStorage.setItem(PANEL_SESSION_KEY, '1');
              } catch {
                // Sem sessionStorage: libera só nesta aba aberta.
              }
              setPanelUnlocked(true);
            } else {
              setPanelPasswordError(true);
            }
          }}
          className="w-full max-w-sm bg-white shadow-xs p-6 space-y-4"
        >
          <h1 className="text-2xl text-slate-800">Painel do pesquisador</h1>
          {!PANEL_PASSWORD ? (
            <p role="alert" className="text-sm text-red-700">
              Senha não configurada. Defina VITE_PAINEL_SENHA no arquivo .env.local e reinicie o servidor.
            </p>
          ) : (
            <>
              <label htmlFor="painel-senha" className="block text-sm font-bold text-slate-800">
                Senha
              </label>
              <input
                id="painel-senha"
                type="password"
                autoComplete="current-password"
                value={panelPasswordInput}
                onChange={(e) => {
                  setPanelPasswordInput(e.target.value);
                  setPanelPasswordError(false);
                }}
                className="w-full h-11 px-3 bg-slate-50 border-b border-slate-300 text-slate-900 focus:outline-none focus:border-blue-700"
              />
              {panelPasswordError && (
                <p role="alert" className="text-sm text-red-700">
                  Senha incorreta.
                </p>
              )}
              <button
                type="submit"
                className="w-full h-11 uppercase text-white bg-blue-700 hover:bg-blue-600 cursor-pointer"
              >
                Entrar
              </button>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Cabeçalho no estilo do catálogo BNWeb: faixa cinza, nome à esquerda e busca grande sublinhada */}
      <header className="bg-slate-50 md:sticky md:top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-10 min-h-16 md:h-20 py-2 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-8 gap-y-2">
          <button
            type="button"
            onClick={() => setWorkspaceView('catalog')}
            className="text-left leading-none uppercase font-serif text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {/* O participante não vê que está sendo monitorado */}
            <span className="block text-base sm:text-lg font-bold tracking-wide">
              {isResearcher ? 'Monitor de' : 'Catálogo do'}
            </span>
            <span className="block text-base sm:text-lg font-bold tracking-wide">
              {isResearcher ? 'Atividade' : 'Acervo'}
            </span>
          </button>

          <div className="order-last md:order-none w-full md:w-auto md:flex-1 md:max-w-xl relative">
            <Search
              className="w-6 h-6 sm:w-7 sm:h-7 text-slate-500 absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Pesquisar no catálogo por título, autor, código ou ISBN"
              value={catalogFilters.query}
              onChange={(e) => {
                setCatalogFilters({ ...catalogFilters, query: e.target.value });
                setSelectedBookId(null);
                setWorkspaceView('catalog');
              }}
              placeholder="Pesquisar..."
              className="w-full h-11 md:h-12 pl-10 sm:pl-12 pr-2 text-lg sm:text-2xl bg-transparent border-b border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
            />
          </div>

          {isResearcher && (
          <>
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-5 text-sm text-slate-600"
          >
            <button
              type="button"
              onClick={() => setWorkspaceView('catalog')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'catalog'
                  ? 'text-blue-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkspaceView('logs');
                setLayoutMode('split');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                workspaceView === 'logs'
                  ? 'text-blue-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Logs (2 Dias)
            </button>
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Planilha
            </button>
            <button
              type="button"
              onClick={() => setIsScriptOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Conectar Script
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishInfo !== null}
              title="Atualiza o site dos participantes (GitHub Pages) com o catálogo atual"
              className="inline-flex items-center px-3.5 sm:px-4 min-h-[40px] sm:min-h-0 sm:py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {publishInfo ? `Publicando ${publishInfo.done}/${publishInfo.total}` : 'Publicar site'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 min-h-[40px] sm:min-h-0 sm:py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl sm:rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>Exportar Excel</span>
            </button>
          </div>
          </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-10 pt-4 pb-24 md:pb-8 space-y-4 sm:space-y-5">
        {/* Trilha no estilo BNWeb: Home / página atual (no celular do leitor só ocupa espaço) */}
        <div className={`${isResearcher ? 'flex' : 'hidden sm:flex'} flex-col sm:flex-row sm:items-center justify-between gap-2`}>
          <div>
            <h1 className="text-sm text-slate-900">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceView('catalog');
                  setSelectedBookId(null);
                }}
                className="hover:underline cursor-pointer"
              >
                Home
              </button>
              <span className="mx-3 text-slate-400" aria-hidden="true">/</span>
              {!isResearcher
                ? 'Pesquisa'
                : workspaceView === 'catalog'
                  ? 'Catálogo Monitorado — Dia 1 e Dia 2'
                  : 'Monitoramento de Atividade e Páginas em 2 Dias'}
            </h1>
            <p className="sr-only" hidden={!isResearcher}>
              {workspaceView === 'catalog'
                ? 'Filtros compartilhados entre Dia 1 e Dia 2 com registro automático de tempo ativo e abertura de detalhes.'
                : 'Compare o tempo ativo e a navegação entre Dia 1 e Dia 2 com saída direta para Excel e Google Sheets.'}
            </p>
          </div>

          {isResearcher && (
            <p className="text-xs text-slate-600">
              Links do participante:{' '}
              <a href="/?dia=1" target="_blank" rel="noopener" className="text-blue-700 hover:underline">
                Dia 1
              </a>
              {' · '}
              <a href="/?dia=2" target="_blank" rel="noopener" className="text-blue-700 hover:underline">
                Dia 2
              </a>
            </p>
          )}

          {notice && (
            <div
              role="status"
              className="text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 px-3 py-2 rounded-lg"
            >
              {notice}
            </div>
          )}
        </div>

        {!isResearcher && questionState === 'open' && (
          <div
            role="dialog"
            aria-label="Pergunta rápida"
            className="fixed inset-x-3 bottom-3 z-50 sm:left-auto sm:right-4 sm:w-80 bg-white border border-slate-200 shadow-lg rounded-xl p-4"
          >
            <p className="text-sm font-medium text-slate-900">Achou algum livro que te interessou?</p>
            <div className="mt-3 flex gap-2">
              {['Sim', 'Mais ou menos', 'Não'].map((answer) => (
                <button
                  key={answer}
                  type="button"
                  onClick={() => {
                    setQuestionState('done');
                    handleTrackCatalogEvent('Respondeu pergunta', currentPage, answer);
                  }}
                  className="flex-1 text-sm py-2 rounded-lg border border-slate-300 hover:bg-slate-50 cursor-pointer"
                >
                  {answer}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setQuestionState('done');
                handleTrackCatalogEvent('Pulou pergunta', currentPage, '-');
              }}
              className="mt-2 w-full text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Agora não
            </button>
          </div>
        )}

        {!isPanel && !catalogLoaded ? (
          <div role="status" className="flex flex-col items-center justify-center gap-3 py-24 text-slate-600">
            <span className="w-8 h-8 border-2 border-slate-300 border-t-blue-700 rounded-full animate-spin" aria-hidden="true" />
            <span className="text-sm">Carregando o catálogo...</span>
          </div>
        ) : workspaceView === 'catalog' || !isResearcher ? (
          <BookCatalogView
            participantView={!isResearcher}
            books={activeBooks}
            activeDay={activeDay}
            isTracking={isTracking}
            liveStatus={liveStatus}
            liveElapsedSeconds={liveElapsedSeconds}
            filters={catalogFilters}
            selectedBookId={selectedBookId}
            onSelectBook={setSelectedBookId}
            onChangeDay={handleChangeDay}
            onToggleTracking={handleToggleTracking}
            onChangeFilters={setCatalogFilters}
            onTrackCatalogEvent={handleTrackCatalogEvent}
            onOpenIsbnLookup={() => setIsIsbnOpen(true)}
            onSaveSamplePdf={(bookId, pdfUrl) => {
              updateBookInLists(bookId, (b) => ({ ...b, samplePdfUrl: pdfUrl }));
              showNotice(
                pdfUrl
                  ? 'PDF de introdução anexado ao livro.'
                  : 'PDF de introdução removido do livro.'
              );
            }}
            onUpdateCover={(bookId, coverUrl, autoSource) => {
              updateBookInLists(bookId, (b) => ({
                ...b,
                coverUrl,
                coverSource: autoSource ?? (coverUrl ? 'Personalizada' : b.coverSource),
              }));
              // Capa achada pelo dossiê não é ação do usuário: sem aviso.
              if (!autoSource) {
                showNotice(coverUrl ? 'Capa do livro atualizada com sucesso.' : 'Capa removida.');
              }
            }}
            onClearDayBooks={(day) => {
              if (day === 'day1') {
                setDay1Books([]);
              } else {
                setDay2Books([]);
              }
              setSelectedBookId(null);
              showNotice(`Planilha do ${day === 'day1' ? 'Dia 1' : 'Dia 2'} limpa.`);
            }}
            onRestoreDay1Seed={() => {
              setDay1Books(CATALOG_BOOKS);
              setSelectedBookId(null);
              showNotice('Livros de exemplo restaurados no Dia 1.');
            }}
            onOpenBookImport={() => setIsBookImportOpen(true)}
          />
        ) : (
          <>

        {/* Real-Time Tracker */}
        <LiveTrackerBar
          isTracking={isTracking}
          liveStatus={liveStatus}
          activeDay={activeDay}
          visitorId={visitorId}
          currentPage={currentPage}
          currentSection={currentSection}
          liveElapsedSeconds={liveElapsedSeconds}
          onToggleTracking={handleToggleTracking}
          onChangeDay={handleChangeDay}
          onChangeVisitor={setVisitorId}
          onVisitPage={handleVisitPage}
          onChangeSection={handleChangeSection}
          onResetSession={handleResetSession}
        />

        {/* 2-Day KPI Comparison */}
        <KpiComparisonStrip
          day1Summary={day1Summary}
          day2Summary={day2Summary}
          day1Date={day1Date}
          day2Date={day2Date}
        />

        {/* Workspace Toolbar: Search, Day Split View Switch, Spreadsheet Actions */}
        <section
          aria-label="Filtros e ações de planilha"
          className="bg-white shadow-xs p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filtrar logs por visitante, página ou seção"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar visitante, página ou seção..."
                className="w-full h-11 sm:h-9 pl-9 pr-3 text-sm bg-slate-50 border-b border-slate-300 text-slate-900 focus:outline-none focus:border-blue-700"
              />
            </div>

            <select
              aria-label="Filtrar por página visitada"
              value={pageFilter}
              onChange={(e) => setPageFilter(e.target.value)}
              className="h-11 sm:h-9 px-3 text-xs font-medium bg-slate-50 border-b border-slate-300 text-slate-700 focus:outline-none focus:border-blue-700"
            >
              <option value="all">Todas as páginas</option>
              {availablePages.map((p) => (
                <option key={p} value={p}>
                  Página: {p}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Modo de exibição dos dias"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg max-w-full"
            >
              <button
                type="button"
                onClick={() => setLayoutMode('split')}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layoutMode === 'split'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dividido (2 Dias)
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('day1')}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layoutMode === 'day1'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Apenas Dia 1
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('day2')}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layoutMode === 'day2'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Apenas Dia 2
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importar Planilha</span>
            </button>

            <button
              type="button"
              onClick={handleCopyForGoogleSheets}
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedSheets ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copiado p/ Sheets</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar p/ Google Sheets</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Baixar .CSV</span>
            </button>

            <button
              type="button"
              onClick={handleRestoreSeed}
              aria-label="Restaurar dados de exemplo"
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-0 sm:py-2 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exemplo</span>
            </button>
          </div>
        </section>

        {/* Active Google Sheets sync bar (only visible when user configured a Google Sheets URL) */}
        {sheetSyncUrl && (
          <div className="bg-white shadow-xs px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-slate-600">
              Planilha Google Sheets conectada
              {lastSyncTime ? ` · Última atualização às ${lastSyncTime}` : ''}
              {syncIntervalSec > 0 ? ` · Auto-sync a cada ${syncIntervalSec}s` : ''}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => syncFromGoogleSheet(sheetSyncUrl, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sincronizar agora</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetSyncUrl('');
                  setSyncIntervalSec(0);
                }}
                className="px-2.5 py-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Desconectar
              </button>
            </div>
          </div>
        )}

        {/* Two-Day Split Interface */}
        <section
          id="paineis-dias"
          aria-label="Logs divididos em Dia 1 e Dia 2"
          className={`grid gap-6 ${
            layoutMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {(layoutMode === 'split' || layoutMode === 'day1') && (
            <DayPanel
              day="day1"
              title="Dia 1"
              subtitle="dia1_alta_densidade"
              date={day1Date}
              logs={day1Filtered}
              summary={day1Summary}
              isLiveTarget={activeDay === 'day1'}
              isTracking={isTracking}
              onDeleteLog={handleDeleteLog}
              onClearDay={handleClearDay}
              onStartTrackingDay={handleStartTrackingDay}
            />
          )}

          {(layoutMode === 'split' || layoutMode === 'day2') && (
            <DayPanel
              day="day2"
              title="Dia 2"
              subtitle="dia2_media_densidade"
              date={day2Date}
              logs={day2Filtered}
              summary={day2Summary}
              isLiveTarget={activeDay === 'day2'}
              isTracking={isTracking}
              onDeleteLog={handleDeleteLog}
              onClearDay={handleClearDay}
              onStartTrackingDay={handleStartTrackingDay}
            />
          )}
        </section>
          </>
        )}
      </main>

      {/* Mobile Thumb Navigation Bar (hidden on md+ desktop) */}
      <nav
        aria-label="Navegação rápida no celular"
        hidden={!isResearcher}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white border-t border-slate-200 grid grid-cols-4 items-stretch shadow-[0_-2px_10px_rgba(15,23,42,0.04)]"
      >
        <button
          type="button"
          onClick={() => {
            setWorkspaceView('catalog');
            requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
          }}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-[11px] leading-none font-medium transition-colors cursor-pointer ${
            workspaceView === 'catalog' ? 'text-blue-700 font-semibold' : 'text-slate-600'
          }`}
        >
          <BookOpen className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Catálogo</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorkspaceView('logs');
            setLayoutMode('day1');
            requestAnimationFrame(() => {
              const el = document.getElementById('paineis-dias');
              if (el) window.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: 'auto' });
            });
          }}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-[11px] leading-none font-medium transition-colors cursor-pointer ${
            workspaceView === 'logs' && layoutMode === 'day1'
              ? 'text-blue-700 font-semibold'
              : 'text-slate-600'
          }`}
        >
          <Calendar className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Dia 1</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorkspaceView('logs');
            setLayoutMode('day2');
            requestAnimationFrame(() => {
              const el = document.getElementById('paineis-dias');
              if (el) window.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: 'auto' });
            });
          }}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-[11px] leading-none font-medium transition-colors cursor-pointer ${
            workspaceView === 'logs' && layoutMode === 'day2'
              ? 'text-blue-700 font-semibold'
              : 'text-slate-600'
          }`}
        >
          <Calendar className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Dia 2</span>
        </button>

        <button
          type="button"
          onClick={() => setIsImportOpen(true)}
          className="flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-[11px] leading-none font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <FileSpreadsheet className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Planilha</span>
        </button>
      </nav>

      <SpreadsheetModal
        isOpen={isImportOpen}
        day1Date={day1Date}
        day2Date={day2Date}
        sampleLogs={logs}
        sheetSyncUrl={sheetSyncUrl}
        syncIntervalSec={syncIntervalSec}
        onClose={() => setIsImportOpen(false)}
        onImportLogs={handleImportLogs}
        onConfigureSheetSync={(url, interval) => {
          setSheetSyncUrl(url);
          setSyncIntervalSec(interval);
          setLastSyncTime(formatTimeOfDay(new Date()));
        }}
        onSwitchToBookImport={(books, sourceLabel) => {
          setIsImportOpen(false);
          setPreloadedBookImport(books && books.length > 0 ? { books, sourceLabel } : null);
          setIsBookImportOpen(true);
        }}
      />

      <AppsScriptModal
        isOpen={isScriptOpen}
        onClose={() => setIsScriptOpen(false)}
      />

      <IsbnLookupModal
        isOpen={isIsbnOpen}
        onClose={() => setIsIsbnOpen(false)}
        onAddBook={(newBook) => {
          const setter = activeDay === 'day1' ? setDay1Books : setDay2Books;
          setter((prev) => {
            const exists = prev.some((b) => b.isbn === newBook.isbn);
            return exists
              ? prev.map((b) => (b.isbn === newBook.isbn ? newBook : b))
              : [newBook, ...prev];
          });
          setSelectedBookId(newBook.id);
          handleTrackCatalogEvent('Adicionou ISBN', newBook.title, `ISBN ${newBook.isbn}`);
          showNotice(
            `Livro "${newBook.title}" adicionado ao ${activeDay === 'day1' ? 'Dia 1' : 'Dia 2'}.`
          );
        }}
      />

      <BookSpreadsheetModal
        isOpen={isBookImportOpen}
        activeDay={activeDay}
        preloadedBooks={preloadedBookImport?.books ?? null}
        preloadedSourceLabel={preloadedBookImport?.sourceLabel ?? null}
        onClose={() => {
          setIsBookImportOpen(false);
          setPreloadedBookImport(null);
        }}
        onImportBooks={(importedBooks, mode, targetDay: SpreadsheetTargetDay) => {
          const mergeOrReplace = (prev: BookItem[], listMode: 'replace' | 'merge') => {
            if (listMode === 'replace') return importedBooks;
            const existingIsbns = new Set(prev.map((b) => b.isbn));
            const newOnes = importedBooks.filter(
              (b) => !b.isbn || b.isbn === 'Não informado' || !existingIsbns.has(b.isbn)
            );
            return [...newOnes, ...prev];
          };

          if (targetDay === 'day2') {
            setDay2Books((prev) => mergeOrReplace(prev, mode));
            setActiveDay('day2');
            setSelectedBookId(null);
          } else if (targetDay === 'day1') {
            setDay1Books((prev) => mergeOrReplace(prev, mode));
            setActiveDay('day1');
            setSelectedBookId(null);
          } else {
            setDay1Books((prev) => mergeOrReplace(prev, mode));
            setDay2Books((prev) => mergeOrReplace(prev, mode));
            setSelectedBookId(null);
          }

          handleTrackCatalogEvent(
            'Importou planilha base',
            'Catálogo',
            `${importedBooks.length} livros (${targetDay})`
          );
          showNotice(
            `${importedBooks.length} livro(s) importado(s). Preenchendo dados faltantes automaticamente...`
          );
          void enrichImportedBooks(importedBooks);
        }}
      />
    </div>
  );
}
