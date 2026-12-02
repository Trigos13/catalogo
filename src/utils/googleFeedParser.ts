export interface GoogleFeedEntry {
  volumeId: string;
  title: string;
  authors: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  pageCount?: number;
  language?: string;
  categories: string[];
  isbns: string[];
  thumbnailUrl?: string;
  coverUrl?: string;
  infoUrl?: string;
  previewUrl?: string;
  buyUrl?: string;
  viewability?: string;
  embeddable?: boolean;
  retailPrice?: string;
}

export function buildGoogleBooksEmbedUrl(volumeId: string): string {
  return `https://books.google.com/books?id=${encodeURIComponent(volumeId)}&lpg=PP1&pg=PP1&output=embed`;
}

export function decodeXmlEntities(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .trim();
}

function extractTagValues(block: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const values: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    const cleaned = decodeXmlEntities(match[1].replace(/<[^>]+>/g, ''));
    if (cleaned) values.push(cleaned);
  }
  return values;
}

function extractLinkHref(block: string, relFragment: string): string | undefined {
  const linkRegex = /<link\s+([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(block)) !== null) {
    const attrs = match[1];
    const relMatch = attrs.match(/\brel=['"]([^'"]+)['"]/i);
    const hrefMatch = attrs.match(/\bhref=['"]([^'"]+)['"]/i);
    if (relMatch && hrefMatch && relMatch[1].includes(relFragment)) {
      return decodeXmlEntities(hrefMatch[1]).replace(/^http:\/\//i, 'https://');
    }
  }
  return undefined;
}

function extractAttributeValue(
  block: string,
  tagName: string,
  attrName: string
): string | undefined {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escapedTag}\\s+([^>]*?)\\/?>`, 'i');
  const match = block.match(regex);
  if (!match) return undefined;
  const attrRegex = new RegExp(`\\b${attrName}=['"]([^'"]+)['"]`, 'i');
  const attrMatch = match[1].match(attrRegex);
  return attrMatch ? decodeXmlEntities(attrMatch[1]) : undefined;
}

export function parseGoogleBooksAtomFeed(xml: string): GoogleFeedEntry[] {
  if (!xml || !xml.includes('<entry>')) return [];
  const entries: GoogleFeedEntry[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const identifiers = extractTagValues(block, 'dc:identifier');
    const isbns = identifiers
      .filter((id) => /^ISBN:/i.test(id))
      .map((id) => id.replace(/^ISBN:/i, '').replace(/[^0-9Xx]/g, '').toUpperCase())
      .filter(Boolean);

    const idTag = extractTagValues(block, 'id')[0] ?? '';
    const volumeIdFromId = idTag.split('/').pop() ?? '';
    const nonIsbnId = identifiers.find((id) => !/^ISBN:/i.test(id));
    const volumeId = nonIsbnId || volumeIdFromId;
    if (!volumeId) continue;

    const dcTitles = extractTagValues(block, 'dc:title');
    const atomTitles = extractTagValues(block, 'title');
    const title = dcTitles[0] || atomTitles[0] || '';
    if (!title) continue;

    const authors = extractTagValues(block, 'dc:creator');
    const publisher = extractTagValues(block, 'dc:publisher')[0];
    const publishedDate = extractTagValues(block, 'dc:date')[0];
    const description = extractTagValues(block, 'dc:description')[0];
    const language = extractTagValues(block, 'dc:language')[0];
    const categories = extractTagValues(block, 'dc:subject');
    const formats = extractTagValues(block, 'dc:format');

    let pageCount: number | undefined;
    for (const fmt of formats) {
      const pageMatch = fmt.match(/(\d+)\s*(?:pages|p[aá]ginas|p\.)/i);
      if (pageMatch) {
        const n = Number(pageMatch[1]);
        if (Number.isFinite(n) && n > 0) {
          pageCount = n;
          break;
        }
      }
    }

    const thumbnailUrl = extractLinkHref(block, 'books/2008/thumbnail');
    const infoUrl = extractLinkHref(block, 'books/2008/info');
    const previewUrl = extractLinkHref(block, 'books/2008/preview');
    const buyUrl = extractLinkHref(block, 'books/2008/buylink');
    const coverUrl = thumbnailUrl
      ? `https://books.google.com/books/content?id=${encodeURIComponent(volumeId)}&printsec=frontcover&img=1&zoom=1`
      : undefined;

    const rawViewability = extractAttributeValue(block, 'gbs:viewability', 'value');
    const viewability = rawViewability?.split('#').pop();
    const rawEmbeddability = extractAttributeValue(block, 'gbs:embeddability', 'value');
    const embeddable = rawEmbeddability
      ? rawEmbeddability.toLowerCase().endsWith('#embeddable')
      : undefined;

    let retailPrice: string | undefined;
    const priceMatch = block.match(
      /<gbs:price[^>]*type=['"]RetailPrice['"][^>]*>[\s\S]*?<gd:money\s+([^>]+)\/?>/i
    );
    if (priceMatch) {
      const amtMatch = priceMatch[1].match(/\bamount=['"]([^'"]+)['"]/i);
      const curMatch = priceMatch[1].match(/\bcurrencyCode=['"]([^'"]+)['"]/i);
      if (amtMatch) {
        retailPrice = curMatch ? `${curMatch[1]} ${amtMatch[1]}` : amtMatch[1];
      }
    }

    entries.push({
      volumeId,
      title,
      authors,
      publisher,
      publishedDate,
      description,
      pageCount,
      language,
      categories,
      isbns,
      thumbnailUrl,
      coverUrl,
      infoUrl,
      previewUrl,
      buyUrl,
      viewability,
      embeddable,
      retailPrice,
    });
  }

  return entries;
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickBestGoogleFeedEntry(
  entries: GoogleFeedEntry[],
  hints: {
    isbn?: string;
    title?: string;
    author?: string;
    preferredLang?: string;
  } = {}
): GoogleFeedEntry | null {
  if (entries.length === 0) return null;

  const targetIsbn = hints.isbn?.replace(/[^0-9Xx]/g, '').toUpperCase();
  const targetTitle = hints.title ? normalizeForMatch(hints.title) : '';
  const titleTokens = targetTitle
    .split(' ')
    .filter((w) => w.length >= 3);
  const targetAuthor = hints.author ? normalizeForMatch(hints.author) : '';
  const preferredLang = (hints.preferredLang ?? 'pt').toLowerCase();

  let best: GoogleFeedEntry | null = null;
  let bestScore = -Infinity;

  for (const entry of entries) {
    let score = 0;

    if (targetIsbn && entry.isbns.includes(targetIsbn)) {
      score += 120;
    }

    if (entry.coverUrl || entry.thumbnailUrl) {
      score += 35;
    }

    const entryLang = (entry.language ?? '').toLowerCase();
    if (entryLang.startsWith(preferredLang)) {
      score += 55;
    } else if (preferredLang === 'pt' && (entryLang.includes('en') || entryLang.includes('eng'))) {
      score -= 80;
    }

    const entryTitleNorm = normalizeForMatch(entry.title);
    if (targetTitle) {
      if (entryTitleNorm === targetTitle || entryTitleNorm.startsWith(targetTitle)) {
        score += 55;
      } else if (titleTokens.length > 0) {
        const matched = titleTokens.filter((tok) => entryTitleNorm.includes(tok)).length;
        score += Math.round((matched / titleTokens.length) * 35);
      } else if (preferredLang === 'pt' && !entryTitleNorm.includes(targetTitle.slice(0, 4))) {
        score -= 30;
      }

      if (
        (entryTitleNorm.includes('boxed set') || entryTitleNorm.includes('collection')) &&
        !targetTitle.includes('collection') &&
        !targetTitle.includes('box')
      ) {
        score -= 40;
      }

      // Resumos e análises citam título e autor e ganhariam do livro de verdade.
      if (
        /\b(resumo|analise|summary|study guide|guia de estudo)\b/.test(entryTitleNorm) &&
        !/\b(resumo|analise|summary)\b/.test(targetTitle)
      ) {
        score -= 100;
      }
    }

    if (targetAuthor) {
      const entryAuthorsNorm = normalizeForMatch(entry.authors.join(' '));
      const authorTokens = targetAuthor.split(' ').filter((w) => w.length >= 3);
      if (authorTokens.some((tok) => entryAuthorsNorm.includes(tok))) {
        score += 20;
      }
    }

    if (entry.description) score += 8;
    if (entry.pageCount && entry.pageCount > 0) score += 4;

    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  return best;
}
