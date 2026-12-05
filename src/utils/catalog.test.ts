import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_BOOKS } from '../data/books';
import {
  computeCatalogFacets,
  countActiveFilters,
  DEFAULT_CATALOG_FILTERS,
  filterAndSortBooks,
  looksLikeJunkSummary,
  toggleFacetValue,
  truncateSummary,
} from './catalog';

test('looksLikeJunkSummary recusa trechos soltos e aceita resumos de verdade', () => {
  assert.equal(looksLikeJunkSummary('Short stories.'), true);
  assert.equal(looksLikeJunkSummary('... Barbosa . - - N . 319.714-57 . Rio de Janeiro : Record , 2010 .'), true);
  assert.equal(
    looksLikeJunkSummary('O brasileiro Douglas Brooks se apaixonou pelo hóquei no gelo aos quatro anos de idade.'),
    false
  );
});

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

test('busca ignora acento e acha as palavras em qualquer ordem', () => {
  const books = [
    { ...CATALOG_BOOKS[0], id: 'a', title: 'Os Lusíadas', authors: 'CAMÕES, Luís de' },
    { ...CATALOG_BOOKS[0], id: 'b', title: 'Dom Casmurro', authors: 'ASSIS, Machado de' },
  ];
  const find = (query: string) =>
    filterAndSortBooks(books, { ...DEFAULT_CATALOG_FILTERS, query }).map((b) => b.id);
  assert.deepEqual(find('lusiadas'), ['a']);
  assert.deepEqual(find('LUSÍADAS camoes'), ['a']);
  assert.deepEqual(find('machado de assis'), ['b']);
  assert.deepEqual(find('assis lusiadas'), []);
});

test('livros com capa primeiro e autores com mais livros no topo do filtro', () => {
  const base = CATALOG_BOOKS[0];
  const books = [
    { ...base, id: 'sem-novo', year: '2026', coverUrl: undefined, authors: 'SILVA, Ana' },
    { ...base, id: 'com-velho', year: '2001', coverUrl: 'https://x/capa.jpg', authors: 'SOUZA, Bia' },
    { ...base, id: 'com-novo', year: '2020', coverUrl: 'https://x/capa2.jpg', authors: 'SOUZA, Bia' },
  ];
  const order = filterAndSortBooks(books, { ...DEFAULT_CATALOG_FILTERS, sortBy: 'newest' }).map((b) => b.id);
  assert.deepEqual(order, ['com-novo', 'com-velho', 'sem-novo']);
  const authors = computeCatalogFacets(books, DEFAULT_CATALOG_FILTERS)
    .find((g) => g.key === 'authors')!
    .options.map((o) => o.count);
  assert.deepEqual(authors, [...authors].sort((a, b) => b - a));
});

test('filtro de ano: mais novo primeiro e "Não informado" no fim', () => {
  const books = ['2019', 'Não informado', '2026', '2020', '1800'].map((year, i) => ({
    ...CATALOG_BOOKS[0],
    id: String(i),
    year,
  }));
  const years = computeCatalogFacets(books, DEFAULT_CATALOG_FILTERS)
    .find((g) => g.key === 'years')!
    .options.map((o) => o.value);
  assert.deepEqual(years, ['2026', '2020', '2019', '1800', 'Não informado']);
});

test('busca procura pelo começo das palavras: "it" não acha "literatura"', () => {
  const mk = (id: string, title: string) => ({ ...CATALOG_BOOKS[0], id, title, authors: 'Fulano', fullReference: '', publication: '', publisher: '', series: '', classification: '', code: '', isbn: '' });
  const list = [mk('a', 'It: a coisa'), mk('b', 'Literatura brasileira'), mk('c', 'Itália')];
  const ids = filterAndSortBooks(list as any, { ...DEFAULT_CATALOG_FILTERS, query: 'it' }).map((b) => b.id).sort();
  assert.deepEqual(ids, ['a', 'c']);
});
