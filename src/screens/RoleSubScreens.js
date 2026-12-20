import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { useTheme } from '../theme';
import {
  getRole, listPlays, addPlay, deletePlay, updatePlayAnalysis, listScenes, addScene, deleteScene,
  listMedia, addMedia, deleteMedia, updateMediaAnalysis, listNotes, addNote, deleteNote, updateRole,
} from '../db';
import { askMentor, analyzeMedia, analyzePlay } from '../ai';
import { pickFiles, persistAsset, importTextFile, kindOf, guessMime } from '../files';
import { Screen, Group, Row, SectionHeader, Sheet, Field, Button, useToast, Pill, Loader, SourceTag } from '../components/ui';

function SubHeader({ title, onBack }) {
  const { theme } = useTheme();
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 6 }}>
      <Pressable onPress={onBack} style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ color: theme.accent, fontSize: 22, marginRight: 4 }}>‹</Text>
        <Text style={{ color: theme.accent, fontSize: 17 }}>Роль</Text>
      </Pressable>
      <Text style={{ fontSize: 26, fontWeight: '800', letterSpacing: -0.4, color: theme.text, paddingHorizontal: 4, paddingBottom: 8 }}>{title}</Text>
    </View>
  );
}

/* ---------------- Биография ---------------- */
export function BioScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(null);

  useEffect(() => { getRole(roleId).then((r) => { setRole(r); setText(r?.bio || ''); }); }, [roleId, version]);

  async function save() {
    if (!role) return;
    await updateRole(roleId, { ...role, bio: text });
    toast('Биография сохранена');
    onChanged();
  }

  async function askAI() {
    setBusy(true);
    try {
      const plays = await listPlays(roleId);
      const res = await askMentor({ role, plays, message: 'Собери подробную биографию роли: происхождение, характер, цели, страхи, отношения. Опирайся на текст пьесы, все файлы роли и книги приложения.' });
      setAi(res);
    } catch (e) {
      toast(`Ошибка: ${e.message}`);
    } finally { setBusy(false); }
  }

  if (!role) return <Loader />;
  return (
    <Screen>
      <SubHeader title="Биография роли" onBack={onBack} />
      <Group style={{ marginBottom: 14 }}>
        <View style={{ padding: 14 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="Кто она, откуда, чего хочет и чего боится…"
            placeholderTextColor={theme.text3}
            style={{ minHeight: 220, fontSize: 16, color: theme.text, textAlignVertical: 'top', lineHeight: 23 }}
          />
        </View>
      </Group>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
        <Button title="Сохранить" onPress={save} style={{ flex: 1, marginRight: 10 }} />
        <Button title={busy ? 'Наставник…' : 'С Наставником'} kind="secondary" onPress={busy ? undefined : askAI} style={{ flex: 1 }} />
      </View>

      <Sheet visible={!!ai} onClose={() => setAi(null)} title="Наставник" footer={
        <Button title="Сохранить в биографию" onPress={async () => { await updateRole(roleId, { ...role, bio: ai.text }); setText(ai.text); setAi(null); toast('Биография обновлена'); onChanged(); }} />
      }>
        <Text style={{ fontSize: 15, color: theme.text, lineHeight: 23 }} selectable>{ai?.text}</Text>
        <SourceTag source={ai?.offline ? 'Офлайн-база книг' : `Модель: ${ai?.model}${ai?.providerName ? ` · ${ai.providerName}` : ''}`} />
      </Sheet>
    </Screen>
  );
}

/* ---------------- Разбор ---------------- */
export function CoreScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(null);

  useEffect(() => { getRole(roleId).then((r) => { setRole(r); setText(r?.core || ''); }); }, [roleId, version]);

  async function save() {
    await updateRole(roleId, { ...role, core: text });
    toast('Разбор сохранён');
    onChanged();
  }

  async function askAI() {
    setBusy(true);
    try {
      const plays = await listPlays(roleId);
      const res = await askMentor({ role, plays, message: 'Сделай разбор роли: сверхзадача, сквозное действие, куски глаголами, главный конфликт. Учти текст пьесы, все файлы роли и книги приложения, укажи источники.' });
      setAi(res);
    } catch (e) {
      toast(`Ошибка: ${e.message}`);
    } finally { setBusy(false); }
  }

  if (!role) return <Loader />;
  return (
    <Screen>
      <SubHeader title="Разбор роли" onBack={onBack} />
      <Group style={{ marginBottom: 14 }}>
        <View style={{ padding: 14 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="Сверхзадача, сквозное действие, куски, конфликт…"
            placeholderTextColor={theme.text3}
            style={{ minHeight: 220, fontSize: 16, color: theme.text, textAlignVertical: 'top', lineHeight: 23 }}
          />
        </View>
      </Group>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
        <Button title="Сохранить" onPress={save} style={{ flex: 1, marginRight: 10 }} />
        <Button title={busy ? 'Разбираю…' : 'Разобрать с ИИ'} kind="secondary" onPress={busy ? undefined : askAI} style={{ flex: 1 }} />
      </View>

      <Sheet visible={!!ai} onClose={() => setAi(null)} title="Разбор от Наставника" footer={
        <Button title="Сохранить в разбор" onPress={async () => { await updateRole(roleId, { ...role, core: ai.text }); setText(ai.text); setAi(null); toast('Разбор обновлён'); onChanged(); }} />
      }>
        <Text style={{ fontSize: 15, color: theme.text, lineHeight: 23 }} selectable>{ai?.text}</Text>
        <SourceTag source={ai?.offline ? 'Офлайн-база книг' : `Модель: ${ai?.model}${ai?.providerName ? ` · ${ai.providerName}` : ''}`} />
      </Sheet>
    </Screen>
  );
}

/* ---------------- Сцены и пьесы ---------------- */
function playTextInfo(p) {
  const len = (p.content || '').trim().length;
  if (len > 40) return `Текст загружен · ${Math.round(len / 1000)} тыс. знаков`;
  if (p.file_uri && /pdf/i.test(p.mime || '')) return 'PDF — ИИ читает файл целиком';
  if (p.file_uri) return `Файл: ${p.mime || 'сохранён'}`;
  return 'Без текста';
}

export function ScenesScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [plays, setPlays] = useState([]);
  const [scenes, setScenes] = useState([]);
  const [playSheet, setPlaySheet] = useState(false);
  const [sceneSheet, setSceneSheet] = useState(false);
  const [pf, setPf] = useState({ title: '', author: '', note: '' });
  const [pending, setPending] = useState(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [sf, setSf] = useState({ title: '', text: '', play_id: '' });
  const [detail, setDetail] = useState(null);
  const [busyAI, setBusyAI] = useState(false);

  const reload = useCallback(() => {
    getRole(roleId).then(setRole);
    listPlays(roleId).then(setPlays);
    listScenes(roleId).then(setScenes);
  }, [roleId]);
  useEffect(() => { reload(); }, [reload, version]);

  async function pickPlayFile() {
    setLoadingFile(true);
    try {
      const files = await pickFiles({ type: '*/*', multiple: false });
      if (!files.length) return;
      const res = await importTextFile(files[0], 'plays');
      if (res.kind !== 'text' && res.kind !== 'pdf') {
        toast('Формат не поддерживается для текста пьесы. Используйте txt, md, docx, fb2, epub, html, rtf или pdf.');
        return;
      }
      setPending({ content: res.text || '', file_uri: res.uri, mime: res.mime });
      setPf((f0) => ({
        ...f0,
        title: f0.title.trim() || res.title || 'Пьеса',
        note: f0.note || (res.text ? `Файл «${res.name}» · ${Math.round(res.text.length / 1000)} тыс. знаков` : `Файл «${res.name}» (PDF)`),
      }));
      toast(res.text ? 'Файл прочитан' : 'PDF сохранён — ИИ прочитает его целиком');
    } catch (e) {
      toast(`Не удалось открыть файл: ${e.message}`);
    } finally { setLoadingFile(false); }
  }

  async function addP() {
    if (!pf.title.trim()) { toast('Введите название пьесы'); return; }
    await addPlay(roleId, { ...pf, content: pending?.content || '', file_uri: pending?.file_uri || '', mime: pending?.mime || '' });
    setPf({ title: '', author: '', note: '' });
    setPending(null);
    setPlaySheet(false);
    toast('Пьеса добавлена');
    reload();
    onChanged();
  }
  async function addS() {
    if (!sf.title.trim()) { toast('Введите название сцены'); return; }
    await addScene(roleId, sf);
    setSf({ title: '', text: '', play_id: '' });
    setSceneSheet(false);
    toast('Сцена добавлена');
    reload();
    onChanged();
  }
  const askDel = (label, fn) => Alert.alert('Удалить?', label, [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await fn(); setDetail(null); reload(); onChanged(); } }]);

  async function analyze(p) {
    setBusyAI(true);
    try {
      const res = await analyzePlay({ role, play: p });
      await updatePlayAnalysis(p.id, res.text);
      const updated = { ...p, analysis: res.text };
      setDetail(updated);
      setPlays((list) => list.map((x) => (x.id === p.id ? updated : x)));
    } catch (e) {
      toast(`Ошибка: ${e.message}`);
    } finally { setBusyAI(false); }
  }

  return (
    <Screen>
      <SubHeader title="Сцены и пьеса" onBack={onBack} />
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 10 }}>
        <Button title="+ Пьеса" kind="secondary" onPress={() => { setPending(null); setPlaySheet(true); }} style={{ flex: 1, marginRight: 10 }} />
        <Button title="+ Сцена" onPress={() => setSceneSheet(true)} style={{ flex: 1 }} />
      </View>

      <SectionHeader>Пьесы роли</SectionHeader>
      <Group>
        {plays.length === 0 ? <Row title="Пьес пока нет" subtitle="Добавьте кнопкой «+ Пьеса» — текстом или файлом" chevron={false} last /> : plays.map((p, i) => (
          <Row
            key={p.id}
            icon="П"
            iconColor={theme.accent}
            title={p.title}
            subtitle={[p.author || 'Без автора', playTextInfo(p)].join(' · ')}
            onPress={() => setDetail(p)}
            last={i === plays.length - 1}
            right={<Pressable onPress={() => askDel(p.title, () => deletePlay(p.id))} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 19 }}>×</Text></Pressable>}
          />
        ))}
      </Group>

      <SectionHeader>Сцены и этюды</SectionHeader>
      <Group>
        {scenes.length === 0 ? <Row title="Сцен пока нет" subtitle="Добавьте сцену с текстом" chevron={false} last /> : scenes.map((s, i) => (
          <Row key={s.id} icon="С" iconColor="#34c759" title={s.title} subtitle={s.text || 'Без текста'} chevron={false} last={i === scenes.length - 1}
            right={<Pressable onPress={() => askDel(s.title, () => deleteScene(s.id))} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 18 }}>×</Text></Pressable>} />
        ))}
      </Group>

      <Sheet visible={playSheet} onClose={() => setPlaySheet(false)} title="Добавить пьесу" footer={<Button title="Добавить" onPress={addP} />}>
        <Button title={loadingFile ? 'Читаю файл…' : '📎 Загрузить файл пьесы (любой формат)'} kind="secondary" onPress={loadingFile ? undefined : pickPlayFile} style={{ marginBottom: 8 }} />
        <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17, marginBottom: 12 }}>
          txt, md, docx, fb2, epub, html, rtf, pdf.{pending ? ` ✓ Файл прикреплён${pending.content ? ` · ${Math.round(pending.content.length / 1000)} тыс. знаков` : ' · PDF'}.` : ''}
        </Text>
        <Field label="Название" value={pf.title} onChangeText={(v) => setPf({ ...pf, title: v })} placeholder="Три сестры" />
        <Field label="Автор" value={pf.author} onChangeText={(v) => setPf({ ...pf, author: v })} placeholder="А.П. Чехов" />
        <Field label="Заметка" value={pf.note} onChangeText={(v) => setPf({ ...pf, note: v })} multiline placeholder="Комментарий" />
      </Sheet>

      <Sheet visible={sceneSheet} onClose={() => setSceneSheet(false)} title="Новая сцена" footer={<Button title="Добавить сцену" onPress={addS} />}>
        <Field label="Название" value={sf.title} onChangeText={(v) => setSf({ ...sf, title: v })} placeholder="Финал, монолог" />
        {plays.length ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 6 }}>Пьеса</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Pill label="Без пьесы" active={!sf.play_id} onPress={() => setSf({ ...sf, play_id: '' })} />
              {plays.map((p) => <Pill key={p.id} label={p.title} active={sf.play_id === p.id} onPress={() => setSf({ ...sf, play_id: p.id })} />)}
            </View>
          </View>
        ) : null}
        <Field label="Текст / описание" value={sf.text} onChangeText={(v) => setSf({ ...sf, text: v })} multiline placeholder="Реплики, куски, задачи" />
      </Sheet>

      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.title}
        footer={detail ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title={busyAI ? 'ИИ читает…' : 'Разобрать с ИИ'} onPress={busyAI ? undefined : () => analyze(detail)} style={{ flex: 1, marginRight: 10 }} />
            <Button title="Удалить" kind="danger" onPress={() => askDel(detail.title, () => deletePlay(detail.id))} style={{ flex: 1 }} />
          </View>
        ) : null}
      >
        {detail ? (
          <View>
            <Text style={{ fontSize: 13, color: theme.text3, marginBottom: 10 }}>{[detail.author || 'Автор не указан', playTextInfo(detail)].join(' · ')}{detail.note ? ` · ${detail.note}` : ''}</Text>
            {detail.analysis ? (
              <View style={{ marginBottom: 14, backgroundColor: theme.surface2, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text2, marginBottom: 6, textTransform: 'uppercase' }}>Разбор от ИИ</Text>
                <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{detail.analysis}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 12 }}>Нажмите «Разобрать с ИИ» — Наставник прочитает пьесу и разберёт вашу роль в её контексте.</Text>
            )}
            {(detail.content || '').trim() ? (
              <Text style={{ fontSize: 14, color: theme.text, lineHeight: 21 }} selectable>
                {(detail.content || '').trim().length > 9000 ? `${(detail.content || '').trim().slice(0, 9000)}\n\n… (полный текст сохранён; ИИ читает его целиком)` : (detail.content || '').trim()}
              </Text>
            ) : null}
            {busyAI ? <ActivityIndicator color={theme.accent} style={{ marginTop: 12 }} /> : null}
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

/* ---------------- Медиа и записи (без встроенного диктофона) ---------------- */
function kindLabel(k) {
  return k === 'audio' ? 'Аудио' : k === 'video' ? 'Видео' : k === 'image' ? 'Фото' : k === 'pdf' ? 'PDF' : 'Файл';
}

export function MediaScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [items, setItems] = useState([]);
  const [detail, setDetail] = useState(null);
  const [busyAI, setBusyAI] = useState(false);
  const [importing, setImporting] = useState(false);

  const reload = useCallback(() => {
    getRole(roleId).then(setRole);
    listMedia(roleId).then(setItems);
  }, [roleId]);
  useEffect(() => { reload(); }, [reload, version]);

  async function pickFromLibrary(kind) {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: kind === 'video' ? ['videos'] : ['images'],
        allowsMultipleSelection: true,
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.length) return;
      let n = 0;
      for (const a of res.assets) {
        const fallback = kind === 'video' ? 'mp4' : 'jpg';
        const uri = await persistAsset({ uri: a.uri, fileName: a.fileName || `${kind}-${Date.now()}.${fallback}` }, 'media', fallback);
        await addMedia(roleId, {
          kind,
          uri,
          label: a.fileName || (kind === 'video' ? 'Видео' : 'Фото'),
          mime: a.mimeType || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
          name: a.fileName || '',
        });
        n += 1;
      }
      if (n) toast(`Добавлено: ${n}`);
      reload();
      onChanged();
    } catch (e) {
      toast(`Не удалось выбрать: ${e.message}`);
    }
  }

  /** Импорт аудио с диктофона телефона (файл из «Файлов»), а также любых других файлов. */
  async function importFiles(mode) {
    setImporting(true);
    try {
      const types = mode === 'audio' ? ['audio/*'] : ['*/*'];
      const files = await pickFiles({ type: types, multiple: true });
      if (!files.length) return;
      let n = 0;
      for (const f of files) {
        const name = f.fileName || f.name || `file-${Date.now()}`;
        const mime = guessMime(name, f.mimeType || f.mime || '');
        let kind = kindOf(name, mime);
        if (mode === 'audio' && kind !== 'audio') kind = 'audio';
        if (kind === 'text') { toast(`«${name}» — текстовый файл. Тексты добавляйте как пьесу (роль → Пьесы) или книгу (Настройки → Книги).`); continue; }
        if (!['audio', 'video', 'image', 'pdf'].includes(kind)) {
          toast(`Формат «${name}» не поддерживается. Для записей используйте m4a, mp3, wav, aac.`);
          continue;
        }
        const ext = name.split('.').pop() || 'bin';
        const uri = await persistAsset({ uri: f.uri, fileName: name }, 'media', ext);
        await addMedia(roleId, { kind, uri, label: name.replace(/\.[^.]+$/, ''), mime, name });
        n += 1;
      }
      if (n) toast(`Добавлено: ${n}`);
      reload();
      onChanged();
    } catch (e) {
      toast(`Не удалось импортировать: ${e.message}`);
    } finally { setImporting(false); }
  }

  async function open(item) {
    try {
      const f = new File(item.uri);
      if (await File.canPreview(f)) { await File.preview(f); return; }
    } catch { /* ignore */ }
    try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(item.uri); } catch { toast('Не удалось открыть файл'); }
  }

  async function analyze(item) {
    setBusyAI(true);
    try {
      const base = item.mime || (item.kind === 'image' ? 'image/jpeg' : item.kind === 'audio' ? 'audio/mp4' : item.kind === 'video' ? 'video/mp4' : 'application/pdf');
      const res = await analyzeMedia({ role, media: { ...item, mime: base } });
      await updateMediaAnalysis(item.id, res.text);
      const updated = { ...item, analysis: res.text };
      setDetail(updated);
      setItems((list) => list.map((x) => (x.id === item.id ? updated : x)));
      toast(res.error ? 'Не удалось разобрать — подробности ниже' : 'Разбор готов');
    } catch (e) {
      toast(`Ошибка разбора: ${e.message}`);
    } finally { setBusyAI(false); }
  }

  const confirmDelete = (item) => Alert.alert('Удалить запись?', item.label || item.name || '', [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteMedia(item.id); setDetail(null); reload(); onChanged(); } },
  ]);

  const photos = items.filter((i) => i.kind === 'image');
  const others = items.filter((i) => i.kind !== 'image');

  return (
    <Screen>
      <SubHeader title="Медиа и записи" onBack={onBack} />

      <Group style={{ marginBottom: 12 }}>
        <View style={{ padding: 14 }}>
          <Text style={{ fontSize: 14, color: theme.text, lineHeight: 20, marginBottom: 10 }}>
            Прикрепляйте фото, видео и записи голоса. Запись с диктофона телефона сохранена в «Файлы» (m4a, mp3, wav и др.) — нажмите «Импорт аудио» и выберите её. Встроенного диктофона здесь нет.
          </Text>
          <View style={{ flexDirection: 'row', marginBottom: 10 }}>
            <Button title="+ Фото" kind="secondary" onPress={() => pickFromLibrary('image')} style={{ flex: 1, marginRight: 8 }} />
            <Button title="+ Видео" kind="secondary" onPress={() => pickFromLibrary('video')} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Button title={importing ? 'Импортирую…' : '♪ Импорт аудио'} onPress={importing ? undefined : () => importFiles('audio')} style={{ flex: 1, marginRight: 8 }} />
            <Button title="📎 Файл (PDF)" kind="secondary" onPress={importing ? undefined : () => importFiles('any')} style={{ flex: 1 }} />
          </View>
        </View>
      </Group>

      {photos.length > 0 ? (
        <>
          <SectionHeader>Фото</SectionHeader>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
            {photos.map((p) => (
              <Pressable key={p.id} onPress={() => setDetail(p)} onLongPress={() => confirmDelete(p)} style={{ width: '31%', aspectRatio: 1, margin: '1%' }}>
                <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%', borderRadius: 10 }} />
                <Pressable onPress={() => confirmDelete(p)} hitSlop={8} style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#fff', fontSize: 15, lineHeight: 17 }}>×</Text>
                </Pressable>
                {p.analysis ? (
                  <View style={{ position: 'absolute', bottom: 4, left: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>ИИ ✓</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader>Записи и файлы</SectionHeader>
      <Group>
        {others.length === 0 ? <Row title="Записей пока нет" subtitle="Импортируйте аудио с диктофона, видео или PDF" chevron={false} last /> : others.map((m, i) => (
          <Row
            key={m.id}
            icon={m.kind === 'audio' ? '♪' : m.kind === 'video' ? '▶' : 'Д'}
            iconColor={m.kind === 'audio' ? '#ff375f' : m.kind === 'video' ? '#5e5ce6' : '#d99400'}
            title={m.label || m.name || kindLabel(m.kind)}
            subtitle={`${kindLabel(m.kind)} · ${new Date(m.created_at).toLocaleString('ru-RU')}${m.analysis ? ' · ИИ ✓' : ''}`}
            onPress={() => setDetail(m)}
            chevron={false}
            last={i === others.length - 1}
            right={<Pressable onPress={() => confirmDelete(m)} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 19 }}>×</Text></Pressable>}
          />
        ))}
      </Group>

      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.label || detail?.name || (detail ? kindLabel(detail.kind) : '')}
        footer={detail ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title="Открыть" kind="secondary" onPress={() => open(detail)} style={{ flex: 1, marginRight: 10 }} />
            <Button title={busyAI ? 'ИИ смотрит…' : 'Разобрать с ИИ'} onPress={busyAI ? undefined : () => analyze(detail)} style={{ flex: 1 }} />
          </View>
        ) : null}
      >
        {detail ? (
          <View>
            {detail.kind === 'image' ? <Image source={{ uri: detail.uri }} style={{ width: '100%', height: 220, borderRadius: 12, marginBottom: 12, backgroundColor: theme.surface2 }} resizeMode="contain" /> : null}
            <Text style={{ fontSize: 13, color: theme.text3, marginBottom: 10 }}>{kindLabel(detail.kind)} · {new Date(detail.created_at).toLocaleString('ru-RU')}{detail.mime ? ` · ${detail.mime}` : ''}</Text>
            {detail.analysis ? (
              <View style={{ backgroundColor: theme.surface2, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text2, marginBottom: 6, textTransform: 'uppercase' }}>Разбор от ИИ</Text>
                <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{detail.analysis}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 14, color: theme.text2 }}>Нажмите «Разобрать с ИИ» — Наставник прочитает запись или файл и разберёт её в контексте роли.</Text>
            )}
            {busyAI ? <ActivityIndicator color={theme.accent} style={{ marginTop: 12 }} /> : null}
            <Pressable onPress={() => confirmDelete(detail)} style={{ marginTop: 14 }}>
              <Text style={{ color: theme.danger, fontSize: 14, textAlign: 'center' }}>Удалить</Text>
            </Pressable>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

/* ---------------- Замечания ---------------- */
export function NotesScreen({ roleId, onBack, onChanged, version }) {
  const toast = useToast();
  const [notes, setNotes] = useState([]);
  const [sheet, setSheet] = useState(false);
  const [text, setText] = useState('');

  const reload = useCallback(() => { listNotes(roleId).then(setNotes); }, [roleId]);
  useEffect(() => { reload(); }, [reload, version]);

  async function add() {
    if (!text.trim()) { toast('Введите замечание'); return; }
    await addNote(roleId, text.trim());
    setText(''); setSheet(false); toast('Замечание добавлено'); reload(); onChanged();
  }

  return (
    <Screen>
      <SubHeader title="Замечания" onBack={onBack} />
      <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
        <Button title="+ Замечание" onPress={() => setSheet(true)} />
      </View>
      <Group>
        {notes.length === 0 ? <Row title="Замечаний пока нет" subtitle="Записывайте правки с репетиций" chevron={false} last /> : notes.map((n, i) => (
          <Row key={n.id} title={n.text} subtitle={new Date(n.created_at).toLocaleString('ru-RU')} chevron={false} last={i === notes.length - 1}
            right={<Pressable onPress={() => Alert.alert('Удалить?', n.text, [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteNote(n.id); reload(); onChanged(); } }])} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: '#8e8e93', fontSize: 19 }}>×</Text></Pressable>} />
        ))}
      </Group>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Новое замечание" footer={<Button title="Добавить" onPress={add} />}>
        <Field label="Текст" value={text} onChangeText={setText} multiline placeholder="Что поправить на репетиции" />
      </Sheet>
    </Screen>
  );
}
