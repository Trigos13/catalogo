import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  BOOK_SPREADSHEET_COLUMNS,
  enrichBookWithLookup,
  parseBookExcelBuffer,
  parseBookFileText,
  parseBookSpreadsheetRows,
} from './bookSpreadsheet';
import type { BookItem } from '../data/books';

test('parseBookSpreadsheetRows parses exact user spreadsheet columns without mismatching Paginas', () => {
  const rows = [
    {
      Código: '17.016',
      Autor_Ref: 'BOYCE, Kristy',
      Titulo_Ref: 'Dados & disputas',
      Colaboradores: 'Ana Beatriz Omuro (Tradutor)',
      Edicao: '1ª ed.',
      Local: 'Rio de Janeiro',
      Editora: 'Pitaya',
      Ano: '2026',
      Paginas: '',
      Serie: 'RPG & Romance',
      ISBN: '978-65-5184-031-9',
      Referencia_Completa:
        'BOYCE, Kristy. Dados & disputas. Rio de Janeiro: Pitaya, 2026.',
      Chamada: 'J810 B789dad',
    },
  ];

  const parsed = parseBookSpreadsheetRows(rows);
  assert.equal(parsed.length, 1);
  const b = parsed[0];
  assert.equal(b.code, '17.016');
  assert.equal(b.authors, 'BOYCE, Kristy');
  assert.equal(b.title, 'Dados & disputas');
  assert.equal(b.collaborators, 'Ana Beatriz Omuro (Tradutor)');
  assert.equal(b.edition, '1ª ed.');
  assert.equal(b.publicationLocation, 'Rio de Janeiro');
  assert.equal(b.publisher, 'Pitaya');
  assert.equal(b.year, '2026');
  assert.equal(b.physicalDesc, 'Não informado');
  assert.equal(b.series, 'RPG & Romance');
  assert.equal(b.isbn, '9786551840319');
  assert.equal(
    b.fullReference,
    'BOYCE, Kristy. Dados & disputas. Rio de Janeiro: Pitaya, 2026.'
  );
  assert.equal(b.classification, 'J810 B789dad');
});

test('parseBookFileText and parseBookExcelBuffer parse TSV/XLSX with exact 13 columns', () => {
  const tsvHeader = BOOK_SPREADSHEET_COLUMNS.join('\t');
  const tsvRow = [
    '10.420',
    'ASSIS, Machado de',
    'Dom Casmurro',
    'Prefácio de Silviano Santiago',
    '2ª',
    'São Paulo',
    'Principis',
    '2019',
    '208',
    'Clássicos da Literatura',
    '9788594318602',
    'ASSIS, Machado de. Dom Casmurro. São Paulo: Principis, 2019.',
    '869.3 A848d',
  ].join('\t');

  const books = parseBookFileText(`${tsvHeader}\n${tsvRow}`);
  assert.equal(books.length, 1);
  assert.equal(books[0].title, 'Dom Casmurro');
  assert.equal(books[0].physicalDesc, '208 p.');
  assert.equal(books[0].series, 'Clássicos da Literatura');

  const ws = XLSX.utils.json_to_sheet([
    {
      Código: '14.638',
      Autor_Ref: 'BOYCE, Kristy',
      Titulo_Ref: 'Dungeons & drama',
      Colaboradores: 'OMURO, Ana Beatriz (Tradutor)',
      Edicao: '1ª',
      Local: 'Rio de Janeiro',
      Editora: 'Pitaya',
      Ano: '2024',
      Paginas: '288 p.',
      Serie: '',
      ISBN: '9786583175007',
      Referencia_Completa: 'BOYCE, Kristy. Dungeons & drama. Rio de Janeiro: Pitaya, 2024.',
      Chamada: 'J810 B789d',
    },
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Livros');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const fromExcel = parseBookExcelBuffer(buf);
  assert.equal(fromExcel.length, 1);
  assert.equal(fromExcel[0].code, '14.638');
  assert.equal(fromExcel[0].title, 'Dungeons & drama');
  assert.equal(fromExcel[0].classification, 'J810 B789d');
});

test('enrichBookWithLookup preserves spreadsheet fields and fills only missing metadata', () => {
  const spreadsheetBook = parseBookSpreadsheetRows([
    {
      Código: '17.016',
      Autor_Ref: 'BOYCE, Kristy',
      Titulo_Ref: 'Dados & disputas',
      Colaboradores: 'Ana Beatriz Omuro (Tradutor)',
      Edicao: '1ª ed.',
      Local: 'Rio de Janeiro',
      Editora: 'Pitaya',
      Ano: '2026',
      Paginas: '',
      Serie: 'Coleção D&D',
      ISBN: '9786551840319',
      Referencia_Completa:
        'BOYCE, Kristy. Dados & disputas. Rio de Janeiro: Pitaya, 2026.',
      Chamada: 'J810 B789dad',
    },
  ])[0];

  const lookupBook: BookItem = {
    id: 'isbn-9786551840319',
    code: '40319',
    title: 'Dados & disputas (Edição Enriquecida)',
    originalTitle: 'Rolls & rivalry',
    documentType: 'Livro',
    classification: 'ISBN 0319',
    authors: 'Kristy Boyce',
    publication: 'Pitaya, 2026',
    publisher: 'Editora Alternativa',
    year: '2025',
    area: 'Ficção Juvenil',
    language: 'Portugues',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '334 p.',
    isbn: '9786551840319',
    summary: 'Hazel Buchanan tem tudo planejado para o último ano.',
    summarySource: 'Google Books',
    coverTone: '#1E293B',
    coverUrl: 'https://example.com/cover.jpg',
    coverSource: 'Google Books',
    googleBooksUrl: 'https://books.google.com/books?id=123',
    sourcesUsed: ['Google Books'],
  };

  const enriched = enrichBookWithLookup(spreadsheetBook, lookupBook);
  // Preserves user spreadsheet fields
  assert.equal(enriched.code, '17.016');
  assert.equal(enriched.authors, 'BOYCE, Kristy');
  assert.equal(enriched.title, 'Dados & disputas');
  assert.equal(enriched.collaborators, 'Ana Beatriz Omuro (Tradutor)');
  assert.equal(enriched.edition, '1ª ed.');
  assert.equal(enriched.publisher, 'Pitaya');
  assert.equal(enriched.year, '2026');
  assert.equal(enriched.series, 'Coleção D&D');
  assert.equal(enriched.classification, 'J810 B789dad');
  assert.equal(
    enriched.fullReference,
    'BOYCE, Kristy. Dados & disputas. Rio de Janeiro: Pitaya, 2026.'
  );
  // Fills missing fields
  assert.equal(enriched.physicalDesc, '334 p.');
  assert.equal(enriched.coverUrl, 'https://example.com/cover.jpg');
  assert.equal(enriched.originalTitle, 'Rolls & rivalry');
  assert.equal(enriched.summary, 'Hazel Buchanan tem tudo planejado para o último ano.');
  assert.equal(enriched.googleBooksUrl, 'https://books.google.com/books?id=123');
  assert.equal(enriched.enrichmentPending, false);
});

test('enrichBookWithLookup rebuilds publication when lookup supplies the missing publisher', () => {
  const onlyYear = parseBookSpreadsheetRows([
    { Titulo_Ref: 'Dom Casmurro', Autor_Ref: 'ASSIS, Machado de', Ano: '2019' },
  ])[0];
  assert.equal(onlyYear.publication, '2019');
  const enriched = enrichBookWithLookup(onlyYear, {
    ...onlyYear,
    publisher: 'Principis',
    publicationLocation: 'São Paulo',
    publication: 'São Paulo: Principis, 2019',
  });
  assert.equal(enriched.publication, 'São Paulo: Principis, 2019');
});

test('parseBookSpreadsheetRows restores leading zeros of numeric ISBN-10', () => {
  const [book] = parseBookSpreadsheetRows([{ Titulo_Ref: 'Livro', ISBN: '306406152' }]);
  assert.equal(book.isbn, '0306406152');
});

test('enrichBookWithLookup rejects mismatched title results from wrong ISBNs', () => {
  const spreadsheetBook = parseBookSpreadsheetRows([
    {
      Código: '20.001',
      Autor_Ref: 'ASSIS, Machado de',
      Titulo_Ref: 'Memórias Póstumas de Brás Cubas',
      Colaboradores: 'Prefácio de Roberto Schwarz',
      Edicao: '3ª ed.',
      Local: 'São Paulo',
      Editora: 'Companhia das Letras',
      Ano: '2014',
      Paginas: '320',
      Serie: 'Clássicos Brasileiros',
      ISBN: '9788535914849',
      Referencia_Completa: '',
      Chamada: '869.3 A848m',
    },
  ])[0];

  const wrongLookup: BookItem = {
    id: 'isbn-9788535914849',
    code: '14849',
    title: '1984',
    documentType: 'Livro',
    classification: 'ISBN 4849',
    authors: 'George Orwell',
    publication: 'Companhia das Letras, 2009',
    year: '2009',
    area: 'Ficção',
    language: 'Portugues',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '416 p.',
    isbn: '9788535914849',
    summary: 'Publicada originalmente em 1949, a distopia futurista 1984...',
    summarySource: 'Google Books',
    coverTone: '#1E293B',
    coverUrl: 'https://example.com/1984.jpg',
    coverSource: 'Amazon',
  };

  const result = enrichBookWithLookup(spreadsheetBook, wrongLookup);
  assert.equal(result.coverUrl, undefined);
  assert.equal(result.summarySource, 'Planilha Importada');
  assert.ok(result.fullReference?.includes('Memórias Póstumas de Brás Cubas'));
});

test('parseBookFileText parses semicolon Brazilian CSV with quoted commas and exact codes', () => {
  const csvHeader = BOOK_SPREADSHEET_COLUMNS.join(';');
  const csvRow = [
    '"17.010"',
    '"ASSIS, Machado de"',
    '"Quincas Borba"',
    '"Prefácio de Roberto Schwarz"',
    '"1ª ed."',
    '"São Paulo"',
    '"Penguin-Companhia"',
    '2015',
    '312',
    '"Clássicos Brasileiros"',
    '9788563560513',
    '"ASSIS, Machado de. Quincas Borba. São Paulo: Penguin-Companhia, 2015."',
    '"869.0(81)-3 A848q"',
  ].join(';');

  const parsed = parseBookFileText(`${csvHeader}\n${csvRow}`);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].code, '17.010');
  assert.equal(parsed[0].authors, 'ASSIS, Machado de');
  assert.equal(parsed[0].title, 'Quincas Borba');
  assert.equal(parsed[0].isbn, '9788563560513');
  assert.equal(parsed[0].classification, '869.0(81)-3 A848q');
});

test('parseBookExcelBuffer preserves 13-digit numeric ISBNs and finds headers below title rows or in secondary sheets', () => {
  const emptyCoverSheet = XLSX.utils.aoa_to_sheet([['Capa do Arquivo'], ['Gerado pelo sistema']]);
  const dataSheet = XLSX.utils.aoa_to_sheet([
    ['Relatório de Acervo da Biblioteca'],
    [],
    [...BOOK_SPREADSHEET_COLUMNS],
    [
      '17.016',
      'ASSIS, Machado de',
      'Dom Casmurro',
      'Notas de John Gledson',
      '1ª ed.',
      'São Paulo',
      'Companhia das Letras',
      2016,
      400,
      'Clássicos',
      9788582850350,
      'ASSIS, Machado de. Dom Casmurro.',
      '869.0(81)-3 A848d',
    ],
  ]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, emptyCoverSheet, 'Capa');
  XLSX.utils.book_append_sheet(wb, dataSheet, 'Livros');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const books = parseBookExcelBuffer(buf);
  assert.equal(books.length, 1);
  assert.equal(books[0].code, '17.016');
  assert.equal(books[0].title, 'Dom Casmurro');
  assert.equal(books[0].isbn, '9788582850350');
  assert.equal(books[0].year, '2016');
  assert.equal(books[0].physicalDesc, '400 p.');
});

test('parseBookExcelBuffer gives unique automatic codes across sheets', () => {
  const sheet = () => XLSX.utils.aoa_to_sheet([['Titulo_Ref', 'Autor_Ref'], ['Livro A', 'X'], ['Livro B', 'Y']]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(), 'Aba1');
  XLSX.utils.book_append_sheet(wb, sheet(), 'Aba2');
  const books = parseBookExcelBuffer(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  assert.equal(books.length, 4);
  assert.equal(new Set(books.map((b) => b.code)).size, 4);
});

