import * as SQLite from 'expo-sqlite';
import { BOOKS } from './data/books';

let dbPromise = null;
export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

async function ensureColumn(db, table, column, decl) {
  const cols = await db.getAllAsync(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
  }
}

async function migrate(db) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, play TEXT DEFAULT '',
      status TEXT DEFAULT 'Репетиции', bio TEXT DEFAULT '', core TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plays (
      id TEXT PRIMARY KEY NOT NULL, role_id TEXT NOT NULL, title TEXT NOT NULL,
      author TEXT DEFAULT '', note TEXT DEFAULT '', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scenes (
      id TEXT PRIMARY KEY NOT NULL, role_id TEXT NOT NULL, play_id TEXT DEFAULT '',
      title TEXT NOT NULL, text TEXT DEFAULT '', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY NOT NULL, role_id TEXT NOT NULL, kind TEXT NOT NULL,
      uri TEXT NOT NULL, label TEXT DEFAULT '', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY NOT NULL, role_id TEXT NOT NULL, text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS custom_exercises (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, category TEXT DEFAULT 'Соло-тренинг',
      description TEXT DEFAULT '', source TEXT DEFAULT 'Из интернета', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY NOT NULL, role_id TEXT NOT NULL, who TEXT NOT NULL,
      text TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, author TEXT DEFAULT '',
      year TEXT DEFAULT '', tag TEXT DEFAULT 'Своя', color TEXT DEFAULT '#d99400',
      summary TEXT DEFAULT '', key_ideas TEXT DEFAULT '[]', content TEXT DEFAULT '',
      file TEXT DEFAULT '', builtin INTEGER DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL, value TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_plays_role ON plays(role_id);
    CREATE INDEX IF NOT EXISTS idx_scenes_role ON scenes(role_id);
    CREATE INDEX IF NOT EXISTS idx_media_role ON media(role_id);
    CREATE INDEX IF NOT EXISTS idx_notes_role ON notes(role_id);
    CREATE INDEX IF NOT EXISTS idx_chats_role ON chats(role_id);
  `);

  await ensureColumn(db, 'plays', 'content', "TEXT DEFAULT ''");
  await ensureColumn(db, 'plays', 'file_uri', "TEXT DEFAULT ''");
  await ensureColumn(db, 'plays', 'mime', "TEXT DEFAULT ''");
  await ensureColumn(db, 'plays', 'analysis', "TEXT DEFAULT ''");
  await ensureColumn(db, 'media', 'analysis', "TEXT DEFAULT ''");
  await ensureColumn(db, 'media', 'mime', "TEXT DEFAULT ''");
  await ensureColumn(db, 'media', 'name', "TEXT DEFAULT ''");
  await ensureColumn(db, 'notes', 'kind', "TEXT DEFAULT 'director'");
  await ensureColumn(db, 'custom_exercises', 'image', "TEXT DEFAULT ''");
  await ensureColumn(db, 'custom_exercises', 'youtube_query', "TEXT DEFAULT ''");
  await ensureColumn(db, 'custom_exercises', 'steps', "TEXT DEFAULT ''");
  await ensureColumn(db, 'custom_exercises', 'book_id', "TEXT DEFAULT ''");
  await ensureColumn(db, 'custom_exercises', 'chapter_id', "TEXT DEFAULT ''");
  await ensureColumn(db, 'books', 'file_uri', "TEXT DEFAULT ''");
  await ensureColumn(db, 'books', 'mime', "TEXT DEFAULT ''");

  await db.runAsync("UPDATE roles SET status='Репетиции' WHERE status IN ('В работе','Учу текст','Прослушивание')");
}

function safeParse(json, fallback) {
  try { const v = JSON.parse(json); return v ?? fallback; } catch { return fallback; }
}

async function seedBooks(db) {
  const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM books');
  if (row && row.c > 0) return;
  const now = Date.now();
  for (let i = 0; i < BOOKS.length; i++) {
    const b = BOOKS[i];
    await db.runAsync(
      'INSERT INTO books (id,title,author,year,tag,color,summary,key_ideas,content,file,builtin,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [b.id, b.title, b.author || '', b.year || '', b.tag || '', b.color || '#d99400', b.summary || '',
        JSON.stringify(b.keyIdeas || []), '', b.file || '', 1, now + i],
    );
  }
}

async function seed(db) {
  await seedBooks(db);
  const row = await db.getFirstAsync('SELECT COUNT(*) AS c FROM roles');
  if (row && row.c > 0) return;
  const now = Date.now();
  const roles = [
    {
      id: 'role-nina', title: 'Нина Заречная', play: 'Чайка · А.П. Чехов', status: 'Репетиции',
      bio: 'Молодая девушка, мечтающая о сцене. Живёт в имении, влюблена в Треплева, затем увлекается Тригориным. К финалу — уставшая, но не сломленная актриса.',
      core: 'Сквозное действие: вырваться из провинции к настоящему искусству. Сверхзадача: «Я — чайка… нет, я актриса». Куски: мечта — любовь — разочарование — возвращение.',
    },
    {
      id: 'role-katerina', title: 'Катерина', play: 'Гроза · А.Н. Островский', status: 'Репетиции',
      bio: 'Молодая жена Тихона, выросшая в любви и воле. В доме Кабановой задыхается. Любовь к Борису — протест и гибель.',
      core: 'Сквозное действие: искать волю. Сверхзадача: «Не могу жить в неволе». Куски: тоска — тайная любовь — признание — покаяние.',
    },
    {
      id: 'role-juliet', title: 'Джульетта', play: 'Ромео и Джульетта · У. Шекспир', status: 'Спектакль',
      bio: 'Дочь Капулетти, впервые познающая любовь. От послушной девочки — к женщине, готовой на всё ради любви.',
      core: 'Сквозное действие: соединиться с Ромео. Сверхзадача: «Любовь сильнее имени». Куски: встреча — тайный брак — разлука — решение.',
    },
  ];
  for (const r of roles) {
    await db.runAsync(
      'INSERT INTO roles (id,title,play,status,bio,core,created_at) VALUES (?,?,?,?,?,?,?)',
      [r.id, r.title, r.play, r.status, r.bio, r.core, now],
    );
  }
  await db.runAsync(
    'INSERT INTO plays (id,role_id,title,author,note,created_at) VALUES (?,?,?,?,?,?)',
    [uid(), 'role-nina', 'Чайка', 'А.П. Чехов', 'Основная пьеса роли', now],
  );
  await db.runAsync(
    'INSERT INTO scenes (id,role_id,play_id,title,text,created_at) VALUES (?,?,?,?,?,?)',
    [uid(), 'role-nina', '', 'Финал, монолог «Я — чайка»', 'Люди, львы, орлы и куропатки…', now],
  );
  await db.runAsync(
    'INSERT INTO notes (id,role_id,text,kind,created_at) VALUES (?,?,?,?,?)',
    [uid(), 'role-nina', 'Попробовать финал тише: не играть трагедию, а вспоминать.', 'director', now],
  );
}

export function getDb() {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('zakulisye.db').then(async (db) => {
      await migrate(db);
      await seed(db);
      return db;
    });
  }
  return dbPromise;
}

const all = async (sql, params = []) => (await getDb()).getAllAsync(sql, params);
const one = async (sql, params = []) => (await getDb()).getFirstAsync(sql, params);
const run = async (sql, params = []) => (await getDb()).runAsync(sql, params);

export const listRoles = () => all('SELECT * FROM roles ORDER BY created_at DESC');
export const getRole = (id) => one('SELECT * FROM roles WHERE id=?', [id]);
export const addRole = (r) =>
  run('INSERT INTO roles (id,title,play,status,bio,core,created_at) VALUES (?,?,?,?,?,?,?)',
    [uid(), r.title, r.play || '', r.status || 'Репетиции', r.bio || '', r.core || '', Date.now()]);
export const updateRole = (id, fields) =>
  run('UPDATE roles SET title=?, play=?, status=?, bio=?, core=? WHERE id=?',
    [fields.title, fields.play, fields.status, fields.bio, fields.core, id]);
export const deleteRole = async (id) => {
  await run('DELETE FROM roles WHERE id=?', [id]);
  for (const t of ['plays', 'scenes', 'media', 'notes', 'chats']) {
    await run(`DELETE FROM ${t} WHERE role_id=?`, [id]);
  }
};

export const listPlays = (roleId) => all('SELECT * FROM plays WHERE role_id=? ORDER BY created_at ASC', [roleId]);
export const addPlay = (roleId, p) =>
  run('INSERT INTO plays (id,role_id,title,author,note,content,file_uri,mime,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [uid(), roleId, p.title, p.author || '', p.note || '', p.content || '', p.file_uri || '', p.mime || '', Date.now()]);
export const deletePlay = async (id) => {
  await run('DELETE FROM plays WHERE id=?', [id]);
  await run('DELETE FROM scenes WHERE play_id=?', [id]);
};
export const updatePlay = (id, fields) =>
  run('UPDATE plays SET title=?, author=?, note=?, analysis=? WHERE id=?',
    [fields.title || '', fields.author || '', fields.note || '', fields.analysis || '', id]);
export const updatePlayAnalysis = (id, analysis) => run('UPDATE plays SET analysis=? WHERE id=?', [analysis || '', id]);

export const listScenes = (roleId) => all('SELECT * FROM scenes WHERE role_id=? ORDER BY created_at ASC', [roleId]);
export const addScene = (roleId, s) =>
  run('INSERT INTO scenes (id,role_id,play_id,title,text,created_at) VALUES (?,?,?,?,?,?)',
    [uid(), roleId, s.play_id || '', s.title, s.text || '', Date.now()]);
export const deleteScene = (id) => run('DELETE FROM scenes WHERE id=?', [id]);

export const listMedia = (roleId) => all('SELECT * FROM media WHERE role_id=? ORDER BY created_at DESC', [roleId]);
export async function addMedia(roleId, m) {
  const id = uid();
  await run('INSERT INTO media (id,role_id,kind,uri,label,mime,name,created_at) VALUES (?,?,?,?,?,?,?,?)',
    [id, roleId, m.kind, m.uri, m.label || '', m.mime || '', m.name || '', Date.now()]);
  return id;
}
export const updateMediaAnalysis = (id, analysis) => run('UPDATE media SET analysis=? WHERE id=?', [analysis || '', id]);
export const deleteMedia = (id) => run('DELETE FROM media WHERE id=?', [id]);

export const NOTE_KINDS = [
  { id: 'director', label: 'От режиссёра', short: 'Режиссёр' },
  { id: 'mine', label: 'Мои замечания', short: 'Мои' },
  { id: 'findings', label: 'Находки в спектакле', short: 'Находки' },
];
export const noteKindLabel = (k) => (NOTE_KINDS.find((x) => x.id === k) || NOTE_KINDS[0]).label;
export const listNotes = (roleId) => all('SELECT * FROM notes WHERE role_id=? ORDER BY created_at DESC', [roleId]);
export async function addNote(roleId, text, kind = 'director') {
  const id = uid();
  const k = NOTE_KINDS.some((x) => x.id === kind) ? kind : 'director';
  await run('INSERT INTO notes (id,role_id,text,kind,created_at) VALUES (?,?,?,?,?)', [id, roleId, text, k, Date.now()]);
  return id;
}
export const deleteNote = (id) => run('DELETE FROM notes WHERE id=?', [id]);

export const listCustomExercises = () => all('SELECT * FROM custom_exercises ORDER BY created_at DESC');
export const addCustomExercise = (e) =>
  run('INSERT INTO custom_exercises (id,title,category,description,source,image,youtube_query,steps,book_id,chapter_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [uid(), e.title, e.category || 'Соло-тренинг', e.description || '', e.source || 'Из интернета', e.image || '',
      e.youtubeQuery || e.youtube_query || '', Array.isArray(e.steps) ? JSON.stringify(e.steps) : (e.steps || ''), e.bookId || '', e.chapterId || '', Date.now()]);
export const deleteCustomExercise = (id) => run('DELETE FROM custom_exercises WHERE id=?', [id]);

/* ---------- Книги ---------- */
function mapBook(r) {
  return {
    ...r,
    builtin: !!r.builtin,
    keyIdeas: safeParse(r.key_ideas, []),
    color: r.color || '#d99400',
  };
}
export async function listBooks() {
  const rows = await all('SELECT * FROM books ORDER BY builtin DESC, created_at ASC');
  return rows.map(mapBook);
}
export async function getBook(id) {
  const r = await one('SELECT * FROM books WHERE id=?', [id]);
  return r ? mapBook(r) : null;
}
export async function addBook(b) {
  const id = uid();
  await run(
    'INSERT INTO books (id,title,author,year,tag,color,summary,key_ideas,content,file,file_uri,mime,builtin,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [id, b.title, b.author || '', b.year || '', b.tag || 'Своя', b.color || '#d99400',
      b.summary || '', JSON.stringify(b.keyIdeas || []), b.content || '', b.file || '', b.file_uri || '', b.mime || '', 0, Date.now()],
  );
  return id;
}
export const deleteBook = (id) => run('DELETE FROM books WHERE id=?', [id]);

export const listChat = (roleId) => all('SELECT * FROM chats WHERE role_id=? ORDER BY created_at ASC', [roleId]);
export const addChat = (roleId, who, text) =>
  run('INSERT INTO chats (id,role_id,who,text,created_at) VALUES (?,?,?,?,?)', [uid(), roleId, who, text, Date.now()]);
export const deleteChat = (id) => run('DELETE FROM chats WHERE id=?', [id]);
export const clearChat = (roleId) => run('DELETE FROM chats WHERE role_id=?', [roleId]);

export const getSetting = async (key) => {
  const r = await one('SELECT value FROM settings WHERE key=?', [key]);
  return r ? r.value : null;
};
export const setSetting = (key, value) =>
  run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, value]);

const TABLES = ['roles', 'plays', 'scenes', 'media', 'notes', 'custom_exercises', 'chats', 'books', 'settings'];

export async function exportAll() {
  const data = {};
  for (const t of TABLES) {
    data[t] = await all(`SELECT * FROM ${t}`);
  }
  return { app: 'zakulisye', version: 2, exportedAt: new Date().toISOString(), data };
}

export async function importAll(payload) {
  if (!payload || payload.app !== 'zakulisye' || !payload.data) throw new Error('Неверный формат файла');
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of TABLES) {
      if (!payload.data[t]) continue;
      await db.runAsync(`DELETE FROM ${t}`);
      for (const row of payload.data[t] || []) {
        const keys = Object.keys(row);
        const sql = `INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
        await db.runAsync(sql, keys.map((k) => row[k]));
      }
    }
  });
  await seedBooks(db);
}
