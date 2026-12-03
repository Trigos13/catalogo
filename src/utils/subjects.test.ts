import test from 'node:test';
import assert from 'node:assert/strict';
import { subjectsInPortuguese, mapAreaToWikipediaGenre } from './dossierParser';

test('assuntos em inglês: traduz os comuns e tira o resto', () => {
  assert.deepEqual(
    subjectsInPortuguese(['Fiction', 'Poetry', 'Accessible book', 'Fiction, family life, general', 'Rio de Janeiro (Brazil)', 'Capitu', 'Religious', 'Adultery']),
    ['Ficção', 'Poesia', 'Rio de Janeiro', 'Religião', 'Adultério']
  );
});

test('área em inglês não vira busca na Wikipédia', () => {
  assert.deepEqual(mapAreaToWikipediaGenre('Fiction').wikiCandidates, ['Literatura']);
  assert.equal(mapAreaToWikipediaGenre('Literatura portuguesa').wikiCandidates[0], 'Literatura de Portugal');
});
