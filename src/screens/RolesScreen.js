import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles, addRole } from '../db';
import { Screen, LargeTitle, SearchBar, Pill, Group, Row, Sheet, Field, Button, useToast, Loader, EmptyState } from '../components/ui';

const FILTERS = ['Все', 'В работе', 'Прослушивание', 'Учу текст'];
const STATUS_COLORS = { 'В работе': '#d99400', 'Прослушивание': '#0a84ff', 'Учу текст': '#34c759' };

export default function RolesScreen({ onOpenRole, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [roles, setRoles] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Все');
  const [sheet, setSheet] = useState(false);
  const [form, setForm] = useState({ title: '', play: '', status: 'В работе', bio: '' });

  useEffect(() => {
    let alive = true;
    listRoles().then((r) => alive && setRoles(r)).catch(() => alive && setRoles([]));
    return () => { alive = false; };
  }, [version]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (roles || []).filter((r) => {
      const okFilter = filter === 'Все' || r.status === filter;
      const okQuery = !q || `${r.title} ${r.play}`.toLowerCase().includes(q);
      return okFilter && okQuery;
    });
  }, [roles, query, filter]);

  async function create() {
    if (!form.title.trim()) { toast('Введите название роли'); return; }
    await addRole(form);
    setSheet(false);
    setForm({ title: '', play: '', status: 'В работе', bio: '' });
    toast('Роль добавлена');
    onChanged();
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingRight: 16 }}>
        <View style={{ flex: 1 }}><LargeTitle sub={`${(roles || []).length} ролей в работе`}>Роли</LargeTitle></View>
        <Pressable onPress={() => setSheet(true)} style={{ marginTop: 14, width: 34, height: 34, borderRadius: 17, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 16, height: 2.4, borderRadius: 2, backgroundColor: theme.accent }} />
          <View style={{ position: 'absolute', width: 2.4, height: 16, borderRadius: 2, backgroundColor: theme.accent }} />
        </Pressable>
      </View>

      <SearchBar value={query} onChangeText={setQuery} placeholder="Поиск роли или пьесы" />
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6 }}>
        {FILTERS.map((f) => <Pill key={f} label={f} active={filter === f} onPress={() => setFilter(f)} />)}
      </View>

      {roles === null ? <Loader /> : filtered.length === 0 ? (
        <EmptyState title="Ничего не найдено" hint="Измените фильтр или добавьте роль кнопкой «+»." />
      ) : (
        <Group style={{ marginTop: 8 }}>
          {filtered.map((r, i) => (
            <Row
              key={r.id}
              icon={r.title.slice(0, 1)}
              iconColor={STATUS_COLORS[r.status] || theme.accent}
              title={r.title}
              subtitle={r.play || 'Пьеса не указана'}
              value={r.status}
              last={i === filtered.length - 1}
              onPress={() => onOpenRole(r.id)}
            />
          ))}
        </Group>
      )}

      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Новая роль"
        footer={<Button title="Добавить роль" onPress={create} />}
      >
        <Field label="Название роли" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Например, Нина Заречная" />
        <Field label="Пьеса и автор" value={form.play} onChangeText={(v) => setForm({ ...form, play: v })} placeholder="Чайка · А.П. Чехов" />
        <Field label="Биография роли" value={form.bio} onChangeText={(v) => setForm({ ...form, bio: v })} placeholder="Кратко о персонаже" multiline />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
          {FILTERS.slice(1).map((s) => <Pill key={s} label={s} active={form.status === s} onPress={() => setForm({ ...form, status: s })} />)}
        </View>
      </Sheet>
    </Screen>
  );
}
