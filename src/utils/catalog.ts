import type { BookItem } from '../data/books';
import { extractPeopleFromBook } from './authorConnections';

export type CatalogSortOption = 'newest' | 'oldest' | 'title';
export type CatalogPageSize = 12 | 24 | 48;

export interface CatalogFiltersState {
  query: string;
  sortBy: CatalogSortOption;
  pageSize: CatalogPageSize;
  documentTypes: string[];
  years: string[];
  areas: string[];
  authors: string[];
  languages: string[];
  units: string[];
}

export type FacetKey = 'documentTypes' | 'years' | 'areas' | 'authors' | 'languages' | 'units';

export interface FacetOption {
  value: string;
  count: number;
  selected: boolean;
}

export interface FacetGroup {
  key: FacetKey;
  label: string;
  options: FacetOption[];
}

export const DEFAULT_CATALOG_FILTERS: CatalogFiltersState = {
  query: '',
  sortBy: 'newest',
  pageSize: 12,
  documentTypes: [],
  years: [],
  areas: [],
  authors: [],
  languages: [],
  units: [],
};

// Área pela CDD da chamada (ex.: "869 C314m"). Sem CDD reconhecível, fica a área gravada no livro.
const CDD_LITERATURAS: Record<string, string> = {
  '81': 'Literatura norte-americana',
  '82': 'Literatura inglesa',
  '83': 'Literatura alemã',
  '84': 'Literatura francesa',
  '85': 'Literatura italiana',
  '86': 'Literatura espanhola',
  '87': 'Literatura latina',
  '88': 'Literatura grega',
  '89': 'Outras literaturas',
};
const CDD_CLASSES = [
  'Generalidades', 'Filosofia e psicologia', 'Religião', 'Ciências sociais', 'Linguagem',
  'Ciências naturais e matemática', 'Tecnologia', 'Artes e lazer', 'Literatura', 'História e geografia',
];

export function areaFromCdd(
  classification?: string,
  authorNationality?: BookItem['authorNationality']
): string | null {
  const m = String(classification ?? '').trim().match(/^([A-Za-z]*)\s*(\d{3})/);
  if (!m) return null;
  const [, prefix, cdd] = m;
  let area: string;
  if (cdd.startsWith('869')) {
    // A CDD 869 serve às duas literaturas: decide a chamada B869 ou a nacionalidade do autor.
    const nat = /^B$/i.test(prefix) ? 'BR' : authorNationality;
    area = nat === 'BR' ? 'Literatura brasileira' : nat === 'PT' ? 'Literatura portuguesa' : 'Literatura em língua portuguesa';
  }
  else if (cdd[0] === '8') area = CDD_LITERATURAS[cdd.slice(0, 2)] ?? 'Literatura';
  else area = CDD_CLASSES[Number(cdd[0])];
  return /^J$/i.test(prefix) ? `${area} (infantojuvenil)` : area;
}

export function bookArea(book: BookItem): string {
  return areaFromCdd(book.classification, book.authorNationality) ?? book.area;
}

// Resumo que pode aparecer no site: some o aviso da importação e o texto em inglês.
/** Trecho sem sentido (ex.: "... Barbosa . - - N . 319.714-57 ..."): curto demais, pouca letra ou cheio de pedaços soltos. */
export function looksLikeJunkSummary(s: string): boolean {
  const text = s.trim();
  if (text.length < 25) return true;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (letters / text.length < 0.6) return true;
  return (text.match(/\s[.\-–]\s/g) ?? []).length >= 3;
}

export function bookSummary(book: BookItem): string {
  const s = (book.summary ?? '').trim();
  if (!s || book.summarySource === 'Planilha Importada' || s.startsWith('Resumo não disponível')) return '';
  if (looksLikeJunkSummary(s)) return '';
  const en = (s.match(/\b(the|and|of|is|was|with|his|her|this|an|includes|collection|novel)\b/gi) ?? []).length;
  const pt = (s.match(/\b(de|que|o|e|um|uma|não|com|para|em|sua|seu|do|da|os|as)\b/gi) ?? []).length;
  return en > pt ? '' : s;
}

export function bookAuthors(book: BookItem): string[] {
  return extractPeopleFromBook(book).authors.map((a) => a.displayName);
}

// Busca sem acento e sem maiúsculas: "conceicao" acha "Conceição".
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Texto pesquisável de cada livro, guardado para não refazer a cada tecla.
const searchTextCache = new WeakMap<BookItem, string>();
function searchText(book: BookItem): string {
  let s = searchTextCache.get(book);
  if (s === undefined) {
    s = foldText(
      [
        book.title,
        book.originalTitle,
        book.authors,
        ...bookAuthors(book),
        book.collaborators,
        book.publication,
        book.publisher,
        book.publicationLocation,
        book.series,
        book.fullReference,
        book.code,
        book.isbn,
        book.classification,
        book.documentType,
        bookArea(book),
      ]
        .filter(Boolean)
        .join(' \n ')
    );
    searchTextCache.set(book, s);
  }
  return s;
}

// Cada palavra da busca precisa começar uma palavra do livro, em qualquer ordem: "machado de assis" acha
// "ASSIS, Machado de", e "it" não acha mais todo livro com "literatura" (achava os 1.823).
let queryCache: { query: string; patterns: RegExp[] } = { query: '', patterns: [] };
function queryPatterns(query: string): RegExp[] {
  if (queryCache.query !== query) {
    const words = foldText(query).split(/[\s,;]+/).filter(Boolean);
    queryCache = {
      query,
      patterns: words.map((w) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')),
    };
  }
  return queryCache.patterns;
}

function matchesQuery(book: BookItem, query: string): boolean {
  const patterns = queryPatterns(query);
  if (patterns.length === 0) return true;
  const text = searchText(book);
  return patterns.every((re) => re.test(text));
}

function matchesFacetSelections(
  book: BookItem,
  filters: CatalogFiltersState,
  omitKey?: FacetKey
): boolean {
  if (omitKey !== 'documentTypes' && filters.documentTypes.length > 0) {
    if (!filters.documentTypes.includes(book.documentType)) return false;
  }
  if (omitKey !== 'years' && filters.years.length > 0) {
    if (!filters.years.includes(book.year)) return false;
  }
  if (omitKey !== 'areas' && filters.areas.length > 0) {
    if (!filters.areas.includes(bookArea(book))) return false;
  }
  if (omitKey !== 'authors' && filters.authors.length > 0) {
    if (!bookAuthors(book).some((a) => filters.authors.includes(a))) return false;
  }
  if (omitKey !== 'languages' && filters.languages.length > 0) {
    if (!filters.languages.includes(book.language)) return false;
  }
  if (omitKey !== 'units' && filters.units.length > 0) {
    if (!filters.units.includes(book.unit)) return false;
  }
  return true;
}

export function filterAndSortBooks(
  books: BookItem[],
  filters: CatalogFiltersState
): BookItem[] {
  const filtered = books.filter(
    (book) => matchesQuery(book, filters.query) && matchesFacetSelections(book, filters)
  );

  const sorted = [...filtered].sort((a, b) => {
    // Livros com capa primeiro; os sem capa vão para o fim, na mesma ordem escolhida.
    const coverDiff = Number(!a.coverUrl) - Number(!b.coverUrl);
    if (coverDiff !== 0) return coverDiff;
    if (filters.sortBy === 'title') {
      return a.title.localeCompare(b.title, 'pt-BR');
    }
    const aYear = Number(a.year);
    const bYear = Number(b.year);
    const aNum = Number.isFinite(aYear) ? aYear : 0;
    const bNum = Number.isFinite(bYear) ? bYear : 0;
    const yearDiff = aNum - bNum;
    if (yearDiff !== 0) {
      return filters.sortBy === 'newest' ? -yearDiff : yearDiff;
    }
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  return sorted.slice(0, filters.pageSize);
}

export function countAllMatchingBooks(
  books: BookItem[],
  filters: CatalogFiltersState
): number {
  return books.filter(
    (book) => matchesQuery(book, filters.query) && matchesFacetSelections(book, filters)
  ).length;
}

const FACET_DEFINITIONS: Array<{
  key: FacetKey;
  label: string;
  getValue: (book: BookItem) => string | string[];
  sortOptions?: (a: string, b: string) => number;
}> = [
  {
    key: 'documentTypes',
    label: 'Tipos de Documentos',
    getValue: (b) => b.documentType,
  },
  {
    key: 'years',
    label: 'Ano',
    getValue: (b) => b.year,
    // Mais novo primeiro; "Não informado" e outros textos no fim.
    sortOptions: (a, b) => {
      const na = Number(a);
      const nb = Number(b);
      const fa = Number.isFinite(na);
      const fb = Number.isFinite(nb);
      if (fa && fb) return nb - na;
      if (fa !== fb) return fa ? -1 : 1;
      return a.localeCompare(b, 'pt-BR');
    },
  },
  {
    key: 'areas',
    label: 'Áreas',
    getValue: bookArea,
  },
  {
    key: 'authors',
    label: 'Autores',
    getValue: bookAuthors,
  },
  {
    key: 'languages',
    label: 'Idiomas',
    getValue: (b) => b.language,
  },
  {
    key: 'units',
    label: 'Unidades',
    getValue: (b) => b.unit,
  },
];

export function computeCatalogFacets(
  books: BookItem[],
  filters: CatalogFiltersState
): FacetGroup[] {
  return FACET_DEFINITIONS.map((def) => {
    const valuesOf = (b: BookItem) => [def.getValue(b)].flat();
    const allValues = Array.from(new Set(books.flatMap(valuesOf)));
    const orderedValues = def.sortOptions
      ? [...allValues].sort(def.sortOptions)
      : [...allValues].sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const matchingBooks = books.filter(
      (b) => matchesQuery(b, filters.query) && matchesFacetSelections(b, filters, def.key)
    );

    // Uma passada só pelos livros (antes era livros × valores: 10 s com 1.800 livros).
    const counts = new Map<string, number>();
    for (const b of matchingBooks) {
      for (const v of new Set(valuesOf(b))) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const options: FacetOption[] = orderedValues.map((val) => ({
      value: val,
      count: counts.get(val) ?? 0,
      selected: filters[def.key].includes(val),
    }));
    // Autores: quem tem mais livros primeiro (empate: ordem alfabética).
    if (def.key === 'authors') options.sort((a, b) => b.count - a.count);

    return {
      key: def.key,
      label: def.label,
      options,
    };
  });
}

export function countActiveFilters(filters: CatalogFiltersState): number {
  return (
    filters.documentTypes.length +
    filters.years.length +
    filters.areas.length +
    filters.authors.length +
    filters.languages.length +
    filters.units.length
  );
}

export function toggleFacetValue(
  filters: CatalogFiltersState,
  key: FacetKey,
  value: string
): CatalogFiltersState {
  const current = filters[key];
  const exists = current.includes(value);
  return {
    ...filters,
    [key]: exists ? current.filter((v) => v !== value) : [...current, value],
  };
}

export function truncateSummary(
  text: string,
  maxChars = 155
): { preview: string; truncated: boolean } {
  const clean = text.trim();
  if (clean.length <= maxChars) {
    return { preview: clean, truncated: false };
  }
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  const preview = (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim();
  return { preview: `${preview}…`, truncated: true };
}
