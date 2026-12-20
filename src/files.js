import { Directory, File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { unzipSync } from 'fflate';

/* ================= Текстовые кодировки ================= */
const CP1251 =
  'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕї';

function decodeUtf8(bytes) {
  let out = '';
  let bad = 0;
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i += 1; continue; }
    if (b >= 0xc2 && b <= 0xdf && i + 1 < bytes.length) {
      const c = bytes[i + 1];
      if ((c & 0xc0) === 0x80) { out += String.fromCharCode(((b & 0x1f) << 6) | (c & 0x3f)); i += 2; continue; }
    }
    if (b >= 0xe0 && b <= 0xef && i + 2 < bytes.length) {
      const c = bytes[i + 1]; const d = bytes[i + 2];
      if ((c & 0xc0) === 0x80 && (d & 0xc0) === 0x80) {
        const cp = ((b & 0x0f) << 12) | ((c & 0x3f) << 6) | (d & 0x3f);
        if (cp >= 0x800) { out += String.fromCharCode(cp); i += 3; continue; }
      }
    }
    if (b >= 0xf0 && b <= 0xf4 && i + 3 < bytes.length) {
      const c = bytes[i + 1]; const d = bytes[i + 2]; const e = bytes[i + 3];
      if ((c & 0xc0) === 0x80 && (d & 0xc0) === 0x80 && (e & 0xc0) === 0x80) {
        let cp = ((b & 0x07) << 18) | ((c & 0x3f) << 12) | ((d & 0x3f) << 6) | (e & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
        i += 4; continue;
      }
    }
    bad += 1; out += '\ufffd'; i += 1;
  }
  return { text: out, bad };
}

function decodeCp1251(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xc0) out += String.fromCharCode(0x410 + (b - 0xc0));
    else out += CP1251[b - 0x80] || ' ';
  }
  return out;
}

export function decodeText(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // BOM utf-16
  if (arr.length > 1 && arr[0] === 0xff && arr[1] === 0xfe) {
    let s = ''; for (let i = 2; i + 1 < arr.length; i += 2) s += String.fromCharCode(arr[i] | (arr[i + 1] << 8)); return s;
  }
  if (arr.length > 1 && arr[0] === 0xfe && arr[1] === 0xff) {
    let s = ''; for (let i = 2; i + 1 < arr.length; i += 2) s += String.fromCharCode((arr[i] << 8) | arr[i + 1]); return s;
  }
  const { text, bad } = decodeUtf8(arr);
  if (bad > Math.max(2, arr.length * 0.002)) return decodeCp1251(arr);
  return text.replace(/^\ufeff/, '');
}

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; } })
    .replace(/&amp;/g, '&');
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

function rtfToText(rtf) {
  // Простой разбор RTF: убираем управляющие слова, декодируем \'hh как cp1251
  let s = rtf.replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '');
  s = s.replace(/\\par[d]?\b/g, '\n').replace(/\\line\b/g, '\n').replace(/\\tab\b/g, '\t');
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => { const v = parseInt(n, 10); return String.fromCharCode(v < 0 ? v + 65536 : v); });
  s = s.replace(/\\'([0-9a-f]{2})/gi, (_, h) => decodeCp1251(new Uint8Array([parseInt(h, 16)])));
  s = s.replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
  return s.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function xmlToText(xml) {
  return decodeEntities(
    xml
      .replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  ).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

function extractDocx(bytes) {
  const zip = unzipSync(bytes);
  const doc = zip['word/document.xml'];
  if (!doc) return '';
  return xmlToText(decodeText(doc));
}

function resolvePath(base, rel) {
  if (!rel) return '';
  if (rel.startsWith('/')) return rel.slice(1);
  const parts = (base ? base.split('/') : []).concat(rel.split('/'));
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop(); else out.push(p);
  }
  return out.join('/');
}

function extractEpub(bytes) {
  const zip = unzipSync(bytes);
  const names = Object.keys(zip);
  let opfPath = '';
  const container = zip['META-INF/container.xml'];
  if (container) {
    const m = decodeText(container).match(/full-path="([^"]+)"/);
    if (m) opfPath = m[1];
  }
  if (!opfPath) opfPath = names.find((n) => n.endsWith('.opf')) || '';
  const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const parts = [];
  if (opfPath && zip[opfPath]) {
    const opf = decodeText(zip[opfPath]);
    const manifest = {};
    for (const m of opf.matchAll(/<item\b[^>]*>/g)) {
      const tag = m[0];
      const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
      const href = (tag.match(/\bhref="([^"]+)"/) || [])[1];
      if (id && href) manifest[id] = decodeEntities(href.split('#')[0]);
    }
    const spine = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/);
    const order = spine ? Array.from(spine[1].matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)).map((m) => manifest[m[1]]) : [];
    for (const href of order) {
      const path = resolvePath(baseDir, decodeURIComponent(href));
      const data = zip[path];
      if (data) parts.push(htmlToText(decodeText(data)));
    }
  }
  if (!parts.length) {
    for (const n of names.filter((x) => /\.(x?html?|htm)$/i.test(x)).sort()) {
      parts.push(htmlToText(decodeText(zip[n])));
    }
  }
  return parts.filter(Boolean).join('\n\n');
}

export function extOf(name = '') {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)(?:\?.*)?$/);
  return m ? m[1] : '';
}

export function guessMime(name = '', given = '') {
  if (given && given !== 'application/octet-stream') return given;
  const e = extOf(name);
  const map = {
    txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', srt: 'text/plain', vtt: 'text/vtt',
    html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml', xml: 'application/xml', fb2: 'application/xml',
    rtf: 'application/rtf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    epub: 'application/epub+zip', pdf: 'application/pdf',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', webp: 'image/webp', gif: 'image/gif',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac', caf: 'audio/x-caf', ogg: 'audio/ogg', opus: 'audio/opus', flac: 'audio/flac', aiff: 'audio/aiff',
    mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v',
  };
  return map[e] || given || 'application/octet-stream';
}

export function kindOf(name = '', mime = '') {
  const e = extOf(name);
  const m = (mime || '').toLowerCase();
  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif'].includes(e)) return 'image';
  if (m.startsWith('audio/') || ['mp3', 'm4a', 'wav', 'aac', 'caf', 'ogg', 'opus', 'flac', 'aiff'].includes(e)) return 'audio';
  if (m.startsWith('video/') || ['mp4', 'mov', 'm4v'].includes(e)) return 'video';
  if (m === 'application/pdf' || e === 'pdf') return 'pdf';
  if (['txt', 'md', 'csv', 'json', 'srt', 'vtt', 'html', 'htm', 'xhtml', 'xml', 'fb2', 'rtf', 'docx', 'epub', 'doc', 'odt'].includes(e) || m.startsWith('text/')) return 'text';
  return 'other';
}

/** Извлекает текст из файла (txt/md/html/fb2/rtf/docx/epub). PDF — текст не извлекаем, ИИ читает файл напрямую. */
export async function extractTextFromUri(uri, name = '', mime = '') {
  const kind = kindOf(name, mime);
  const e = extOf(name);
  if (kind === 'pdf') return { text: '', kind, ext: e };
  if (!['text', 'other'].includes(kind)) return { text: '', kind, ext: e };
  let bytes = null;
  try { bytes = new File(uri).bytes(); } catch { bytes = null; }
  if (bytes && typeof bytes.then === 'function') bytes = await bytes;
  if (!bytes) {
    try {
      const resp = await fetch(uri);
      bytes = new Uint8Array(await resp.arrayBuffer());
    } catch { bytes = null; }
  }
  if (!bytes || !bytes.length) return { text: '', kind, ext: e };

  if (e === 'docx') return { text: extractDocx(bytes), kind, ext: e };
  if (e === 'epub') return { text: extractEpub(bytes), kind, ext: e };
  if (e === 'rtf') return { text: rtfToText(decodeText(bytes)), kind, ext: e };
  if (['html', 'htm', 'xhtml'].includes(e)) return { text: htmlToText(decodeText(bytes)), kind, ext: e };
  if (e === 'fb2' || e === 'xml') {
    const raw = decodeText(bytes);
    const body = raw.match(/<body[\s\S]*<\/body>/i);
    const xml = body ? body[0] : raw;
    return { text: htmlToText(xml.replace(/<binary[\s\S]*?<\/binary>/gi, '')), kind, ext: e };
  }
  let text = decodeText(bytes);
  if (/\u0000/.test(text.slice(0, 2000)) && kind === 'other') return { text: '', kind: 'binary', ext: e };
  return { text: text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), kind, ext: e };
}

/* ================= Файловая система ================= */
export function ensureDir(folder) {
  const dir = new Directory(Paths.document, folder);
  if (!dir.exists) dir.create();
  return dir;
}

export async function persistAsset(asset, folder = 'media', fallbackExt = 'bin') {
  try {
    const dir = ensureDir(folder);
    const rawName = asset.fileName || asset.name || `${folder}-${Date.now()}.${fallbackExt}`;
    const safe = rawName.replace(/[\\/:*?"<>|]/g, '_');
    const dest = new File(dir, `${Date.now()}-${safe}`);
    await new File(asset.uri).copy(dest);
    return dest.uri;
  } catch {
    return asset.uri;
  }
}

export async function pickFiles({ type = '*/*', multiple = true } = {}) {
  try {
    const res = await DocumentPicker.getDocumentAsync({ type, multiple, copyToCacheDirectory: true });
    if (res.canceled || !res.assets) return [];
    return res.assets;
  } catch {
    return [];
  }
}

export function toBase64(uri) {
  return new File(uri).base64();
}

/** Копирует файл в папку приложения, извлекает текст и возвращает метаданные. */
export async function importTextFile(asset, folder = 'books') {
  const name = asset.fileName || asset.name || `file-${Date.now()}`;
  const mime = guessMime(name, asset.mimeType || asset.mime || '');
  const kind = kindOf(name, mime);
  const uri = await persistAsset({ uri: asset.uri, fileName: name }, folder);
  let text = '';
  try {
    const res = await extractTextFromUri(uri, name, mime);
    text = res.text || '';
  } catch { text = ''; }
  const title = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { name, title, mime, kind, uri, text };
}

export function fileExists(uri) {
  try { return new File(uri).exists; } catch { return false; }
}

/* ================= Разбиение на главы ================= */
const HEAD_RE = /^\s*(?:глава|часть|акт|действие|явление|сцена|пролог|эпилог|chapter|part|act|scene)\b[^\n]{0,90}$/i;

export function splitChapters(text, fallbackTitle = 'Текст') {
  const src = String(text || '').trim();
  if (!src) return [];
  const lines = src.split('\n');
  const marks = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line && line.length <= 100 && (HEAD_RE.test(line) || /^(?:[IVXLC]+|\d{1,3})[.)]\s+[А-ЯЁA-Z«"]/.test(line)) && !/[.!?…,;:]$/.test(line)) {
      // не считаем заголовком короткие реплики
      if (marks.length === 0 || offset - marks[marks.length - 1].pos > 400) {
        marks.push({ pos: offset, title: line.slice(0, 90) });
      }
    }
    offset += lines[i].length + 1;
  }
  if (marks.length >= 2) {
    const chapters = [];
    if (marks[0].pos > 200) {
      chapters.push({ id: 'c0', title: fallbackTitle, text: src.slice(0, marks[0].pos).trim() });
    }
    for (let i = 0; i < marks.length; i++) {
      const end = i + 1 < marks.length ? marks[i + 1].pos : src.length;
      chapters.push({ id: `c${i + 1}`, title: marks[i].title, text: src.slice(marks[i].pos, end).trim() });
    }
    return chapters.filter((c) => c.text.length > 20);
  }
  // Нет заголовков — делим на примерно равные части по абзацам
  const chunks = [];
  const target = 14000;
  let start = 0;
  while (start < src.length) {
    let end = Math.min(src.length, start + target);
    if (end < src.length) {
      const cut = src.indexOf('\n\n', end);
      if (cut > 0 && cut < end + 4000) end = cut;
    }
    chunks.push(src.slice(start, end).trim());
    start = end;
  }
  return chunks.map((t, i) => ({ id: `c${i + 1}`, title: chunks.length > 1 ? `${fallbackTitle} · часть ${i + 1}` : fallbackTitle, text: t }));
}
