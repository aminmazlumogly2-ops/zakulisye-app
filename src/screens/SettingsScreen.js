import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../theme';
import { exportAll, importAll, listCustomExercises, addBook, deleteBook } from '../db';
import {
  getAIConfig, saveProvider, deleteProvider, setActiveProvider, testProvider, getAIStatus,
  PROVIDER_PRESETS, AI_TYPES,
} from '../ai';
import { loadLibrary, textStatusOfBook } from '../library';
import { pickFiles, importTextFile } from '../files';
import { Screen, LargeTitle, Group, Row, SectionHeader, Pill, Sheet, Field, Button, useToast, SourceTag } from '../components/ui';
import BookReader from '../components/BookReader';

const BOOK_COLORS = ['#0a84ff', '#34c759', '#d99400', '#ff375f', '#5e5ce6', '#00a3a3'];

export default function SettingsScreen({ mode, setMode, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();

  /* ---------- Книги ---------- */
  const [books, setBooks] = useState([]);
  const [book, setBook] = useState(null);
  const [reader, setReader] = useState(null);
  const [importingBook, setImportingBook] = useState(false);
  const [manualSheet, setManualSheet] = useState(false);
  const [manual, setManual] = useState({ title: '', author: '', text: '' });
  const [customCount, setCustomCount] = useState(0);

  /* ---------- Нейросети ---------- */
  const [providers, setProviders] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [status, setStatus] = useState({ connected: false, label: 'Нейросеть не подключена' });
  const [aiLoaded, setAiLoaded] = useState(false);
  const [providerSheet, setProviderSheet] = useState(false);
  const [editing, setEditing] = useState(null);
  const [keyInput, setKeyInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testMsg, setTestMsg] = useState('');

  const reloadBooks = useCallback(async () => {
    try { setBooks(await loadLibrary()); } catch { setBooks([]); }
  }, []);

  const reloadAI = useCallback(async () => {
    try {
      const cfg = await getAIConfig();
      setProviders(cfg.providers);
      setActiveId(cfg.activeId);
      setStatus(await getAIStatus());
    } catch { /* ignore */ }
    setAiLoaded(true);
  }, []);

  useEffect(() => {
    let alive = true;
    loadLibrary().then((list) => { if (alive) setBooks(list); }).catch(() => { if (alive) setBooks([]); });
    getAIConfig().then((cfg) => { if (alive) { setProviders(cfg.providers); setActiveId(cfg.activeId); } }).catch(() => {});
    getAIStatus().then((st) => { if (alive) { setStatus(st); setAiLoaded(true); } }).catch(() => { if (alive) setAiLoaded(true); });
    listCustomExercises().then((c) => { if (alive) setCustomCount(c.length); }).catch(() => {});
    return () => { alive = false; };
  }, [version]);

  /* ---------- Оформление ---------- */

  /* ---------- Книги: действия ---------- */
  async function addBookFromFile() {
    if (importingBook) return;
    setImportingBook(true);
    try {
      const files = await pickFiles({ type: '*/*', multiple: false });
      if (!files.length) return;
      const res = await importTextFile(files[0], 'books');
      if (res.kind !== 'text' && res.kind !== 'pdf') {
        toast('Формат не поддерживается. Используйте txt, md, docx, fb2, epub, html, rtf или pdf.');
        return;
      }
      if (res.kind === 'text' && res.text.trim().length < 20) {
        toast('Не удалось извлечь текст из файла. Попробуйте txt, docx, fb2, epub или pdf.');
        return;
      }
      const color = BOOK_COLORS[books.length % BOOK_COLORS.length];
      await addBook({
        title: res.title || 'Книга',
        author: '',
        year: '',
        tag: 'Своя',
        color,
        summary: res.text
          ? `Загружена пользователем · ${Math.round(res.text.length / 1000)} тыс. знаков текста. Нейросеть использует книгу везде: в Наставнике, тренинге и разборе ролей.`
          : 'PDF-книга. Нейросеть читает файл целиком, когда он нужен для ответа.',
        keyIdeas: [],
        content: res.text || '',
        file: res.name,
        file_uri: res.uri,
        mime: res.mime,
      });
      toast(res.text ? 'Книга добавлена — ИИ уже её использует' : 'PDF добавлен — ИИ прочитает его целиком');
      await reloadBooks();
    } catch (e) {
      toast(`Не удалось добавить книгу: ${e.message}`);
    } finally { setImportingBook(false); }
  }

  async function addManualBook() {
    if (!manual.title.trim()) { toast('Введите название книги'); return; }
    const color = BOOK_COLORS[books.length % BOOK_COLORS.length];
    await addBook({
      title: manual.title.trim(),
      author: manual.author.trim(),
      year: '',
      tag: 'Своя',
      color,
      summary: manual.text.trim()
        ? `Загружена пользователем · ${Math.round(manual.text.trim().length / 1000)} тыс. знаков.`
        : 'Добавлена вручную.',
      keyIdeas: [],
      content: manual.text.trim(),
      file: '',
      file_uri: '',
      mime: 'text/plain',
    });
    setManual({ title: '', author: '', text: '' });
    setManualSheet(false);
    toast('Книга добавлена');
    await reloadBooks();
  }

  function confirmDeleteBook(b) {
    Alert.alert('Удалить книгу?', `«${b.title}» будет удалена из приложения. ИИ перестанет её использовать.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          await deleteBook(b.id);
          setBook(null);
          toast('Книга удалена');
          await reloadBooks();
        },
      },
    ]);
  }

  /* ---------- Нейросети: действия ---------- */
  function openAddProvider() {
    const p = PROVIDER_PRESETS[0];
    setEditing({ presetKey: p.key, name: p.name, type: p.type, baseUrl: p.baseUrl, model: p.model, fallbackModel: p.fallbackModel || '', hasKey: false });
    setKeyInput('');
    setTestMsg('');
    setProviderSheet(true);
  }

  function applyPreset(p) {
    setEditing({ presetKey: p.key, name: p.name, type: p.type, baseUrl: p.baseUrl, model: p.model, fallbackModel: p.fallbackModel || '', hasKey: false });
    setTestMsg('');
  }

  async function openEditProvider(p) {
    setEditing({ id: p.id, name: p.name, type: p.type, baseUrl: p.baseUrl, model: p.model, fallbackModel: p.fallbackModel || '', hasKey: !!p.hasKey });
    setKeyInput('');
    setTestMsg('');
    setProviderSheet(true);
  }

  async function persistEditing() {
    if (!editing) return null;
    if (!editing.name.trim()) { toast('Введите название нейросети'); return null; }
    if (!editing.baseUrl.trim()) { toast('Введите Base URL'); return null; }
    if (!editing.model.trim()) { toast('Введите модель'); return null; }
    const id = await saveProvider(editing, keyInput);
    const hasKey = editing.hasKey || !!keyInput.trim();
    setEditing((e) => (e ? { ...e, id, hasKey } : e));
    setKeyInput('');
    await reloadAI();
    return id;
  }

  async function saveProviderForm() {
    if (saving) return;
    setSaving(true);
    try {
      const id = await persistEditing();
      if (!id) return;
      setProviderSheet(false);
      toast('Нейросеть сохранена');
      onChanged();
    } catch (e) {
      toast(`Ошибка сохранения: ${e.message}`);
    } finally { setSaving(false); }
  }

  async function testEditing() {
    if (testing) return;
    setTesting(true);
    setTestMsg('');
    try {
      if (!keyInput.trim() && !editing?.hasKey) {
        setTestMsg('✗ Сначала введите API-ключ');
        return;
      }
      const id = await persistEditing();
      if (!id) return;
      const res = await testProvider(id);
      if (res.ok) {
        setTestMsg(`✓ Работает! Ответила модель ${res.model}`);
        toast('Соединение работает');
      } else {
        setTestMsg(`✗ ${res.error}`);
      }
    } catch (e) {
      setTestMsg(`✗ ${e.message}`);
    } finally { setTesting(false); }
  }

  async function activateProvider(p) {
    await setActiveProvider(p.id);
    await reloadAI();
    toast(`Активна: ${p.name}`);
  }

  function confirmDeleteProvider(p) {
    Alert.alert('Удалить нейросеть?', `${p.name} и её ключ будут удалены с устройства.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          await deleteProvider(p.id);
          setProviderSheet(false);
          await reloadAI();
          toast('Нейросеть удалена');
        },
      },
    ]);
  }

  /* ---------- Данные ---------- */
  async function doExport() {
    try {
      const payload = await exportAll();
      const dir = new Directory(Paths.document, 'exports');
      if (!dir.exists) dir.create();
      const file = new File(dir, `zakulisye-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      await file.write(JSON.stringify(payload, null, 2));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Экспорт данных' });
      } else {
        toast('Файл сохранён в Documents/exports');
      }
    } catch (e) { toast(`Ошибка экспорта: ${e.message}`); }
  }

  async function doImport() {
    try {
      const res = await pickFiles({ type: 'application/json', multiple: false });
      if (!res.length) return;
      const text = await new File(res[0].uri).text();
      const payload = JSON.parse(text);
      Alert.alert('Импортировать данные?', 'Текущие роли, заметки, книги и настройки будут заменены.', [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Импортировать', style: 'destructive', onPress: async () => {
          try { await importAll(payload); toast('Данные импортированы'); await reloadBooks(); onChanged(); }
          catch (e) { toast(`Ошибка импорта: ${e.message}`); }
        } },
      ]);
    } catch (e) { toast(`Не удалось прочитать файл: ${e.message}`); }
  }

  /* ---------- Рендер ---------- */
  const bookChapters = book?.chapters || [];
  const bookStatus = book ? textStatusOfBook(book) : null;
  const customBooks = books.filter((b) => !b.builtin).length;

  return (
    <Screen>
      <LargeTitle sub={status.connected ? status.label : status.label}>Настройки</LargeTitle>

      <SectionHeader>Оформление</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        <View style={{ padding: 14 }}>
          <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 10 }}>Тема приложения</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            <Pill label="Авто" active={mode === 'auto'} onPress={() => setMode('auto')} />
            <Pill label="Светлая" active={mode === 'light'} onPress={() => setMode('light')} />
            <Pill label="Тёмная" active={mode === 'dark'} onPress={() => setMode('dark')} />
          </View>
        </View>
      </Group>

      <SectionHeader>Нейросети ({providers.length})</SectionHeader>
      <Group style={{ marginBottom: 8 }}>
        {!aiLoaded ? (
          <View style={{ padding: 16, alignItems: 'center' }}><ActivityIndicator color={theme.accent} /></View>
        ) : providers.length === 0 ? (
          <Row title="Нейросеть не подключена" subtitle="Добавьте Gemini, OpenAI, OpenRouter, Claude, DeepSeek или свой сервер" chevron={false} last />
        ) : providers.map((p, i) => (
          <Row
            key={p.id}
            icon={p.id === activeId ? '★' : 'AI'}
            iconColor={p.id === activeId ? theme.accent : '#8e8e93'}
            title={p.name}
            subtitle={`${p.model || 'модель не указана'} · ${p.type === 'gemini' ? 'Gemini API' : p.type === 'anthropic' ? 'Anthropic' : 'OpenAI-совместимый'}${p.hasKey ? '' : ' · нет ключа'}`}
            value={p.id === activeId ? 'Активна' : ''}
            onPress={() => openEditProvider(p)}
            last={i === providers.length - 1}
            right={p.id === activeId ? null : (
              <Pressable onPress={() => activateProvider(p)} hitSlop={8} style={{ paddingHorizontal: 8, paddingVertical: 4, backgroundColor: theme.accentSoft, borderRadius: 8 }}>
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Выбрать</Text>
              </Pressable>
            )}
          />
        ))}
      </Group>
      <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
        <Button title="+ Добавить нейросеть" kind="secondary" onPress={openAddProvider} />
        <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17, marginTop: 8 }}>
          Можно подключить несколько провайдеров и переключать активный. Если активная модель недоступна, приложение само пробует резервную модель и другие сохранённые ключи. Ключи хранятся только в Keychain устройства.
        </Text>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 }}>
        <SectionHeader>Книги ({books.length})</SectionHeader>
        <Pressable onPress={() => setManualSheet(true)} style={{ marginTop: 12 }}>
          <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>+ Текстом</Text>
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
        <Button
          title={importingBook ? 'Читаю файл…' : '📎 Добавить книгу файлом (любой формат)'}
          onPress={importingBook ? undefined : addBookFromFile}
        />
        <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17, marginTop: 6 }}>
          txt, md, docx, fb2, epub, html, rtf и pdf. Текст распознаётся сразу, и нейросеть использует новую книгу везде — в Наставнике, тренинге, практике и разборе ролей. Ненужные книги можно удалить.
        </Text>
      </View>
      <Group style={{ marginBottom: 12 }}>
        {books.length === 0 ? (
          <Row title="Книг нет" subtitle="Добавьте книгу файлом или текстом" chevron={false} last />
        ) : books.map((b, i) => {
          const st = textStatusOfBook(b);
          return (
            <Row
              key={b.id}
              icon={String(i + 1)}
              iconColor={b.color}
              title={b.title}
              subtitle={`${b.author || 'автор не указан'} · ${b.tag || 'Книга'}${b.builtin ? '' : ' · своя'} · ${b.chapters?.length ? `${b.chapters.length} гл.` : st.label}`}
              onPress={() => setBook(b)}
              last={i === books.length - 1}
              right={(
                <Pressable onPress={() => confirmDeleteBook(b)} hitSlop={10} style={{ paddingHorizontal: 8 }}>
                  <Text style={{ color: theme.text3, fontSize: 19 }}>×</Text>
                </Pressable>
              )}
            />
          );
        })}
      </Group>

      <SectionHeader>Данные</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        <Row icon="↗" iconColor="#0a84ff" title="Экспорт JSON" subtitle="Все роли, пьесы, книги, заметки и настройки" onPress={doExport} />
        <Row icon="↘" iconColor="#34c759" title="Импорт JSON" subtitle="Заменить данные из файла" onPress={doImport} last />
      </Group>

      <Text style={{ marginHorizontal: 20, fontSize: 12, color: theme.text3, lineHeight: 17, marginBottom: 10 }}>
        Хранение локальное: SQLite-база zakulisye.db, папки books, plays и media лежат в Documents приложения. Своих книг: {customBooks}, своих упражнений: {customCount}. Версия 2.0.
      </Text>

      {/* Книга: карточка */}
      <Sheet
        visible={!!book}
        onClose={() => setBook(null)}
        title={book?.title}
        footer={book ? (
          <View style={{ flexDirection: 'row' }}>
            <Button
              title={bookChapters.length ? 'Читать книгу' : 'Текста нет'}
              onPress={bookChapters.length ? () => {
                setReader({ book: { id: book.id, title: book.title, author: book.author, chapters: bookChapters }, chapterId: bookChapters[0].id });
                setBook(null);
              } : () => toast('Текст не распознан: PDF читает ИИ, либо добавьте файл txt/docx/epub/fb2.')}
              style={{ flex: 1, marginRight: 10 }}
            />
            <Button title="Удалить" kind="danger" onPress={() => confirmDeleteBook(book)} style={{ flex: 1 }} />
          </View>
        ) : null}
      >
        {book ? (
          <View>
            <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 4 }}>{book.author || 'Автор не указан'}{book.year ? ` · ${book.year}` : ''} · {book.tag || 'Книга'}</Text>
            <Text style={{ fontSize: 13, color: theme.accent, marginBottom: 10 }}>{bookChapters.length ? `Глав для чтения: ${bookChapters.length}` : bookStatus?.label}</Text>
            {book.summary ? <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22, marginBottom: 12 }}>{book.summary}</Text> : null}
            {(book.keyIdeas || []).length ? (
              <>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Ключевые идеи</Text>
                {book.keyIdeas.map((k, i) => (
                  <Text key={i} style={{ fontSize: 14, color: theme.text, lineHeight: 21, marginBottom: 4 }}>• {k}</Text>
                ))}
              </>
            ) : null}
            {book.file ? <SourceTag source={`Файл: ${book.file}`} /> : null}
            {book.builtin ? <SourceTag source={`Из книги: ${book.author} — «${book.title}»`} /> : null}
            {bookChapters.length > 1 ? (
              <View style={{ marginTop: 14 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Главы</Text>
                {bookChapters.map((c, i) => (
                  <Pressable
                    key={c.id || i}
                    onPress={() => {
                      setReader({ book: { id: book.id, title: book.title, author: book.author, chapters: bookChapters }, chapterId: c.id });
                      setBook(null);
                    }}
                    style={{ paddingVertical: 8, borderBottomWidth: i === bookChapters.length - 1 ? 0 : 0.5, borderBottomColor: theme.border }}
                  >
                    <Text style={{ fontSize: 14, color: theme.accent }}>{c.title || `Глава ${i + 1}`}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </Sheet>

      {/* Нейросеть: форма */}
      <Sheet
        visible={providerSheet}
        onClose={() => setProviderSheet(false)}
        title={editing?.id ? 'Нейросеть' : 'Добавить нейросеть'}
        footer={(
          <View style={{ flexDirection: 'row' }}>
            <Button title={saving ? 'Сохраняю…' : 'Сохранить'} onPress={saving ? undefined : saveProviderForm} style={{ flex: 1, marginRight: 10 }} />
            <Button title={testing ? 'Проверяю…' : 'Проверить'} kind="secondary" onPress={testing ? undefined : testEditing} style={{ flex: 1 }} />
          </View>
        )}
      >
        {editing ? (
          <View>
            <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 6 }}>Быстрый выбор провайдера</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
              {PROVIDER_PRESETS.map((p) => (
                <Pill key={p.key} label={p.name.split(' (')[0]} active={editing.presetKey === p.key} onPress={() => applyPreset(p)} />
              ))}
            </View>
            <Field label="Название" value={editing.name} onChangeText={(v) => setEditing({ ...editing, name: v })} placeholder="Например, Gemini" />
            <View style={{ marginBottom: 12 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 6 }}>Тип API</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {AI_TYPES.map((t) => (
                  <Pill key={t.id} label={t.label} active={editing.type === t.id} onPress={() => setEditing({ ...editing, presetKey: null, type: t.id })} />
                ))}
              </View>
            </View>
            <Field label="Base URL" value={editing.baseUrl} onChangeText={(v) => setEditing({ ...editing, baseUrl: v })} placeholder="https://…/v1" autoCapitalize="none" />
            <Field label="Модель" value={editing.model} onChangeText={(v) => setEditing({ ...editing, model: v })} placeholder="gemini-4-hydrogen / gpt-4.1-mini / claude-sonnet-4-5" autoCapitalize="none" />
            <Field label="Резервная модель (необязательно)" value={editing.fallbackModel} onChangeText={(v) => setEditing({ ...editing, fallbackModel: v })} placeholder="Если основная недоступна" autoCapitalize="none" />
            <Field
              label="API-ключ"
              value={keyInput}
              onChangeText={setKeyInput}
              placeholder={editing.hasKey ? 'Ключ сохранён — оставьте пустым, чтобы не менять' : 'Вставьте ключ'}
              secureTextEntry
              autoCapitalize="none"
            />
            <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17, marginBottom: 8 }}>
              {PROVIDER_PRESETS.find((p) => p.key === editing.presetKey)?.hint || 'Для OpenAI-совместимых API укажите Base URL, обычно с /v1 на конце. Ключ хранится в Keychain устройства.'}
            </Text>
            {testMsg ? (
              <Text style={{ fontSize: 13, lineHeight: 19, marginBottom: 8, color: testMsg.startsWith('✓') ? theme.green || '#34c759' : theme.danger, fontWeight: '600' }}>{testMsg}</Text>
            ) : null}
            {editing.id ? (
              <Pressable onPress={() => confirmDeleteProvider(editing)} style={{ paddingVertical: 8 }}>
                <Text style={{ color: theme.danger, fontSize: 14, textAlign: 'center' }}>Удалить нейросеть</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Sheet>

      {/* Ручное добавление книги */}
      <Sheet visible={manualSheet} onClose={() => setManualSheet(false)} title="Добавить книгу текстом" footer={<Button title="Добавить" onPress={addManualBook} />}>
        <Field label="Название" value={manual.title} onChangeText={(v) => setManual({ ...manual, title: v })} placeholder="Название книги" />
        <Field label="Автор" value={manual.author} onChangeText={(v) => setManual({ ...manual, author: v })} placeholder="Автор" />
        <Field label="Текст книги" value={manual.text} onChangeText={(v) => setManual({ ...manual, text: v })} placeholder="Вставьте текст книги или её конспект" multiline />
      </Sheet>

      {reader ? (
        <BookReader
          key={`${reader.book?.id}:${reader.chapterId}`}
          visible
          onClose={() => setReader(null)}
          book={reader.book}
          chapterId={reader.chapterId}
        />
      ) : null}
    </Screen>
  );
}
