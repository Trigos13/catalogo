import express from 'express';
import fs from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildGoogleBooksEmbedUrl,
  parseGoogleBooksAtomFeed,
  pickBestGoogleFeedEntry,
  type GoogleFeedEntry,
} from './src/utils/googleFeedParser.ts';
import {
  extractPrimaryAuthorName,
  formatFileSizeLabel,
  isLikelyBookOrAuthorWikiMatch,
  isTitleCompatible,
  mapAreaToWikipediaGenre,
  subjectsInPortuguese,
  unwrapScanLines,
  dropWikisourceHeader,
  parseGoogleViewApiScript,
  parseWikipediaPlainSections,
  pickPublicArchivePdf,
  stripHtmlToParagraphs,
  type BookDossierCarouselItem,
  type BookDossierData,
  type BookSamplePdfLink,
  type GoogleViewApiEntry,
} from './src/utils/dossierParser.ts';
import { bookArea } from './src/utils/catalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase();
}

function isLikelyIsbn(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^[0-9Xx\-\s]+$/.test(trimmed)) return false;
  const clean = sanitizeIsbn(trimmed);
  return clean.length === 10 || clean.length === 13;
}

function isbn13ToIsbn10(rawIsbn: string): string | null {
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

async function probeImageUrl(url: string, minBytes = 1200): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('gif')) {
      return false;
    }
    const buf = await res.arrayBuffer();
    return buf.byteLength >= minBytes;
  } catch {
    return false;
  }
}

async function fetchAmazonCover(isbn: string): Promise<{
  found: boolean;
  coverUrl: string | null;
  searchUrl: string;
  note: string | null;
}> {
  const searchUrl = `https://www.amazon.com.br/s?k=${encodeURIComponent(isbn)}`;
  const isbn10 = isbn13ToIsbn10(isbn);
  if (!isbn10) {
    return {
      found: false,
      coverUrl: null,
      searchUrl,
      note: 'ISBN sem equivalente ISBN-10 para consulta direta de capa na Amazon.',
    };
  }
  const candidate = `https://images-na.ssl-images-amazon.com/images/P/${isbn10}.01.LZZZZZZZ.jpg`;
  const ok = await probeImageUrl(candidate, 1200);
  if (ok) {
    return { found: true, coverUrl: candidate, searchUrl, note: null };
  }
  return {
    found: false,
    coverUrl: null,
    searchUrl,
    note: 'Amazon não disponibilizou imagem pública direta para este ISBN.',
  };
}

async function queryGoogleBooksFeed(q: string, maxResults = 8): Promise<GoogleFeedEntry[]> {
  try {
    const url = `https://books.google.com/books/feeds/volumes?q=${encodeURIComponent(q)}&max-results=${maxResults}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseGoogleBooksAtomFeed(xml);
  } catch {
    return [];
  }
}

// API atual do Google Books (v1), com a chave GOOGLE_BOOKS_KEY do .env.local: traz a sinopse que o feed antigo não traz.
// 'quota' = a cota do dia acabou (a busca do painel para e continua outro dia); 'off' = sem chave.
type GoogleV1Status = 'ok' | 'quota' | 'off';
export interface GoogleV1Extra {
  status: GoogleV1Status;
  title?: string;
  description?: string;
  otherEdition?: boolean;
  coverUrl?: string;
  // Capa do Google da mesma edição (o ISBN da resposta bate), em 300 x 450: a primeira escolha de capa.
  sameEditionCover?: string;
}

// Miniatura do Google em 300 x 450 (o mesmo porte da capa da Amazon). A imagem "sem capa" do Google tem uns 1,3 KB.
export function googleCoverLarge(thumb: string): string {
  return thumb.replace(/^http:/, 'https:').replace('&edge=curl', '').replace(/&fife=[^&]*/, '') + '&fife=w400-h600';
}

async function queryGoogleBooksV1(q: string): Promise<{ items: any[]; status: GoogleV1Status }> {
  const key = process.env.GOOGLE_BOOKS_KEY ?? '';
  if (!key) return { items: [], status: 'off' };
  const url = `https://www.googleapis.com/books/v1/volumes?${new URLSearchParams({ q, maxResults: '10', printType: 'books', key })}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (res.status === 429) return { items: [], status: 'quota' };
    if (!res.ok) return { items: [], status: 'ok' };
    const data = (await res.json()) as { items?: any[] };
    return { items: data.items ?? [], status: 'ok' };
  } catch {
    return { items: [], status: 'ok' };
  }
}

function v1Surname(author?: string): string {
  const first = (author ?? '').split(';')[0].trim();
  const raw = first.includes(',') ? first.split(',')[0] : first.split(/\s+/).pop() ?? '';
  return raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
}

async function fetchGoogleV1Extra(
  isbn: string | null,
  title?: string,
  author?: string
): Promise<GoogleV1Extra> {
  const surname = v1Surname(author);
  const pick = (items: any[]) => {
    let description: string | undefined;
    let coverUrl: string | undefined;
    let foundTitle: string | undefined;
    for (const it of items) {
      const v = it?.volumeInfo ?? {};
      if (!isTitleCompatible(title, v.title)) continue;
      const authors = (v.authors ?? []).join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (surname && authors && !authors.includes(surname)) continue;
      const desc = typeof v.description === 'string' ? v.description.trim() : '';
      if (!description && desc.length >= 80 && (!v.language || v.language.startsWith('pt'))) {
        description = desc;
        foundTitle ??= v.title;
      }
      const img = v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail;
      if (!coverUrl && typeof img === 'string') {
        coverUrl = img.replace(/^http:/, 'https:').replace('&edge=curl', '');
        foundTitle ??= v.title;
      }
      if (description && coverUrl) break;
    }
    return { description, coverUrl, title: foundTitle };
  };

  let out: GoogleV1Extra = { status: 'ok' };
  if (isbn) {
    const r = await queryGoogleBooksV1(`isbn:${isbn}`);
    if (r.status !== 'ok') return { status: r.status };
    out = { status: 'ok', ...pick(r.items) };
    // Só vale como primeira escolha se for a mesma edição: a busca por ISBN às vezes devolve um livro qualquer.
    const digits = isbn.replace(/[^0-9Xx]/g, '');
    const same = r.items.find((it) =>
      (it?.volumeInfo?.industryIdentifiers ?? []).some((x: any) => String(x.identifier).replace(/[^0-9Xx]/g, '') === digits)
    );
    const thumb = same?.volumeInfo?.imageLinks?.thumbnail ?? same?.volumeInfo?.imageLinks?.smallThumbnail;
    if (typeof thumb === 'string') {
      const large = googleCoverLarge(thumb);
      if (await probeImageUrl(large, 2000)) out.sameEditionCover = large;
    }
  }
  if ((!out.description || !out.coverUrl) && title) {
    const short = title.split(/[:;(]/)[0].trim();
    const r = await queryGoogleBooksV1(surname ? `intitle:"${short}" inauthor:"${surname}"` : `intitle:"${short}"`);
    if (r.status !== 'ok') return { ...out, status: r.status };
    const more = pick(r.items);
    if (!out.description && more.description) {
      out.description = more.description;
      out.otherEdition = true;
      out.title ??= more.title;
    }
    if (!out.coverUrl && more.coverUrl) {
      out.coverUrl = more.coverUrl;
      out.title ??= more.title;
    }
  }
  if (out.coverUrl && !(await probeImageUrl(out.coverUrl, 1200))) out.coverUrl = undefined;
  return out;
}

async function fetchGoogleViewApiInfo(bibKey: string): Promise<GoogleViewApiEntry | null> {
  try {
    const url = `https://books.google.com/books?jscmd=viewapi&bibkeys=${encodeURIComponent(bibKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const text = await res.text();
    return parseGoogleViewApiScript(text, bibKey);
  } catch {
    return null;
  }
}

async function resolveVerifiedGoogleCover(
  entry: GoogleFeedEntry | null,
  viewApiInfo?: GoogleViewApiEntry | null
): Promise<string | null> {
  const candidates: string[] = [];
  if (entry?.coverUrl) candidates.push(entry.coverUrl);
  if (entry?.thumbnailUrl) candidates.push(entry.thumbnailUrl);
  if (viewApiInfo?.thumbnailUrl) candidates.push(viewApiInfo.thumbnailUrl);

  for (const url of candidates) {
    const ok = await probeImageUrl(url, 1200);
    if (ok) return url;
  }
  return null;
}

async function fetchBrasilApi(isbn: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(
      `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function fetchOpenLibrary(isbn: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&format=json&jscmd=data`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const entry = json?.[`ISBN:${isbn}`];
    return entry && typeof entry === 'object' ? entry : null;
  } catch {
    return null;
  }
}

async function handleBookLookup(
  rawQuery: string,
  hints?: { title?: string; author?: string },
  v1Hints?: { title?: string; author?: string }
) {
  const cleanQuery = rawQuery.trim();
  const isbnMode = isLikelyIsbn(cleanQuery);
  let resolvedIsbn: string | null = isbnMode ? sanitizeIsbn(cleanQuery) : null;

  let amazon: Awaited<ReturnType<typeof fetchAmazonCover>> = {
    found: false,
    coverUrl: null,
    searchUrl: `https://www.amazon.com.br/s?k=${encodeURIComponent(cleanQuery)}`,
    note: null,
  };
  let brasilApi: Record<string, unknown> | null = null;
  let openLibrary: Record<string, unknown> | null = null;
  let googleEntry: GoogleFeedEntry | null = null;
  let googleViewInfo: GoogleViewApiEntry | null = null;
  let verifiedGoogleCoverUrl: string | null = null;

  if (resolvedIsbn) {
    const [amzRes, brRes, olRes, gbIsbnEntries, isbnViewInfo] = await Promise.all([
      fetchAmazonCover(resolvedIsbn),
      fetchBrasilApi(resolvedIsbn),
      fetchOpenLibrary(resolvedIsbn),
      queryGoogleBooksFeed(`isbn:${resolvedIsbn}`, 5),
      fetchGoogleViewApiInfo(`ISBN:${resolvedIsbn}`),
    ]);

    const rawBrTitle = typeof brRes?.title === 'string' ? brRes.title : undefined;
    const rawOlTitle = typeof olRes?.title === 'string' ? olRes.title : undefined;

    const brMatchesHint = !hints?.title || !rawBrTitle || isTitleCompatible(hints.title, rawBrTitle);
    const olMatchesHint = !hints?.title || !rawOlTitle || isTitleCompatible(hints.title, rawOlTitle);

    brasilApi = brMatchesHint ? brRes : null;
    openLibrary = olMatchesHint ? olRes : null;

    const filteredGbIsbnEntries = hints?.title
      ? gbIsbnEntries.filter((e) => isTitleCompatible(hints.title, e.title))
      : gbIsbnEntries;

    const isbnMismatchDetected =
      Boolean(hints?.title) &&
      ((Boolean(rawBrTitle) && !brMatchesHint) ||
        (Boolean(rawOlTitle) && !olMatchesHint) ||
        (gbIsbnEntries.length > 0 && filteredGbIsbnEntries.length === 0));

    if (isbnMismatchDetected) {
      amazon = {
        found: false,
        coverUrl: null,
        searchUrl: `https://www.amazon.com.br/s?k=${encodeURIComponent(
          hints?.title ? `${hints.title} ${hints.author ?? ''}`.trim() : cleanQuery
        )}`,
        note: null,
      };
      googleViewInfo = null;
    } else {
      amazon = amzRes;
      googleViewInfo = isbnViewInfo;
    }

    const hintTitle =
      (brMatchesHint ? rawBrTitle : undefined) ??
      (olMatchesHint ? rawOlTitle : undefined) ??
      hints?.title;
    const hintAuthor =
      (brMatchesHint && Array.isArray(brRes?.authors) && typeof brRes.authors[0] === 'string'
        ? brRes.authors[0]
        : undefined) ??
      (olMatchesHint &&
      Array.isArray(olRes?.authors) &&
      typeof (olRes.authors[0] as any)?.name === 'string'
        ? String((olRes.authors[0] as any).name)
        : undefined) ??
      hints?.author;

    googleEntry = pickBestGoogleFeedEntry(filteredGbIsbnEntries, {
      isbn: isbnMismatchDetected ? undefined : resolvedIsbn,
      title: hintTitle,
      author: hintAuthor,
      preferredLang: 'pt',
    });

    // Fallback to Google Books title + author search when print ISBN isn't indexed with cover/preview or mismatched
    if (
      (!googleEntry ||
        (!googleEntry.coverUrl && !googleEntry.thumbnailUrl) ||
        googleEntry.viewability === 'view_no_pages') &&
      hintTitle
    ) {
      const queries = [
        hintAuthor ? `intitle:"${hintTitle}" ${hintAuthor}` : `intitle:"${hintTitle}"`,
        hintAuthor ? `${hintTitle} ${hintAuthor}` : hintTitle,
      ];
      for (const q of queries) {
        const entries = await queryGoogleBooksFeed(q, 8);
        const compatibleEntries = hints?.title
          ? entries.filter((e) => isTitleCompatible(hints.title, e.title))
          : entries;
        const candidate = pickBestGoogleFeedEntry(compatibleEntries, {
          isbn: isbnMismatchDetected ? undefined : resolvedIsbn,
          title: hintTitle,
          author: hintAuthor,
          preferredLang: 'pt',
        });
        if (
          candidate &&
          (candidate.coverUrl ||
            candidate.thumbnailUrl ||
            candidate.viewability !== 'view_no_pages' ||
            !googleEntry)
        ) {
          googleEntry = candidate;
          if (candidate.coverUrl || candidate.thumbnailUrl) break;
        }
      }
    }

    if (googleEntry?.volumeId && (!googleViewInfo || googleViewInfo.volumeId !== googleEntry.volumeId)) {
      const volView = await fetchGoogleViewApiInfo(googleEntry.volumeId);
      if (volView) googleViewInfo = volView;
    }

    verifiedGoogleCoverUrl = await resolveVerifiedGoogleCover(googleEntry, googleViewInfo);
  } else {
    // Title / Author search mode via Google Books first
    const gbEntries = await queryGoogleBooksFeed(
      hints?.author ? `${cleanQuery} ${hints.author}` : cleanQuery,
      8
    );
    googleEntry = pickBestGoogleFeedEntry(gbEntries, {
      title: hints?.title ?? cleanQuery,
      author: hints?.author,
      preferredLang: 'pt',
    });

    if (googleEntry) {
      if (googleEntry.volumeId) {
        googleViewInfo = await fetchGoogleViewApiInfo(googleEntry.volumeId);
      }
      verifiedGoogleCoverUrl = await resolveVerifiedGoogleCover(googleEntry, googleViewInfo);
      const preferredIsbn =
        googleEntry.isbns.find((id) => id.length === 13) ?? googleEntry.isbns[0] ?? null;
      if (preferredIsbn) {
        resolvedIsbn = preferredIsbn;
        const [amzRes, brRes, olRes] = await Promise.all([
          fetchAmazonCover(preferredIsbn),
          fetchBrasilApi(preferredIsbn),
          fetchOpenLibrary(preferredIsbn),
        ]);
        amazon = amzRes;
        brasilApi = brRes;
        openLibrary = olRes;
      }
    }
  }

  // Open Library cover verification if needed
  let verifiedOpenLibraryCover: string | null = null;
  if (openLibrary) {
    const olCoverObj = (openLibrary as any).cover;
    const olCandidate =
      olCoverObj?.large ??
      olCoverObj?.medium ??
      olCoverObj?.small ??
      (resolvedIsbn
        ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(resolvedIsbn)}-L.jpg?default=false`
        : null);
    if (typeof olCandidate === 'string' && olCandidate) {
      const ok = await probeImageUrl(olCandidate, 1200);
      if (ok) verifiedOpenLibraryCover = olCandidate;
    }
  }

  const brasilCoverUrl =
    typeof brasilApi?.cover_url === 'string' && brasilApi.cover_url.trim()
      ? brasilApi.cover_url.trim()
      : null;

  let coverProvider: 'Amazon' | 'Google Books' | 'BrasilAPI' | 'Open Library' | 'Nenhuma' =
    'Nenhuma';
  let primaryCoverUrl: string | null = null;

  // Ordem das capas (decidida em 06/12/2026, veja COMPARACAO-AMAZON-GOOGLE.md): Google da mesma edição,
  // Amazon, Open Library, BrasilAPI e, por último, outra capa do Google.
  let googleV1: GoogleV1Extra | null = null;
  if (v1Hints?.title) {
    googleV1 = await fetchGoogleV1Extra(isbnMode ? resolvedIsbn : null, v1Hints.title, v1Hints.author);
  }

  if (googleV1?.sameEditionCover) {
    coverProvider = 'Google Books';
    primaryCoverUrl = googleV1.sameEditionCover;
  } else if (amazon.found && amazon.coverUrl) {
    coverProvider = 'Amazon';
    primaryCoverUrl = amazon.coverUrl;
  } else if (verifiedOpenLibraryCover) {
    coverProvider = 'Open Library';
    primaryCoverUrl = verifiedOpenLibraryCover;
  } else if (brasilCoverUrl) {
    coverProvider = 'BrasilAPI';
    primaryCoverUrl = brasilCoverUrl;
  } else if (verifiedGoogleCoverUrl) {
    coverProvider = 'Google Books';
    primaryCoverUrl = verifiedGoogleCoverUrl;
  }

  if (!primaryCoverUrl && googleV1?.coverUrl) {
    coverProvider = 'Google Books';
    primaryCoverUrl = googleV1.coverUrl;
  }

  const effectiveViewability =
    googleViewInfo?.preview === 'full'
      ? 'view_all'
      : googleViewInfo?.preview === 'partial'
        ? 'view_partial'
        : googleEntry?.viewability;
  const effectiveEmbeddable =
    googleViewInfo?.embeddable ?? googleEntry?.embeddable ?? false;

  return {
    query: cleanQuery,
    searchMode: isbnMode ? 'isbn' : 'title',
    isbn: resolvedIsbn,
    amazon,
    googleBooks: googleEntry
      ? {
          ...googleEntry,
          viewability: effectiveViewability,
          embeddable: effectiveEmbeddable,
          previewUrl: googleViewInfo?.previewUrl ?? googleEntry.previewUrl,
          infoUrl: googleViewInfo?.infoUrl ?? googleEntry.infoUrl,
          canDownloadPdf: googleViewInfo?.canDownloadPdf ?? false,
          pdfDownloadUrl: googleViewInfo?.pdfDownloadUrl,
          embedUrl:
            effectiveEmbeddable && googleEntry.volumeId
              ? buildGoogleBooksEmbedUrl(googleEntry.volumeId)
              : undefined,
          verifiedCoverUrl: verifiedGoogleCoverUrl,
        }
      : verifiedGoogleCoverUrl || googleViewInfo
        ? {
            volumeId: googleViewInfo?.volumeId ?? '',
            title: cleanQuery,
            authors: [],
            categories: [],
            isbns: resolvedIsbn ? [resolvedIsbn] : [],
            viewability: effectiveViewability,
            embeddable: effectiveEmbeddable,
            previewUrl: googleViewInfo?.previewUrl,
            infoUrl: googleViewInfo?.infoUrl,
            canDownloadPdf: googleViewInfo?.canDownloadPdf ?? false,
            pdfDownloadUrl: googleViewInfo?.pdfDownloadUrl,
            embedUrl:
              effectiveEmbeddable && googleViewInfo?.volumeId
                ? buildGoogleBooksEmbedUrl(googleViewInfo.volumeId)
                : undefined,
            verifiedCoverUrl: verifiedGoogleCoverUrl,
          }
        : null,
    brasilApi,
    openLibrary: openLibrary
      ? {
          ...openLibrary,
          verifiedCoverUrl: verifiedOpenLibraryCover,
        }
      : null,
    coverProvider,
    primaryCoverUrl,
    googleV1,
  };
}

interface WikiSummaryResult {
  title: string;
  description?: string;
  extract: string;
  thumbnailUrl?: string;
  pageUrl?: string;
}

const WIKI_HEADERS = {
  'User-Agent': 'MonitorLivroApp/1.0 (https://localhost:3000; research)',
  Accept: 'application/json',
};

async function fetchWikiSummary(
  lang: 'pt' | 'en',
  pageTitle: string
): Promise<WikiSummaryResult | null> {
  try {
    const slug = pageTitle.trim().replace(/\s+/g, '_');
    const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
    const res = await fetch(url, {
      headers: WIKI_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.type === 'disambiguation' || !data.extract) return null;
    return {
      title: String(data.title ?? pageTitle),
      description:
        typeof data.description === 'string' ? data.description : undefined,
      extract: String(data.extract),
      thumbnailUrl:
        typeof data.thumbnail?.source === 'string'
          ? data.thumbnail.source
          : undefined,
      pageUrl:
        typeof data.content_urls?.desktop?.page === 'string'
          ? data.content_urls.desktop.page
          : undefined,
    };
  } catch {
    return null;
  }
}

// 'BR' | 'PT' | '' (não achou); null = Wikidata não respondeu (não guarda, tenta depois).
async function fetchWikidata(url: string): Promise<any | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: WIKI_HEADERS, signal: AbortSignal.timeout(8000) });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 1000 * (Number(res.headers.get('retry-after')) || 5 * (attempt + 1))));
        continue;
      }
      return res.ok ? await res.json() : null;
    } catch {
      // tenta de novo
    }
  }
  return null;
}

const NATION_BR = new Set(['Q155', 'Q217230']); // Brasil, Império do Brasil
const NATION_PT = new Set(['Q45', 'Q45670', 'Q1144024']); // Portugal, Reino de Portugal, Reino Unido de Portugal, Brasil e Algarves

export async function lookupAuthorNationality(name: string): Promise<'BR' | 'PT' | '' | null> {
  const search = await fetchWikidata(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=pt&uselang=pt&type=item&limit=5&format=json`
  );
  // Resposta sem a lista (erro ou limite da Wikidata) não é "não achou": não guarda, tenta depois.
  if (!search || !Array.isArray(search.search)) return null;
  const hits: Array<{ id: string; description?: string }> = search.search;
  // 1) A descrição já diz: "escritor brasileiro", "poeta português", "Brazilian author"...
  for (const hit of hits) {
    const d = String(hit.description ?? '').toLowerCase();
    if (/brasileir|brazilian/.test(d)) return 'BR';
    if (/portugu[eê]s|portuguesa|portuguese/.test(d)) return 'PT';
  }
  // 2) Sem descrição: nacionalidade (P27) da primeira pessoa encontrada.
  const ids = hits.slice(0, 3).map((h) => h.id);
  if (ids.length === 0) return '';
  const entities = await fetchWikidata(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=claims&format=json`
  );
  if (!entities || !entities.entities) return null;
  for (const id of ids) {
    const claims = entities.entities?.[id]?.claims ?? {};
    const isPerson = (claims.P31 ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === 'Q5');
    if (!isPerson) continue;
    const countries: string[] = (claims.P27 ?? []).map((c: any) => c.mainsnak?.datavalue?.value?.id);
    if (countries.some((q) => NATION_BR.has(q))) return 'BR';
    if (countries.some((q) => NATION_PT.has(q))) return 'PT';
    return '';
  }
  return '';
}

async function searchWikiTitle(lang: 'pt' | 'en', query: string): Promise<string | null> {
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`;
    const res = await fetch(url, {
      headers: WIKI_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const first = data?.query?.search?.[0];
    return typeof first?.title === 'string' ? first.title : null;
  } catch {
    return null;
  }
}

async function fetchWikiPlainExtract(lang: 'pt' | 'en', pageTitle: string, retry = 1): Promise<string | null> {
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&titles=${encodeURIComponent(pageTitle)}&format=json`;
    // Artigos grandes (Machado de Assis) passam de 5 s: espera mais e tenta de novo uma vez.
    const res = await fetch(url, {
      headers: WIKI_HEADERS,
      signal: AbortSignal.timeout(12000),
    }).catch(() => null);
    if (!res && retry > 0) return fetchWikiPlainExtract(lang, pageTitle, retry - 1);
    if (!res) return null;
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages || typeof pages !== 'object') return null;
    const firstPage = Object.values(pages)[0] as any;
    return typeof firstPage?.extract === 'string' ? firstPage.extract : null;
  } catch {
    return null;
  }
}

async function resolveWikipediaBook(title: string, authorName: string) {
  const candidates = [title, `${title} (livro)`, `${title} (romance)`];
  let matched: WikiSummaryResult | null = null;
  const normTitle = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const lastAuthorWord =
    authorName.split(' ').filter((w) => w.length >= 3).pop()?.toLowerCase() ?? '';

  for (const cand of candidates) {
    const summary = await fetchWikiSummary('pt', cand);
    if (
      summary &&
      isLikelyBookOrAuthorWikiMatch(summary.extract, summary.description) &&
      (!lastAuthorWord ||
        summary.extract.toLowerCase().includes(lastAuthorWord) ||
        summary.title.toLowerCase().includes(normTitle))
    ) {
      matched = summary;
      break;
    }
  }

  if (!matched) {
    const searchTitle = await searchWikiTitle(
      'pt',
      `${title} ${authorName} livro`
    );
    if (searchTitle) {
      const sNorm = searchTitle
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const titleTokens = normTitle.split(/\s+/).filter((w) => w.length >= 3);
      if (titleTokens.some((tok) => sNorm.includes(tok))) {
        const summary = await fetchWikiSummary('pt', searchTitle);
        if (
          summary &&
          isLikelyBookOrAuthorWikiMatch(summary.extract, summary.description)
        ) {
          matched = summary;
        }
      }
    }
  }

  if (!matched) return null;
  const fullExtract = await fetchWikiPlainExtract('pt', matched.title);
  const parsed = fullExtract ? parseWikipediaPlainSections(fullExtract) : {};

  return {
    wikiTitle: matched.title,
    wikiSummary: parsed.intro ?? matched.extract,
    wikiUrl: matched.pageUrl,
    plotText: parsed.plotText,
    charactersText: parsed.charactersText,
    themesText: parsed.themesText,
    receptionText: parsed.receptionText,
  };
}

async function resolveWikipediaAuthor(authorName: string) {
  if (!authorName) return null;
  const normAuthor = authorName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const trySummary = async (lang: 'pt' | 'en', candidateTitle: string) => {
    const summary = await fetchWikiSummary(lang, candidateTitle);
    if (!summary) return null;
    if (!isLikelyBookOrAuthorWikiMatch(summary.extract, summary.description)) {
      return null;
    }
    const sNorm = summary.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    // Basta o primeiro e o último nome ("João Carrascoza" vale para "João Anzanello Carrascoza").
    const tokens = normAuthor.split(/\s+/).filter((t) => t.length >= 3);
    const ends = tokens.length > 1 ? [tokens[0], tokens[tokens.length - 1]] : tokens;
    if (!ends.every((t) => sNorm.includes(t))) {
      return null;
    }
    return summary;
  };

  // Só em português: o site é para uma biblioteca brasileira, nada em inglês.
  let hit = await trySummary('pt', authorName);
  if (!hit) {
    const ptTitle = await searchWikiTitle('pt', `${authorName} escritor`);
    if (ptTitle) hit = await trySummary('pt', ptTitle);
  }
  if (!hit) return resolveWikidataAuthor(authorName);

  // Biografia maior: a introdução e as seções de texto corrido (não as listas de obras, prêmios, referências).
  let bio = hit.extract;
  const full = await fetchWikiPlainExtract('pt', hit.title);
  if (full) {
    const sections = full.split(/\n(?===[^=])/);
    const LISTS = /^==\s*(obras|publica|livros|bibliografia|antologias|prêmios|premios|premiações|reconhecimentos|homenagens|referências|referencias|notas|ligações|ver também|filmografia|discografia|teatro|literatura\/)/i;
    const paragraphs = sections
      .filter((sec, i) => i === 0 || !LISTS.test(sec))
      .map((sec) => sec.replace(/^==[^\n]*==\s*/, ''))
      .join('\n')
      .split('\n')
      .map((p) => p.trim())
      .filter((p) => p.length > 40 && !/^=+.*=+$/.test(p)); // linhas curtas costumam ser itens de lista
    const kept: string[] = [];
    let size = 0;
    for (const p of paragraphs) {
      if (size > 0 && size + p.length > 2500) break;
      kept.push(p);
      size += p.length;
    }
    if (size > bio.length) bio = kept.join('\n\n');
  }

  return {
    name: hit.title,
    description: hit.description,
    bio,
    photoUrl: hit.thumbnailUrl,
    wikiUrl: hit.pageUrl,
  };
}

// Sem artigo na Wikipédia em português: uma frase com os dados da Wikidata (descrição, nascimento).
async function resolveWikidataAuthor(authorName: string) {
  const search = await fetchWikidata(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(authorName)}&language=pt&uselang=pt&type=item&limit=5&format=json`
  );
  const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const hits: any[] = search?.search ?? [];
  const hit =
    hits.find((h) => /escrit|autor|poeta|romancista|jornalista|contista|cronista|dramaturgo/i.test(String(h.description ?? ''))) ??
    hits.find((h) => !h.description && norm(String(h.label ?? '')) === norm(authorName));
  if (!hit) return null;
  const ent = await fetchWikidata(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${hit.id}&props=claims|labels&languages=pt&format=json`
  );
  const claims = ent?.entities?.[hit.id]?.claims ?? {};
  const value = (prop: string) => claims[prop]?.[0]?.mainsnak?.datavalue?.value;
  if (!hit.description && !(claims.P31 ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === 'Q5')) return null;
  const year = String(value('P569')?.time ?? '').match(/^\+(\d{4})/)?.[1];
  const placeId = value('P19')?.id;
  const jobId = value('P106')?.id;
  const ids = [placeId, jobId].filter(Boolean);
  const labels = ids.length
    ? await fetchWikidata(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=labels&languages=pt&format=json`)
    : null;
  const label = (id?: string) => (id ? labels?.entities?.[id]?.labels?.pt?.value : undefined);
  const place = label(placeId);
  const what = hit.description ?? label(jobId);
  if (!what) return null;
  const name = String(ent?.entities?.[hit.id]?.labels?.pt?.value ?? hit.label ?? authorName);
  const born = [place, year].filter(Boolean).join(', ');
  return {
    name,
    description: hit.description,
    bio: `${name}${born ? ` (${born})` : ''} é ${what}.`,
    bioSource: 'Wikidata',
    photoUrl: undefined,
    wikiUrl: undefined,
  };
}

type OpenLibraryRichResult = BookDossierData['openLibraryDetails'] & {
  iaIds: string[];
  publicScan: boolean;
};

async function fetchOpenLibraryRichSearch(
  isbn: string,
  title: string,
  authorName: string
): Promise<OpenLibraryRichResult> {
  const fields =
    'key,title,author_name,first_publish_year,subject,person,place,time,first_sentence,ratings_average,ratings_count,ia,public_scan_b,has_fulltext,ebook_access';
  const urls: string[] = [];
  if (isbn) {
    urls.push(
      `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}&fields=${fields}&limit=1`
    );
  }
  if (title) {
    urls.push(
      `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${
        authorName ? `&author=${encodeURIComponent(authorName)}` : ''
      }&fields=${fields}&limit=1`
    );
  }

  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const json = await res.json();
      const doc = json?.docs?.[0];
      if (!doc) continue;
      if (title && typeof doc.title === 'string' && !isTitleCompatible(title, doc.title)) {
        continue;
      }

      const sentences: string[] = Array.isArray(doc.first_sentence)
        ? doc.first_sentence
        : typeof doc.first_sentence === 'string'
          ? [doc.first_sentence]
          : [];
      const preferredSentence =
        sentences.find((s) => /[áéíóúãõç]/i.test(s)) ?? sentences[0];

      return {
        firstPublishYear:
          typeof doc.first_publish_year === 'number'
            ? doc.first_publish_year
            : undefined,
        firstSentence: preferredSentence,
        characters: Array.isArray(doc.person) ? doc.person.slice(0, 10) : [],
        places: subjectsInPortuguese(doc.place).slice(0, 8),
        timePeriods: subjectsInPortuguese(doc.time).slice(0, 6),
        themes: subjectsInPortuguese(doc.subject).slice(0, 10),
        ratingAverage:
          typeof doc.ratings_average === 'number'
            ? Math.round(doc.ratings_average * 10) / 10
            : undefined,
        ratingCount:
          typeof doc.ratings_count === 'number' ? doc.ratings_count : undefined,
        openLibraryUrl:
          typeof doc.key === 'string'
            ? `https://openlibrary.org${doc.key}`
            : undefined,
        iaIds: Array.isArray(doc.ia)
          ? doc.ia.filter((id: unknown): id is string => typeof id === 'string').slice(0, 4)
          : [],
        publicScan: Boolean(doc.public_scan_b && doc.ebook_access === 'public'),
      };
    } catch {
      // Try next URL
    }
  }

  return {
    characters: [],
    places: [],
    timePeriods: [],
    themes: [],
    iaIds: [],
    publicScan: false,
  };
}

async function resolveWikisourceSample(
  title: string,
  authorName: string
): Promise<{
  pdfLink?: BookSamplePdfLink;
  chapterExcerpt?: BookDossierData['sampleReading']['chapterExcerpt'];
}> {
  try {
    const queryUrl = `https://pt.wikisource.org/w/api.php?action=query&titles=${encodeURIComponent(
      title
    )}&prop=info|categories&inprop=url&format=json`;
    const res = await fetch(queryUrl, {
      headers: WIKI_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return {};
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages || typeof pages !== 'object') return {};
    const page = Object.values(pages)[0] as any;
    if (!page || page.missing !== undefined) return {};

    const pageTitle = String(page.title ?? title);
    const categoriesText = Array.isArray(page.categories)
      ? page.categories.map((c: any) => String(c.title ?? '')).join(' ').toLowerCase()
      : '';
    if (categoriesText.includes('desambigua')) return {};

    const slug = pageTitle.trim().replace(/\s+/g, '_');
    const pdfUrl = `https://pt.wikisource.org/api/rest_v1/page/pdf/${encodeURIComponent(slug)}`;

    // Fetch Chapter I parse + verify PDF availability in parallel
    const chapterCandidates = [`${pageTitle}/I`, `${pageTitle}/Capítulo I`, pageTitle];
    const [pdfHead, chapterRes] = await Promise.all([
      fetch(pdfUrl, { method: 'HEAD', headers: WIKI_HEADERS, signal: AbortSignal.timeout(10000) }).catch(
        () => null
      ),
      (async () => {
        for (const chTitle of chapterCandidates) {
          try {
            const pUrl = `https://pt.wikisource.org/w/api.php?action=parse&page=${encodeURIComponent(
              chTitle
            )}&prop=text&format=json`;
            const pRes = await fetch(pUrl, {
              headers: WIKI_HEADERS,
              signal: AbortSignal.timeout(10000),
            });
            if (!pRes.ok) continue;
            const pJson = await pRes.json();
            const html = pJson?.parse?.text?.['*'];
            if (typeof html === 'string' && html.length > 80) {
              const cleaned = unwrapScanLines(stripHtmlToParagraphs(dropWikisourceHeader(html), 900));
              if (cleaned.length >= 120) {
                return {
                  heading:
                    chTitle === pageTitle
                      ? `Trecho inicial — ${pageTitle}`
                      : `Capítulo inicial (${chTitle})`,
                  text: cleaned,
                  source: 'Wikisource PT',
                  sourceUrl: `https://pt.wikisource.org/wiki/${encodeURIComponent(
                    chTitle.replace(/\s+/g, '_')
                  )}`,
                };
              }
            }
          } catch {
            // Try next candidate
          }
        }
        return undefined;
      })(),
    ]);

    // Guard author match if authorName was provided
    const lastAuthorWord =
      authorName.split(' ').filter((w) => w.length >= 3).pop()?.toLowerCase() ?? '';
    const matchesAuthor =
      !lastAuthorWord ||
      categoriesText.includes(lastAuthorWord) ||
      (chapterRes?.text.toLowerCase().includes(lastAuthorWord) ?? false);
    if (!matchesAuthor) return {};

    let pdfLink: BookSamplePdfLink | undefined;
    if (pdfHead && pdfHead.ok) {
      const ct = (pdfHead.headers.get('content-type') ?? '').toLowerCase();
      if (ct.includes('pdf')) {
        pdfLink = {
          label: 'Baixar livro completo em PDF (Domínio Público)',
          url: pdfUrl,
          source: 'Wikisource PT',
          sizeLabel: formatFileSizeLabel(pdfHead.headers.get('content-length') ?? undefined),
          kind: 'full_public_pdf',
        };
      }
    }

    return {
      pdfLink,
      chapterExcerpt: chapterRes,
    };
  } catch {
    return {};
  }
}

async function resolveArchiveOrgPdf(
  iaIds: string[],
  isPublicScan: boolean
): Promise<BookSamplePdfLink | null> {
  if (!isPublicScan || iaIds.length === 0) return null;

  for (const id of iaIds.slice(0, 3)) {
    try {
      const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const picked = pickPublicArchivePdf(json?.result ?? [], id);
      if (picked) {
        return {
          label: `Baixar edição digitalizada em PDF (${picked.format})`,
          url: picked.url,
          source: 'Internet Archive',
          sizeLabel: picked.sizeLabel,
          kind: 'full_public_pdf',
        };
      }
    } catch {
      // Try next ia item
    }
  }

  return null;
}

function toCarouselItems(
  entries: GoogleFeedEntry[],
  excludeTitle: string,
  excludeAuthor?: string,
  limit = 6
): BookDossierCarouselItem[] {
  const normExclude = excludeTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const ranked = [...entries].sort((a, b) => {
    const aPt = (a.language ?? '').toLowerCase().startsWith('pt') ? 2 : 0;
    const bPt = (b.language ?? '').toLowerCase().startsWith('pt') ? 2 : 0;
    const aCov = a.coverUrl || a.thumbnailUrl ? 1 : 0;
    const bCov = b.coverUrl || b.thumbnailUrl ? 1 : 0;
    return bPt + bCov - (aPt + aCov);
  });

  const seen = new Set<string>();
  const items: BookDossierCarouselItem[] = [];

  for (const entry of ranked) {
    const cleanTitle = entry.title.split(/[–:]/)[0]?.trim() || entry.title;
    const normTitle = cleanTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (!normTitle || normTitle === normExclude || normTitle.includes(normExclude)) {
      continue;
    }
    if (normTitle.includes('boxed set') || normTitle.includes('collection')) {
      continue;
    }
    if (seen.has(normTitle)) continue;

    if (excludeAuthor) {
      const entryAuth = entry.authors.join(' ').toLowerCase();
      if (entryAuth.includes(excludeAuthor.toLowerCase())) continue;
    }

    seen.add(normTitle);
    const yearMatch = String(entry.publishedDate ?? '').match(/\d{4}/);
    items.push({
      title: entry.title,
      authors: entry.authors.join('; ') || undefined,
      year: yearMatch ? yearMatch[0] : undefined,
      isbn: entry.isbns.find((i) => i.length === 13) ?? entry.isbns[0],
      coverUrl: entry.coverUrl ?? entry.thumbnailUrl,
      infoUrl: entry.infoUrl ?? entry.previewUrl,
    });
    if (items.length >= limit) break;
  }

  return items;
}

async function handleBookDossier(params: {
  title: string;
  author: string;
  isbn: string;
  area: string;
  documentType: string;
}): Promise<BookDossierData> {
  const primaryAuthor = extractPrimaryAuthorName(params.author);
  const genreMap = mapAreaToWikipediaGenre(params.area, params.documentType);

  const [
    wikiBook,
    wikiAuthor,
    wikiGenreSummary,
    olRich,
    authorFeedPt,
    authorFeed,
    genreFeedPt,
    genreFeedFallback,
    lookupExtra,
    wikisourceSample,
  ] = await Promise.all([
    resolveWikipediaBook(params.title, primaryAuthor),
    resolveWikipediaAuthor(primaryAuthor),
    (async () => {
      for (const cand of genreMap.wikiCandidates) {
        const s = await fetchWikiSummary('pt', cand);
        if (s) return s;
      }
      return null;
    })(),
    fetchOpenLibraryRichSearch(params.isbn, params.title, primaryAuthor),
    primaryAuthor
      ? queryGoogleBooksFeed(`inauthor:"${primaryAuthor}" livro`, 8)
      : Promise.resolve([]),
    primaryAuthor
      ? queryGoogleBooksFeed(`inauthor:"${primaryAuthor}"`, 10)
      : Promise.resolve([]),
    queryGoogleBooksFeed(`subject:"${genreMap.googleSubject}" livro`, 10),
    queryGoogleBooksFeed(`subject:"${genreMap.googleSubject}"`, 10),
    handleBookLookup(params.isbn || params.title, {
      title: params.title,
      author: primaryAuthor,
    }),
    resolveWikisourceSample(params.title, primaryAuthor),
  ]);

  const archivePdf = await resolveArchiveOrgPdf(olRich.iaIds, olRich.publicScan);

  const pdfLinks: BookSamplePdfLink[] = [];
  if (wikisourceSample.pdfLink) pdfLinks.push(wikisourceSample.pdfLink);
  if (archivePdf) pdfLinks.push(archivePdf);
  if (lookupExtra?.googleBooks?.canDownloadPdf && lookupExtra.googleBooks.pdfDownloadUrl) {
    pdfLinks.push({
      label: 'Baixar PDF gratuito (Google Books)',
      url: lookupExtra.googleBooks.pdfDownloadUrl,
      source: 'Google Books',
      kind: 'full_public_pdf',
    });
  }

  const gb = lookupExtra?.googleBooks;
  const gbViewability =
    gb?.viewability === 'view_all'
      ? 'full'
      : gb?.viewability === 'view_partial'
        ? 'partial'
        : undefined;
  const googlePreview =
    gb && gbViewability && (gb.previewUrl || gb.volumeId)
      ? {
          volumeId: gb.volumeId,
          previewUrl:
            gb.previewUrl ??
            `https://books.google.com/books?id=${encodeURIComponent(gb.volumeId)}&printsec=frontcover`,
          embedUrl:
            gb.embeddable && gb.volumeId
              ? buildGoogleBooksEmbedUrl(gb.volumeId)
              : undefined,
          viewability: gbViewability as 'partial' | 'full',
          embeddable: Boolean(gb.embeddable),
          canDownloadPdf: Boolean(gb.canDownloadPdf),
        }
      : undefined;

  const openLibraryReadUrl =
    olRich.publicScan && olRich.iaIds[0]
      ? `https://archive.org/details/${encodeURIComponent(olRich.iaIds[0])}`
      : olRich.openLibraryUrl;

  let availabilityNote =
    'Nenhuma amostra pública em PDF foi localizada automaticamente para este título.';
  if (pdfLinks.length > 0 && googlePreview) {
    availabilityNote =
      'Edição em domínio público com PDF aberto verificado e prévia de páginas disponível no Google Books.';
  } else if (pdfLinks.length > 0) {
    availabilityNote =
      'PDF público verificado disponível para abertura ou download direto.';
  } else if (googlePreview?.embeddable) {
    availabilityNote =
      'Obra protegida por direitos autorais: a editora não libera arquivo .PDF avulso nas APIs públicas, mas disponibiliza prévia interativa dos primeiros capítulos pelo Google Books.';
  } else if (googlePreview) {
    availabilityNote =
      'Prévia parcial disponível diretamente na página do Google Books.';
  }

  const otherBooks = toCarouselItems(
    [...authorFeedPt, ...authorFeed],
    params.title,
    undefined,
    6
  );
  const combinedGenreEntries = [...genreFeedPt, ...genreFeedFallback];
  const relatedBooks = toCarouselItems(
    combinedGenreEntries,
    params.title,
    primaryAuthor,
    6
  );

  const sourcesChecked: string[] = [];
  if (wikiBook || wikiAuthor || wikiGenreSummary) sourcesChecked.push('Wikipedia');
  if (wikisourceSample.pdfLink || wikisourceSample.chapterExcerpt) {
    sourcesChecked.push('Wikisource');
  }
  if (archivePdf) sourcesChecked.push('Internet Archive');
  if (
    olRich.firstPublishYear ||
    olRich.characters.length > 0 ||
    olRich.firstSentence ||
    olRich.themes.length > 0 ||
    lookupExtra?.openLibrary
  ) {
    sourcesChecked.push('Open Library');
  }
  if (otherBooks.length > 0 || relatedBooks.length > 0 || lookupExtra?.googleBooks) {
    sourcesChecked.push('Google Books');
  }
  if (lookupExtra?.brasilApi) sourcesChecked.push('BrasilAPI (CBL)');
  if (lookupExtra?.amazon.found) sourcesChecked.push('Amazon');

  const brDims = lookupExtra?.brasilApi?.dimensions as any;
  const dimText =
    brDims && typeof brDims === 'object' && brDims.width && brDims.height
      ? `${String(brDims.width).replace('.', ',')} × ${String(brDims.height).replace('.', ',')} cm`
      : undefined;
  const brFormat =
    lookupExtra?.brasilApi?.format === 'PHYSICAL'
      ? 'Livro físico'
      : lookupExtra?.brasilApi?.format === 'DIGITAL'
        ? 'eBook / Digital'
        : undefined;

  const { iaIds: _ia, publicScan: _ps, ...cleanOlDetails } = olRich;

  return {
    sourcesChecked,
    bookContext: wikiBook ?? {},
    openLibraryDetails: cleanOlDetails,
    authorProfile: {
      name: wikiAuthor?.name ?? (primaryAuthor || params.author),
      description: wikiAuthor?.description,
      bio: wikiAuthor?.bio,
      bioSource: wikiAuthor && 'bioSource' in wikiAuthor ? wikiAuthor.bioSource : undefined,
      photoUrl: wikiAuthor?.photoUrl,
      wikiUrl: wikiAuthor?.wikiUrl,
      otherBooks,
    },
    genreInfo: {
      name: wikiGenreSummary?.title ?? genreMap.displayName,
      description: wikiGenreSummary?.extract,
      wikiUrl: wikiGenreSummary?.pageUrl,
      relatedBooks,
    },
    extraCatalogFields: {
      dimensions: dimText,
      format: brFormat,
      publishedFullDate: lookupExtra?.googleBooks?.publishedDate,
      relatedIsbns: lookupExtra?.googleBooks?.isbns?.filter(
        (id) => id !== params.isbn
      ),
      googleBooksUrl: lookupExtra?.googleBooks?.infoUrl,
      googlePreviewUrl: googlePreview?.previewUrl,
      amazonSearchUrl: lookupExtra?.amazon.searchUrl,
      retailPrice: lookupExtra?.googleBooks?.retailPrice,
      primaryCoverUrl: lookupExtra?.primaryCoverUrl ?? undefined,
      coverProvider: lookupExtra?.coverProvider,
    },
    sampleReading: {
      pdfLinks,
      googlePreview,
      chapterExcerpt: wikisourceSample.chapterExcerpt,
      openLibraryReadUrl,
      availabilityNote,
    },
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Catálogo guardado no servidor: o painel grava, os celulares dos participantes leem.
  const envFile = path.resolve(__dirname, '.env.local');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const panelPassword = String(process.env.VITE_PAINEL_SENHA ?? '');
  const catalogFile = path.resolve(__dirname, 'data', 'catalogo.json');

  // Nacionalidade do autor (BR/PT) pela Wikidata, para separar a CDD 869. Cada nome é perguntado uma vez só.
  const authorsFile = path.resolve(__dirname, 'data', 'autores.json');
  app.post('/api/author-nationality', express.json(), async (req, res) => {
    if (panelPassword && req.get('x-painel-senha') !== panelPassword) {
      res.status(401).json({ error: 'Senha do painel incorreta.' });
      return;
    }
    const names: string[] = Array.isArray(req.body?.names)
      ? [...new Set<string>(req.body.names.map((n: unknown) => String(n).trim()).filter(Boolean))].slice(0, 300)
      : [];
    let cache: Record<string, 'BR' | 'PT' | ''> = {};
    try {
      cache = JSON.parse(fs.readFileSync(authorsFile, 'utf8'));
    } catch {
      // Primeira vez: sem cache
    }
    for (const name of names) {
      if (name in cache) continue;
      const found = await lookupAuthorNationality(name);
      if (found === null) break; // Wikidata fora ou limitando: tenta de novo na próxima vez
      cache[name] = found;
      fs.mkdirSync(path.dirname(authorsFile), { recursive: true });
      fs.writeFileSync(authorsFile, JSON.stringify(cache, null, 1));
      await new Promise((r) => setTimeout(r, 1000));
    }
    res.json(Object.fromEntries(names.filter((n) => n in cache).map((n) => [n, cache[n]])));
  });

  app.get('/api/catalog', (_req, res) => {
    if (!fs.existsSync(catalogFile)) {
      res.json({ day1: [], day2: [], updatedAt: null });
      return;
    }
    res.type('json').send(fs.readFileSync(catalogFile, 'utf8'));
  });

  app.put('/api/catalog', express.json({ limit: '25mb' }), (req, res) => {
    if (panelPassword && req.get('x-painel-senha') !== panelPassword) {
      res.status(401).json({ error: 'Senha do painel incorreta.' });
      return;
    }
    const { day1, day2 } = req.body ?? {};
    if (!Array.isArray(day1) || !Array.isArray(day2)) {
      res.status(400).json({ error: 'Envie day1 e day2 como listas de livros.' });
      return;
    }
    fs.mkdirSync(path.dirname(catalogFile), { recursive: true });
    const tmp = `${catalogFile}.tmp`;
    // Grava num temporário e troca: uma queda no meio não corrompe o catálogo.
    fs.writeFileSync(tmp, JSON.stringify({ day1, day2, updatedAt: new Date().toISOString() }));
    fs.renameSync(tmp, catalogFile);
    res.json({ ok: true, total: day1.length + day2.length });
  });

  // "Publicar catálogo": gera public/catalogo.json e public/dossie/<id>.json para o site estático
  // (GitHub Pages) e, se a pasta for um repositório git, envia ao GitHub.
  const publicDir = path.resolve(__dirname, 'public');
  // Mesma regra de src/utils/site.ts (dossierFileName).
  // Suba este número quando a busca dos dados mudar: o próximo "Publicar site" refaz todos os livros.
  const DOSSIE_VERSAO = 3;
  const dossierFileName = (bookId: string) => `${bookId.replace(/[^\w-]/g, '_')}.json`;
  let publishState = { running: false, done: 0, total: 0, message: '', ok: true };

  const runGit = (args: string[]) =>
    execFileSync('git', args, {
      cwd: __dirname,
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

  async function publishCatalog() {
    const catalog = fs.existsSync(catalogFile)
      ? JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
      : { day1: [], day2: [] };
    const books: any[] = [...catalog.day1, ...catalog.day2];
    const dossierDir = path.join(publicDir, 'dossie');
    fs.mkdirSync(dossierDir, { recursive: true });
    const wanted = new Set(books.map((b) => dossierFileName(b.id)));
    for (const f of fs.readdirSync(dossierDir)) {
      if (!wanted.has(f)) fs.unlinkSync(path.join(dossierDir, f));
    }

    publishState = { running: true, done: 0, total: books.length, message: 'Buscando os dados de cada livro…', ok: true };
    const covers = new Map<string, { url: string; provider: string }>();
    const queue = [...books];
    const worker = async () => {
      while (queue.length > 0) {
        const b = queue.shift();
        const file = path.join(dossierDir, dossierFileName(b.id));
        try {
          // shortcut: o arquivo de um livro já publicado é reaproveitado; se mudar título/ISBN, apague public/dossie/<id>.json.
          let dossier: any = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
          // Arquivo de uma versão antiga da busca é refeito (ex.: biografias mais completas).
          if (dossier?.versao !== DOSSIE_VERSAO) {
            dossier = await handleBookDossier({
              title: String(b.title ?? ''),
              author: String(b.authors ?? ''),
              isbn: sanitizeIsbn(String(b.isbn ?? '')),
              area: bookArea(b),
              documentType: String(b.documentType ?? ''),
            });
            dossier = { ...dossier, versao: DOSSIE_VERSAO };
            fs.writeFileSync(file, JSON.stringify(dossier));
          }
          const cover = dossier?.extraCatalogFields?.primaryCoverUrl;
          if (cover) covers.set(b.id, { url: cover, provider: dossier.extraCatalogFields.coverProvider ?? 'Busca automática' });
        } catch (err) {
          console.error('Falha no dossiê de', b.title, err);
        }
        publishState.done += 1;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));

    // O celular não espera a busca da capa: ela já vai no catálogo.
    const withCover = (list: any[]) =>
      list.map((b) => {
        const c = covers.get(b.id);
        return b.coverUrl || !c ? b : { ...b, coverUrl: c.url, coverSource: c.provider };
      });
    const updatedAt = new Date().toISOString();
    fs.writeFileSync(
      path.join(publicDir, 'catalogo.json'),
      JSON.stringify({ day1: withCover(catalog.day1), day2: withCover(catalog.day2), updatedAt })
    );
    // Mais rápido no celular: um arquivo por dia (o participante só baixa o do seu dia), sem os campos que a tela não usa.
    const PRIVATE_FIELDS = ['sourcesUsed', 'amazonSearchUrl', 'enrichmentPending', 'googleV1Checked', 'importedFromSpreadsheet'];
    const slim = (list: any[]) =>
      withCover(list).map((b) => {
        const copy = { ...b };
        for (const k of PRIVATE_FIELDS) delete copy[k];
        return copy;
      });
    fs.writeFileSync(path.join(publicDir, 'catalogo-dia1.json'), JSON.stringify({ day1: slim(catalog.day1), day2: [], updatedAt }));
    fs.writeFileSync(path.join(publicDir, 'catalogo-dia2.json'), JSON.stringify({ day1: [], day2: slim(catalog.day2), updatedAt }));

    if (!fs.existsSync(path.join(__dirname, '.git'))) {
      publishState.message = 'Arquivos prontos em public/. Esta pasta ainda não está ligada ao GitHub (veja PUBLICAR.md).';
      return;
    }
    publishState.message = 'Enviando ao GitHub…';
    runGit(['add', 'public/catalogo.json', 'public/catalogo-dia1.json', 'public/catalogo-dia2.json', 'public/dossie']);
    if (runGit(['status', '--porcelain', '--', 'public']).trim()) {
      runGit(['commit', '-m', 'Atualiza catálogo']);
    }
    runGit(['push']);
    publishState.message = 'Publicado. O site atualiza em cerca de 1 minuto.';
  }

  app.get('/api/publish', (_req, res) => res.json(publishState));
  app.post('/api/publish', (req, res) => {
    if (panelPassword && req.get('x-painel-senha') !== panelPassword) {
      res.status(401).json({ error: 'Senha do painel incorreta.' });
      return;
    }
    if (publishState.running) {
      res.json(publishState);
      return;
    }
    publishCatalog()
      .catch((err) => {
        publishState.ok = false;
        publishState.message = `Falhou: ${String(err?.stderr || err?.message || err).trim().slice(0, 300)}`;
      })
      .finally(() => {
        publishState.running = false;
      });
    res.json(publishState);
  });

  app.get('/api/books/lookup', async (req, res) => {
    const rawQuery = String(req.query.q ?? req.query.isbn ?? '').trim();
    if (!rawQuery) {
      res.status(400).json({ error: 'Informe um ISBN ou título para buscar.' });
      return;
    }
    try {
      const v1Title = String(req.query.title ?? '').trim();
      const v1Author = String(req.query.author ?? '').trim();
      const payload = await handleBookLookup(
        rawQuery,
        undefined,
        v1Title ? { title: v1Title, author: v1Author || undefined } : undefined
      );
      res.json(payload);
    } catch (err) {
      console.error('Erro em /api/books/lookup:', err);
      res.status(500).json({ error: 'Falha ao consultar bases externas de livros.' });
    }
  });

  app.get('/api/books/dossier', async (req, res) => {
    const title = String(req.query.title ?? '').trim();
    const author = String(req.query.author ?? '').trim();
    const isbn = sanitizeIsbn(String(req.query.isbn ?? ''));
    const area = String(req.query.area ?? '').trim();
    const documentType = String(req.query.documentType ?? '').trim();

    if (!title) {
      res.status(400).json({ error: 'Informe o título do livro.' });
      return;
    }

    try {
      const dossier = await handleBookDossier({
        title,
        author,
        isbn,
        area,
        documentType,
      });
      res.json(dossier);
    } catch (err) {
      console.error('Erro em /api/books/dossier:', err);
      res.status(500).json({ error: 'Falha ao montar o dossiê do livro.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
