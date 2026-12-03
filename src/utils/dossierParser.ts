export interface BookDossierCarouselItem {
  title: string;
  authors?: string;
  year?: string;
  isbn?: string;
  coverUrl?: string;
  infoUrl?: string;
}

export interface BookDossierData {
  sourcesChecked: string[];
  bookContext: {
    wikiTitle?: string;
    wikiSummary?: string;
    wikiUrl?: string;
    plotText?: string;
    charactersText?: string;
    themesText?: string;
    receptionText?: string;
  };
  openLibraryDetails: {
    firstPublishYear?: number;
    firstSentence?: string;
    characters: string[];
    places: string[];
    timePeriods: string[];
    themes: string[];
    ratingAverage?: number;
    ratingCount?: number;
    openLibraryUrl?: string;
  };
  authorProfile: {
    name: string;
    description?: string;
    bio?: string;
    bioSource?: string; // "Wikidata" quando não há artigo na Wikipédia em português
    photoUrl?: string;
    wikiUrl?: string;
    otherBooks: BookDossierCarouselItem[];
  };
  genreInfo: {
    name: string;
    description?: string;
    wikiUrl?: string;
    relatedBooks: BookDossierCarouselItem[];
  };
  extraCatalogFields: {
    dimensions?: string;
    format?: string;
    publishedFullDate?: string;
    classification?: string;
    relatedIsbns?: string[];
    googleBooksUrl?: string;
    googlePreviewUrl?: string;
    amazonSearchUrl?: string;
    retailPrice?: string;
    primaryCoverUrl?: string;
    coverProvider?: string;
  };
  sampleReading: BookSampleReadingInfo;
}

export interface BookSamplePdfLink {
  label: string;
  url: string;
  source: string;
  sizeLabel?: string;
  kind: 'full_public_pdf' | 'chapter_pdf' | 'publisher_pdf';
}

export interface BookSampleReadingInfo {
  pdfLinks: BookSamplePdfLink[];
  googlePreview?: {
    volumeId: string;
    previewUrl: string;
    embedUrl?: string;
    viewability: 'partial' | 'full';
    embeddable: boolean;
    canDownloadPdf: boolean;
  };
  chapterExcerpt?: {
    heading: string;
    text: string;
    source: string;
    sourceUrl?: string;
  };
  openLibraryReadUrl?: string;
  availabilityNote: string;
}

export interface GoogleViewApiEntry {
  bibKey: string;
  volumeId?: string;
  infoUrl?: string;
  previewUrl?: string;
  thumbnailUrl?: string;
  preview?: 'noview' | 'partial' | 'full';
  embeddable: boolean;
  canDownloadPdf: boolean;
  pdfDownloadUrl?: string;
}

export function formatFileSizeLabel(bytesRaw?: string | number): string | undefined {
  const bytes = Number(bytesRaw);
  if (!Number.isFinite(bytes) || bytes <= 0) return undefined;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function sanitizeExternalHttpUrl(raw?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseGoogleViewApiScript(
  scriptText: string,
  preferredKey?: string
): GoogleViewApiEntry | null {
  if (!scriptText) return null;
  const jsonMatch = scriptText.match(/var\s+_GBSBookInfo\s*=\s*(\{[\s\S]*\});?\s*$/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[1]) as Record<string, any>;
    const keys = Object.keys(parsed);
    if (keys.length === 0) return null;
    const entry =
      (preferredKey && parsed[preferredKey]) ||
      parsed[keys[0]];
    if (!entry || typeof entry !== 'object') return null;

    const previewUrl =
      typeof entry.preview_url === 'string'
        ? entry.preview_url.replace(/^http:\/\//i, 'https://')
        : undefined;
    const infoUrl =
      typeof entry.info_url === 'string'
        ? entry.info_url.replace(/^http:\/\//i, 'https://')
        : undefined;
    const idMatch = (previewUrl ?? infoUrl ?? '').match(/[?&]id=([^&]+)/);
    const volumeId = idMatch
      ? decodeURIComponent(idMatch[1])
      : !String(entry.bib_key ?? '').startsWith('ISBN:')
        ? String(entry.bib_key ?? '')
        : undefined;

    const rawThumb =
      typeof entry.thumbnail_url === 'string'
        ? entry.thumbnail_url.replace(/^http:\/\//i, 'https://')
        : undefined;
    const thumbnailUrl = rawThumb
      ? rawThumb.replace(/zoom=\d+/, 'zoom=1').replace(/&edge=curl/i, '')
      : undefined;

    const rawPreview = String(entry.preview ?? '').toLowerCase();
    const preview: GoogleViewApiEntry['preview'] =
      rawPreview === 'full'
        ? 'full'
        : rawPreview === 'partial'
          ? 'partial'
          : rawPreview === 'noview'
            ? 'noview'
            : undefined;

    const pdfDownloadUrl =
      entry.can_download_pdf === true && typeof entry.pdf?.download_url === 'string'
        ? entry.pdf.download_url.replace(/^http:\/\//i, 'https://')
        : undefined;

    return {
      bibKey: String(entry.bib_key ?? keys[0]),
      volumeId: volumeId || undefined,
      infoUrl,
      previewUrl,
      thumbnailUrl,
      preview,
      embeddable: Boolean(entry.embeddable),
      canDownloadPdf: Boolean(entry.can_download_pdf),
      pdfDownloadUrl,
    };
  } catch {
    return null;
  }
}

export interface ArchiveFileMeta {
  name?: string;
  format?: string;
  private?: string | boolean;
  size?: string | number;
}

export function pickPublicArchivePdf(
  files: ArchiveFileMeta[],
  itemId: string
): { url: string; sizeLabel?: string; format: string } | null {
  if (!Array.isArray(files) || !itemId) return null;
  const openPdfs = files.filter((file) => {
    const name = String(file.name ?? '');
    const fmt = String(file.format ?? '').toLowerCase();
    const isPrivate = file.private === true || String(file.private).toLowerCase() === 'true';
    if (isPrivate) return false;
    if (!name.toLowerCase().endsWith('.pdf')) return false;
    if (fmt.includes('encrypted') || name.toLowerCase().includes('encrypted')) return false;
    return true;
  });

  if (openPdfs.length === 0) return null;

  const preferred =
    openPdfs.find((f) => String(f.format ?? '').toLowerCase() === 'text pdf') ??
    openPdfs.find((f) => !String(f.name ?? '').toLowerCase().includes('_bw')) ??
    openPdfs[0];

  const fileName = String(preferred.name ?? '');
  if (!fileName) return null;

  return {
    url: `https://archive.org/download/${encodeURIComponent(itemId)}/${encodeURIComponent(fileName)}`,
    sizeLabel: formatFileSizeLabel(preferred.size),
    format: String(preferred.format ?? 'PDF'),
  };
}

export function stripHtmlToParagraphs(html: string, maxChars = 1000): string {
  if (!html) return '';
  let sourceHtml = html;
  const prpIdx = sourceHtml.indexOf('prp-pages-output');
  if (prpIdx !== -1) {
    const tagEnd = sourceHtml.indexOf('>', prpIdx);
    if (tagEnd !== -1) {
      sourceHtml = sourceHtml.slice(tagEnd + 1);
    }
  }

  const rawText = sourceHtml
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<table[\s\S]*?<\/table>/gi, ' ')
    .replace(/<sup[\s\S]*?<\/sup>/gi, ' ')
    .replace(/<span[^>]*class="[^"]*(?:pagenum|mw-editsection|ws-noexport)[^"]*"[\s\S]*?<\/span>/gi, ' ')
    .replace(/<\/(?:p|h\d|li)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return cp === 160 ? ' ' : String.fromCodePoint(cp);
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return cp === 160 ? ' ' : String.fromCodePoint(cp);
    })
    .replace(/\u00A0/g, ' ');

  const cleanedLines = rawText
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      if (/^[←→]/.test(line)) return false;
      if (/^Digitaliza[çc][aã]o dos originais/i.test(line)) return false;
      if (/^Edi[çc][aã]o de refer[êe]ncia:/i.test(line)) return false;
      return true;
    });

  const withoutStyleAndScript = cleanedLines.join('\n\n').trim();
  if (!withoutStyleAndScript) return '';
  if (withoutStyleAndScript.length <= maxChars) return withoutStyleAndScript;
  const slice = withoutStyleAndScript.slice(0, maxChars);
  const lastPeriod = slice.lastIndexOf('. ');
  if (lastPeriod > maxChars * 0.5) {
    return slice.slice(0, lastPeriod + 1).trim();
  }
  return `${slice.trim()}…`;
}

/**
 * Normalizes catalog author strings such as:
 * - "ASSIS, Machado de." -> "Machado de Assis"
 * - "BOYCE, Kristy; Sofia Soter (Tradutor)." -> "Kristy Boyce"
 * - "George Orwell" -> "George Orwell"
 */
export function extractPrimaryAuthorName(rawAuthors: string): string {
  const firstPart = rawAuthors.split(';')[0]?.trim() ?? '';
  if (!firstPart) return '';

  // Remove parenthetical roles like "(Tradutor)", "(Org.)", "(Ilustrador)" and trailing dot
  const withoutRole = firstPart
    .replace(/\([^)]*\)/g, '')
    .replace(/,?\s*\d{3,4}\s*-\s*(\d{3,4})?/g, '') // datas ABNT: ", 1839-1908" ou ", 1975-"
    .replace(/[.,\s]+$/g, '')
    .trim();

  if (withoutRole.includes(',')) {
    const [last, ...rest] = withoutRole.split(',').map((s) => s.trim()).filter(Boolean);
    if (last && rest.length > 0) {
      const firstNames = rest.join(' ');
      // Title-case ALLCAPS surname like "BOYCE" -> "Boyce", keeping lowercase particles like "de"
      const formattedLast =
        last === last.toUpperCase()
          ? last.charAt(0).toUpperCase() + last.slice(1).toLowerCase()
          : last;
      return `${firstNames} ${formattedLast}`.replace(/\s+/g, ' ').trim();
    }
  }

  return withoutRole.replace(/\s+/g, ' ').trim();
}

export interface ParsedWikiSections {
  intro?: string;
  plotText?: string;
  charactersText?: string;
  themesText?: string;
  receptionText?: string;
}

function normalizeSectionHeading(heading: string): string {
  return heading
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function truncateCleanly(text: string, maxChars = 1400): string {
  const clean = text.replace(/\n{3,}/g, '\n\n').trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastPeriod = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('.\n'));
  if (lastPeriod > maxChars * 0.5) {
    return sliced.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function parseWikipediaPlainSections(extract: string): ParsedWikiSections {
  if (!extract || !extract.trim()) return {};

  const lines = extract.split('\n');
  let currentHeading = '__intro__';
  const buckets = new Map<string, string[]>();
  buckets.set('__intro__', []);

  for (const line of lines) {
    const h2 = line.match(/^==\s*([^=]+?)\s*==\s*$/);
    if (h2) {
      currentHeading = h2[1].trim();
      if (!buckets.has(currentHeading)) {
        buckets.set(currentHeading, []);
      }
      continue;
    }
    const h3 = line.match(/^===\s*([^=]+?)\s*===\s*$/);
    if (h3) {
      const sub = h3[1].trim();
      buckets.get(currentHeading)?.push(`${sub}:`);
      continue;
    }
    if (line.trim()) {
      buckets.get(currentHeading)?.push(line.trim());
    }
  }

  const introRaw = buckets.get('__intro__')?.join('\n') ?? '';
  const plotParts: string[] = [];
  const charParts: string[] = [];
  const themeParts: string[] = [];
  const receptionParts: string[] = [];

  for (const [heading, contentLines] of buckets.entries()) {
    if (heading === '__intro__' || contentLines.length === 0) continue;
    const norm = normalizeSectionHeading(heading);
    const body = contentLines.join('\n').trim();
    if (!body) continue;

    if (
      norm.includes('enredo') ||
      norm.includes('sinopse') ||
      norm.includes('resumo') ||
      norm.includes('historia') ||
      norm.includes('trama')
    ) {
      plotParts.push(body);
    } else if (norm.includes('personagen')) {
      charParts.push(body);
    } else if (
      norm.includes('tema') ||
      norm.includes('caracteristica') ||
      norm.includes('analise') ||
      norm.includes('estilo') ||
      norm.includes('estrutura') ||
      norm.includes('contexto')
    ) {
      themeParts.push(`${heading}: ${body}`);
    } else if (
      norm.includes('recepcao') ||
      norm.includes('critica') ||
      norm.includes('legado') ||
      norm.includes('adaptac') ||
      norm.includes('curiosidade') ||
      norm.includes('impacto') ||
      norm.includes('publicac')
    ) {
      receptionParts.push(`${heading}: ${body}`);
    }
  }

  return {
    intro: introRaw ? truncateCleanly(introRaw, 900) : undefined,
    plotText: plotParts.length > 0 ? truncateCleanly(plotParts.join('\n\n'), 1400) : undefined,
    charactersText:
      charParts.length > 0 ? truncateCleanly(charParts.join('\n\n'), 1200) : undefined,
    themesText:
      themeParts.length > 0 ? truncateCleanly(themeParts.join('\n\n'), 1200) : undefined,
    receptionText:
      receptionParts.length > 0
        ? truncateCleanly(receptionParts.join('\n\n'), 1200)
        : undefined,
  };
}

export function mapAreaToWikipediaGenre(area?: string, documentType?: string): {
  displayName: string;
  wikiCandidates: string[];
  googleSubject: string;
} {
  const combined = `${area ?? ''} ${documentType ?? ''}`.toLowerCase();

  if (combined.includes('juvenil') || combined.includes('infanto') || combined.includes('young adult')) {
    return {
      displayName: area || 'Literatura Juvenil',
      wikiCandidates: ['Literatura infantojuvenil', 'Ficção juvenil'],
      googleSubject: 'Young Adult Fiction',
    };
  }
  if (combined.includes('romance brasileiro')) {
    return {
      displayName: area || 'Romance Brasileiro',
      wikiCandidates: ['Romance', 'Literatura do Brasil'],
      googleSubject: 'Brazilian literature',
    };
  }
  if (combined.includes('romance')) {
    return {
      displayName: area || 'Romance',
      wikiCandidates: ['Romance'],
      googleSubject: 'Fiction',
    };
  }
  if (combined.includes('fantasia') || combined.includes('fantasy')) {
    return {
      displayName: area || 'Fantasia',
      wikiCandidates: ['Fantasia (gênero)'],
      googleSubject: 'Fantasy',
    };
  }
  if (combined.includes('ficção científica') || combined.includes('distop')) {
    return {
      displayName: area || 'Ficção Científica',
      wikiCandidates: ['Ficção científica', 'Distopia'],
      googleSubject: 'Science Fiction',
    };
  }
  if (combined.includes('literatura portuguesa')) {
    return {
      displayName: 'Literatura Portuguesa',
      wikiCandidates: ['Literatura de Portugal', 'Literatura'],
      googleSubject: 'Portuguese literature',
    };
  }
  if (combined.includes('língua portuguesa')) {
    return {
      displayName: 'Literatura em Língua Portuguesa',
      wikiCandidates: ['Literatura em língua portuguesa', 'Literatura'],
      googleSubject: 'Portuguese literature',
    };
  }
  if (combined.includes('literatura brasileira')) {
    return {
      displayName: 'Literatura Brasileira',
      wikiCandidates: ['Literatura do Brasil', 'Romance'],
      googleSubject: 'Brazilian literature',
    };
  }

  // Área em inglês (ex.: "Fiction") buscava a página errada na Wikipédia (um álbum de metal).
  const ptArea = area && !looksEnglish(area) ? area : undefined;
  return {
    displayName: ptArea || 'Literatura Geral',
    wikiCandidates: ptArea ? [ptArea, 'Literatura'] : ['Literatura'],
    googleSubject: 'Fiction',
  };
}

export function isLikelyBookOrAuthorWikiMatch(
  summaryText: string,
  descriptionText?: string
): boolean {
  const haystack = `${summaryText} ${descriptionText ?? ''}`.toLowerCase();
  const keywords = [
    'livro',
    'romance',
    'obra',
    'novela',
    'conto',
    'poema',
    'escritor',
    'escritora',
    'autor',
    'autora',
    'romancista',
    'poeta',
    'publicado',
    'literatura',
    'ficção',
    'novel',
    'book',
    'author',
    'writer',
  ];
  return keywords.some((kw) => haystack.includes(kw));
}

export function isTitleCompatible(expectedTitle?: string, candidateTitle?: string): boolean {
  if (!expectedTitle || !candidateTitle) return true;
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const a = norm(expectedTitle);
  const b = norm(candidateTitle);
  if (!a || !b) return true;
  if (a.startsWith('isbn ') || a.startsWith('livro ')) return true;
  if (b.includes(a)) return true; // achado traz subtítulo: "Dom Casmurro: edição comentada"
  if (b === norm(expectedTitle.split(/[:(–—]/)[0])) return true; // esperado é que traz o subtítulo

  const stop = new Set([
    'de',
    'da',
    'do',
    'das',
    'dos',
    'a',
    'o',
    'e',
    'em',
    'no',
    'na',
    'um',
    'uma',
    'the',
    'of',
    'and',
  ]);
  const wordsA = a.split(' ').filter((w) => w.length >= 3 && !stop.has(w));
  const wordsB = new Set(b.split(' ').filter((w) => w.length >= 3 && !stop.has(w)));
  if (wordsA.length === 0 || wordsB.size === 0) return a === b;
  // Achado mais curto que o esperado só vale com 2+ palavras: "Dom" não é "Dom Casmurro".
  if (a.includes(b)) return wordsB.size >= 2;

  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap += 1;
  }
  return overlap / Math.min(wordsA.length, wordsB.size) >= 0.4;
}


// Assuntos da Open Library vêm em inglês: traduz os comuns e tira o resto (o site é só em português).
const EN_PT: Record<string, string> = {
  fiction: 'Ficção', poetry: 'Poesia', 'short stories': 'Contos', drama: 'Teatro',
  'brazilian literature': 'Literatura brasileira', 'portuguese literature': 'Literatura portuguesa',
  'brazilian fiction': 'Ficção brasileira', 'brazilian poetry': 'Poesia brasileira',
  'brazilian drama': 'Teatro brasileiro', 'portuguese poetry': 'Poesia portuguesa',
  'latin american literature': 'Literatura latino-americana', 'history and criticism': 'História e crítica',
  'politics and government': 'Política e governo', 'christianity and politics': 'Cristianismo e política',
  brazil: 'Brasil', 'rio de janeiro (brazil)': 'Rio de Janeiro', 'são paulo (brazil)': 'São Paulo',
  'family life': 'Vida familiar', love: 'Amor', death: 'Morte', memory: 'Memória',
  religious: 'Religião', religion: 'Religião', adultery: 'Adultério', jealousy: 'Ciúme',
  'catholic church': 'Igreja Católica', catholics: 'Católicos', slavery: 'Escravidão',
  marriage: 'Casamento', friendship: 'Amizade', childhood: 'Infância', violence: 'Violência',
  'detective and mystery stories': 'Romance policial', 'romance fiction': 'Romance',
  portugal: 'Portugal', 'salvador (bahia, brazil)': 'Salvador', 'bahia (brazil)': 'Bahia',
};

// Só fica o que tem cara de português (acento ou palavra como "de", "e", "do").
const looksPortuguese = (s: string) =>
  /[ãõçáéíóúâêô]/i.test(s) || /\b(de|da|do|das|dos|e|em|na|no)\b/i.test(s);

const ENGLISH_WORDS =
  /\b(the|and|of|in|on|by|for|with|fiction|literature|history|criticism|century|life|family|general|politics|government|stories|story|poetry|drama|translations?|english|brazilian|portuguese|american|juvenile|social|conditions|manners|customs|women|men|children|biography|accessible|protected|daisy|library|large type|novel|book|reading|level|brazil|works|essays|authors|writers)\b/i;

export function looksEnglish(text: string): boolean {
  return ENGLISH_WORDS.test(text);
}

export function subjectsInPortuguese(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list) {
    const s = String(raw).trim();
    const pt = EN_PT[s.toLowerCase()] ?? (looksPortuguese(s) && !looksEnglish(s) ? s : '');
    if (pt && !out.includes(pt)) out.push(pt);
  }
  return out;
}

// Trecho do Wikisource vem com cada linha da página digitalizada como um parágrafo:
// junta em parágrafos de prosa. Poema (versos curtos) fica como está.
export function unwrapScanLines(text: string): string {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return text;
  const avg = lines.reduce((sum, l) => sum + l.length, 0) / lines.length;
  if (avg < 40) return text;
  const pars: string[] = [];
  for (const line of lines) {
    const prev = pars[pars.length - 1];
    const startsNew = /^[—–-]/.test(line) || (prev !== undefined && /[.!?»"”:]$/.test(prev) && /^[A-ZÀ-Ú]/.test(line));
    if (prev === undefined || startsNew) pars.push(line);
    else pars[pars.length - 1] = `${prev} ${line}`;
  }
  return pars.join('\n\n');
}

// O cabeçalho de navegação do Wikisource ("Do livro →", número da página) não é texto do livro.
export function dropWikisourceHeader(html: string): string {
  const i = html.indexOf('navigationHeader');
  if (i === -1) return html;
  const p = html.indexOf('<p', i);
  return p === -1 ? html : html.slice(p);
}
