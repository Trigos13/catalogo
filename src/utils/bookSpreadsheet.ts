import * as XLSX from 'xlsx';
import type { BookItem } from '../data/books';
import { isTitleCompatible } from './dossierParser';
import { looksLikeJunkSummary } from './catalog';

export { isTitleCompatible };
import { sanitizeIsbn } from './isbnLookup';

export const BOOK_SPREADSHEET_COLUMNS = [
  'Código',
  'Autor_Ref',
  'Titulo_Ref',
  'Colaboradores',
  'Edicao',
  'Local',
  'Editora',
  'Ano',
  'Paginas',
  'Serie',
  'ISBN',
  'Referencia_Completa',
  'Chamada',
] as const;

const KNOWN_BOOK_HEADER_ALIASES = new Set([
  'codigo',
  'code',
  'cod',
  'cdigo',
  'autor_ref',
  'autor',
  'author',
  'autores',
  'titulo_ref',
  'titulo',
  'title',
  'nome',
  'obra',
  'ttulo',
  'colaboradores',
  'colaborador',
  'collaborators',
  'tradutor',
  'ilustrador',
  'organizador',
  'edicao',
  'edition',
  'local',
  'publication_location',
  'cidade',
  'editora',
  'publisher',
  'ano',
  'year',
  'data',
  'paginas',
  'pagina',
  'pages',
  'physical_desc',
  'descricao_fisica',
  'serie',
  'series',
  'colecao',
  'isbn',
  'issn',
  'referencia_completa',
  'referencia',
  'full_reference',
  'citacao',
  'chamada',
  'classification',
  'classificacao',
  'cdd',
  'cdu',
  'tipo',
  'document_type',
  'documenttype',
  'tipo_de_material',
  'unidade',
  'unit',
  'biblioteca',
]);

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row).map(([key, value]) => ({
    key: normalizeHeaderKey(key),
    value,
  }));

  // 1. Exact header match first
  for (const candidate of candidates) {
    const target = normalizeHeaderKey(candidate);
    for (const entry of entries) {
      if (entry.key === target) {
        return entry.value;
      }
    }
  }

  // 2. Partial match only for meaningful multi-char candidates (>= 4 chars)
  for (const candidate of candidates) {
    const target = normalizeHeaderKey(candidate);
    if (target.length < 4) continue;
    for (const entry of entries) {
      if (entry.key.includes(target)) {
        return entry.value;
      }
    }
  }

  return undefined;
}

function formatPagesDesc(rawPages: unknown): string {
  const raw = String(rawPages ?? '').trim();
  if (!raw) return 'Não informado';
  if (/^\d+$/.test(raw)) return `${raw} p.`;
  return raw;
}

function isMissingOrPlaceholder(val?: string): boolean {
  if (!val) return true;
  const lower = val.trim().toLowerCase();
  return (
    !lower ||
    lower === 'não informado' ||
    lower === 'nao informado' ||
    lower === 'autor não informado' ||
    lower === 'editora não informada' ||
    lower === 'publicação não informada' ||
    lower === 'geral'
  );
}

export function buildAbntFallbackReference(book: BookItem): string {
  const authorPart = !isMissingOrPlaceholder(book.authors)
    ? `${book.authors.replace(/\.+$/, '')}. `
    : '';
  const titlePart = book.title ? `${book.title.replace(/\.+$/, '')}. ` : '';
  const editionPart = book.edition ? `${book.edition.replace(/\.+$/, '')}. ` : '';
  const pubPart = !isMissingOrPlaceholder(book.publication)
    ? `${book.publication.replace(/\.+$/, '')}. `
    : '';
  const pagesPart = !isMissingOrPlaceholder(book.physicalDesc)
    ? `${book.physicalDesc.replace(/\.+$/, '')}.`
    : '';
  const seriesPart = book.series ? ` (${book.series}).` : '';
  return `${authorPart}${titlePart}${editionPart}${pubPart}${pagesPart}${seriesPart}`
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBookSpreadsheetRows(
  rows: Record<string, unknown>[],
  rowOffset = 0
): BookItem[] {
  const books: BookItem[] = [];

  rows.forEach((row, rowIndex) => {
    const index = rowOffset + rowIndex; // contínuo entre abas: códigos automáticos não se repetem
    const rawCode = getField(row, ['codigo', 'code', 'cod', 'cdigo']);
    const rawAuthor = getField(row, ['autor_ref', 'autor', 'author', 'autores']);
    const rawTitle = getField(row, ['titulo_ref', 'titulo', 'title', 'nome', 'obra', 'ttulo']);
    const rawCollab = getField(row, [
      'colaboradores',
      'colaborador',
      'collaborators',
      'tradutor',
      'ilustrador',
      'organizador',
    ]);
    const rawEdition = getField(row, ['edicao', 'edition', 'edio']);
    const rawLocation = getField(row, ['local', 'publication_location', 'cidade']);
    const rawPublisher = getField(row, ['editora', 'publisher']);
    const rawYear = getField(row, ['ano', 'year', 'data']);
    const rawPages = getField(row, [
      'paginas',
      'pagina',
      'pages',
      'physical_desc',
      'descricao_fisica',
      'pginas',
    ]);
    const rawSeries = getField(row, ['serie', 'series', 'colecao', 'srie']);
    const rawIsbn = getField(row, ['isbn', 'issn', 'isbn13', 'isbn10']);
    const rawRef = getField(row, [
      'referencia_completa',
      'referencia',
      'full_reference',
      'citacao',
      'referncia_completa',
    ]);
    const rawCall = getField(row, [
      'chamada',
      'numero_chamada',
      'classification',
      'classificacao',
      'cdd',
      'cdu',
    ]);
    const rawType = getField(row, [
      'tipo',
      'document_type',
      'documenttype',
      'tipo_de_material',
    ]);
    const rawUnit = getField(row, ['unidade', 'unit', 'biblioteca']);

    const authorsStr = String(rawAuthor ?? '').trim();
    const rawTitleStr = String(rawTitle ?? '').trim();
    const fullRefStr = String(rawRef ?? '').trim();
    const fallbackTitleFromRef = fullRefStr
      ? fullRefStr.split(/\.\s+/)[1]?.trim() || fullRefStr.split('.')[0]?.trim() || ''
      : '';
    const titleVal = rawTitleStr || fallbackTitleFromRef;

    const sanitizedIsbn = rawIsbn ? sanitizeIsbn(String(rawIsbn)) : '';
    // Excel guarda ISBN-10 como número e come os zeros da esquerda.
    const isbnClean = /^\d{8,9}$/.test(sanitizedIsbn)
      ? sanitizedIsbn.padStart(10, '0')
      : sanitizedIsbn;

    if (!authorsStr && !titleVal && !isbnClean && !fullRefStr) return;

    const code = String(rawCode ?? `17.0${index + 1}`).trim() || `17.0${index + 1}`;
    const documentType = String(rawType ?? '').trim() || 'Livro';
    const classification = String(rawCall ?? '').trim() || 'Geral';
    const unit = String(rawUnit ?? '').trim() || 'Biblioteca Sinhá Junqueira';
    const authors = authorsStr || 'Autor não informado';
    const collaborators = String(rawCollab ?? '').trim() || undefined;
    const edition = String(rawEdition ?? '').trim() || undefined;
    const publicationLocation = String(rawLocation ?? '').trim() || undefined;
    const publisher = String(rawPublisher ?? '').trim() || undefined;
    const yearMatch = String(rawYear ?? '').match(/\d{4}/);
    const year = yearMatch ? yearMatch[0] : 'Não informado';
    const physicalDesc = formatPagesDesc(rawPages);
    const series = String(rawSeries ?? '').trim() || undefined;
    const fullReference = fullRefStr || undefined;

    const locationPrefix = publicationLocation ? `${publicationLocation}: ` : '';
    const pubBase = publisher || (locationPrefix ? 'Editora não informada' : '');
    const publication =
      locationPrefix || pubBase
        ? `${locationPrefix}${pubBase}${year !== 'Não informado' ? `, ${year}` : ''}`.trim()
        : year !== 'Não informado'
          ? year
          : 'Publicação não informada';

    const tones = ['#1E293B', '#1D4ED8', '#0F766E', '#12263A', '#334155'];
    const coverTone = tones[index % tones.length];

    const finalTitle = titleVal || (isbnClean ? `ISBN ${isbnClean}` : `Livro ${code}`);

    books.push({
      id: `imp-book-${index}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      title: finalTitle,
      documentType,
      classification,
      authors,
      collaborators,
      edition,
      publicationLocation,
      publisher,
      publication,
      year,
      area: documentType !== 'Livro' ? documentType : 'Literatura Geral',
      language: 'Português',
      unit,
      physicalDesc,
      series,
      isbn: isbnClean || 'Não informado',
      fullReference,
      summary: `Registro importado da planilha para "${finalTitle}". Os dados faltantes (capa, sinopse e complementos bibliográficos) estão sendo consultados automaticamente.`,
      summarySource: 'Planilha Importada',
      coverTone,
      importedFromSpreadsheet: true,
      enrichmentPending: true,
    });
  });

  return books;
}

/**
 * Merges external lookup metadata into an imported spreadsheet book WITHOUT
 * overwriting fields the user already supplied in the spreadsheet, and refuses
 * to apply cover/synopsis if the lookup returned an unrelated book title.
 */
export function enrichBookWithLookup(book: BookItem, lookupBook: BookItem): BookItem {
  if (!isTitleCompatible(book.title, lookupBook.title)) {
    const unchanged: BookItem = {
      ...book,
      enrichmentPending: false,
    };
    if (!unchanged.fullReference) {
      unchanged.fullReference = buildAbntFallbackReference(unchanged);
    }
    return unchanged;
  }

  const nextAuthors = !isMissingOrPlaceholder(book.authors)
    ? book.authors
    : lookupBook.authors;
  const nextTitle =
    book.title && !book.title.startsWith('ISBN ') && !book.title.startsWith('Livro ')
      ? book.title
      : lookupBook.title;
  const nextPublisher = !isMissingOrPlaceholder(book.publisher)
    ? book.publisher
    : lookupBook.publisher;
  const nextLocation = !isMissingOrPlaceholder(book.publicationLocation)
    ? book.publicationLocation
    : lookupBook.publicationLocation;
  const nextYear = !isMissingOrPlaceholder(book.year) ? book.year : lookupBook.year;
  const nextPhysical = !isMissingOrPlaceholder(book.physicalDesc)
    ? book.physicalDesc
    : lookupBook.physicalDesc;
  const nextIsbn = !isMissingOrPlaceholder(book.isbn) ? book.isbn : lookupBook.isbn;
  const nextClassification = !isMissingOrPlaceholder(book.classification)
    ? book.classification
    : lookupBook.classification;
  const nextArea =
    book.area && book.area !== 'Literatura Geral' && book.area !== 'Livro'
      ? book.area
      : lookupBook.area;

  let nextPublication = book.publication;
  if (isMissingOrPlaceholder(book.publication)) {
    nextPublication = lookupBook.publication;
  } else if (nextPublisher || nextLocation || (nextYear && !isMissingOrPlaceholder(nextYear))) {
    const locPrefix = nextLocation ? `${nextLocation}: ` : '';
    const pubPart = nextPublisher || '';
    const rebuilt = `${locPrefix}${pubPart}${
      pubPart && nextYear && !isMissingOrPlaceholder(nextYear)
        ? `, ${nextYear}`
        : !pubPart && nextYear && !isMissingOrPlaceholder(nextYear)
          ? nextYear
          : ''
    }`.trim();
    const gainedFromLookup =
      nextPublisher !== book.publisher || nextLocation !== book.publicationLocation;
    if (gainedFromLookup && rebuilt) {
      nextPublication = rebuilt;
    }
  }

  const hasCustomSummary =
    Boolean(book.summary) &&
    book.summarySource !== 'Planilha Importada' &&
    !book.summary.startsWith('Resumo não disponível');
  const hasLookupSummary =
    Boolean(lookupBook.summary) &&
    !lookupBook.summary.startsWith('Resumo não disponível') &&
    !looksLikeJunkSummary(lookupBook.summary);

  const nextSummary = hasCustomSummary
    ? book.summary
    : hasLookupSummary
      ? lookupBook.summary
      : book.summary;
  const nextSummarySource = hasCustomSummary
    ? book.summarySource
    : hasLookupSummary
      ? lookupBook.summarySource
      : book.summarySource;

  const merged: BookItem = {
    ...book,
    title: nextTitle,
    originalTitle: book.originalTitle ?? lookupBook.originalTitle,
    authors: nextAuthors,
    publisher: nextPublisher,
    publicationLocation: nextLocation,
    year: nextYear,
    publication: nextPublication,
    physicalDesc: nextPhysical,
    isbn: nextIsbn,
    classification: nextClassification,
    area: nextArea,
    language: book.language || lookupBook.language,
    summary: nextSummary,
    summarySource: nextSummarySource,
    coverUrl:
      book.coverSource === 'Personalizada'
        ? book.coverUrl
        : book.coverUrl ?? lookupBook.coverUrl,
    coverSource:
      book.coverSource === 'Personalizada'
        ? book.coverSource
        : book.coverUrl
          ? book.coverSource
          : lookupBook.coverSource,
    dimensions: book.dimensions ?? lookupBook.dimensions,
    format: book.format ?? lookupBook.format,
    publishedFullDate: book.publishedFullDate ?? lookupBook.publishedFullDate,
    relatedIsbns: book.relatedIsbns ?? lookupBook.relatedIsbns,
    googleBooksUrl: book.googleBooksUrl ?? lookupBook.googleBooksUrl,
    googlePreviewUrl: book.googlePreviewUrl ?? lookupBook.googlePreviewUrl,
    openLibraryUrl: book.openLibraryUrl ?? lookupBook.openLibraryUrl,
    amazonSearchUrl: book.amazonSearchUrl ?? lookupBook.amazonSearchUrl,
    retailPrice: book.retailPrice ?? lookupBook.retailPrice,
    sourcesUsed: Array.from(
      new Set([...(book.sourcesUsed ?? []), ...(lookupBook.sourcesUsed ?? [])])
    ),
    enrichmentPending: false,
  };

  if (!merged.fullReference) {
    merged.fullReference = buildAbntFallbackReference(merged);
  }

  return merged;
}

function readSheetCellMatrix(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const matrix: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      if (!cell || cell.v === undefined || cell.v === null) {
        row.push('');
        continue;
      }
      if (typeof cell.v === 'string') {
        row.push(cell.v.trim());
        continue;
      }
      if (typeof cell.v === 'number') {
        // Use formatted string unless Excel turned large integers (like 13-digit ISBNs) into 9.78E+12
        const formatted = cell.w ? String(cell.w).trim() : '';
        if (formatted && !/[eE][+-]?\d+/.test(formatted)) {
          row.push(formatted);
        } else {
          row.push(
            Number.isFinite(cell.v)
              ? cell.v.toLocaleString('en-US', {
                  useGrouping: false,
                  maximumFractionDigits: 6,
                })
              : ''
          );
        }
        continue;
      }
      row.push(String(cell.w ?? cell.v).trim());
    }
    if (row.some((v) => v !== '')) {
      matrix.push(row);
    }
  }

  return matrix;
}

function scoreHeaderCells(cells: string[]): number {
  let score = 0;
  const seen = new Set<string>();
  for (const raw of cells) {
    const norm = normalizeHeaderKey(raw);
    if (!norm || seen.has(norm)) continue;
    if (KNOWN_BOOK_HEADER_ALIASES.has(norm)) {
      seen.add(norm);
      score += 1;
    }
  }
  return score;
}

function extractBooksFromWorkbook(workbook: XLSX.WorkBook): {
  books: BookItem[];
  detectedHeaders: string[];
} {
  const allBooks: BookItem[] = [];
  const detectedHeaders: string[] = [];
  let rowOffset = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = readSheetCellMatrix(sheet);
    if (matrix.length < 2) continue;

    let bestHeaderIndex = 0;
    let bestScore = -1;
    const scanLimit = Math.min(matrix.length - 1, 30);

    for (let i = 0; i < scanLimit; i += 1) {
      const score = scoreHeaderCells(matrix[i]);
      if (score > bestScore) {
        bestScore = score;
        bestHeaderIndex = i;
      }
    }

    if (bestScore <= 0) {
      // Fallback: collect first non-empty row headers for error diagnostics
      for (const cell of matrix[0]) {
        if (cell && !detectedHeaders.includes(cell)) detectedHeaders.push(cell);
      }
      continue;
    }

    const headerRow = matrix[bestHeaderIndex];
    for (const h of headerRow) {
      if (h && !detectedHeaders.includes(h)) detectedHeaders.push(h);
    }

    const rowObjects: Record<string, unknown>[] = [];
    for (let r = bestHeaderIndex + 1; r < matrix.length; r += 1) {
      const dataRow = matrix[r];
      const obj: Record<string, unknown> = {};
      headerRow.forEach((headerName, colIdx) => {
        const key = headerName || `col_${colIdx}`;
        if (!(key in obj)) {
          obj[key] = dataRow[colIdx] ?? '';
        }
      });
      rowObjects.push(obj);
    }

    allBooks.push(...parseBookSpreadsheetRows(rowObjects, rowOffset));
    rowOffset += rowObjects.length;
  }

  return { books: allBooks, detectedHeaders };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') return line.split('\t').map((s) => s.trim());
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function decodeSpreadsheetBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
  }

  try {
    return new TextDecoder('utf-8', { fatal: true })
      .decode(bytes)
      .replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252')
      .decode(bytes)
      .replace(/^\uFEFF/, '');
  }
}

export function parseBookFileTextWithDiagnostics(text: string): {
  books: BookItem[];
  detectedHeaders: string[];
} {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { books: [], detectedHeaders: [] };

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { books: [], detectedHeaders: [] };

  const candidates = ['\t', ';', '|', ','];
  let bestDelimiter = ',';
  let bestScore = -1;

  for (const line of lines.slice(0, 15)) {
    for (const delim of candidates) {
      const cells = splitDelimitedLine(line, delim);
      if (cells.length < 2) continue;
      const score = scoreHeaderCells(cells);
      if (
        score > bestScore ||
        (score === bestScore && delim === '\t' && line.includes('\t')) ||
        (score === bestScore &&
          delim === ';' &&
          line.split(';').length >= line.split(',').length)
      ) {
        bestScore = score;
        bestDelimiter = delim;
      }
    }
  }

  let textToParse = cleaned;
  if (bestScore < 2) {
    // Support multi-space aligned text tables (2+ spaces between columns)
    const spaceHeaderIdx = lines
      .slice(0, 15)
      .findIndex((l) => scoreHeaderCells(l.trim().split(/\s{2,}/)) >= 2);
    if (spaceHeaderIdx >= 0) {
      textToParse = lines
        .slice(spaceHeaderIdx)
        .map((l) => l.trim().split(/\s{2,}/).join('\t'))
        .join('\n');
      bestDelimiter = '\t';
    } else if (bestScore <= 0) {
      const firstLine = lines[0];
      bestDelimiter = firstLine.includes('\t')
        ? '\t'
        : firstLine.includes(';') && firstLine.split(';').length >= firstLine.split(',').length
          ? ';'
          : ',';
    }
  }

  const workbook = XLSX.read(textToParse, {
    type: 'string',
    FS: bestDelimiter,
    raw: true,
  });

  return extractBooksFromWorkbook(workbook);
}

export function parseBookFileText(text: string): BookItem[] {
  return parseBookFileTextWithDiagnostics(text).books;
}

export function parseBookExcelBufferWithDiagnostics(buffer: ArrayBuffer): {
  books: BookItem[];
  detectedHeaders: string[];
} {
  const workbook = XLSX.read(buffer, { type: 'array' });
  return extractBooksFromWorkbook(workbook);
}

export function parseBookExcelBuffer(buffer: ArrayBuffer): BookItem[] {
  return parseBookExcelBufferWithDiagnostics(buffer).books;
}

export function parseBookUploadWithDiagnostics(
  buffer: ArrayBuffer,
  fileName = ''
): {
  books: BookItem[];
  detectedHeaders: string[];
} {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const isTextExt = ext === 'csv' || ext === 'tsv' || ext === 'txt';

  if (isTextExt) {
    const text = decodeSpreadsheetBytes(buffer);
    const textResult = parseBookFileTextWithDiagnostics(text);
    if (textResult.books.length > 0) return textResult;

    try {
      const wbResult = parseBookExcelBufferWithDiagnostics(buffer);
      if (wbResult.books.length > 0) return wbResult;
    } catch {
      // Ignore fallback parse error
    }
    return textResult;
  }

  let wbResult: { books: BookItem[]; detectedHeaders: string[] } = {
    books: [],
    detectedHeaders: [],
  };
  try {
    wbResult = parseBookExcelBufferWithDiagnostics(buffer);
    if (wbResult.books.length > 0) return wbResult;
  } catch {
    // Fall back to decoded text parsing (e.g., TSV/CSV renamed to .xls)
  }

  try {
    const text = decodeSpreadsheetBytes(buffer);
    const textResult = parseBookFileTextWithDiagnostics(text);
    if (textResult.books.length > 0) return textResult;
  } catch {
    // Ignore fallback parse error
  }

  return wbResult;
}
