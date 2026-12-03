import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_BOOKS } from '../data/books';
import {
  computeCatalogFacets,
  countActiveFilters,
  DEFAULT_CATALOG_FILTERS,
  filterAndSortBooks,
  toggleFacetValue,
  truncateSummary,
} from './catalog';

test('filterAndSortBooks sorts by newest, oldest, and title', () => {
  const newest = filterAndSortBooks(CATALOG_BOOKS, {
    ...DEFAULT_CATALOG_FILTERS,
    sortBy: 'newest',
  });
  assert.equal(newest[0].year, '2026');
  assert.equal(newest[0].code, '17.016');

  const oldest = filterAndSortBooks(CATALOG_BOOKS, {
    ...DEFAULT_CATALOG_FILTERS,
    sortBy: 'oldest',
  });
  assert.equal(oldest[0].year, '2019');

  const byTitle = filterAndSortBooks(CATALOG_BOOKS, {
    ...DEFAULT_CATALOG_FILTERS,
    sortBy: 'title',
  });
  assert.equal(byTitle[0].title, 'Dados & disputas');
});

test('filterAndSortBooks filters by query and facet selections', () => {
  const byQuery = filterAndSortBooks(CATALOG_BOOKS, {
    ...DEFAULT_CATALOG_FILTERS,
    query: '17.016',
  });
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].title, 'Dados & disputas');

  const byYear = filterAndSortBooks(CATALOG_BOOKS, {
    ...DEFAULT_CATALOG_FILTERS,
    years: ['2024', '2025'],
  });
  assert.equal(byYear.length, 2);
});

test('computeCatalogFacets returns BNWeb groups with accurate counts', () => {
  const facets = computeCatalogFacets(CATALOG_BOOKS, DEFAULT_CATALOG_FILTERS);
  assert.deepEqual(
    facets.map((f) => f.label),
    ['Tipos de Documentos', 'Ano', 'Áreas', 'Autores', 'Idiomas', 'Unidades']
  );

  const years = facets.find((f) => f.key === 'years');
  assert.ok(years);
  assert.equal(years.options.find((o) => o.value === '2026')?.count, 1);

  const docs = facets.find((f) => f.key === 'documentTypes');
  assert.ok(docs);
  assert.equal(
    docs.options.find((o) => o.value === 'Livro Infanto Juvenil')?.count,
    3
  );
});

test('toggleFacetValue and countActiveFilters update filter state cleanly', () => {
  let state = DEFAULT_CATALOG_FILTERS;
  state = toggleFacetValue(state, 'years', '2026');
  state = toggleFacetValue(state, 'areas', 'Literatura Juvenil');
  assert.equal(countActiveFilters(state), 2);

  state = toggleFacetValue(state, 'years', '2026');
  assert.equal(countActiveFilters(state), 1);
});

test('truncateSummary truncates long synopsis without cutting mid-word', () => {
  const short = truncateSummary('Texto curto.', 50);
  assert.equal(short.truncated, false);

  const long = truncateSummary(CATALOG_BOOKS[0].summary, 120);
  assert.equal(long.truncated, true);
  assert.ok(long.preview.endsWith('…'));
  assert.ok(long.preview.length <= 122);
});
