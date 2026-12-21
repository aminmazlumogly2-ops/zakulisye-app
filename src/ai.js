import * as SecureStore from 'expo-secure-store';
import { EXERCISES } from './data/exercises';
import { SCHEMES } from './data/schemes';
import { BOOKS } from './data/books';
import { listPlays, listNotes, listMedia, noteKindLabel } from './db';
import { relevantBookContext, offlineSearch, keywords, scoreText } from './library';
import { toBase64, fileExists } from './files';

/* =====================================================================
   ПРОВАЙДЕРЫ НЕЙРОСЕТЕЙ
   Поддерживаются: Google Gemini, OpenAI-совместимые API (OpenAI, OpenRouter,
   DeepSeek, Groq, Together, локальные серверы и т.п.), Anthropic Claude.
   ===================================================================== */

export const KEY_STORE = 'zakulisye_gemini_key'; // старый ключ — мигрируем
const CONFIG_KEY = 'zakulisye_ai_config';
const KEY_PREFIX = 'zakulisye_key_';

export const PROVIDER_PRESETS = [
  {
    key: 'gemini', name: 'Google Gemini', type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3.5-flash', fallbackModel: 'gemini-3.5-flash-lite',
    hint: 'Ключ из Google AI Studio (начинается на AIza…). Понимает текст, фото, аудио, видео и PDF.',
  },
  {
    key: 'openai', name: 'OpenAI', type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini', fallbackModel: 'gpt-4o-mini',
    hint: 'Ключ из platform.openai.com (sk-…).',
  },
  {
    key: 'openrouter', name: 'OpenRouter', type: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash', fallbackModel: 'openai/gpt-4o-mini',
    hint: 'Один ключ (sk-or-…) — доступ к сотням моделей разных компаний.',
  },
  {
    key: 'anthropic', name: 'Anthropic Claude', type: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5', fallbackModel: 'claude-haiku-4-5',
    hint: 'Ключ из console.anthropic.com (sk-ant-…).',
  },
  {
    key: 'deepseek', name: 'DeepSeek', type: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat', fallbackModel: '',
    hint: 'Ключ из platform.deepseek.com (sk-…).',
  },
  {
    key: 'custom', name: 'Свой сервер (OpenAI-совместимый)', type: 'openai',
    baseUrl: 'http://192.168.1.10:11434/v1',
    model: 'llama3.1', fallbackModel: '',
    hint: 'Ollama, LM Studio, vLLM и любые другие OpenAI-совместимые API. Укажите Base URL с /v1.',
  },
];

export const AI_TYPES = [
  { id: 'gemini', label: 'Gemini API' },
  { id: 'openai', label: 'OpenAI-совместимый' },
  { id: 'anthropic', label: 'Anthropic' },
];

const uid = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

async function readConfig() {
  let cfg = null;
  try {
    const raw = await SecureStore.getItemAsync(CONFIG_KEY);
    if (raw) cfg = JSON.parse(raw);
  } catch { cfg = null; }
  if (!cfg || !Array.isArray(cfg.providers)) {
    cfg = { activeId: null, providers: [] };
    // миграция старого ключа Gemini
    try {
      const legacy = await SecureStore.getItemAsync(KEY_STORE);
      if (legacy && legacy.trim()) {
        const g = PROVIDER_PRESETS[0];
        const id = 'gemini';
        await SecureStore.setItemAsync(KEY_PREFIX + id, legacy.trim());
        cfg = {
          activeId: id,
          providers: [{ id, name: g.name, type: g.type, baseUrl: g.baseUrl, model: g.model, fallbackModel: g.fallbackModel }],
        };
        await SecureStore.setItemAsync(CONFIG_KEY, JSON.stringify(cfg));
      }
    } catch { /* ignore */ }
  }
  return cfg;
}

async function writeConfig(cfg) {
  await SecureStore.setItemAsync(CONFIG_KEY, JSON.stringify({
    activeId: cfg.activeId || null,
    providers: (cfg.providers || []).map((p) => ({
      id: p.id, name: p.name, type: p.type, baseUrl: p.baseUrl,
      model: p.model, fallbackModel: p.fallbackModel || '',
    })),
  }));
}

export async function getAIConfig() {
  const cfg = await readConfig();
  const providers = [];
  for (const p of cfg.providers) {
    let hasKey = false;
    try { hasKey = !!(await SecureStore.getItemAsync(KEY_PREFIX + p.id)); } catch { hasKey = false; }
    providers.push({ ...p, hasKey });
  }
  return { activeId: cfg.activeId, providers };
}

export async function getProviderKey(id) {
  try { return (await SecureStore.getItemAsync(KEY_PREFIX + id)) || ''; } catch { return ''; }
}

export async function saveProvider(provider, apiKey) {
  const cfg = await readConfig();
  const id = provider.id || uid();
  const entry = {
    id,
    name: (provider.name || '').trim() || 'Нейросеть',
    type: provider.type || 'openai',
    baseUrl: (provider.baseUrl || '').trim().replace(/\/+$/, ''),
    model: (provider.model || '').trim(),
    fallbackModel: (provider.fallbackModel || '').trim(),
  };
  const idx = cfg.providers.findIndex((p) => p.id === id);
  if (idx >= 0) cfg.providers[idx] = entry; else cfg.providers.push(entry);
  if (apiKey !== undefined && apiKey !== null) {
    const k = String(apiKey).trim();
    if (k) await SecureStore.setItemAsync(KEY_PREFIX + id, k);
    else if (idx >= 0) { /* пустое поле при редактировании — оставляем старый ключ */ }
    else await SecureStore.deleteItemAsync(KEY_PREFIX + id).catch(() => {});
  }
  if (!cfg.activeId) cfg.activeId = id;
  await writeConfig(cfg);
  return id;
}

export async function deleteProvider(id) {
  const cfg = await readConfig();
  cfg.providers = cfg.providers.filter((p) => p.id !== id);
  if (cfg.activeId === id) cfg.activeId = cfg.providers[0] ? cfg.providers[0].id : null;
  await writeConfig(cfg);
  try { await SecureStore.deleteItemAsync(KEY_PREFIX + id); } catch { /* ignore */ }
}

export async function setActiveProvider(id) {
  const cfg = await readConfig();
  if (cfg.providers.some((p) => p.id === id)) {
    cfg.activeId = id;
    await writeConfig(cfg);
  }
}

/** Все настроенные провайдеры с ключами (активные и резервные). */
async function loadCandidates(preferId = null, capability = null) {
  const cfg = await readConfig();
  const ordered = [];
  const active = cfg.providers.find((p) => p.id === (preferId || cfg.activeId));
  if (active) ordered.push(active);
  if (preferId) {
    const pref = cfg.providers.find((p) => p.id === preferId);
    if (pref && !ordered.includes(pref)) ordered.push(pref);
  }
  for (const p of cfg.providers) if (!ordered.includes(p)) ordered.push(p);
  const out = [];
  for (const p of ordered) {
    const key = await getProviderKey(p.id);
    if (!key) continue;
    if (capability && !supportsCapability(p.type, capability)) continue;
    const models = [];
    if (p.model) models.push(p.model);
    if (p.fallbackModel && p.fallbackModel !== p.model) models.push(p.fallbackModel);
    for (const model of models) out.push({ ...p, model, key });
  }
  return out;
}

function supportsCapability(type, capability) {
  if (!capability) return true;
  if (capability === 'text') return true;
  if (capability === 'image' || capability === 'pdf') return true;
  if (capability === 'audio') return type === 'gemini' || type === 'openai';
  if (capability === 'video') return type === 'gemini';
  return true;
}

export async function getActiveProvider() {
  const cfg = await readConfig();
  const p = cfg.providers.find((x) => x.id === cfg.activeId) || cfg.providers[0];
  if (!p) return null;
  const key = await getProviderKey(p.id);
  if (!key || !p.model) return null;
  return { ...p, key };
}

export async function hasAI() {
  return !!(await getActiveProvider());
}

export async function getAIStatus() {
  const cfg = await readConfig();
  const p = cfg.providers.find((x) => x.id === cfg.activeId) || cfg.providers[0];
  if (!p) return { connected: false, label: 'Нейросеть не подключена', provider: null };
  const key = await getProviderKey(p.id);
  if (!key) return { connected: false, label: `Нет ключа для «${p.name}»`, provider: { ...p, hasKey: false } };
  return { connected: true, label: `${p.name} · ${p.model}`, provider: { ...p, hasKey: true } };
}

/* Совместимость со старыми вызовами */
export async function getApiKey() {
  const p = await getActiveProvider();
  return p ? p.key : '';
}
export async function setApiKey(key) {
  const cfg = await readConfig();
  let p = cfg.providers.find((x) => x.id === cfg.activeId) || cfg.providers[0];
  if (!p) {
    const g = PROVIDER_PRESETS[0];
    await saveProvider({ id: 'gemini', name: g.name, type: g.type, baseUrl: g.baseUrl, model: g.model, fallbackModel: g.fallbackModel }, key);
    return;
  }
  if (key && key.trim()) await SecureStore.setItemAsync(KEY_PREFIX + p.id, key.trim());
  else await SecureStore.deleteItemAsync(KEY_PREFIX + p.id).catch(() => {});
}

/* =====================================================================
   HTTP-ВЫЗОВЫ
   ===================================================================== */

function stripSlash(u) { return String(u || '').trim().replace(/\/+$/, ''); }

function mediaExt(mime = '', name = '') {
  const m = String(mime).toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('aac')) return 'aac';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('webm')) return 'webm';
  const e = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1];
  return e || 'm4a';
}

function cleanBaseForAnthropic(base) {
  return stripSlash(base).replace(/\/v1$/, '');
}

function buildGeminiBody(model, system, parts, { temperature, maxTokens, json }) {
  const gparts = [];
  for (const p of parts) {
    if (p.type === 'text') gparts.push({ text: p.text });
    else if (p.type === 'image' || p.type === 'audio' || p.type === 'video' || p.type === 'pdf') {
      gparts.push({ inline_data: { mime_type: p.mime, data: p.data } });
    } else if (p.type === 'note') gparts.push({ text: p.text });
  }
  const generationConfig = {
    temperature: temperature ?? 0.75,
    maxOutputTokens: maxTokens || 1400,
  };
  if (json) generationConfig.responseMimeType = 'application/json';
  return {
    systemInstruction: { parts: [{ text: system || '' }] },
    contents: [{ role: 'user', parts: gparts }],
    generationConfig,
  };
}

function buildAnthropicBody(model, system, parts, { temperature, maxTokens }) {
  const content = [];
  for (const p of parts) {
    if (p.type === 'text' || p.type === 'note') content.push({ type: 'text', text: p.text });
    else if (p.type === 'image') content.push({ type: 'image', source: { type: 'base64', media_type: p.mime || 'image/jpeg', data: p.data } });
    else if (p.type === 'pdf') content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } });
    else if (p.type === 'audio' || p.type === 'video') content.push({ type: 'text', text: `[Вложение ${p.type === 'video' ? 'видео' : 'аудио'} «${p.name || ''}» не поддерживается этой моделью]` });
  }
  return {
    model,
    max_tokens: maxTokens || 1400,
    temperature: temperature ?? 0.75,
    system: system || '',
    messages: [{ role: 'user', content }],
  };
}

function buildOpenAIBody(model, system, parts, { temperature, maxTokens }) {
  const textParts = parts.filter((p) => p.type === 'text' || p.type === 'note');
  const rich = parts.filter((p) => ['image', 'audio', 'pdf', 'video'].includes(p.type));
  let userContent;
  if (!rich.length) {
    userContent = textParts.map((p) => p.text).join('\n\n');
  } else {
    userContent = [];
    for (const p of textParts) userContent.push({ type: 'text', text: p.text });
    for (const p of rich) {
      if (p.type === 'image') {
        userContent.push({ type: 'image_url', image_url: { url: `data:${p.mime || 'image/jpeg'};base64,${p.data}` } });
      } else if (p.type === 'pdf') {
        userContent.push({ type: 'file', file: { filename: p.name || 'document.pdf', file_data: `data:application/pdf;base64,${p.data}` } });
      } else if (p.type === 'audio') {
        userContent.push({ type: 'input_audio', input_audio: { data: p.data, format: mediaExt(p.mime, p.name) } });
      } else if (p.type === 'video') {
        userContent.push({ type: 'text', text: `[Видео «${p.name || ''}» не поддерживается OpenAI-совместимыми моделями — используйте Gemini]` });
      }
    }
  }
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: userContent });
  return { model, messages, temperature: temperature ?? 0.75, max_tokens: maxTokens || 1400 };
}

async function fetchJson(url, options, timeoutMs = 120000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { ...options, signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    const err = new Error(e?.name === 'AbortError' ? 'Превышено время ожидания ответа' : `Сеть недоступна: ${e?.message || e}`);
    err.network = true;
    throw err;
  }
  clearTimeout(timer);
  const raw = await res.text().catch(() => '');
  let json = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || raw.slice(0, 300) || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.body = raw.slice(0, 700);
    throw err;
  }
  return json;
}

async function requestProvider(cand, system, parts, opts) {
  const base = stripSlash(cand.baseUrl);
  if (!base) throw new Error('Не указан Base URL провайдера');
  if (!cand.model) throw new Error('Не указана модель');

  if (cand.type === 'gemini') {
    const url = `${base}/models/${encodeURIComponent(cand.model)}:generateContent?key=${encodeURIComponent(cand.key)}`;
    const body = buildGeminiBody(cand.model, system, parts, opts);
    const data = await fetchJson(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('\n')?.trim();
    if (!text) {
      const blocked = data?.promptFeedback?.blockReason;
      throw new Error(blocked ? `Запрос отклонён фильтром: ${blocked}` : 'Пустой ответ модели');
    }
    return text;
  }

  if (cand.type === 'anthropic') {
    const url = `${cleanBaseForAnthropic(base)}/v1/messages`;
    const body = buildAnthropicBody(cand.model, system, parts, opts);
    const data = await fetchJson(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cand.key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
    const text = (data?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
    if (!text) throw new Error(data?.stop_reason === 'refusal' ? 'Модель отказалась отвечать' : 'Пустой ответ модели');
    return text;
  }

  // OpenAI-совместимый
  const endpoint = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
  const body = buildOpenAIBody(cand.model, system, parts, opts);
  const data = await fetchJson(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cand.key}`,
      'HTTP-Referer': 'https://zakulisye.app',
      'X-Title': 'Zakulisye',
    },
    body: JSON.stringify(body),
  });
  let content = data?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) content = content.map((c) => c?.text || '').join('\n');
  const text = (content || '').trim();
  if (!text) {
    const refusal = data?.choices?.[0]?.message?.refusal;
    throw new Error(refusal || 'Пустой ответ модели');
  }
  return text;
}

function friendlyError(e, cand) {
  const who = `${cand.name}${cand.model ? ` (${cand.model})` : ''}`;
  if (e.status === 401 || e.status === 403) return `${who}: ключ не принят (${e.status})`;
  if (e.status === 404) return `${who}: модель или URL не найдены (404)`;
  if (e.status === 429) return `${who}: лимит запросов (429)`;
  if (e.status >= 500) return `${who}: сервер недоступен (${e.status})`;
  const m = String(e.message || '').slice(0, 160);
  return `${who}: ${m}`;
}

/**
 * Базовый вызов нейросети с резервными моделями и провайдерами.
 * parts: [{type:'text',text} | {type:'note',text} | {type:'image'|'audio'|'video'|'pdf', data, mime, name}]
 */
export async function chat({ system = '', parts = [], temperature = 0.75, maxTokens = 1400, json = false, providerId = null, capability = null, timeoutMs } = {}) {
  const cleanParts = (parts || []).filter((p) => p && (p.type === 'text' || p.type === 'note' ? String(p.text || '').trim() : p.data));
  const candidates = await loadCandidates(providerId, capability);
  if (!candidates.length) {
    const err = new Error(capability === 'video' || capability === 'audio'
      ? 'Для аудио и видео нужна подключённая нейросеть Gemini (или OpenAI-совместимая с поддержкой аудио). Добавьте её в Настройках → Нейросети.'
      : 'Нейросеть не подключена. Добавьте провайдера и API-ключ в Настройках → Нейросети.');
    err.noProvider = true;
    throw err;
  }
  const errors = [];
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    try {
      const text = await requestProvider(cand, system, cleanParts, { temperature, maxTokens, json, timeoutMs });
      return {
        text, model: cand.model, providerId: cand.id, providerName: cand.name, type: cand.type,
        fallback: i > 0, errors,
      };
    } catch (e) {
      errors.push(friendlyError(e, cand));
      if (e.status === 400 && /image|audio|file|content/i.test(String(e.message)) && candidates.length > 1) continue;
    }
  }
  const err = new Error(errors.join(' · '));
  err.errors = errors;
  throw err;
}

/** Проверка подключения конкретного провайдера (кнопка «Проверить» в настройках). */
export async function testProvider(providerId) {
  try {
    const res = await chat({
      system: 'Ты — тестовый помощник. Ответь одним словом.',
      parts: [{ type: 'text', text: 'Ответь словом: работает' }],
      maxTokens: 20, temperature: 0, providerId,
    });
    return { ok: true, text: res.text, model: res.model };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/* =====================================================================
   ВЛОЖЕНИЯ
   ===================================================================== */

const MAX_INLINE_B64 = 24 * 1024 * 1024; // ~18 МБ файла

export async function partFromFile(uri, mime, kind, name = '') {
  try {
    const data = await toBase64(uri);
    if (!data) return { type: 'note', text: `[Файл «${name || 'вложение'}» пуст или недоступен]` };
    if (data.length > MAX_INLINE_B64) {
      return { type: 'note', text: `[Файл «${name || 'вложение'}» слишком большой для отправки (${Math.round(data.length * 0.75 / 1024 / 1024)} МБ)]` };
    }
    const t = kind === 'pdf' ? 'pdf' : kind === 'image' ? 'image' : kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'note';
    if (t === 'note') return { type: 'note', text: `[Файл «${name || 'вложение'}» (${mime || 'неизвестный формат'}) приложен, но этот тип не поддерживается]` };
    return { type: t, data, mime: mime || 'application/octet-stream', name };
  } catch (e) {
    return { type: 'note', text: `[Не удалось прочитать файл «${name || 'вложение'}»: ${e?.message || e}]` };
  }
}

/* =====================================================================
   ЛОКАЛЬНЫЕ ИНСТРУМЕНТЫ (работают и без нейросети)
   ===================================================================== */

export function matchExercises(text, limit = 3) {
  const words = keywords(text);
  if (!words.length) return [];
  return EXERCISES.map((e) => {
    const hay = `${e.title} ${e.category} ${e.summary} ${(e.steps || []).join(' ')}`.toLowerCase().replace(/ё/g, 'е');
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
    const hay = `${b.title} ${b.author} ${b.summary} ${(b.keyIdeas || []).join(' ')}`.toLowerCase().replace(/ё/g, 'е');
    const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
    return { b, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.b);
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

/* =====================================================================
   КОНТЕКСТ РОЛИ, ПЬЕС, МЕДИА
   ===================================================================== */

function excerpt(text, tokens, radius = 800) {
  const src = String(text || '');
  if (!src) return '';
  if (src.length <= radius * 2) return src;
  const low = src.toLowerCase().replace(/ё/g, 'е');
  let pos = -1;
  for (const t of tokens) {
    const i = low.indexOf(t);
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  if (pos < 0) pos = 0;
  const start = Math.max(0, pos - radius);
  const end = Math.min(src.length, pos + radius);
  return `${start > 0 ? '…' : ''}${src.slice(start, end).trim()}${end < src.length ? '…' : ''}`;
}

async function roleBundle(role, queryText, extra = {}) {
  const roleId = role?.id;
  let plays = extra.plays || [];
  let notes = extra.notes || [];
  let media = extra.media || [];
  if (roleId) {
    try {
      if (!extra.plays) plays = await listPlays(roleId);
      if (!extra.notes) notes = await listNotes(roleId);
      if (!extra.media) media = await listMedia(roleId);
    } catch { /* ignore */ }
  }
  const tokens = keywords(`${queryText || ''} ${role?.title || ''}`);
  const lines = [];
  const autoParts = [];
  if (role) {
    lines.push(`РОЛЬ: ${role.title}. Пьеса: ${role.play || 'не указана'}. Статус: ${role.status || 'Репетиции'}.`);
    if (role.bio) lines.push(`Биография роли (заполнено актёром):\n${String(role.bio).slice(0, 3000)}`);
    if (role.core) lines.push(`Разбор роли (заполнено актёром):\n${String(role.core).slice(0, 3000)}`);
  }
  if (plays.length) {
    let budget = 7000;
    const blocks = [];
    for (const p of plays) {
      const head = `Пьеса «${p.title}»${p.author ? ` — ${p.author}` : ''}${p.note ? ` (заметка: ${p.note})` : ''}.`;
      const parts = [head];
      if (p.analysis) parts.push(`ИИ-разбор пьесы: ${String(p.analysis).slice(0, 1400)}`);
      const content = String(p.content || '').trim();
      if (content) {
        const ex = excerpt(content, tokens, Math.min(2600, Math.max(900, Math.floor(budget / Math.max(1, plays.length) / 2))));
        parts.push(`Текст пьесы${content.length > ex.length ? ' (релевантный фрагмент)' : ''}:\n${ex}`);
        budget -= Math.min(budget, ex.length);
      } else if (p.file_uri && /pdf/i.test(`${p.mime} ${p.title} ${p.file || ''}`)) {
        parts.push('Текст пьесы приложен PDF-файлом — прочитай вложение.');
        if (autoParts.length < 2) {
          const part = await partFromFile(p.file_uri, 'application/pdf', 'pdf', p.title);
          if (part.type === 'pdf') autoParts.push(part);
        }
      } else if (p.file_uri && /text/i.test(p.mime || '')) {
        parts.push('Текст пьесы загружен файлом, но не распознан при импорте — попроси актёра перезагрузить файл в формате txt/docx/pdf.');
      }
      blocks.push(parts.join('\n'));
    }
    lines.push(`ДОБАВЛЕННЫЕ ПЬЕСЫ (${plays.length}):\n${blocks.join('\n\n')}`);
  }
  if (notes.length) {
    lines.push(`ЗАМЕЧАНИЯ И НАХОДКИ (${notes.length}):\n${notes.slice(0, 24).map((n) => `• [${noteKindLabel(n.kind)}] ${String(n.text).slice(0, 500)}`).join('\n')}`);
  }
  if (media.length) {
    const blocks = [];
    for (const m of media.slice(0, 12)) {
      const kindLabel = m.kind === 'audio' ? 'аудио' : m.kind === 'video' ? 'видео' : m.kind === 'image' ? 'фото' : 'файл';
      let line = `• [${kindLabel}] «${m.label || m.name || 'без названия'}»`;
      if (m.analysis) line += ` — разбор: ${String(m.analysis).slice(0, 900)}`;
      else line += ' — разбора пока нет (файл есть в разделе «Медиа и записи» роли)';
      blocks.push(line);
      if (!m.analysis && ['audio', 'video', 'image', 'pdf'].includes(m.kind) && autoParts.length < 2 && m.uri && fileExists(m.uri)) {
        const baseMime = m.mime || (m.kind === 'image' ? 'image/jpeg' : m.kind === 'audio' ? 'audio/mp4' : m.kind === 'video' ? 'video/mp4' : 'application/pdf');
        const part = await partFromFile(m.uri, baseMime, m.kind, m.name || m.label || '');
        if (part.type !== 'note') autoParts.push({ ...part, name: m.label || m.name || '' });
      }
    }
    lines.push(`МЕДИА РОЛИ (${media.length}):\n${blocks.join('\n')}`);
  }
  return { text: lines.join('\n\n'), autoParts, plays, notes, media };
}

const SYSTEM_BASE = `Ты — Наставник по актёрскому мастерству приложения «Закулисье» (заметки актёра). Отвечай по-русски, кратко, структурно и по делу.
Ты опираешься на книги, доступные в приложении (встроенные и загруженные пользователем): систему Станиславского, технику Чехова, школу Вахтангова (Захава, Горчаков), «Искусство речи» Вербовой/Головиной/Урновой и любые добавленные книги и пьесы.
Правила:
1. Всегда используй предоставленный контекст: роль, её биографию и разбор, все добавленные пьесы, замечания, разборы медиа и фрагменты всех книг (включая только что добавленные).
2. Если совет взят из книги — укажи источник: «Из книги: автор — «название», глава …». Никогда не выдумывай цитаты и ссылки.
3. Если предлагаешь видео — не придумывай URL, дай только поисковый запрос.
4. Если в контексте есть новая загруженная книга или пьеса — опирайся на неё в первую очередь.
5. Давай конкретные действия и упражнения, а не общие слова. Пиши без markdown-таблиц; можно использовать короткие списки и абзацы.`;

function offlineMentorFallback(role, message, extraNote = '') {
  return (async () => {
    const ex = matchExercises(message, 2);
    const hits = await offlineSearch(`${role?.title || ''} ${message}`, 3).catch(() => []);
    const parts = [];
    if (role) parts.push(`Роль «${role.title}»${role.play ? ` (${role.play})` : ''}.`);
    if (extraNote) parts.push(extraNote);
    parts.push('Нейросеть не подключена, поэтому отвечаю по локальной базе книг (встроенные и загруженные книги тоже участвуют в поиске).');
    if (hits.length) {
      for (const h of hits) {
        parts.push(`Из книги: ${h.book.author || 'автор не указан'} — «${h.book.title}», ${h.chapter.title}:\n${h.excerpt}`);
      }
    } else {
      parts.push('Сформулируйте задачу через действие: чего роль добивается от партнёра прямо сейчас? Начните с глагола (просить, удержать, скрыть, признаться). Затем проверьте телесный зажим и опору дыхания.');
    }
    if (ex.length) {
      const e = ex[0];
      parts.push(`Попробуйте упражнение «${e.title}» (${e.category}, ${e.duration}). ${e.summary}`);
      (e.steps || []).forEach((s, i) => parts.push(`${i + 1}. ${s}`));
      parts.push(e.source || '');
    }
    return { text: parts.join('\n\n'), model: 'offline', offline: true };
  })();
}

/* =====================================================================
   НАСТАВНИК
   ===================================================================== */

export async function askMentor(ctx) {
  const { role, message, attachments = [], history = [], extraSystem = '', mode = 'mentor' } = ctx || {};
  const active = await getActiveProvider();
  if (!active) {
    return offlineMentorFallback(role, message || '');
  }
  try {
    const bundle = await roleBundle(role, message, { plays: ctx.plays, notes: ctx.notes, media: ctx.media });
    const book = await relevantBookContext(`${message || ''} ${role?.title || ''} ${role?.play || ''}`);
    const sections = [];
    if (bundle.text) sections.push(bundle.text);
    if (book.catalog) sections.push(`КНИГИ В ПРИЛОЖЕНИИ (все доступны для опоры):\n${book.catalog}`);
    if (book.snippets.length) sections.push(`РЕЛЕВАНТНЫЕ ФРАГМЕНТЫ ИЗ КНИГ:\n${book.snippets.join('\n\n')}`);
    if (history.length) {
      const hist = history.slice(-8).map((m) => `${m.who === 'user' ? 'Актёр' : 'Наставник'}: ${String(m.text).slice(0, 900)}`).join('\n');
      sections.push(`ИСТОРИЯ ДИАЛОГА:\n${hist}`);
    }
    const queryLabel = mode === 'task' ? 'ЗАДАНИЕ' : 'ВОПРОС АКТЁРА';
    const prompt = `${sections.join('\n\n---\n\n')}\n\n---\n${queryLabel}: ${message || 'Помоги разобраться.'}`;
    const parts = [{ type: 'text', text: prompt }];
    for (const p of bundle.autoParts) parts.push(p);
    for (const a of attachments || []) {
      if (a.text) {
        parts.push({ type: 'text', text: `ВЛОЖЕНИЕ «${a.name || 'файл'}»:\n${String(a.text).slice(0, 16000)}` });
      } else if (a.uri) {
        const part = await partFromFile(a.uri, a.mime, a.kind, a.name);
        if (part.type === 'note') parts.push(part);
        else parts.push({ ...part, name: a.name });
      }
    }
    const hasVideo = parts.some((p) => p.type === 'video');
    const hasAudio = parts.some((p) => p.type === 'audio');
    const capability = hasVideo ? 'video' : hasAudio ? 'audio' : null;
    const res = await chat({
      system: `${SYSTEM_BASE}${extraSystem ? `\n${extraSystem}` : ''}`,
      parts, maxTokens: 1800, temperature: 0.7, capability,
    });
    return { text: res.text, model: res.model, providerName: res.providerName, fallback: res.fallback };
  } catch (e) {
    const base = await offlineMentorFallback(role, message || '', `Не удалось получить ответ нейросети: ${e.message}`);
    return { ...base, error: true };
  }
}

/* =====================================================================
   ТРЕНИНГ: ИИ СОБИРАЕТ ТРЕНИНГ ПО ВСЕМ КНИГАМ
   ===================================================================== */

function parseJsonLoose(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch { /* попробуем починить висячие запятые */ }
  try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch { return null; }
}

const SCHEME_CATALOG = SCHEMES.map((s) => `${s.id} — ${s.figure} «${s.title}» (${s.subtitle})`).join('\n');

function normalizeTraining(obj, fallbackTitle) {
  if (!obj || !Array.isArray(obj.items)) return null;
  const items = [];
  for (const raw of obj.items) {
    if (!raw || !raw.title) continue;
    const schemeId = raw.schemeId && SCHEMES.some((s) => s.id === raw.schemeId) ? raw.schemeId : null;
    const scheme = schemeId ? SCHEMES.find((s) => s.id === schemeId) : null;
    items.push({
      title: String(raw.title).slice(0, 120),
      category: String(raw.category || (scheme ? 'Речь и голос' : 'Соло-тренинг')).slice(0, 40),
      duration: String(raw.duration || '5 мин').slice(0, 20),
      summary: String(raw.summary || raw.description || '').slice(0, 700),
      steps: Array.isArray(raw.steps) ? raw.steps.map((x) => String(x).slice(0, 300)).slice(0, 8) : [],
      source: String(raw.source || (scheme ? scheme.source : 'Синтез по книгам приложения')).slice(0, 220),
      schemeId,
      image: scheme ? scheme.id : '',
      youtubeQuery: String(raw.youtubeQuery || raw.videoQuery || `${raw.title} актёрское упражнение`).slice(0, 160),
      bookTitle: String(raw.bookTitle || (scheme ? 'Искусство речи' : '')).slice(0, 120),
    });
  }
  if (!items.length) return null;
  return {
    title: String(obj.title || fallbackTitle || 'Тренинг от ИИ').slice(0, 120),
    intro: String(obj.intro || '').slice(0, 600),
    items: items.slice(0, 7),
  };
}

function localTraining({ query, category }) {
  const q = (query || '').trim();
  const cats = category && !['Все', 'Избранное'].includes(category) ? category : null;
  const items = [];
  const schemes = SCHEMES.filter((s) => (!cats || s.category === cats) && (!q || scoreText(`${s.title} ${s.subtitle} ${s.summary}`, keywords(q)) > 0));
  for (const s of schemes.slice(0, q ? 3 : 4)) {
    items.push({
      title: s.title, category: s.category, duration: s.duration, summary: s.summary, steps: s.steps,
      source: s.source, schemeId: s.id, image: s.id, youtubeQuery: `${s.title} артикуляция упражнение`, bookTitle: 'Искусство речи',
    });
  }
  const exs = (q ? matchExercises(q, 4) : EXERCISES).filter((e) => !cats || e.category === cats);
  const pool = exs.length ? exs : EXERCISES;
  for (const e of pool.slice(0, Math.max(2, 5 - items.length))) {
    items.push({
      title: e.title, category: e.category, duration: e.duration, summary: e.summary, steps: e.steps,
      source: e.source, schemeId: null, image: '', youtubeQuery: `${e.title} актёрское упражнение`, bookId: e.bookId, chapterId: e.chapterId || '',
    });
  }
  return { title: q ? `Тренинг: ${q}` : 'Тренинг по книгам', intro: 'Подборка из встроенной библиотеки. Подключите нейросеть в Настройках, чтобы ИИ собирал тренинг по всем книгам, включая загруженные.', items, mode: 'library' };
}

export async function buildTraining({ query = '', category = '', role = null } = {}) {
  const active = await getActiveProvider();
  if (!active) {
    const local = localTraining({ query, category });
    local.message = 'Нейросеть не подключена — показана подборка из локальной библиотеки.';
    return local;
  }
  try {
    const book = await relevantBookContext(`${query} ${category} тренинг упражнения`, { maxChars: 6000, maxSnippets: 6 });
    const uploaded = (book.books || []).filter((b) => !b.builtin);
    const uploadedInfo = uploaded.map((b) => `«${b.title}» — ${b.author || 'автор не указан'}: ${String(b.summary || '').slice(0, 300)}`).join('\n');
    const prompt = `Собери тренинг для актёра${role ? `, работающего над ролью «${role.title}»` : ''}.
Запрос актёра: «${query || 'общий тренинг'}». Категория: ${category && category !== 'Все' && category !== 'Избранное' ? category : 'любая'}.

КНИГИ В ПРИЛОЖЕНИИ (встроенные и загруженные пользователем — используй в первую очередь релевантные):
${book.catalog}
${uploadedInfo ? `\nЗАГРУЖЕННЫЕ КНИГИ (обязательно учитывай их содержание):\n${uploadedInfo}` : ''}

ФРАГМЕНТЫ ИЗ КНИГ:
${book.snippets.join('\n\n') || '—'}

ДОСТУПНЫЕ СХЕМЫ (выбирай schemeId только из этого списка или null):
${SCHEME_CATALOG}

Собери 4–6 упражнений: сочетание упражнений из книг (включая загруженные) и схем «Искусства речи» (если подходят по теме). Для каждого укажи, из какой книги/главы взято.
Верни СТРОГО JSON без markdown по схеме:
{"title":"Название тренинга","intro":"Короткое вступление 1–2 предложения","items":[{"title":"...","category":"Речь и голос|Зажимы|Внимание|Воображение|Атмосфера|Пластика и жест|Соло-тренинг","duration":"5 мин","summary":"Что и зачем делать","steps":["шаг 1","шаг 2","шаг 3"],"source":"Из книги: автор — «название», глава","schemeId":"i_001 или null","youtubeQuery":"поисковый запрос для видео","bookTitle":"название книги или пусто"}]}`;
    const res = await chat({
      system: `${SYSTEM_BASE}\nСейчас ты методист-режиссёр: собираешь практический тренинг строго в JSON.`,
      parts: [{ type: 'text', text: prompt }], maxTokens: 2600, temperature: 0.6, json: true,
    });
    const obj = normalizeTraining(parseJsonLoose(res.text), 'Тренинг от ИИ');
    if (!obj) throw new Error('Не удалось разобрать ответ нейросети');
    return { ...obj, mode: 'ai', model: res.model, providerName: res.providerName };
  } catch (e) {
    const local = localTraining({ query, category });
    local.message = `ИИ недоступен (${String(e.message || e).slice(0, 140)}) — показана локальная подборка.`;
    return local;
  }
}

export async function proposeExercise({ query, category, role }) {
  const local = matchExercises(query, 1)[0];
  const active = await getActiveProvider();
  if (!active) {
    if (local) return { exercise: local, source: 'library' };
    return {
      exercise: {
        title: `Этюд по запросу: ${query.slice(0, 40)}`, category: category || 'Соло-тренинг', duration: '5 мин',
        summary: 'Нейросеть не подключена. Используйте базовый этюд: событие — конфликт — действие — финал.',
        steps: ['Сформулируйте событие', 'Найдите конфликт', 'Определите действие глаголом', 'Сыграйте 3 минуты'],
        source: 'Синтез из книг: Станиславский, Чехов, Вахтангов', youtubeQuery: `${query} актёрское упражнение`,
      },
      source: 'library', offline: true, youtubeQuery: `${query} актёрское упражнение`,
    };
  }
  try {
    const book = await relevantBookContext(`${query} ${category || ''}`, { maxChars: 4000, maxSnippets: 4 });
    const prompt = `Предложи одно конкретное актёрское упражнение по запросу: «${query}». Категория: ${category || 'любая'}.${role ? ` Роль: ${role.title}.` : ''}
Опирайся на книги приложения (встроенные и загруженные). Фрагменты:
${book.snippets.join('\n\n') || '—'}
Верни строго JSON без markdown: {"title":"...","category":"...","duration":"...","summary":"...","steps":["...","...","..."],"source":"Из книги: автор — «название», глава ... или Из интернета","youtubeQuery":"..."}`;
    const res = await chat({
      system: `${SYSTEM_BASE}\nСейчас ты методист: верни только JSON.`,
      parts: [{ type: 'text', text: prompt }], maxTokens: 1200, temperature: 0.6, json: true,
    });
    const obj = parseJsonLoose(res.text);
    if (!obj || !obj.title) throw new Error('Не удалось разобрать ответ');
    return {
      exercise: { ...obj, id: `ai-${Date.now()}`, source: obj.source || 'Из книг приложения', steps: obj.steps || [] },
      source: 'ai', youtubeQuery: obj.youtubeQuery || `${query} актёрское упражнение`, model: res.model,
    };
  } catch (e) {
    if (local) return { exercise: local, source: 'library', error: e.message };
    return { exercise: null, error: e.message };
  }
}

export async function explainExercise({ exercise, role = null }) {
  const active = await getActiveProvider();
  const ex = exercise || {};
  if (!active) {
    const hits = await offlineSearch(`${ex.title || ''} ${ex.summary || ''}`, 2).catch(() => []);
    const parts = [`«${ex.title || 'Упражнение'}»${ex.category ? ` — ${ex.category}` : ''}. ${ex.summary || ''}`];
    if ((ex.steps || []).length) ex.steps.forEach((s, i) => parts.push(`${i + 1}. ${s}`));
    if (ex.note) parts.push(ex.note);
    if (hits.length) parts.push(`Из книги: ${hits[0].book.author} — «${hits[0].book.title}», ${hits[0].chapter.title}:\n${hits[0].excerpt}`);
    parts.push('Нейросеть не подключена — это объяснение собрано из данных упражнения и локальной библиотеки. Подключите ИИ в Настройках для подробного разбора.');
    return { text: parts.join('\n\n'), offline: true };
  }
  try {
    const book = await relevantBookContext(`${ex.title || ''} ${ex.subtitle || ''} ${ex.summary || ''} ${ex.category || ''}`, { maxChars: 4500, maxSnippets: 4 });
    const prompt = `Объясни актёру упражнение «${ex.title || ''}»${ex.subtitle ? ` (${ex.subtitle})` : ''}.
Описание: ${ex.summary || '—'}
Шаги: ${(ex.steps || []).join('; ') || '—'}
${ex.legend?.length ? `Легенда схемы: ${ex.legend.map((g) => `${g.label}: ${(g.items || []).map((i) => `${i.n} — ${i.t}`).join(', ')}`).join(' | ')}` : ''}
${role ? `Роль актёра: ${role.title}${role.play ? ` (${role.play})` : ''}.` : ''}
Опирайся на книги приложения (включая загруженные). Фрагменты:
${book.snippets.join('\n\n') || '—'}
Расскажи: 1) зачем это упражнение и что оно тренирует; 2) как делать по шагам; 3) что чувствовать и как проверить, что получается; 4) 2–3 частые ошибки; 5) как связать с ролью. Укажи источники «Из книги: …».`;
    const res = await chat({ system: SYSTEM_BASE, parts: [{ type: 'text', text: prompt }], maxTokens: 1500, temperature: 0.65 });
    return { text: res.text, model: res.model, providerName: res.providerName };
  } catch (e) {
    return { text: `Не удалось получить объяснение: ${e.message}`, error: true };
  }
}

/* =====================================================================
   ПРАКТИКА
   ===================================================================== */

export function buildPracticePrompt(text) {
  return `Разбери текст для актёрской практики. Найди речевые штампы и «игру чувства» (оценки вместо действий), переведи чувства в конкретные действия и глаголы, предложи 2–3 варианта замены для самых слабых мест, оцени точность по шкале 1–10 и дай одно упражнение из книг.

ТЕКСТ:
${String(text || '').slice(0, 12000)}`;
}

/* =====================================================================
   РАЗБОР МЕДИА И ПЬЕС
   ===================================================================== */

export async function analyzeMedia({ role, media }) {
  const kind = media.kind || 'image';
  const mime = media.mime || (kind === 'image' ? 'image/jpeg' : kind === 'audio' ? 'audio/mp4' : kind === 'video' ? 'video/mp4' : 'application/octet-stream');
  const part = await partFromFile(media.uri, mime, kind, media.name || media.label || 'файл');
  if (part.type === 'note') return { text: part.text, error: true };
  const kindText = kind === 'audio'
    ? 'Это аудиозапись (голос, чтение роли, проба или заметка). Если это речь — расшифруй смысл и разбери речь: дикцию, темп, паузы, логические ударения, громкость, голос, эмоцию. Если это музыка/шум — опиши и скажи, как использовать в сцене.'
    : kind === 'video'
      ? 'Это видеозапись сцены, пробы или этюда. Разбери: что происходит, мизансцену, действия, речь, пластику, эмоциональную правду, зажимы, что улучшить и какое упражнение из книг поможет.'
      : kind === 'pdf'
        ? 'Это PDF-документ, относящийся к роли (сценарий, пьеса, заметки, теория). Прочитай его и перескажи главное, что важно для роли; выдели факты о персонаже, сцены и советы.'
        : 'Это изображение (фото, эскиз, референс, мизансцена). Опиши, что на нём, и свяжи с ролью: атмосфера, костюм, характер, сцена.';
  const ctx = role ? `Роль: «${role.title}»${role.play ? ` (${role.play})` : ''}.${role.bio ? ` Биография: ${String(role.bio).slice(0, 1200)}` : ''}${role.core ? ` Разбор: ${String(role.core).slice(0, 1200)}` : ''}` : 'Роль не выбрана.';
  const prompt = `${ctx}\n\n${kindText}\nПодпись актёра: «${media.label || media.name || 'без подписи'}».\n\nДай структурированный разбор по-русски (короткие разделы, конкретные наблюдения и советы). Если берёшь приём из книг приложения — укажи «Из книги: автор — «название»». Не выдумывай того, чего не слышно/не видно.`;
  try {
    const res = await chat({
      system: SYSTEM_BASE,
      parts: [{ type: 'text', text: prompt }, { ...part, name: media.name || '' }],
      maxTokens: 1700, temperature: 0.55, capability: kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : null,
    });
    return { text: res.text, model: res.model, providerName: res.providerName };
  } catch (e) {
    return { text: `Не удалось разобрать: ${e.message}`, error: true };
  }
}

/* =====================================================================
   ПРАКТИКА С НЕЙРОСЕТЬЮ
   ===================================================================== */

export async function analyzePractice({ text, role = null } = {}) {
  const active = await getActiveProvider();
  if (!active) {
    return {
      text: 'Нейросеть не подключена. Настройте провайдера в разделе «Настройки → Нейросети», и здесь появится подробный разбор текста: штампы, перевод чувств в действия, варианты замены и упражнение из книг.',
      offline: true,
    };
  }
  try {
    const book = await relevantBookContext(`${text || ''} ${role?.title || ''} штамп действие`, { maxChars: 3500, maxSnippets: 3 }).catch(() => ({ snippets: [] }));
    const parts = [{
      type: 'text',
      text: `Роль: «${role?.title || 'не выбрана'}»${role?.play ? ` (${role.play})` : ''}.\n${buildPracticePrompt(text)}\n\nФРАГМЕНТЫ ИЗ КНИГ ПРИЛОЖЕНИЯ (опора для совета и упражнения):\n${book.snippets.join('\n\n') || '—'}\n\nПиши по-русски, структурно, с конкретными заменами; если ссылаешься на книгу — укажи «Из книги: автор — «название», глава».`,
    }];
    const res = await chat({ system: SYSTEM_BASE, parts, maxTokens: 1700, temperature: 0.6 });
    return { text: res.text, model: res.model, providerName: res.providerName };
  } catch (e) {
    return { text: `Не удалось получить разбор от нейросети: ${e.message}`, error: true };
  }
}

export async function analyzePlay({ role, play }) {
  const content = String(play.content || '').trim();
  const base = `Роль: «${role?.title || ''}»${role?.play ? ` (${role.play})` : ''}. ${role?.bio ? `Биография роли: ${String(role.bio).slice(0, 1200)}` : ''}`;
  const task = `Сделай разбор пьесы «${play.title}»${play.author ? ` (${play.author})` : ''} для актёра, играющего роль «${role?.title || ''}».
Определи: жанр и тему, краткий сюжет, главных героев, место и значение роли актёра в пьесе, ключевые сцены роли, её сверхзадачу и сквозное действие, 3–5 советов по работе над ролью. Опирайся на текст пьесы и книги приложения. Пиши по-русски, структурно.`;
  const parts = [];
  if (content) {
    const excerptText = content.length > 22000 ? `${content.slice(0, 14000)}\n\n[…]\n\n${content.slice(-6000)}` : content;
    parts.push({ type: 'text', text: `${base}\n\n${task}\n\nТЕКСТ ПЬЕСЫ:\n${excerptText}` });
  } else if (play.file_uri) {
    const mime = play.mime || 'application/pdf';
    const kind = /pdf/i.test(mime) ? 'pdf' : 'other';
    const part = await partFromFile(play.file_uri, mime, kind, play.title);
    parts.push({ type: 'text', text: `${base}\n\n${task}\n\nТекст пьесы приложен файлом — прочитай его и сделай разбор.` });
    if (part.type !== 'note') parts.push(part);
  } else {
    parts.push({ type: 'text', text: `${base}\n\n${task}\n\n(Текст пьесы не загружен — опирайся на название, автора и книги приложения; предупреди, что для точного разбора нужно добавить текст пьесы файлом.)` });
  }
  try {
    const book = await relevantBookContext(`${role?.title || ''} ${play.title || ''} драма роль сверхзадача`, { maxChars: 3000, maxSnippets: 3 });
    if (book.snippets.length) parts.push({ type: 'text', text: `ФРАГМЕНТЫ ИЗ КНИГ:\n${book.snippets.join('\n\n')}` });
    const res = await chat({ system: SYSTEM_BASE, parts, maxTokens: 2200, temperature: 0.6 });
    return { text: res.text, model: res.model, providerName: res.providerName };
  } catch (e) {
    const fallback = content
      ? `Не удалось обратиться к нейросети (${e.message}). Локальная справка: текст пьесы загружен, ${content.split(/\s+/).length} слов. Фрагмент начала:\n\n${content.slice(0, 1200)}`
      : `Не удалось обратиться к нейросети (${e.message}). Добавьте текст пьесы файлом.`;
    return { text: fallback, error: true };
  }
}
