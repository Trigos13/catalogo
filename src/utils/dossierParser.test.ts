import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPrimaryAuthorName,
  isLikelyBookOrAuthorWikiMatch,
  mapAreaToWikipediaGenre,
  parseGoogleViewApiScript,
  parseWikipediaPlainSections,
  pickPublicArchivePdf,
  sanitizeExternalHttpUrl,
  stripHtmlToParagraphs,
} from './dossierParser';

test('extractPrimaryAuthorName normalizes catalog author names cleanly', () => {
  assert.equal(
    extractPrimaryAuthorName('ASSIS, Machado de.'),
    'Machado de Assis'
  );
  assert.equal(
    extractPrimaryAuthorName('BOYCE, Kristy; Ana Beatriz Omuro (Tradutor).'),
    'Kristy Boyce'
  );
  assert.equal(extractPrimaryAuthorName('George Orwell'), 'George Orwell');
});

test('parseWikipediaPlainSections separates intro, enredo, personagens, temas, and recepção', () => {
  const sample = `Dom Casmurro é um romance brasileiro de 1899.

== Enredo ==
Bentinho e Capitu crescem juntos no Rio de Janeiro.

== Personagens ==
Bento Santiago, Capitu e Escobar são os personagens centrais.

== Características ==
A obra explora ciúme e narrador não confiável.

== Recepção e adaptações ==
Recebeu adaptações para cinema, teatro e minissérie.`;

  const parsed = parseWikipediaPlainSections(sample);
  assert.ok(parsed.intro?.includes('1899'));
  assert.ok(parsed.plotText?.includes('Bentinho e Capitu'));
  assert.ok(parsed.charactersText?.includes('Escobar'));
  assert.ok(parsed.themesText?.includes('narrador não confiável'));
  assert.ok(parsed.receptionText?.includes('minissérie'));
});

test('mapAreaToWikipediaGenre maps Portuguese library areas to Wikipedia and Google subjects', () => {
  const yaf = mapAreaToWikipediaGenre('Literatura Juvenil', 'Livro Infanto Juvenil');
  assert.equal(yaf.wikiCandidates[0], 'Literatura infantojuvenil');
  assert.equal(yaf.googleSubject, 'Young Adult Fiction');

  const br = mapAreaToWikipediaGenre('Literatura Brasileira', 'Romance Brasileiro');
  assert.equal(br.wikiCandidates[0], 'Romance');
});

test('isLikelyBookOrAuthorWikiMatch rejects unrelated non-literary pages', () => {
  assert.equal(
    isLikelyBookOrAuthorWikiMatch('Romance brasileiro escrito por Machado de Assis.'),
    true
  );
  assert.equal(
    isLikelyBookOrAuthorWikiMatch('Cidade localizada no interior do estado.', 'município'),
    false
  );
});

test('parseGoogleViewApiScript extracts partial preview, embeddable, and pdf links', () => {
  const script =
    'var _GBSBookInfo = {"_AjWEQAAQBAJ":{"bib_key":"_AjWEQAAQBAJ","info_url":"http://books.google.com/books?id=_AjWEQAAQBAJ","preview_url":"https://books.google.com/books?id=_AjWEQAAQBAJ&printsec=frontcover","thumbnail_url":"http://books.google.com/books/content?id=_AjWEQAAQBAJ&zoom=5&edge=curl","preview":"partial","embeddable":true,"can_download_pdf":false}};';
  const parsed = parseGoogleViewApiScript(script, '_AjWEQAAQBAJ');
  assert.ok(parsed);
  assert.equal(parsed.volumeId, '_AjWEQAAQBAJ');
  assert.equal(parsed.preview, 'partial');
  assert.equal(parsed.embeddable, true);
  assert.equal(parsed.canDownloadPdf, false);
  assert.equal(
    parsed.thumbnailUrl,
    'https://books.google.com/books/content?id=_AjWEQAAQBAJ&zoom=1'
  );
});

test('pickPublicArchivePdf ignores private or encrypted PDFs and selects open Text PDF', () => {
  const picked = pickPublicArchivePdf(
    [
      { name: 'book.lcpdf', format: 'LCP Encrypted PDF', size: '5000000' },
      { name: 'book_encrypted.pdf', format: 'ACS Encrypted PDF', size: '5000000' },
      { name: 'book_priv.pdf', format: 'Text PDF', private: 'true', size: '5000000' },
      { name: 'bwb_P9-BIH-494.pdf', format: 'Text PDF', size: '11618593' },
    ],
    'bwb_P9-BIH-494'
  );
  assert.deepEqual(picked, {
    url: 'https://archive.org/download/bwb_P9-BIH-494/bwb_P9-BIH-494.pdf',
    sizeLabel: '11,1 MB',
    format: 'Text PDF',
  });

  const noneOpen = pickPublicArchivePdf(
    [{ name: 'locked.pdf', format: 'Text PDF', private: 'true', size: '1000' }],
    'locked_item'
  );
  assert.equal(noneOpen, null);
});

test('sanitizeExternalHttpUrl allows http/https and rejects unsafe protocols', () => {
  assert.equal(
    sanitizeExternalHttpUrl('https://editora.com.br/trecho.pdf'),
    'https://editora.com.br/trecho.pdf'
  );
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHttpUrl('not a url'), null);
});

test('stripHtmlToParagraphs cleans Wikisource HTML into readable excerpt text', () => {
  const html =
    '<div class="mw-parser-output"><div>← Digitalização dos originais</div><div>Dom Casmurro&#32;por Machado de Assis</div><div class="prp-pages-output"><p>Do&#160;titulo.</p><p>Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz.</p><p>Cumprimentou-me, sentou-se ao pé de mim e recitou versos.</p></div></div>';
  const clean = stripHtmlToParagraphs(html, 300);
  assert.ok(clean.includes('Do titulo.'));
  assert.ok(clean.includes('Engenho Novo'));
  assert.ok(!clean.includes('&#32;'));
  assert.ok(!clean.includes('&#160;'));
  assert.ok(!clean.includes('Digitalização'));
  assert.ok(!clean.includes('<p>'));
});

test('isTitleCompatible rejects a shorter one-word fragment but keeps real matches', async () => {
  const { isTitleCompatible } = await import('./dossierParser');
  assert.equal(isTitleCompatible('Dom Casmurro', 'Dom'), false);
  assert.equal(isTitleCompatible('Dom Casmurro', 'Dom Casmurro: edição comentada'), true);
  assert.equal(isTitleCompatible('Coraline (edição de bolso)', 'Coraline'), true);
  assert.equal(isTitleCompatible('O pequeno príncipe (bolso)', 'O Pequeno Príncipe'), true);
});
