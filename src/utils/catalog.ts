import type { BookItem } from '../data/books';

export type CatalogSortOption = 'newest' | 'oldest' | 'title';
export type CatalogPageSize = 12 | 24 | 48;

export interface CatalogFiltersState {
  query: string;
  sortBy: CatalogSortOption;
  pageSize: CatalogPageSize;
  documentTypes: string[];
  years: string[];
  areas: string[];
  languages: string[];
  units: string[];
}

export type FacetKey = 'documentTypes' | 'years' | 'areas' | 'languages' | 'units';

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
  languages: [],
  units: [],
};

function matchesQuery(book: BookItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    book.title.toLowerCase().includes(q) ||
    (book.originalTitle?.toLowerCase().includes(q) ?? false) ||
    book.authors.toLowerCase().includes(q) ||
    (book.collaborators?.toLowerCase().includes(q) ?? false) ||
    book.publication.toLowerCase().includes(q) ||
    (book.publisher?.toLowerCase().includes(q) ?? false) ||
    (book.publicationLocation?.toLowerCase().includes(q) ?? false) ||
    (book.series?.toLowerCase().includes(q) ?? false) ||
    (book.fullReference?.toLowerCase().includes(q) ?? false) ||
    book.code.toLowerCase().includes(q) ||
    book.isbn.toLowerCase().includes(q) ||
    book.classification.toLowerCase().includes(q) ||
    book.documentType.toLowerCase().includes(q) ||
    book.area.toLowerCase().includes(q)
  );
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
    if (!filters.areas.includes(book.area)) return false;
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
  getValue: (book: BookItem) => string;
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
    sortOptions: (a, b) => Number(a) - Number(b),
  },
  {
    key: 'areas',
    label: 'Áreas',
    getValue: (b) => b.area,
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
    const allValues = Array.from(new Set(books.map(def.getValue)));
    const orderedValues = def.sortOptions
      ? [...allValues].sort(def.sortOptions)
      : [...allValues].sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const matchingBooks = books.filter(
      (b) => matchesQuery(b, filters.query) && matchesFacetSelections(b, filters, def.key)
    );

    const options: FacetOption[] = orderedValues.map((val) => ({
      value: val,
      count: matchingBooks.filter((b) => def.getValue(b) === val).length,
      selected: filters[def.key].includes(val),
    }));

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
