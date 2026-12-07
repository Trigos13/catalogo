import type { BookItem } from '../data/books';
import type { GoogleFeedEntry } from './googleFeedParser';

export interface SiteExtractionInfo {
  site: 'Amazon' | 'Google Books' | 'BrasilAPI (CBL)' | 'Open Library';
  status: 'encontrado' | 'sem_capa' | 'nao_encontrado';
  summary: string;
  details: string[];
  url?: string;
}

export interface IsbnLookupResult {
  book: BookItem;
  provider: string;
  coverProvider: 'Amazon' | 'Google Books' | 'BrasilAPI' | 'Open Library' | 'Nenhuma';
  googleQuotaNote?: string;
  googleV1Status?: 'ok' | 'quota' | 'off';
  amazonNote?: string;
  siteBreakdown: SiteExtractionInfo[];
}

export interface UnifiedLookupApiResponse {
  query: string;
  searchMode: 'isbn' | 'title';
  isbn: string | null;
  amazon: {
    found: boolean;
    coverUrl: string | null;
    searchUrl: string;
    note: string | null;
  };
  googleBooks: (GoogleFeedEntry & {
    verifiedCoverUrl?: string | null;
    embedUrl?: string;
    canDownloadPdf?: boolean;
    pdfDownloadUrl?: string;
  }) | null;
  brasilApi: Record<string, any> | null;
  openLibrary: (Record<string, any> & { verifiedCoverUrl?: string | null }) | null;
  coverProvider: 'Amazon' | 'Google Books' | 'BrasilAPI' | 'Open Library' | 'Nenhuma';
  primaryCoverUrl: string | null;
  // API atual do Google Books (só vem quando o painel manda o título do catálogo)
  googleV1?: {
    status: 'ok' | 'quota' | 'off';
    title?: string;
    description?: string;
    otherEdition?: boolean;
    coverUrl?: string;
  } | null;
}

export function sanitizeIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function isValidIsbn(isbn: string): boolean {
  const clean = sanitizeIsbn(isbn);
  return clean.length === 10 || clean.length === 13;
}

export function isLikelyIsbnQuery(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^[0-9Xx\-\s]+$/.test(trimmed)) return false;
  return isValidIsbn(trimmed);
}

export function isbn13ToIsbn10(rawIsbn: string): string | null {
  const clean = sanitizeIsbn(rawIsbn);
  if (clean.length === 10) return clean;
  if (clean.length !== 13 || !clean.startsWith('978')) return null;

  const core = clean.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    const digit = Number(core[i]);
    if (!Number.isFinite(digit)) return null;
    sum += digit * (10 - i);
  }
  const rem = 11 - (sum % 11);
  const check = rem === 10 ? 'X' : rem === 11 ? '0' : String(rem);
  return `${core}${check}`;
}

export function getAmazonCoverCandidateUrl(rawIsbn: string): string | null {
  const isbn10 = isbn13ToIsbn10(rawIsbn);
  if (!isbn10) return null;
  return `https://images-na.ssl-images-amazon.com/images/P/${isbn10}.01.LZZZZZZZ.jpg`;
}

export function probeRealImage(url: string, timeoutMs = 4000): Promise<boolean> {
  if (typeof Image === 'undefined') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 1 && img.naturalHeight > 1);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

function normalizeLanguage(raw?: string): string {
  const val = (raw ?? '').trim().toLowerCase();
  if (!val || val === 'pt' || val === 'por' || val === 'pt-br' || val.includes('portug')) {
    return 'Português';
  }
  if (val === 'en' || val === 'eng' || val.includes('english') || val.includes('ingl')) {
    return 'Inglês';
  }
  if (val === 'es' || val === 'spa' || val.includes('span') || val.includes('espan')) {
    return 'Espanhol';
  }
  return val.charAt(0).toUpperCase() + val.slice(1);
}

function formatDimensions(raw: any): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const w = Number(raw.width);
  const h = Number(raw.height);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return undefined;
  const unit = String(raw.unit ?? '').toUpperCase().includes('CENT') ? 'cm' : 'cm';
  return `${String(w).replace('.', ',')} × ${String(h).replace('.', ',')} ${unit}`;
}

function formatFormat(raw?: string): string | undefined {
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper === 'PHYSICAL') return 'Livro físico';
  if (upper === 'DIGITAL' || upper === 'EBOOK') return 'eBook / Digital';
  return raw;
}

export function mapGoogleBooksVolume(
  isbn: string,
  item: Record<string, any>
): BookItem {
  const info = item.volumeInfo ?? {};
  const authors =
    Array.isArray(info.authors) && info.authors.length > 0
      ? info.authors.join('; ')
      : 'Autor não informado';
  const yearMatch = String(info.publishedDate ?? '').match(/\d{4}/);
  const year = yearMatch ? yearMatch[0] : String(new Date().getFullYear());
  const publisher = String(info.publisher ?? 'Editora não informada').trim();
  const pageCount = Number(info.pageCount);
  const rawThumb =
    info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? undefined;
  const coverUrl =
    typeof rawThumb === 'string' && rawThumb.trim()
      ? rawThumb.replace(/^http:\/\//i, 'https://')
      : undefined;

  return {
    id: `isbn-${isbn}`,
    code: isbn.slice(-5),
    title: String(info.title ?? `ISBN ${isbn}`).trim(),
    originalTitle: info.subtitle ? String(info.subtitle).trim() : undefined,
    documentType: 'Livro',
    classification: `ISBN ${isbn.slice(-4)}`,
    authors,
    publication: `${publisher}, ${year}`,
    year,
    area:
      Array.isArray(info.categories) && info.categories.length > 0
        ? String(info.categories[0])
        : 'Literatura Geral',
    language: normalizeLanguage(info.language),
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc:
      Number.isFinite(pageCount) && pageCount > 0 ? `${pageCount} p.` : 'Não informado',
    isbn,
    summary: String(
      info.description ?? 'Resumo não disponível na consulta automática por ISBN.'
    ).trim(),
    summarySource: 'Google Books',
    coverTone: '#1E293B',
    coverUrl,
  };
}

export function mapBrasilApiResponse(
  isbn: string,
  data: Record<string, any>,
  fallbackCoverUrl?: string
): BookItem {
  const authors =
    Array.isArray(data.authors) && data.authors.length > 0
      ? data.authors.join('; ')
      : 'Autor não informado';
  const year = data.year ? String(data.year) : String(new Date().getFullYear());
  const location = data.location ? `${data.location}: ` : '';
  const publisher = data.publisher ? String(data.publisher).trim() : 'Editora não informada';
  const pageCount = Number(data.page_count);
  const coverUrl =
    typeof data.cover_url === 'string' && data.cover_url.trim()
      ? data.cover_url.trim()
      : fallbackCoverUrl;

  return {
    id: `isbn-${isbn}`,
    code: isbn.slice(-5),
    title: String(data.title ?? `ISBN ${isbn}`).trim(),
    originalTitle: data.subtitle ? String(data.subtitle).trim() : undefined,
    documentType: 'Livro',
    classification: `ISBN ${isbn.slice(-4)}`,
    authors,
    publication: `${location}${publisher}, ${year}`,
    year,
    area:
      Array.isArray(data.subjects) && data.subjects.length > 0
        ? String(data.subjects[0])
        : 'Literatura Geral',
    language: 'Português',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc:
      Number.isFinite(pageCount) && pageCount > 0 ? `${pageCount} p.` : 'Não informado',
    isbn,
    summary: String(
      data.synopsis ?? 'Resumo não disponível na base CBL/BrasilAPI para este ISBN.'
    ).trim(),
    summarySource: 'BrasilAPI / CBL',
    coverTone: '#1D4ED8',
    coverUrl,
  };
}

export function mergeUnifiedLookupResponse(
  data: UnifiedLookupApiResponse
): IsbnLookupResult {
  const br = data.brasilApi;
  const gb = data.googleBooks;
  const ol = data.openLibrary;

  if (!br && !gb && !ol) {
    throw new Error(
      'Livro não encontrado nas bases consultadas (Amazon, Google Books, BrasilAPI e Open Library).'
    );
  }

  const resolvedIsbn =
    data.isbn ??
    gb?.isbns?.find((id) => id.length === 13) ??
    gb?.isbns?.[0] ??
    sanitizeIsbn(data.query);

  const safeIdSuffix =
    resolvedIsbn || gb?.volumeId || data.query.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  // Title & Subtitle
  const title = String(
    br?.title ?? ol?.title ?? gb?.title ?? data.googleV1?.title ?? `Livro ${resolvedIsbn || data.query}`
  ).trim();
  const originalTitle =
    typeof br?.subtitle === 'string' && br.subtitle.trim()
      ? br.subtitle.trim()
      : undefined;

  // Authors
  const brAuthors =
    Array.isArray(br?.authors) && br.authors.length > 0 ? br.authors.join('; ') : '';
  const olAuthors =
    Array.isArray(ol?.authors) && ol.authors.length > 0
      ? ol.authors.map((a: any) => a?.name).filter(Boolean).join('; ')
      : '';
  const gbAuthors =
    gb?.authors && gb.authors.length > 0 ? gb.authors.join('; ') : '';
  const authors = brAuthors || olAuthors || gbAuthors || 'Autor não informado';

  // Year & Full Date
  const gbYearMatch = String(gb?.publishedDate ?? '').match(/\d{4}/);
  const olYearMatch = String(ol?.publish_date ?? '').match(/\d{4}/);
  const year = br?.year
    ? String(br.year)
    : olYearMatch
      ? olYearMatch[0]
      : gbYearMatch
        ? gbYearMatch[0]
        : String(new Date().getFullYear());
  const publishedFullDate = gb?.publishedDate ?? (ol?.publish_date ? String(ol.publish_date) : undefined);

  // Publisher & Location
  const location = br?.location
    ? `${br.location}: `
    : Array.isArray(ol?.publish_places) && ol.publish_places[0]?.name
      ? `${ol.publish_places[0].name}: `
      : '';
  const publisher = String(
    br?.publisher ??
      (Array.isArray(ol?.publishers) ? ol.publishers[0]?.name : undefined) ??
      gb?.publisher ??
      'Editora não informada'
  ).trim();
  const publication = `${location}${publisher}, ${year}`;

  // Physical description & dimensions
  // Bases devolvem 1 ou 2 páginas para e-books e cadastros incompletos: ignora e tenta a próxima.
  const pageCount =
    [br?.page_count, ol?.number_of_pages, gb?.pageCount]
      .map(Number)
      .find((n) => Number.isFinite(n) && n >= 5) ?? 0;
  const dimensions = formatDimensions(br?.dimensions);
  const format = formatFormat(br?.format);
  const physicalParts: string[] = [];
  if (Number.isFinite(pageCount) && pageCount > 0) physicalParts.push(`${pageCount} p.`);
  else if (typeof ol?.pagination === 'string' && ol.pagination.trim()) {
    physicalParts.push(ol.pagination.trim());
  }
  if (dimensions) physicalParts.push(dimensions);
  const physicalDesc =
    physicalParts.length > 0 ? physicalParts.join(' ; ') : 'Não informado';

  // Classification (Dewey / CDU from Open Library when available)
  const udc = Array.isArray(ol?.classifications?.udc)
    ? ol.classifications.udc[0]
    : undefined;
  const dewey = Array.isArray(ol?.classifications?.dewey_decimal_class)
    ? ol.classifications.dewey_decimal_class[0]
    : undefined;
  const classification = udc
    ? `CDU ${udc}`
    : dewey
      ? `CDD ${dewey}`
      : resolvedIsbn
        ? `ISBN ${resolvedIsbn.slice(-4)}`
        : 'Geral';

  // Area & Language
  const area =
    Array.isArray(br?.subjects) && br.subjects.length > 0
      ? String(br.subjects[0])
      : gb?.categories && gb.categories.length > 0
        ? String(gb.categories[0])
        : Array.isArray(ol?.subjects) && ol.subjects[0]?.name
          ? String(ol.subjects[0].name)
          : 'Literatura Geral';

  const language = normalizeLanguage(
    gb?.language ?? (br ? 'pt' : undefined)
  );

  // Summary (prioritize richer Portuguese text)
  const brSynopsis = typeof br?.synopsis === 'string' ? br.synopsis.trim() : '';
  const gbDesc = typeof gb?.description === 'string' ? gb.description.trim() : '';
  const olNotes = typeof ol?.notes === 'string' ? ol.notes.trim() : '';

  let summary = 'Resumo não disponível nas bases consultadas.';
  let summarySource = 'Catálogo';
  // Ordem decidida em 06/12/2026 (COMPARACAO-AMAZON-GOOGLE.md): Google da mesma edição, BrasilAPI, Open Library,
  // e o Google de outra edição só no fim.
  const v1Same = !data.googleV1?.otherEdition && typeof data.googleV1?.description === 'string' ? data.googleV1.description.trim() : '';
  if (v1Same || gbDesc) {
    summary = v1Same || gbDesc;
    summarySource = 'Google Books';
  } else if (brSynopsis) {
    summary = brSynopsis;
    summarySource = 'BrasilAPI / CBL';
  } else if (olNotes) {
    summary = olNotes;
    summarySource = 'Open Library';
  } else if (data.googleV1?.description) {
    summary = data.googleV1.description;
    summarySource = data.googleV1.otherEdition ? 'Google Books (outra edição)' : 'Google Books';
  }

  // Related ISBNs
  const relatedIsbnSet = new Set<string>();
  if (gb?.isbns) {
    gb.isbns.forEach((id) => {
      if (id && id !== resolvedIsbn) relatedIsbnSet.add(id);
    });
  }
  if (Array.isArray(ol?.identifiers?.isbn_13)) {
    ol.identifiers.isbn_13.forEach((id: string) => {
      if (id && id !== resolvedIsbn) relatedIsbnSet.add(id);
    });
  }
  const relatedIsbns = Array.from(relatedIsbnSet);

  // Site Breakdown
  const sourcesUsed: string[] = [];
  const siteBreakdown: SiteExtractionInfo[] = [];

  // 1. Amazon
  if (data.amazon.found && data.amazon.coverUrl) {
    sourcesUsed.push('Amazon');
    siteBreakdown.push({
      site: 'Amazon',
      status: 'encontrado',
      summary: 'Capa oficial em alta resolução localizada via ISBN-10.',
      details: ['Capa JPEG validada (> 1x1 px)', 'Link direto para busca na Amazon'],
      url: data.amazon.searchUrl,
    });
  } else {
    siteBreakdown.push({
      site: 'Amazon',
      status: 'sem_capa',
      summary:
        data.coverProvider === 'Google Books'
          ? 'Sem capa pública direta para este ISBN; capa obtida pelo Google Books.'
          : data.amazon.note ?? 'Sem capa pública direta para este ISBN.',
      details: ['Link de consulta manual na Amazon disponível'],
      url: data.amazon.searchUrl,
    });
  }

  // 2. Google Books
  if (gb) {
    sourcesUsed.push('Google Books');
    const gbDetails: string[] = [];
    if (gb.verifiedCoverUrl) gbDetails.push('Capa localizada no Google Books');
    if (gb.publishedDate) gbDetails.push(`Data: ${gb.publishedDate}`);
    if (gb.pageCount) gbDetails.push(`${gb.pageCount} páginas`);
    if (gb.categories.length > 0) gbDetails.push(`Categoria: ${gb.categories[0]}`);
    if (gb.isbns.length > 0) gbDetails.push(`ISBNs: ${gb.isbns.join(', ')}`);
    if (gb.viewability && gb.viewability !== 'view_no_pages') {
      gbDetails.push(
        gb.embeddable
          ? 'Prévia de primeiros capítulos disponível (leitor embutido)'
          : 'Prévia de leitura disponível'
      );
    }
    if (gb.canDownloadPdf && gb.pdfDownloadUrl) {
      gbDetails.push('PDF público disponível');
    }
    if (gb.retailPrice) gbDetails.push(`Preço ref.: ${gb.retailPrice}`);
    siteBreakdown.push({
      site: 'Google Books',
      status: 'encontrado',
      summary: gb.verifiedCoverUrl
        ? 'Metadados e imagem de capa obtidos do Google Books.'
        : 'Metadados obtidos do Google Books.',
      details: gbDetails.length > 0 ? gbDetails : ['Título e catálogo localizados'],
      url: gb.infoUrl ?? gb.previewUrl,
    });
  } else {
    siteBreakdown.push({
      site: 'Google Books',
      status: 'nao_encontrado',
      summary: 'Nenhum volume correspondente encontrado no índice do Google Books.',
      details: [],
    });
  }

  // 3. BrasilAPI (CBL)
  if (br) {
    sourcesUsed.push('BrasilAPI (CBL)');
    const brDetails: string[] = [];
    if (br.synopsis) brDetails.push('Sinopse oficial em português');
    if (br.publisher) brDetails.push(`Editora: ${br.publisher}`);
    if (br.location) brDetails.push(`Local: ${br.location}`);
    if (br.page_count) brDetails.push(`${br.page_count} p.`);
    if (dimensions) brDetails.push(`Dimensões: ${dimensions}`);
    if (format) brDetails.push(`Formato: ${format}`);
    siteBreakdown.push({
      site: 'BrasilAPI (CBL)',
      status: 'encontrado',
      summary: 'Registro catalográfico brasileiro (Câmara Brasileira do Livro).',
      details: brDetails,
    });
  } else {
    siteBreakdown.push({
      site: 'BrasilAPI (CBL)',
      status: 'nao_encontrado',
      summary: 'ISBN não consta na base nacional CBL/BrasilAPI.',
      details: [],
    });
  }

  // 4. Open Library
  if (ol) {
    sourcesUsed.push('Open Library');
    const olDetails: string[] = [];
    if (udc) olDetails.push(`CDU: ${udc}`);
    if (dewey) olDetails.push(`Dewey: ${dewey}`);
    if (ol.number_of_pages) olDetails.push(`${ol.number_of_pages} páginas`);
    if (ol.verifiedCoverUrl) olDetails.push('Capa disponível na Open Library');
    siteBreakdown.push({
      site: 'Open Library',
      status: 'encontrado',
      summary: 'Registro bibliográfico internacional encontrado.',
      details: olDetails.length > 0 ? olDetails : ['Dados básicos localizados'],
      url: typeof ol.url === 'string' ? ol.url : undefined,
    });
  } else {
    siteBreakdown.push({
      site: 'Open Library',
      status: 'nao_encontrado',
      summary: 'Sem registro para este ISBN na Open Library.',
      details: [],
    });
  }

  const metadataProviders = [
    br ? 'BrasilAPI (CBL)' : null,
    gb ? 'Google Books' : null,
    ol ? 'Open Library' : null,
  ].filter(Boolean) as string[];

  const amazonNote =
    data.coverProvider === 'Google Books' && !data.amazon.found
      ? 'Amazon não retornou capa para este ISBN; capa obtida automaticamente pelo Google Books.'
      : data.amazon.found
        ? undefined
        : data.amazon.note ?? undefined;

  const book: BookItem = {
    id: `isbn-${safeIdSuffix}`,
    code: resolvedIsbn ? resolvedIsbn.slice(-5) : (gb?.volumeId.slice(0, 5) ?? 'LIVRO'),
    title,
    originalTitle,
    documentType: 'Livro',
    classification,
    authors,
    publication,
    year,
    area,
    language,
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc,
    isbn: resolvedIsbn || 'Não informado',
    summary,
    summarySource,
    coverTone: data.coverProvider === 'Amazon' ? '#1E293B' : '#1D4ED8',
    coverUrl: data.primaryCoverUrl ?? undefined,
    dimensions,
    format,
    publishedFullDate,
    relatedIsbns: relatedIsbns.length > 0 ? relatedIsbns : undefined,
    googleBooksUrl: gb?.infoUrl,
    googlePreviewUrl:
      gb?.viewability && gb.viewability !== 'view_no_pages' ? gb.previewUrl : undefined,
    openLibraryUrl: typeof ol?.url === 'string' ? ol.url : undefined,
    amazonSearchUrl: data.amazon.searchUrl,
    retailPrice: gb?.retailPrice,
    coverSource: data.coverProvider,
    sourcesUsed,
  };

  return {
    book,
    provider: metadataProviders.join(' + ') || 'Consulta online',
    coverProvider: data.coverProvider,
    googleV1Status: data.googleV1?.status,
    amazonNote,
    siteBreakdown,
  };
}

export async function lookupBookByIsbn(
  rawQuery: string,
  catalogHints?: { title?: string; author?: string }
): Promise<IsbnLookupResult> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new Error('Informe um ISBN (10 ou 13 dígitos) ou o título do livro.');
  }

  if (/^[0-9Xx\-\s]+$/.test(trimmed) && !isValidIsbn(trimmed)) {
    throw new Error('Informe um ISBN válido com 10 ou 13 dígitos, ou busque pelo título.');
  }

  // Primary path: unified backend aggregator (Amazon + Google Books Feed + BrasilAPI + Open Library)
  try {
    const params = new URLSearchParams({ q: trimmed });
    if (catalogHints?.title) params.set('title', catalogHints.title);
    if (catalogHints?.author) params.set('author', catalogHints.author);
    const res = await fetch(`/api/books/lookup?${params}`);
    if (res.ok) {
      const data = (await res.json()) as UnifiedLookupApiResponse;
      return mergeUnifiedLookupResponse(data);
    }
  } catch {
    // Fall back to direct client-side probes if backend proxy is unavailable
  }

  // Fallback path for purely static hosting
  const isbn = isLikelyIsbnQuery(trimmed) ? sanitizeIsbn(trimmed) : '';
  if (!isbn) {
    throw new Error('Não foi possível consultar por título sem o servidor ativo.');
  }

  const amazonCandidate = getAmazonCoverCandidateUrl(isbn);
  const amazonOk = amazonCandidate ? await probeRealImage(amazonCandidate) : false;

  let brData: Record<string, any> | null = null;
  try {
    const brRes = await fetch(
      `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}`
    );
    if (brRes.ok) brData = await brRes.json();
  } catch {
    // Ignore
  }

  let olData: Record<string, any> | null = null;
  try {
    const olRes = await fetch(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`
    );
    if (olRes.ok) {
      const json = await olRes.json();
      olData = json?.[`ISBN:${isbn}`] ?? null;
    }
  } catch {
    // Ignore
  }

  const olCover = olData?.cover?.large ?? olData?.cover?.medium ?? null;
  const brCover = typeof brData?.cover_url === 'string' ? brData.cover_url : null;
  const coverProvider: UnifiedLookupApiResponse['coverProvider'] = amazonOk
    ? 'Amazon'
    : brCover
      ? 'BrasilAPI'
      : olCover
        ? 'Open Library'
        : 'Nenhuma';

  return mergeUnifiedLookupResponse({
    query: trimmed,
    searchMode: 'isbn',
    isbn,
    amazon: {
      found: amazonOk,
      coverUrl: amazonOk ? amazonCandidate : null,
      searchUrl: `https://www.amazon.com.br/s?k=${encodeURIComponent(isbn)}`,
      note: amazonOk
        ? null
        : 'Amazon não disponibilizou imagem pública direta para este ISBN.',
    },
    googleBooks: null,
    brasilApi: brData,
    openLibrary: olData ? { ...olData, verifiedCoverUrl: olCover } : null,
    coverProvider,
    primaryCoverUrl: amazonOk
      ? amazonCandidate
      : brCover ?? olCover ?? null,
  });
}
