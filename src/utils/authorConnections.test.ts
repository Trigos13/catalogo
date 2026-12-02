import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_BOOKS } from '../data/books';
import {
  buildAuthorConnectionClusters,
  extractPeopleFromBook,
  findConnectedCatalogBooks,
  formatPersonDisplay,
  normalizePersonKey,
} from './authorConnections';

test('normalizePersonKey and formatPersonDisplay unify ABNT and natural author formats', () => {
  assert.equal(formatPersonDisplay('BOYCE, Kristy'), 'Kristy Boyce');
  assert.equal(formatPersonDisplay('ASSIS, Machado de.'), 'Machado de Assis');
  assert.equal(normalizePersonKey('BOYCE, Kristy'), normalizePersonKey('Kristy Boyce'));
  assert.equal(formatPersonDisplay('ASSIS, Machado de, 1839-1908.'), 'Machado de Assis');
  assert.equal(formatPersonDisplay('BOYCE, Kristy, 1985-'), 'Kristy Boyce');
  assert.equal(
    normalizePersonKey('Ana Beatriz Omuro (Tradutor).'),
    normalizePersonKey('OMURO, Ana Beatriz (Tradutor)')
  );
});

test('extractPeopleFromBook separates authors and collaborators accurately', () => {
  const people = extractPeopleFromBook(CATALOG_BOOKS[0]);
  assert.equal(people.authors.length, 1);
  assert.equal(people.authors[0].displayName, 'Kristy Boyce');
  assert.equal(people.collaborators.length, 1);
  assert.equal(people.collaborators[0].displayName, 'Ana Beatriz Omuro');
});

test('findConnectedCatalogBooks links books by same author, collaborator, and series', () => {
  const customBooks = [
    {
      ...CATALOG_BOOKS[0],
      series: 'D&D Teen',
    },
    {
      ...CATALOG_BOOKS[1],
      series: 'D&D Teen',
    },
    CATALOG_BOOKS[2],
    CATALOG_BOOKS[3],
  ];

  const connections = findConnectedCatalogBooks(customBooks[0], customBooks);
  assert.equal(connections.sameAuthorBooks.length, 2);
  assert.equal(connections.sameSeriesBooks.length, 1);
  assert.equal(connections.sameSeriesBooks[0].title, 'Dates & Dragons');
});

test('buildAuthorConnectionClusters detects multi-book author and collaborator clusters', () => {
  const clusters = buildAuthorConnectionClusters(CATALOG_BOOKS);
  const kristy = clusters.find((c) => c.displayName === 'Kristy Boyce' && c.role === 'Autor');
  assert.ok(kristy);
  assert.equal(kristy.books.length, 3);

  const omuro = clusters.find(
    (c) => c.displayName === 'Ana Beatriz Omuro' && c.role === 'Colaborador'
  );
  assert.ok(omuro);
  assert.equal(omuro.books.length, 2);
});
