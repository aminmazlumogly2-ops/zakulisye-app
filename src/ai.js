import * as SecureStore from 'expo-secure-store';
import { EXERCISES } from './data/exercises';
import { BOOKS } from './data/books';

export const KEY_STORE = 'zakulisye_gemini_key';
export const PRIMARY_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export async function getApiKey() {
  try { return (await SecureStore.getItemAsync(KEY_STORE)) || ''; } catch { return ''; }
}
export async function setApiKey(key) {
  if (!key) { await SecureStore.deleteItemAsync(KEY_STORE); return; }
  await SecureStore.setItemAsync(KEY_STORE, key.trim());
}

const STOP = new Set(['что', 'как', 'это', 'для', 'при', 'над', 'под', 'или', 'если', 'меня', 'мне', 'мой', 'моя', 'его', 'она', 'они', 'быть', 'есть', 'уже', 'еще', 'ещё', 'надо', 'можно', 'нужно', 'роль', 'роли', 'сцене', 'сцена', 'сцены']);

export function keywords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^а-яёa-z0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export function matchExercises(text, limit = 3) {
  const words = keywords(text);
  if (!words.length) return [];
  return EXERCISES.map((e) => {
    const hay = `${e.title} ${e.category} ${e.summary} ${(e.steps || []).join(' ')}`.toLowerCase();
    const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
    return { e, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.e);
}

export function matchBooks(text, limit = 2) {
  const words = keywords(text);
  return BOOKS.map((b) => {
    const hay = `${b.title} ${b.author} ${b.summary} ${(b.keyIdeas || []).join(' ')}`.toLowerCase();
    const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
    return { b, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.b);
}

function contextBlock({ role, plays = [], notes = [], message }) {
  const ex = matchExercises(message, 3);
  const bk = matchBooks(message, 2);
  const lines = [];
  if (role) {
    lines.push(`Роль: ${role.title}. Пьеса: ${role.play || 'не указана'}.`);
    if (role.bio) lines.push(`Биография роли: ${role.bio}`);
    if (role.core) lines.push(`Разбор роли: ${role.core}`);
  }
  if (plays.length) {
    lines.push(`Добавленные пьесы: ${plays.map((p) => `${p.title}${p.author ? ' (' + p.author + ')' : ''}`).join('; ')}`);
  }
  if (notes.length) lines.push(`Замечания актёра: ${notes.slice(0, 5).map((n) => n.text).join(' | ')}`);
  if (bk.length) lines.push(`Релевантные книги: ${bk.map((b) => `«${b.title}» — ${b.author}: ${b.summary}`).join(' ')}`);
  if (ex.length) lines.push(`Упражнения из книг: ${ex.map((e) => `«${e.title}» (${e.source})`).join('; ')}`);
  return lines.join('\n');
}

const SYSTEM = `Ты — Наставник по актёрскому мастерству приложения «Закулисье». Отвечай по-русски, кратко и по делу.
Опирайся на систему Станиславского, технику Чехова, школу Вахтангова и книгу «Искусство речи» Вербовой/Головиной/Урновой.
Всегда отделяй цитату из книги от собственного синтеза. Если совет взят из книги — укажи «Из книги: автор — название».
Если предлагаешь видео — не выдумывай ссылку, дай только поисковый запрос. Никогда не изобретай цитаты.
Давай конкретные действия и упражнения, а не общие слова.`;

async function callModel(model, key, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.85, maxOutputTokens: 900 },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('\n');
  if (!text) throw new Error('Пустой ответ модели');
  return text.trim();
}

function offlineMentor({ role, message, plays = [], notes = [] }) {
  const ex = matchExercises(message, 2);
  const bk = matchBooks(message, 1);
  const parts = [];
  if (role) parts.push(`Роль «${role.title}»${role.play ? ` (${role.play})` : ''}.`);
  if (plays.length) parts.push(`Учитываю добавленные пьесы: ${plays.map((p) => p.title).join(', ')}.`);
  parts.push('Нейросеть не подключена, поэтому отвечаю по встроенной базе книг.');
  if (ex.length) {
    const e = ex[0];
    parts.push(`Попробуйте упражнение «${e.title}» (${e.category}, ${e.duration}).`);
    parts.push(e.summary);
    (e.steps || []).forEach((s, i) => parts.push(`${i + 1}. ${s}`));
    parts.push(e.source);
    if (ex[1]) parts.push(`Дополнительно: «${ex[1].title}» — ${ex[1].summary}`);
  } else if (bk.length) {
    const b = bk[0];
    parts.push(`Опора — «${b.title}» (${b.author}).`);
    parts.push(b.summary);
    (b.keyIdeas || []).slice(0, 3).forEach((k) => parts.push(`• ${k}`));
    parts.push(`Из книги: ${b.author} — «${b.title}»`);
  } else {
    parts.push('Сформулируйте задачу через действие: чего роль добивается от партнёра прямо сейчас? Начните с глагола (просить, удержать, скрыть, признаться).');
    parts.push('Затем проверьте телесный зажим и опору дыхания — это универсальный вход в работу.');
  }
  if (notes.length) parts.push(`Ваше замечание: «${notes[0].text}» — держите его как задачу на репетицию.`);
  return parts.join('\n\n');
}

export async function askMentor(ctx) {
  const key = await getApiKey();
  const prompt = `${contextBlock(ctx)}\n\nВопрос актёра: ${ctx.message}`;
  if (!key) {
    return { text: offlineMentor(ctx), model: 'offline', offline: true };
  }
  try {
    const text = await callModel(PRIMARY_MODEL, key, prompt);
    return { text, model: PRIMARY_MODEL };
  } catch (e1) {
    if (e1.status === 503) {
      try {
        const text = await callModel(FALLBACK_MODEL, key, prompt);
        return { text, model: FALLBACK_MODEL, fallback: true };
      } catch (e2) {
        return { text: `${offlineMentor(ctx)}\n\n(Модели недоступны: ${e2.status || e2.message})`, model: 'offline', offline: true };
      }
    }
    if (e1.status === 401 || e1.status === 403) {
      return { text: 'Ключ Gemini не принят. Проверьте его в Настройках → Нейросеть.', model: 'offline', offline: true, error: true };
    }
    return { text: `${offlineMentor(ctx)}\n\n(Сеть недоступна: ${e1.status || e1.message})`, model: 'offline', offline: true };
  }
}

export async function proposeExercise({ query, category, role }) {
  const local = matchExercises(query, 1)[0];
  if (local) return { exercise: local, source: 'library' };
  const key = await getApiKey();
  if (!key) {
    return {
      exercise: {
        title: `Этюд по запросу: ${query.slice(0, 40)}`,
        category: category || 'Соло-тренинг',
        duration: '5 мин',
        summary: 'Нейросеть не подключена. Используйте базовый этюд: событие — конфликт — действие — финал.',
        steps: ['Сформулируйте событие', 'Найдите конфликт', 'Определите действие глаголом', 'Сыграйте 3 минуты'],
        source: 'Синтез из книг: Станиславский, Чехов, Вахтангов',
      },
      source: 'library',
      youtubeQuery: `${query} актёрское упражнение`,
    };
  }
  try {
    const prompt = `Предложи одно актёрское упражнение по запросу: «${query}». Категория: ${category || 'любая'}. ${role ? `Роль: ${role.title}.` : ''}
Верни строго JSON без markdown: {"title":"...","category":"...","duration":"...","summary":"...","steps":["...","...","..."],"source":"Из интернета или Синтез из книг: ...","youtubeQuery":"..."}`;
    const raw = await callModel(PRIMARY_MODEL, key, prompt);
    const jsonText = raw.replace(/```json|```/g, '').trim();
    const obj = JSON.parse(jsonText.slice(jsonText.indexOf('{'), jsonText.lastIndexOf('}') + 1));
    return { exercise: { ...obj, source: obj.source || 'Из интернета' }, source: 'ai', youtubeQuery: obj.youtubeQuery || query };
  } catch (e) {
    return { exercise: null, error: e.message };
  }
}

const STAMPS = [
  { re: /в глазах (читал|стоял|застыл)/i, tip: '«В глазах читалось» — штамп. Покажите действие тела или конкретный поступок.' },
  { re: /душа (разрывалась|уходила в пятки)/i, tip: '«Душа разрывалась» — оценка, а не действие. Замените физическим действием.' },
  { re: /ком (в горле|подступил)/i, tip: '«Ком в горле» — клише. Найдите конкретное движение: сглотнуть, отвернуться, сжать челюсть.' },
  { re: /холодок (по спине|пробежал)/i, tip: '«Холодок по спине» — штамп. Опишите, что именно сделало тело.' },
  { re: /как гром среди ясного неба/i, tip: 'Сравнение-штамп. Уберите метафору, оставьте реакцию.' },
  { re: /слёзы (навернулись|подступили)/i, tip: '«Слёзы навернулись» — изображение чувства. Играйте задачу, а не слёзы.' },
  { re: /затаив дыхание/i, tip: '«Затаив дыхание» — клише. Покажите, чем заняты руки и глаза.' },
  { re: /дрожь в голосе/i, tip: '«Дрожь в голосе» — внешний эффект. Найдите причину и действие.' },
  { re: /камень с души/i, tip: '«Камень с души» — штамп. Замените на конкретное облегчение в теле.' },
  { re: /(почувствовал|ощутил|переживал|испытывал)\b/gi, tip: 'Слова «почувствовал/переживал» описывают чувство, а не действие. Переведите в глагол действия.' },
  { re: /(очень|сильно|страшно|ужасно)\b/gi, tip: 'Усилители («очень», «сильно») ослабляют текст. Дайте точный глагол.' },
  { re: /(было решено|оказалось|пришлось)\b/gi, tip: 'Пассивная конструкция прячет действующее лицо. Скажите, кто и что делает.' },
];

export function analyzeStamps(text) {
  const src = String(text || '');
  const found = [];
  for (const s of STAMPS) {
    const m = src.match(s.re);
    if (m) found.push({ phrase: m[0], tip: s.tip });
  }
  const words = src.split(/\s+/).filter(Boolean);
  const verbs = (src.match(/\b(просит|требует|скрывает|признаётся|удерживает|бросает|ищет|защищает|нападает|молчит|уходит|возвращается|дарит|отнимает)\w*/gi) || []).length;
  let score = 100 - found.length * 11;
  if (words.length > 40 && verbs === 0) score -= 15;
  if (words.length < 8) score = Math.min(score, 55);
  score = Math.max(5, Math.min(100, score));
  const strengths = [];
  if (verbs > 0) strengths.push(`Есть глаголы действия (${verbs}) — это опора сцены.`);
  if (words.length >= 20) strengths.push('Достаточный объём текста для разбора.');
  if (!found.length) strengths.push('Явных штампов не найдено — проверьте точность действия.');
  return { score, found, strengths, words: words.length };
}

export const youtubeSearch = (q) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
