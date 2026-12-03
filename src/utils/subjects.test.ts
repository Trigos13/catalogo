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

import { unwrapScanLines } from './dossierParser';
test('amostra digitalizada vira parágrafos; poema fica igual', () => {
  const prosa = 'Uma noite destas, vindo da cidade para o\n\nEngenho Novo, encontrei no trem da Central um\n\nrapaz aqui do bairro, que eu conheço de vista.\n\n— Continue, disse eu accordando, e fechei os olhos.';
  assert.equal(
    unwrapScanLines(prosa),
    'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista.\n\n— Continue, disse eu accordando, e fechei os olhos.'
  );
  const poema = 'O mar salgado,\nquanto do teu sal\nSão lágrimas de Portugal!';
  assert.equal(unwrapScanLines(poema), poema);
});
