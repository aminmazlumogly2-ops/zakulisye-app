import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { getRole, listPlays, addPlay, deletePlay, deleteRole, updatePlayAnalysis } from '../db';
import { analyzePlay } from '../ai';
import { pickFiles, importTextFile } from '../files';
import { Screen, Group, Row, SectionHeader, Sheet, Field, Button, useToast, Loader, SourceTag } from '../components/ui';

function textInfo(p) {
  const len = (p.content || '').trim().length;
  if (len > 40) return `Текст загружен · ${Math.round(len / 1000)} тыс. знаков`;
  if (p.file_uri && /pdf/i.test(p.mime || '')) return 'PDF — ИИ читает файл целиком';
  if (p.file_uri) return `Файл: ${p.mime || 'сохранён'}`;
  return 'Без текста';
}

export default function RoleHomeScreen({ roleId, onBack, onOpenSub, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [plays, setPlays] = useState([]);
  const [sheet, setSheet] = useState(false);
  const [form, setForm] = useState({ title: '', author: '', note: '' });
  const [pending, setPending] = useState(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [detail, setDetail] = useState(null);
  const [busyAI, setBusyAI] = useState(false);

  const reload = useCallback(() => {
    getRole(roleId).then(setRole);
    listPlays(roleId).then(setPlays);
  }, [roleId]);
  useEffect(() => { reload(); }, [reload, version]);

  async function pickPlayFile() {
    setLoadingFile(true);
    try {
      const files = await pickFiles({ type: '*/*', multiple: false });
      if (!files.length) return;
      const f = files[0];
      const res = await importTextFile(f, 'plays');
      const ext = (res.name.split('.').pop() || '').toUpperCase();
      if (res.kind !== 'text' && res.kind !== 'pdf') {
        toast(`Формат ${ext} не поддерживается для текста пьесы. Используйте txt, docx, fb2, epub, html, rtf или pdf.`);
        return;
      }
      setPending({ content: res.text || '', file_uri: res.uri, mime: res.mime });
      setForm((f0) => ({
        ...f0,
        title: f0.title.trim() || res.title || 'Пьеса',
        note: f0.note || (res.text ? `Файл «${res.name}» · извлечено ${Math.round(res.text.length / 1000)} тыс. знаков` : `Файл «${res.name}» (PDF)`),
      }));
      toast(res.text ? 'Файл прочитан — текст готов для ИИ' : 'Файл сохранён — ИИ прочитает его целиком');
    } catch (e) {
      toast(`Не удалось открыть файл: ${e.message}`);
    } finally { setLoadingFile(false); }
  }

  async function addPlayToRole() {
    if (!form.title.trim()) { toast('Введите название пьесы'); return; }
    await addPlay(roleId, {
      ...form,
      content: pending?.content || '',
      file_uri: pending?.file_uri || '',
      mime: pending?.mime || '',
    });
    setForm({ title: '', author: '', note: '' });
    setPending(null);
    setSheet(false);
    toast('Пьеса добавлена — нейросеть теперь видит её текст');
    reload();
    onChanged();
  }

  function confirmDeletePlay(p) {
    Alert.alert('Удалить пьесу?', p.title, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => { await deletePlay(p.id); setDetail(null); reload(); onChanged(); } },
    ]);
  }

  function confirmDeleteRole() {
    Alert.alert('Удалить роль?', `«${role?.title}» и все её данные будут удалены.`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteRole(roleId); toast('Роль удалена'); onChanged(); onBack(); } },
    ]);
  }

  async function analyze(p) {
    setBusyAI(true);
    try {
      const res = await analyzePlay({ role, play: p });
      await updatePlayAnalysis(p.id, res.text);
      const updated = { ...p, analysis: res.text };
      setDetail(updated);
      setPlays((list) => list.map((x) => (x.id === p.id ? updated : x)));
      toast(res.error ? 'Ответ получен с ошибкой — подробности в разборе' : 'Разбор готов');
    } catch (e) {
      toast(`Ошибка разбора: ${e.message}`);
    } finally { setBusyAI(false); }
  }

  if (!role) return <Loader />;
  const detailInfo = detail ? textInfo(detail) : '';
  const detailContent = (detail?.content || '').trim();

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 6 }}>
        <Pressable onPress={onBack} style={{ paddingVertical: 8, paddingRight: 12, flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ color: theme.accent, fontSize: 22, marginRight: 4 }}>‹</Text>
          <Text style={{ color: theme.accent, fontSize: 17 }}>Роли</Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 10 }}>
        <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: -0.5, color: theme.text }}>{role.title}</Text>
        <Text style={{ fontSize: 14, color: theme.text2, marginTop: 4 }}>{role.play || 'Пьеса не указана'}</Text>
        <View style={{ alignSelf: 'flex-start', backgroundColor: theme.accentSoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginTop: 8 }}>
          <Text style={{ color: theme.accent, fontWeight: '600', fontSize: 12 }}>{role.status}</Text>
        </View>
      </View>

      <Group>
        <Row icon="✦" iconColor="#d99400" title="Чат с Наставником" subtitle="Отдельный чат по роли — не меняет материалы роли" onPress={() => onOpenSub('mentor')} />
        <Row icon="Б" iconColor="#0a84ff" title="Биография роли" subtitle="Кто она и чего хочет" onPress={() => onOpenSub('bio')} />
        <Row icon="Р" iconColor="#5e5ce6" title="Разбор роли" subtitle="Сверхзадача и сквозное действие" onPress={() => onOpenSub('core')} />
        <Row icon="С" iconColor="#34c759" title="Сцены и пьеса" subtitle="Текст, куски, этюды" onPress={() => onOpenSub('scenes')} />
        <Row icon="М" iconColor="#ff375f" title="Медиа и записи" subtitle="Фото, видео, аудио с диктофона" onPress={() => onOpenSub('media')} />
        <Row icon="З" iconColor="#d99400" title="Замечания" subtitle="От режиссёра · Мои · Находки в спектакле" onPress={() => onOpenSub('notes')} last />
      </Group>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
        <SectionHeader>Пьесы</SectionHeader>
        <Pressable onPress={() => { setPending(null); setSheet(true); }} style={{ marginTop: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 13, height: 2.2, borderRadius: 2, backgroundColor: theme.accent }} />
          <View style={{ position: 'absolute', width: 2.2, height: 13, borderRadius: 2, backgroundColor: theme.accent }} />
        </Pressable>
      </View>

      <Group>
        {plays.length === 0 ? (
          <Row title="Пьес пока нет" subtitle="Нажмите «+», чтобы добавить пьесу текстом или файлом" chevron={false} last />
        ) : plays.map((p, i) => (
          <Row
            key={p.id}
            icon="П"
            iconColor={theme.accent}
            title={p.title}
            subtitle={[p.author, textInfo(p)].filter(Boolean).join(' · ')}
            last={i === plays.length - 1}
            onPress={() => setDetail(p)}
            right={(
              <Pressable onPress={() => confirmDeletePlay(p)} hitSlop={10} style={{ paddingHorizontal: 6 }}>
                <Text style={{ color: theme.text3, fontSize: 19 }}>×</Text>
              </Pressable>
            )}
          />
        ))}
      </Group>

      <Pressable onPress={confirmDeleteRole} style={{ marginTop: 22, marginHorizontal: 16 }}>
        <Text style={{ color: theme.danger, fontSize: 15, textAlign: 'center' }}>Удалить роль</Text>
      </Pressable>

      {/* Добавление пьесы */}
      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Добавить пьесу"
        footer={<Button title="Добавить к роли" onPress={addPlayToRole} />}
      >
        <Button
          title={loadingFile ? 'Читаю файл…' : '📎 Загрузить пьесу файлом (любой формат)'}
          kind="secondary"
          onPress={loadingFile ? undefined : pickPlayFile}
          style={{ marginBottom: 8 }}
        />
        <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17, marginBottom: 12 }}>
          Поддерживаются txt, md, docx, fb2, epub, html, rtf и pdf. Текст распознаётся сразу и становится доступен Наставнику, разбору роли и тренингу.
          {pending ? `\n✓ Файл прикреплён.${pending.content ? ` Извлечено ${Math.round(pending.content.length / 1000)} тыс. знаков.` : ' PDF будет прочитан ИИ целиком.'}` : ''}
        </Text>
        <Field label="Название пьесы" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Например, Три сестры" />
        <Field label="Автор" value={form.author} onChangeText={(v) => setForm({ ...form, author: v })} placeholder="А.П. Чехов" />
        <Field label="Заметка" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="Роль, сцена, комментарий" multiline />
      </Sheet>

      {/* Просмотр пьесы и ИИ-разбор */}
      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.title}
        footer={detail ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title={busyAI ? 'ИИ читает пьесу…' : 'Разобрать с ИИ'} onPress={busyAI ? undefined : () => analyze(detail)} style={{ flex: 1, marginRight: 10 }} />
            <Button title="Удалить" kind="danger" onPress={() => confirmDeletePlay(detail)} style={{ flex: 1 }} />
          </View>
        ) : null}
      >
        {detail ? (
          <View>
            <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 4 }}>{detail.author || 'Автор не указан'}</Text>
            <Text style={{ fontSize: 13, color: theme.text3, marginBottom: 10 }}>{detailInfo}{detail.note ? ` · ${detail.note}` : ''}</Text>
            {detail.analysis ? (
              <View style={{ marginBottom: 14, backgroundColor: theme.surface2, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text2, marginBottom: 6, textTransform: 'uppercase' }}>Разбор от ИИ</Text>
                <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{detail.analysis}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 12 }}>
                Нажмите «Разобрать с ИИ» — Наставник прочитает текст пьесы и разберёт роль в её контексте.
              </Text>
            )}
            {detailContent ? (
              <>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text2, marginBottom: 6, textTransform: 'uppercase' }}>Текст пьесы</Text>
                <Text style={{ fontSize: 14, color: theme.text, lineHeight: 21 }} selectable>
                  {detailContent.length > 9000 ? `${detailContent.slice(0, 9000)}\n\n… (полный текст сохранён; ИИ читает его целиком)` : detailContent}
                </Text>
              </>
            ) : detail.file_uri && /pdf/i.test(detail.mime || '') ? (
              <SourceTag source="PDF приложен — ИИ читает файл целиком при разборе и в чате" />
            ) : null}
            {busyAI ? <ActivityIndicator color={theme.accent} style={{ marginTop: 12 }} /> : null}
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
