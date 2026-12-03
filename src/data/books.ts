export interface BookItem {
  id: string;
  code: string;
  title: string;
  originalTitle?: string;
  documentType: string;
  classification: string;
  authors: string;
  collaborators?: string;
  edition?: string;
  publicationLocation?: string;
  publisher?: string;
  publication: string;
  year: string;
  area: string;
  language: string;
  unit: string;
  physicalDesc: string;
  series?: string;
  isbn: string;
  fullReference?: string;
  summary: string;
  summarySource?: string;
  coverTone: string;
  coverUrl?: string;
  dimensions?: string;
  format?: string;
  publishedFullDate?: string;
  relatedIsbns?: string[];
  googleBooksUrl?: string;
  googlePreviewUrl?: string;
  openLibraryUrl?: string;
  amazonSearchUrl?: string;
  retailPrice?: string;
  samplePdfUrl?: string;
  coverSource?: string;
  sourcesUsed?: string[];
  importedFromSpreadsheet?: boolean;
  enrichmentPending?: boolean;
  // Já passou pela API atual do Google Books (para não gastar a cota de novo no mesmo livro).
  googleV1Checked?: boolean;
  // Nacionalidade do 1º autor pela Wikidata (BR/PT; '' = não achou). Separa a CDD 869.
  authorNationality?: 'BR' | 'PT' | '';
}

export const CATALOG_BOOKS: BookItem[] = [
  {
    id: '17016',
    code: '17.016',
    title: 'Dados & disputas',
    originalTitle: 'Rolls & rivalry',
    documentType: 'Livro Infanto Juvenil',
    classification: 'J810 B789dad',
    authors: 'BOYCE, Kristy; Ana Beatriz Omuro (Tradutor).',
    publication: 'Rio de Janeiro: Pitaya, 2026',
    year: '2026',
    area: 'Literatura Juvenil',
    language: 'Português',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '334 p.',
    isbn: '9786551840319',
    summary:
      'Hazel Buchanan tem tudo planejado para o último ano do ensino médio: ser respeitada como capitã do corpo coreográfico da banda marcial da escola, iniciar sua primeira campanha de D&D e evitar distrações a todo custo. Só que seus planos sofrem um golpe crítico quando Max, seu ex-melhor amigo e crush de longa data, volta para a cidade com baquetas nas mãos e um inexplicável ar de ressentimento. Tendo a competitividade como traço principal de suas classes, Hazel e Max não conseguem parar de implicar um com o outro. E não ajuda em nada a equipe do corpo coreográfico e a de percussão (onde Max logo faz sua casa) serem rivais há anos. E nem adianta tentar se evitarem. Graças aos pais intrometidos, Max acaba invadindo o jogo de D&D que Hazel tanto queria mestrar. Como Mestre da Masmorra, ela está pronta para colocá-lo em seu lugar, mas o poder do D&D de unir pessoas pode ser mais forte do que ela imaginava.',
    summarySource: 'Amazon',
    coverTone: '#1E293B',
    coverUrl: '/src/assets/images/cover_dados_disputas_1796044857068.jpg',
  },
  {
    id: '17015',
    code: '17.015',
    title: 'Dates & Dragons',
    originalTitle: 'Dating & Dragons',
    documentType: 'Livro Infanto Juvenil',
    classification: 'J810 B789da',
    authors: 'BOYCE, Kristy; Sofia Soter (Tradutor).',
    publication: 'Rio de Janeiro: Pitaya, 2025',
    year: '2025',
    area: 'Literatura Juvenil',
    language: 'Português',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '288 p.',
    isbn: '9786583175502',
    summary:
      'Quinn Norton está começando do zero em outra escola, e o único lugar onde se sente realmente em casa é ao redor de uma mesa de RPG. Quando entra em uma campanha local de Dungeons & Dragons, ela espera apenas encontrar novos amigos para enfrentar dragões e explorar masmorras. O desafio fica muito maior quando ela percebe que a química com Logan, o estrategista do grupo, ultrapassa as fichas de personagem e transforma cada sessão semanal em uma mistura de aventura, comédia romântica e escolhas difíceis fora do tabuleiro.',
    summarySource: 'Amazon',
    coverTone: '#1D4ED8',
    coverUrl: '/src/assets/images/cover_dates_dragons_1796044857435.jpg',
  },
  {
    id: '14638',
    code: '14.638',
    title: 'Dungeons & drama',
    originalTitle: 'Dungeons & drama',
    documentType: 'Livro Infanto Juvenil',
    classification: 'J810 B789d',
    authors: 'BOYCE, Kristy; OMURO, Ana Beatriz (Tradutor).',
    publication: 'Rio de janeiro, RJ: Pitaya, 2024',
    year: '2024',
    area: 'Literatura Juvenil',
    language: 'Português',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '288 p.',
    isbn: '9786583175007',
    summary:
      'Riley Morris é capaz de fazer qualquer coisa para alcançar seus objetivos no musical da escola, até mesmo aceitar trabalhar na loja de jogos do pai para conseguir o carro que deseja. Lá, ela conhece Nathan, um mestre de RPG dedicado que não suporta improvisos fora das regras. Entre ensaios de teatro, turnos de atendimento no balcão e sessões intensas de aventura, os dois acabam firmando um acordo inesperado que coloca em xeque a rivalidade inicial.',
    summarySource: 'Amazon',
    coverTone: '#0F766E',
    coverUrl: '/src/assets/images/cover_dungeons_drama_1796044857708.jpg',
  },
  {
    id: '10420',
    code: '10.420',
    title: 'Dom Casmurro',
    documentType: 'Romance Brasileiro',
    classification: '869.3 A848d',
    authors: 'ASSIS, Machado de.',
    publication: 'São Paulo: Principis, 2019',
    year: '2019',
    area: 'Literatura Brasileira',
    language: 'Português',
    unit: 'Biblioteca Sinhá Junqueira',
    physicalDesc: '208 p.',
    isbn: '9788594318602',
    summary:
      'Em Dom Casmurro, Bentinho, já velho e solitário, decide escrever suas memórias para recompor a juventude no Rio de Janeiro do século XIX. A narrativa acompanha a amizade de infância com Capitu, a promessa feita por Dona Glória de enviá-lo ao seminário, o casamento dos dois e a dúvida corrosiva provocada pela semelhança entre seu filho Ezequiel e seu melhor amigo Escobar.',
    summarySource: 'Domínio Público',
    coverTone: '#12263A',
    coverUrl: '/src/assets/images/cover_dom_casmurro_1796044858861.jpg',
  },
];
