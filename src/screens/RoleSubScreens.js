import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import { useTheme } from '../theme';
import {
  getRole, listPlays, addPlay, deletePlay, listScenes, addScene, deleteScene,
  listMedia, addMedia, deleteMedia, listNotes, addNote, deleteNote, updateRole,
} from '../db';
import { askMentor } from '../ai';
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
      const res = await askMentor({ role, plays, message: 'Собери подробную биографию роли: происхождение, характер, цели, страхи, отношения. Опирайся на пьесу и книги.' });
      setAi(res);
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
        <Text style={{ fontSize: 15, color: theme.text, lineHeight: 23 }}>{ai?.text}</Text>
        <SourceTag source={ai?.offline ? 'Офлайн-база книг' : `Модель: ${ai?.model}`} />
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
      const res = await askMentor({ role, plays, message: 'Сделай разбор роли: сверхзадача, сквозное действие, куски глаголами, главный конфликт. Укажи источники из книг.' });
      setAi(res);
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
        <Text style={{ fontSize: 15, color: theme.text, lineHeight: 23 }}>{ai?.text}</Text>
        <SourceTag source={ai?.offline ? 'Офлайн-база книг' : `Модель: ${ai?.model}`} />
      </Sheet>
    </Screen>
  );
}

/* ---------------- Сцены и пьесы ---------------- */
export function ScenesScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [plays, setPlays] = useState([]);
  const [scenes, setScenes] = useState([]);
  const [playSheet, setPlaySheet] = useState(false);
  const [sceneSheet, setSceneSheet] = useState(false);
  const [pf, setPf] = useState({ title: '', author: '', note: '' });
  const [sf, setSf] = useState({ title: '', text: '', play_id: '' });

  const reload = () => { listPlays(roleId).then(setPlays); listScenes(roleId).then(setScenes); };
  useEffect(reload, [roleId, version]);

  async function addP() {
    if (!pf.title.trim()) { toast('Введите название пьесы'); return; }
    await addPlay(roleId, pf); setPf({ title: '', author: '', note: '' }); setPlaySheet(false); toast('Пьеса добавлена'); onChanged();
  }
  async function addS() {
    if (!sf.title.trim()) { toast('Введите название сцены'); return; }
    await addScene(roleId, sf); setSf({ title: '', text: '', play_id: '' }); setSceneSheet(false); toast('Сцена добавлена'); onChanged();
  }
  const askDel = (label, fn) => Alert.alert('Удалить?', label, [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await fn(); onChanged(); } }]);

  return (
    <Screen>
      <SubHeader title="Сцены и пьеса" onBack={onBack} />
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 10 }}>
        <Button title="+ Пьеса" kind="secondary" onPress={() => setPlaySheet(true)} style={{ flex: 1, marginRight: 10 }} />
        <Button title="+ Сцена" onPress={() => setSceneSheet(true)} style={{ flex: 1 }} />
      </View>

      <SectionHeader>Пьесы роли</SectionHeader>
      <Group>
        {plays.length === 0 ? <Row title="Пьес пока нет" subtitle="Добавьте кнопкой «+ Пьеса»" chevron={false} last /> : plays.map((p, i) => (
          <Row key={p.id} icon="П" iconColor={theme.accent} title={p.title} subtitle={p.author || 'Без автора'} chevron={false} last={i === plays.length - 1}
            right={<Pressable onPress={() => askDel(p.title, () => deletePlay(p.id))} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 18 }}>×</Text></Pressable>} />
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
        <Field label="Название" value={pf.title} onChangeText={(v) => setPf({ ...pf, title: v })} placeholder="Три сестры" />
        <Field label="Автор" value={pf.author} onChangeText={(v) => setPf({ ...pf, author: v })} placeholder="А.П. Чехов" />
        <Field label="Заметка" value={pf.note} onChangeText={(v) => setPf({ ...pf, note: v })} multiline placeholder="Комментарий" />
      </Sheet>

      <Sheet visible={sceneSheet} onClose={() => setSceneSheet(false)} title="Новая сцена" footer={<Button title="Добавить сцену" onPress={addS} />}>
        <Field label="Название" value={sf.title} onChangeText={(v) => setSf({ ...sf, title: v })} placeholder="Финал, монолог" />
        {plays.length ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 6 }}>Пьеса</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Pill label="Без пьесы" active={!sf.play_id} onPress={() => setSf({ ...sf, play_id: '' })} />
              {plays.map((p) => <Pill key={p.id} label={p.title} active={sf.play_id === p.id} onPress={() => setSf({ ...sf, play_id: p.id })} />)}
            </ScrollView>
          </View>
        ) : null}
        <Field label="Текст / описание" value={sf.text} onChangeText={(v) => setSf({ ...sf, text: v })} multiline placeholder="Реплики, куски, задачи" />
      </Sheet>
    </Screen>
  );
}

/* ---------------- Медиа и диктофон ---------------- */
async function persist(asset, kind) {
  const dir = new Directory(Paths.document, 'media');
  if (!dir.exists) dir.create();
  const name = asset.fileName || `${kind}-${Date.now()}.${kind === 'video' ? 'mp4' : 'jpg'}`;
  const dest = new File(dir, `${Date.now()}-${name}`);
  try { await new File(asset.uri).copy(dest); return dest.uri; } catch { return asset.uri; }
}

export function MediaScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [label, setLabel] = useState('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const tick = useRef(null);

  useEffect(() => { listMedia(roleId).then(setItems); }, [roleId, version]);
  useEffect(() => () => { if (tick.current) clearInterval(tick.current); }, []);

  async function pick(kind) {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: kind === 'video' ? ['videos'] : ['images'],
      allowsMultipleSelection: true,
      quality: 0.8,
    });
    if (res.canceled) return;
    for (const a of res.assets) {
      const uri = await persist(a, kind);
      await addMedia(roleId, { kind, uri, label: a.fileName || '' });
    }
    toast(kind === 'video' ? 'Видео добавлено' : 'Фото добавлено');
    onChanged();
  }

  async function toggleRec() {
    if (!recording) {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { toast('Нет доступа к микрофону'); return; }
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      setSeconds(0);
      tick.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } else {
      if (tick.current) clearInterval(tick.current);
      await recorder.stop();
      setRecording(false);
      const uri = recorder.uri;
      if (uri) await addMedia(roleId, { kind: 'audio', uri, label: label || 'Голосовая заметка' });
      setLabel('');
      toast('Запись сохранена');
      onChanged();
    }
  }

  async function open(item) {
    try {
      const f = new File(item.uri);
      if (await File.canPreview(f)) { await File.preview(f); return; }
    } catch {}
    try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(item.uri); } catch { toast('Не удалось открыть файл'); }
  }

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const photos = items.filter((i) => i.kind === 'image');
  const others = items.filter((i) => i.kind !== 'image');

  return (
    <Screen>
      <SubHeader title="Медиа и диктофон" onBack={onBack} />

      <Group style={{ marginBottom: 14 }}>
        <View style={{ padding: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: recording ? theme.danger : theme.text3, marginRight: 8 }} />
            <Text style={{ color: theme.text2, fontSize: 14, flex: 1 }}>{recording ? 'Идёт запись' : 'Диктофон'}</Text>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{mmss}</Text>
          </View>
          <TextInput value={label} onChangeText={setLabel} placeholder="Подпись записи" placeholderTextColor={theme.text3}
            style={{ backgroundColor: theme.surface2, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, color: theme.text, marginBottom: 10 }} />
          <Button title={recording ? 'Остановить запись' : 'Записать голос'} kind={recording ? 'danger' : 'primary'} onPress={toggleRec} />
        </View>
      </Group>

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 10 }}>
        <Button title="+ Фото" kind="secondary" onPress={() => pick('image')} style={{ flex: 1, marginRight: 10 }} />
        <Button title="+ Видео" kind="secondary" onPress={() => pick('video')} style={{ flex: 1 }} />
      </View>

      {photos.length > 0 ? (
        <>
          <SectionHeader>Фото</SectionHeader>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 }}>
            {photos.map((p) => (
              <Pressable key={p.id} onPress={() => open(p)} onLongPress={() => Alert.alert('Удалить фото?', p.label || '', [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteMedia(p.id); onChanged(); } }])} style={{ width: '31%', aspectRatio: 1, margin: '1%' }}>
                <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%', borderRadius: 10 }} />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader>Записи</SectionHeader>
      <Group>
        {others.length === 0 ? <Row title="Записей пока нет" subtitle="Добавьте видео или голосовую заметку" chevron={false} last /> : others.map((m, i) => (
          <Row key={m.id} icon={m.kind === 'audio' ? '♪' : '▶'} iconColor={m.kind === 'audio' ? '#ff375f' : '#5e5ce6'}
            title={m.label || (m.kind === 'audio' ? 'Голосовая заметка' : 'Видео')} subtitle={new Date(m.created_at).toLocaleString('ru-RU')}
            onPress={() => open(m)} chevron={false} last={i === others.length - 1}
            right={<Pressable onPress={() => Alert.alert('Удалить?', m.label || '', [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteMedia(m.id); onChanged(); } }])} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 18 }}>×</Text></Pressable>} />
        ))}
      </Group>
    </Screen>
  );
}

/* ---------------- Замечания ---------------- */
export function NotesScreen({ roleId, onBack, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [notes, setNotes] = useState([]);
  const [sheet, setSheet] = useState(false);
  const [text, setText] = useState('');

  useEffect(() => { listNotes(roleId).then(setNotes); }, [roleId, version]);

  async function add() {
    if (!text.trim()) { toast('Введите замечание'); return; }
    await addNote(roleId, text.trim());
    setText(''); setSheet(false); toast('Замечание добавлено'); onChanged();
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
            right={<Pressable onPress={() => Alert.alert('Удалить?', n.text, [{ text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteNote(n.id); onChanged(); } }])} hitSlop={10} style={{ paddingHorizontal: 6 }}><Text style={{ color: theme.text3, fontSize: 18 }}>×</Text></Pressable>} />
        ))}
      </Group>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Новое замечание" footer={<Button title="Добавить" onPress={add} />}>
        <Field label="Текст" value={text} onChangeText={setText} multiline placeholder="Что поправить на репетиции" />
      </Sheet>
    </Screen>
  );
}
