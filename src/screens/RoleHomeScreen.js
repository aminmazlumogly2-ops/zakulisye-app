import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { getRole, listPlays, addPlay, deletePlay, deleteRole } from '../db';
import { Screen, Group, Row, SectionHeader, Sheet, Field, Button, useToast, Loader } from '../components/ui';

export default function RoleHomeScreen({ roleId, onBack, onOpenSub, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [role, setRole] = useState(null);
  const [plays, setPlays] = useState([]);
  const [sheet, setSheet] = useState(false);
  const [form, setForm] = useState({ title: '', author: '', note: '' });

  const reload = () => {
    getRole(roleId).then(setRole);
    listPlays(roleId).then(setPlays);
  };
  useEffect(reload, [roleId, version]);

  async function addPlayToRole() {
    if (!form.title.trim()) { toast('Введите название пьесы'); return; }
    await addPlay(roleId, form);
    setForm({ title: '', author: '', note: '' });
    setSheet(false);
    toast('Пьеса добавлена к роли');
    onChanged();
  }

  function confirmDeletePlay(p) {
    Alert.alert('Удалить пьесу?', p.title, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => { await deletePlay(p.id); onChanged(); } },
    ]);
  }

  function confirmDeleteRole() {
    Alert.alert('Удалить роль?', `«${role?.title}» и все её данные будут удалены.`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => { await deleteRole(roleId); toast('Роль удалена'); onChanged(); onBack(); } },
    ]);
  }

  if (!role) return <Loader />;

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
        <Row icon="Б" iconColor="#0a84ff" title="Биография роли" subtitle="Кто она и чего хочет" onPress={() => onOpenSub('bio')} />
        <Row icon="Р" iconColor="#5e5ce6" title="Разбор роли" subtitle="Сверхзадача и сквозное действие" onPress={() => onOpenSub('core')} />
        <Row icon="С" iconColor="#34c759" title="Сцены и пьеса" subtitle="Текст, куски, этюды" onPress={() => onOpenSub('scenes')} />
        <Row icon="М" iconColor="#ff375f" title="Медиа и диктофон" subtitle="Фото, видео, голос" onPress={() => onOpenSub('media')} />
        <Row icon="З" iconColor="#d99400" title="Замечания" subtitle="Заметки на репетицию" onPress={() => onOpenSub('notes')} last />
      </Group>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
        <SectionHeader>Пьесы</SectionHeader>
        <Pressable onPress={() => setSheet(true)} style={{ marginTop: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 13, height: 2.2, borderRadius: 2, backgroundColor: theme.accent }} />
          <View style={{ position: 'absolute', width: 2.2, height: 13, borderRadius: 2, backgroundColor: theme.accent }} />
        </Pressable>
      </View>

      <Group>
        {plays.length === 0 ? (
          <Row title="Пьес пока нет" subtitle="Нажмите «+», чтобы добавить пьесу к роли" chevron={false} last />
        ) : plays.map((p, i) => (
          <Row
            key={p.id}
            icon="П"
            iconColor={theme.accent}
            title={p.title}
            subtitle={[p.author, p.note].filter(Boolean).join(' · ') || 'Без автора'}
            last={i === plays.length - 1}
            chevron={false}
            right={
              <Pressable onPress={() => confirmDeletePlay(p)} hitSlop={10} style={{ paddingHorizontal: 6 }}>
                <Text style={{ color: theme.text3, fontSize: 18 }}>×</Text>
              </Pressable>
            }
          />
        ))}
      </Group>

      <Pressable onPress={confirmDeleteRole} style={{ marginTop: 22, marginHorizontal: 16 }}>
        <Text style={{ color: theme.danger, fontSize: 15, textAlign: 'center' }}>Удалить роль</Text>
      </Pressable>

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Добавить пьесу"
        footer={<Button title="Добавить к роли" onPress={addPlayToRole} />}
      >
        <Field label="Название пьесы" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Например, Три сестры" />
        <Field label="Автор" value={form.author} onChangeText={(v) => setForm({ ...form, author: v })} placeholder="А.П. Чехов" />
        <Field label="Заметка" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="Роль, сцена, комментарий" multiline />
      </Sheet>
    </Screen>
  );
}
