import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAmazonCoverCandidateUrl,
  isbn13ToIsbn10,
  isValidIsbn,
  mapBrasilApiResponse,
  mapGoogleBooksVolume,
  mergeUnifiedLookupResponse,
  sanitizeIsbn,
} from './isbnLookup';
import {
  buildGoogleBooksEmbedUrl,
  parseGoogleBooksAtomFeed,
  pickBestGoogleFeedEntry,
} from './googleFeedParser';

test('sanitizeIsbn and isValidIsbn validate ISBN-10 and ISBN-13 cleanly', () => {
  assert.equal(sanitizeIsbn('978-655-184-031-9'), '9786551840319');
  assert.equal(isValidIsbn('978-655-184-031-9'), true);
  assert.equal(isValidIsbn('0140328726'), true);
  assert.equal(isValidIsbn('12345'), false);
});

test('isbn13ToIsbn10 and getAmazonCoverCandidateUrl compute Amazon ISBN-10 URLs', () => {
  assert.equal(isbn13ToIsbn10('9788535914849'), '8535914846');
  assert.equal(isbn13ToIsbn10('9788594318602'), '859431860X');
  assert.equal(isbn13ToIsbn10('9786551840319'), '6551840310');
  assert.equal(isbn13ToIsbn10('9791234567890'), null);
  assert.equal(
    getAmazonCoverCandidateUrl('9788535914849'),
    'https://images-na.ssl-images-amazon.com/images/P/8535914846.01.LZZZZZZZ.jpg'
  );
});

test('mapGoogleBooksVolume maps Google Books payload and upgrades thumbnail to https', () => {
  const book = mapGoogleBooksVolume('9780140328721', {
    volumeInfo: {
      title: 'Matilda',
      authors: ['Roald Dahl'],
      publisher: 'Puffin',
      publishedDate: '1988-10-01',
      pageCount: 240,
      language: 'en',
      description: 'A brilliant young reader.',
      categories: ['Juvenile Fiction'],
      imageLinks: {
        thumbnail: 'http://books.google.com/books/content?id=test&printsec=frontcover',
      },
    },
  });

  assert.equal(book.title, 'Matilda');
  assert.equal(book.authors, 'Roald Dahl');
  assert.equal(book.year, '1988');
  assert.equal(book.physicalDesc, '240 p.');
  assert.equal(book.language, 'Inglês');
  assert.ok(book.coverUrl?.startsWith('https://'));
});

test('mapBrasilApiResponse maps Brazilian CBL ISBN data accurately', () => {
  const book = mapBrasilApiResponse('9786551840319', {
    title: 'Dados & Disputas',
    authors: ['Kristy Boyce', 'Ana Beatriz Omuro'],
    publisher: 'Pitaya',
    location: 'Rio de Janeiro, RJ',
    year: 2026,
    page_count: 288,
    synopsis: 'Sinopse de teste.',
    subjects: ['Literatura'],
    cover_url: null,
  });

  assert.equal(book.title, 'Dados & Disputas');
  assert.equal(book.publication, 'Rio de Janeiro, RJ: Pitaya, 2026');
  assert.equal(book.physicalDesc, '288 p.');
  assert.equal(book.coverUrl, undefined);
});

test('parseGoogleBooksAtomFeed parses XML entries and pickBestGoogleFeedEntry prefers Portuguese match with cover', () => {
  const sampleXml = `<?xml version='1.0' encoding='UTF-8'?>
  <feed xmlns='http://www.w3.org/2005/Atom' xmlns:gbs='http://schemas.google.com/books/2008' xmlns:gd='http://schemas.google.com/g/2005' xmlns:dc='http://purl.org/dc/terms'>
    <entry>
      <id>http://www.google.com/books/feeds/volumes/EN123</id>
      <title>Quest for Love Collection (Boxed Set)</title>
      <dc:creator>Kristy Boyce</dc:creator>
      <dc:language>en</dc:language>
      <dc:title>Quest for Love Collection (Boxed Set)</dc:title>
    </entry>
    <entry>
      <id>http://www.google.com/books/feeds/volumes/_AjWEQAAQBAJ</id>
      <link rel='http://schemas.google.com/books/2008/thumbnail' href='http://books.google.com/books/content?id=_AjWEQAAQBAJ&amp;printsec=frontcover&amp;img=1&amp;zoom=5'/>
      <link rel='http://schemas.google.com/books/2008/info' href='http://books.google.com/books?id=_AjWEQAAQBAJ'/>
      <link rel='http://schemas.google.com/books/2008/preview' href='http://books.google.com/books?id=_AjWEQAAQBAJ&amp;printsec=frontcover'/>
      <gbs:viewability value='http://schemas.google.com/books/2008#view_partial'/>
      <gbs:embeddability value='http://schemas.google.com/books/2008#embeddable'/>
      <dc:creator>Kristy Boyce</dc:creator>
      <dc:date>2026-06-17</dc:date>
      <dc:description>Sinopse Google Books &amp; mais.</dc:description>
      <dc:format>335 pages</dc:format>
      <dc:identifier>_AjWEQAAQBAJ</dc:identifier>
      <dc:identifier>ISBN:9786551840302</dc:identifier>
      <dc:language>pt-BR</dc:language>
      <gbs:price type='RetailPrice'><gd:money amount='2.51' currencyCode='USD'/></gbs:price>
      <dc:publisher>Editora HR Ltda</dc:publisher>
      <dc:subject>Young Adult Fiction</dc:subject>
      <dc:title>Dados &amp; Disputas</dc:title>
    </entry>
  </feed>`;

  const entries = parseGoogleBooksAtomFeed(sampleXml);
  assert.equal(entries.length, 2);
  const best = pickBestGoogleFeedEntry(entries, {
    title: 'Dados & Disputas',
    author: 'Kristy Boyce',
    preferredLang: 'pt',
  });
  assert.ok(best);
  assert.equal(best.volumeId, '_AjWEQAAQBAJ');
  assert.equal(best.embeddable, true);
  assert.equal(
    buildGoogleBooksEmbedUrl(best.volumeId),
    'https://books.google.com/books?id=_AjWEQAAQBAJ&lpg=PP1&pg=PP1&output=embed'
  );
  assert.equal(best.pageCount, 335);
  assert.equal(best.retailPrice, 'USD 2.51');
  assert.deepEqual(best.isbns, ['9786551840302']);
  assert.equal(
    best.coverUrl,
    'https://books.google.com/books/content?id=_AjWEQAAQBAJ&printsec=frontcover&img=1&zoom=1'
  );
});

test('mergeUnifiedLookupResponse falls back to Google Books cover when Amazon has none and merges all site metadata', () => {
  const result = mergeUnifiedLookupResponse({
    query: '9786551840319',
    searchMode: 'isbn',
    isbn: '9786551840319',
    amazon: {
      found: false,
      coverUrl: null,
      searchUrl: 'https://www.amazon.com.br/s?k=9786551840319',
      note: 'Amazon não disponibilizou imagem pública direta para este ISBN.',
    },
    googleBooks: {
      volumeId: '_AjWEQAAQBAJ',
      title: 'Dados & Disputas',
      authors: ['Kristy Boyce'],
      publisher: 'Editora HR Ltda',
      publishedDate: '2026-06-17',
      description: 'Curta descrição.',
      pageCount: 335,
      language: 'pt-BR',
      categories: ['Young Adult Fiction'],
      isbns: ['9786551840302'],
      coverUrl: 'https://books.google.com/books/content?id=_AjWEQAAQBAJ&printsec=frontcover&img=1&zoom=1',
      verifiedCoverUrl:
        'https://books.google.com/books/content?id=_AjWEQAAQBAJ&printsec=frontcover&img=1&zoom=1',
      infoUrl: 'https://books.google.com/books?id=_AjWEQAAQBAJ',
      previewUrl: 'https://books.google.com/books?id=_AjWEQAAQBAJ&printsec=frontcover',
      viewability: 'view_partial',
    },
    brasilApi: {
      title: 'Dados & Disputas',
      authors: ['Kristy Boyce', 'Ana Beatriz Omuro'],
      publisher: 'Pitaya',
      location: 'Rio de Janeiro, RJ',
      year: 2026,
      page_count: 288,
      format: 'PHYSICAL',
      dimensions: { width: 13.5, height: 20.8, unit: 'CENTIMETER' },
      synopsis: 'Sinopse oficial completa da Câmara Brasileira do Livro para Dados & Disputas.',
      subjects: ['Literatura'],
    },
    openLibrary: null,
    coverProvider: 'Google Books',
    primaryCoverUrl:
      'https://books.google.com/books/content?id=_AjWEQAAQBAJ&printsec=frontcover&img=1&zoom=1',
  });

  assert.equal(result.coverProvider, 'Google Books');
  assert.ok(result.amazonNote?.includes('Google Books'));
  assert.equal(result.book.physicalDesc, '288 p. ; 13,5 × 20,8 cm');
  assert.equal(result.book.format, 'Livro físico');
  assert.equal(result.book.publishedFullDate, '2026-06-17');
  assert.deepEqual(result.book.relatedIsbns, ['9786551840302']);
  assert.equal(result.siteBreakdown.length, 4);
  assert.equal(result.siteBreakdown[1].site, 'Google Books');
  assert.equal(result.siteBreakdown[1].status, 'encontrado');
});

test('pickBestGoogleFeedEntry prefers the real book over summaries that cite title and author', () => {
  const base = { authors: [], categories: [], isbns: [], language: 'pt', coverUrl: 'x' };
  const entries = [
    { ...base, volumeId: 'R', title: 'Resumo - O Alquimista (The Alchemist) - Baseado No Livro De Paulo Coelho' },
    { ...base, volumeId: 'A', title: 'O alquimista', authors: ['Paulo Coelho'] },
  ] as unknown as Parameters<typeof pickBestGoogleFeedEntry>[0];
  assert.equal(pickBestGoogleFeedEntry(entries, { title: 'O Alquimista Paulo Coelho' })?.volumeId, 'A');
});
