import { listBooks } from './db';
import { splitChapters } from './files';
import verbovaya from './data/library/verbovaya';
import stanislavsky from './data/library/stanislavsky';
import vakhtangov from './data/library/vakhtangov';
import gorchakov from './data/library/gorchakov';
import chekhov from './data/library/chekhov';

export const BUILTIN_TEXTS = { verbovaya, stanislavsky, vakhtangov, gorchakov, chekhov };

export function builtinChapters(bookId) {
  const t = BUILTIN_TEXTS[bookId];
  return t ? t.chapters : [];
}

/** Главы книги из БД (встроенной или загруженной). */
export function chaptersOfBook(book) {
  if (!book) return [];
  if (book.builtin && BUILTIN_TEXTS[book.id]) return BUILTIN_TEXTS[book.id].chapters;
  return splitChapters(book.content || '', book.title || 'Книга');
}

export function textStatusOfBook(book) {
  if (!book) return { hasText: false, label: 'Нет текста' };
  if (book.builtin && BUILTIN_TEXTS[book.id]) return { hasText: true, label: 'Полный текст в приложении' };
  if ((book.content || '').trim().length > 40) return { hasText: true, label: 'Текст загружен' };
  if (book.file_uri || book.file) {
    const mime = (book.mime || book.file || '').toLowerCase();
    if (mime.includes('pdf')) return { hasText: false, fileOnly: true, label: 'PDF — ИИ читает файл целиком' };
    return { hasText: false, fileOnly: true, label: 'Файл сохранён, текст не извлечён' };
  }
  return { hasText: false, label: 'Только описание' };
}

/** Все книги с текстами (для ИИ и читалки). */
export async function loadLibrary() {
  const rows = await listBooks();
  return rows.map((b) => {
    const builtinText = b.builtin ? BUILTIN_TEXTS[b.id] : null;
    const chapters = builtinText ? builtinText.chapters : splitChapters(b.content || '', b.title || 'Книга');
    return { ...b, chapters, builtinText: !!builtinText };
  });
}

const STOP = new Set([
  'что', 'как', 'это', 'для', 'при', 'над', 'под', 'или', 'если', 'меня', 'мне', 'мой', 'моя', 'его', 'она', 'они',
  'быть', 'есть', 'уже', 'еще', 'ещё', 'надо', 'можно', 'нужно', 'роль', 'роли', 'сцене', 'сцена', 'сцены', 'который',
  'которая', 'которые', 'этот', 'эта', 'эти', 'того', 'чтобы', 'когда', 'только', 'очень', 'тебя', 'себя', 'всех',
  'все', 'всё', 'мне', 'тебе', 'него', 'неё', 'них', 'чем', 'так', 'там', 'тут', 'вот', 'без', 'про', 'через',
]);

export function keywords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^а-яa-z0-9\s-]/gi, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[-]+|[-]+$/g, ''))
    .filter((w) => w.length > 3 && !STOP.has(w))
    .map((w) => (w.length > 6 ? w.slice(0, 6) : w));
}

export function scoreText(text, tokens) {
  if (!tokens.length) return 0;
  const hay = String(text || '').toLowerCase().replace(/ё/g, 'е');
  let score = 0;
  for (const t of new Set(tokens)) {
    let idx = hay.indexOf(t);
    if (idx >= 0) {
      score += 1;
      // бонус за повторения (до 3)
      for (let k = 0; k < 2; k++) {
        idx = hay.indexOf(t, idx + t.length);
        if (idx < 0) break;
        score += 0.25;
      }
    }
  }
  return score;
}

function excerptAround(text, tokens, radius = 700) {
  const low = text.toLowerCase().replace(/ё/g, 'е');
  let best = -1;
  for (const t of tokens) {
    const i = low.indexOf(t);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  if (best < 0) return text.slice(0, radius * 2).trim();
  const start = Math.max(0, best - radius);
  const end = Math.min(text.length, best + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

/** Подбирает релевантные фрагменты из всех книг (включая только что добавленные). */
export async function relevantBookContext(query, { maxChars = 6500, maxSnippets = 7 } = {}) {
  let books = [];
  try { books = await loadLibrary(); } catch { books = []; }
  const tokens = keywords(query);
  const catalogLines = [];
  const candidates = [];
  for (const b of books) {
    const ideas = (b.keyIdeas || []).slice(0, 3).join('; ');
    const custom = !b.builtin;
    catalogLines.push(
      `• «${b.title}» — ${b.author || 'автор не указан'}${b.year ? `, ${b.year}` : ''}${custom ? ' [загружена пользователем]' : ''}. ` +
      `${b.summary || ''}${ideas ? ` Идеи: ${ideas}.` : ''}`,
    );
    (b.chapters || []).forEach((ch, idx) => {
      const s = scoreText(`${ch.title} ${ch.text}`, tokens);
      candidates.push({ book: b, chapter: ch, score: s + (custom ? 0.6 : 0), idx, custom });
    });
    // Если у загруженной книги нет текста, но есть файл — упомянем файл
    if (custom && !(b.content || '').trim() && b.file_uri) {
      catalogLines.push(`  (файл «${b.file || b.title}» приложен отдельно; используй его содержимое из вложений)`);
    }
  }
  candidates.sort((a, b) => b.score - a.score || (b.custom ? 1 : 0) - (a.custom ? 1 : 0));
  const snippets = [];
  let used = 0;
  const seen = new Set();
  for (const c of candidates) {
    if (snippets.length >= maxSnippets) break;
    if (c.score <= 0.5 && snippets.length >= 3) continue;
    if (c.score <= 0 && !c.custom) continue;
    const key = `${c.book.id}:${c.chapter.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ex = excerptAround(c.chapter.text, tokens);
    const line = `[Книга: «${c.book.title}» — ${c.book.author || 'автор не указан'} · ${c.chapter.title}]\n${ex}`;
    if (used + line.length > maxChars && snippets.length >= 2) continue;
    snippets.push(line);
    used += line.length;
  }
  // Если ничего не нашли по словам — берём по одному первому фрагменту из загруженных книг и ключевые идеи
  if (!snippets.length) {
    for (const b of books.filter((x) => !x.builtin).slice(0, 3)) {
      if (b.chapters && b.chapters[0]) {
        snippets.push(`[Книга: «${b.title}» — ${b.author || 'автор не указан'} · ${b.chapters[0].title}]\n${excerptAround(b.chapters[0].text, [])}`);
      }
    }
  }
  return { catalog: catalogLines.join('\n'), snippets, books };
}

/** Ищет книгу для упражнения/схемы по bookId или строке источника. */
export function findBookForExercise(exercise, books) {
  if (!exercise) return null;
  const byId = exercise.bookId && books.find((b) => b.id === exercise.bookId);
  if (byId) return byId;
  const src = `${exercise.source || ''} ${exercise.bookTitle || ''}`.toLowerCase();
  const rules = [
    ['искусство речи', 'verbovaya'],
    ['вербовая', 'verbovaya'],
    ['работа актёра над собой', 'stanislavsky'],
    ['работа актера над собой', 'stanislavsky'],
    ['станиславск', 'stanislavsky'],
    ['о технике актёра', 'chekhov'],
    ['о технике актера', 'chekhov'],
    ['чехов', 'chekhov'],
    ['вахтангов и его студия', 'vakhtangov'],
    ['захава', 'vakhtangov'],
    ['режиссёрские уроки', 'gorchakov'],
    ['режиссерские уроки', 'gorchakov'],
    ['горчаков', 'gorchakov'],
  ];
  for (const [needle, id] of rules) {
    if (src.includes(needle)) {
      const b = books.find((x) => x.id === id || (x.builtin && (x.title || '').toLowerCase().includes(needle)));
      if (b) return b;
    }
  }
  // По названию книги в источнике
  return books.find((b) => src.includes((b.title || '').toLowerCase().slice(0, 14))) || null;
}

/** Ищет главу книги, лучше всего подходящую к упражнению (для кнопки «Читать главу»). */
export function findChapterForExercise(exercise, book) {
  if (!book) return null;
  const chapters = book.chapters || chaptersOfBook(book);
  if (!chapters.length) return null;
  if (exercise?.chapterId) {
    const exact = chapters.find((c) => c.id === exercise.chapterId);
    if (exact) return exact;
  }
  const tokens = keywords(`${exercise?.title || ''} ${exercise?.subtitle || ''} ${exercise?.summary || ''} ${exercise?.category || ''} ${(exercise?.steps || []).join(' ')}`);
  let best = null;
  let bestScore = 0;
  for (const ch of chapters) {
    const s = scoreText(`${ch.title} ${ch.title} ${ch.text.slice(0, 4000)}`, tokens);
    if (s > bestScore) { bestScore = s; best = ch; }
  }
  return best || chapters[0];
}

/** Поиск по всем книгам для офлайн-режима. */
export async function offlineSearch(query, limit = 3) {
  const tokens = keywords(query);
  if (!tokens.length) return [];
  let books = [];
  try { books = await loadLibrary(); } catch { books = []; }
  const res = [];
  for (const b of books) {
    for (const ch of b.chapters || []) {
      const s = scoreText(`${ch.title} ${ch.text}`, tokens);
      if (s > 0) res.push({ book: b, chapter: ch, score: s, excerpt: excerptAround(ch.text, tokens, 450) });
    }
  }
  res.sort((a, b) => b.score - a.score);
  return res.slice(0, limit);
}
