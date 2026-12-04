import type { BookItem } from '../data/books';

export interface PersonEntry {
  key: string;
  displayName: string;
  roleLabel?: string;
}

export interface BookConnectionMatch {
  book: BookItem;
  sharedNames: string[];
}

export interface BookAuthorConnections {
  authors: PersonEntry[];
  collaborators: PersonEntry[];
  sameAuthorBooks: BookConnectionMatch[];
  sharedCollaboratorBooks: BookConnectionMatch[];
  sameSeriesBooks: BookItem[];
}

export interface AuthorConnectionCluster {
  key: string;
  displayName: string;
  role: 'Autor' | 'Colaborador';
  books: BookItem[];
}

const ROLE_PATTERN =
  /\(([^)]*(?:trad|ilustr|org|ed|rev|coord|colab|adap|pref|posf)[^)]*)\)/i;

const PARTICLES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'del', 'van', 'von']);

function toTitleWord(word: string): string {
  if (!word) return word;
  const lower = word.toLowerCase();
  if (PARTICLES.has(lower)) return lower;
  if (word === word.toUpperCase() && word.length > 1) {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function formatPersonDisplay(raw: string): string {
  const withoutRole = raw
    .replace(/\([^)]*\)/g, '')
    .replace(/,?\s*\d{3,4}\s*-\s*(\d{3,4})?/g, '') // datas ABNT: ", 1839-1908" ou ", 1975-"
    .replace(/[.,\s]+$/g, '')
    .trim();
  if (!withoutRole) return '';

  let ordered = withoutRole;
  if (withoutRole.includes(',')) {
    const parts = withoutRole
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const [last, ...rest] = parts;
      ordered = `${rest.join(' ')} ${last}`.replace(/\s+/g, ' ').trim();
    }
  }

  return ordered
    .split(/\s+/)
    .map((w, idx) => (idx === 0 && PARTICLES.has(w.toLowerCase()) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : toTitleWord(w)))
    .join(' ')
    .trim();
}

export function normalizePersonKey(raw: string): string {
  const display = formatPersonDisplay(raw);
  return display
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitPeopleTokens(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\s*[;/|]\s*/)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s) return false;
      const lower = s.toLowerCase();
      return (
        lower !== 'autor não informado' &&
        lower !== 'não informado' &&
        lower !== 'n/i' &&
        lower !== '-'
      );
    });
}

// As pessoas de cada livro são calculadas uma vez só (as conexões comparam cada livro com o catálogo inteiro).
const peopleCache = new WeakMap<BookItem, { authors: PersonEntry[]; collaborators: PersonEntry[] }>();

export function extractPeopleFromBook(book: BookItem): {
  authors: PersonEntry[];
  collaborators: PersonEntry[];
} {
  const cached = peopleCache.get(book);
  if (cached) return cached;
  const result = computePeopleFromBook(book);
  peopleCache.set(book, result);
  return result;
}

function computePeopleFromBook(book: BookItem): {
  authors: PersonEntry[];
  collaborators: PersonEntry[];
} {
  const authors: PersonEntry[] = [];
  const collaborators: PersonEntry[] = [];
  const seenAuthorKeys = new Set<string>();
  const seenCollabKeys = new Set<string>();

  for (const token of splitPeopleTokens(book.authors)) {
    const roleMatch = token.match(ROLE_PATTERN);
    const displayName = formatPersonDisplay(token);
    const key = normalizePersonKey(token);
    if (!key || !displayName) continue;

    if (roleMatch) {
      if (!seenCollabKeys.has(key)) {
        seenCollabKeys.add(key);
        collaborators.push({
          key,
          displayName,
          roleLabel: roleMatch[1].trim(),
        });
      }
    } else if (!seenAuthorKeys.has(key)) {
      seenAuthorKeys.add(key);
      authors.push({ key, displayName });
    }
  }

  for (const token of splitPeopleTokens(book.collaborators)) {
    const roleMatch = token.match(/\(([^)]+)\)/);
    const displayName = formatPersonDisplay(token);
    const key = normalizePersonKey(token);
    if (!key || !displayName) continue;
    if (!seenCollabKeys.has(key)) {
      seenCollabKeys.add(key);
      collaborators.push({
        key,
        displayName,
        roleLabel: roleMatch ? roleMatch[1].trim() : 'Colaborador',
      });
    }
  }

  return { authors, collaborators };
}

export function findConnectedCatalogBooks(
  targetBook: BookItem,
  catalogBooks: BookItem[]
): BookAuthorConnections {
  const targetPeople = extractPeopleFromBook(targetBook);
  const targetAuthorKeys = new Map(
    targetPeople.authors.map((a) => [a.key, a.displayName])
  );
  const targetCollabKeys = new Map(
    targetPeople.collaborators.map((c) => [c.key, c.displayName])
  );
  const targetSeriesNorm = targetBook.series
    ?.trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const sameAuthorBooks: BookConnectionMatch[] = [];
  const sharedCollaboratorBooks: BookConnectionMatch[] = [];
  const sameSeriesBooks: BookItem[] = [];

  for (const candidate of catalogBooks) {
    if (candidate.id === targetBook.id) continue;

    const candidatePeople = extractPeopleFromBook(candidate);
    const sharedAuthors = candidatePeople.authors
      .filter((a) => targetAuthorKeys.has(a.key))
      .map((a) => targetAuthorKeys.get(a.key) ?? a.displayName);

    if (sharedAuthors.length > 0) {
      sameAuthorBooks.push({
        book: candidate,
        sharedNames: sharedAuthors,
      });
    } else {
      const candidateAllKeys = [
        ...candidatePeople.collaborators,
        ...candidatePeople.authors,
      ];
      const sharedCollabs = Array.from(
        new Set(
          candidateAllKeys
            .filter((p) => targetCollabKeys.has(p.key))
            .map((p) => targetCollabKeys.get(p.key) ?? p.displayName)
        )
      );
      if (sharedCollabs.length > 0) {
        sharedCollaboratorBooks.push({
          book: candidate,
          sharedNames: sharedCollabs,
        });
      }
    }

    if (targetSeriesNorm && candidate.series) {
      const candSeriesNorm = candidate.series
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (candSeriesNorm && candSeriesNorm === targetSeriesNorm) {
        sameSeriesBooks.push(candidate);
      }
    }
  }

  return {
    authors: targetPeople.authors,
    collaborators: targetPeople.collaborators,
    sameAuthorBooks,
    sharedCollaboratorBooks,
    sameSeriesBooks,
  };
}

export function buildAuthorConnectionClusters(
  catalogBooks: BookItem[]
): AuthorConnectionCluster[] {
  const authorMap = new Map<string, { displayName: string; books: BookItem[] }>();
  const collabMap = new Map<string, { displayName: string; books: BookItem[] }>();

  for (const book of catalogBooks) {
    const { authors, collaborators } = extractPeopleFromBook(book);

    for (const author of authors) {
      const existing = authorMap.get(author.key);
      if (existing) {
        if (!existing.books.some((b) => b.id === book.id)) {
          existing.books.push(book);
        }
      } else {
        authorMap.set(author.key, {
          displayName: author.displayName,
          books: [book],
        });
      }
    }

    for (const collab of collaborators) {
      const existing = collabMap.get(collab.key);
      if (existing) {
        if (!existing.books.some((b) => b.id === book.id)) {
          existing.books.push(book);
        }
      } else {
        collabMap.set(collab.key, {
          displayName: collab.displayName,
          books: [book],
        });
      }
    }
  }

  const clusters: AuthorConnectionCluster[] = [];

  for (const [key, entry] of authorMap.entries()) {
    if (entry.books.length >= 2) {
      clusters.push({
        key: `author:${key}`,
        displayName: entry.displayName,
        role: 'Autor',
        books: entry.books,
      });
    }
  }

  for (const [key, entry] of collabMap.entries()) {
    if (entry.books.length >= 2) {
      clusters.push({
        key: `collab:${key}`,
        displayName: entry.displayName,
        role: 'Colaborador',
        books: entry.books,
      });
    }
  }

  return clusters.sort((a, b) => {
    if (b.books.length !== a.books.length) return b.books.length - a.books.length;
    if (a.role !== b.role) return a.role === 'Autor' ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'pt-BR');
  });
}
