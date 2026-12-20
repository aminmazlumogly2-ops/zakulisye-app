import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { EXERCISES, CATEGORIES } from '../data/exercises';
import { SCHEMES } from '../data/schemes';
import { listCustomExercises, addCustomExercise, getSetting, setSetting } from '../db';
import { matchExercises, proposeExercise, youtubeSearch, getApiKey } from '../ai';
import { Screen, LargeTitle, SearchBar, Pill, Sheet, Field, Button, useToast, SourceTag, SectionHeader } from '../components/ui';

export default function TrainingScreen({ version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [custom, setCustom] = useState([]);
  const [cat, setCat] = useState('Все');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);
  const [smart, setSmart] = useState(null);
  const [smartBusy, setSmartBusy] = useState(false);
  const [favs, setFavs] = useState([]);
  const [addSheet, setAddSheet] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'Соло-тренинг', description: '' });
  const [hasKey, setHasKey] = useState(null);

  useEffect(() => {
    listCustomExercises().then(setCustom);
    getSetting('favs').then((v) => { try { setFavs(JSON.parse(v || '[]')); } catch { setFavs([]); } });
    getApiKey().then((k) => setHasKey(!!k));
  }, [version]);

  const all = useMemo(() => {
    const mine = custom.map((c) => ({ id: c.id, title: c.title, category: c.category, duration: '5 мин', summary: c.description || 'Своё упражнение', steps: [], source: c.source || 'Из интернета' }));
    const schemes = SCHEMES.map((s) => ({ id: s.id, title: s.title, category: 'Речь и голос', duration: '5 мин', summary: s.summary, steps: s.steps, source: s.source, image: s.image, subtitle: s.subtitle }));
    return [...mine, ...EXERCISES, ...schemes];
  }, [custom]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((e) => {
      if (cat === 'Все') return !q || `${e.title} ${e.summary}`.toLowerCase().includes(q);
      if (cat === 'Избранное') return favs.includes(e.id) && (!q || `${e.title} ${e.summary}`.toLowerCase().includes(q));
      return e.category === cat && (!q || `${e.title} ${e.summary}`.toLowerCase().includes(q));
    });
  }, [all, cat, query, favs]);

  async function toggleFav(id) {
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
    setFavs(next);
    await setSetting('favs', JSON.stringify(next));
    if (detail && detail.id === id) toast(next.includes(id) ? 'В избранном' : 'Убрано из избранного');
  }

  async function runSmart() {
    const q = query.trim();
    if (!q) { toast('Введите запрос: что тренируем?'); return; }
    setSmartBusy(true);
    const local = matchExercises(q, 2);
    if (local.length) {
      setSmart({ mode: 'library', items: local, youtubeQuery: `${q} актёрское упражнение` });
      setSmartBusy(false);
      return;
    }
    if (!hasKey) {
      const res = await proposeExercise({ query: q });
      setSmart({ mode: 'library', items: [res.exercise], youtubeQuery: res.youtubeQuery });
      setSmartBusy(false);
      return;
    }
    const res = await proposeExercise({ query: q, category: cat !== 'Все' && cat !== 'Избранное' ? cat : '' });
    if (res.exercise) {
      setSmart({ mode: 'ai', items: [{ id: `ai-${Date.now()}`, ...res.exercise }], youtubeQuery: res.youtubeQuery });
    } else {
      toast('Не удалось подобрать — попробуйте переформулировать');
      setSmart({ mode: 'library', items: matchExercises(q, 2), youtubeQuery: `${q} актёрское упражнение` });
    }
    setSmartBusy(false);
  }

  async function saveToTiles(ex) {
    await addCustomExercise({ title: ex.title, category: ex.category, description: `${ex.summary}${ex.steps?.length ? '\n' + ex.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') : ''}`, source: ex.source });
    setSmart(null);
    toast('Добавлено в плитки');
    listCustomExercises().then(setCustom);
  }

  async function addManual() {
    if (!form.title.trim()) { toast('Введите название'); return; }
    await addCustomExercise({ ...form, source: 'Из интернета' });
    setForm({ title: '', category: 'Соло-тренинг', description: '' });
    setAddSheet(false);
    toast('Упражнение добавлено');
    listCustomExercises().then(setCustom);
  }

  return (
    <Screen>
      <LargeTitle sub={`${EXERCISES.length} встроенных · ${SCHEMES.length} схемы · ${custom.length} своих`}>Тренинг</LargeTitle>

      <SearchBar value={query} onChangeText={setQuery} placeholder="Что тренируем: внимание, речь…" />
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 6 }}>
        <Button title={smartBusy ? 'Подбираю…' : 'Подобрать'} onPress={smartBusy ? undefined : runSmart} style={{ flex: 1 }} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Pill label="Избранное" active={cat === 'Избранное'} onPress={() => setCat('Избранное')} />
        {CATEGORIES.map((c) => <Pill key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}
      </ScrollView>

      <SectionHeader>Схемы «Искусства речи»</SectionHeader>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {SCHEMES.map((s) => (
          <Pressable key={s.id} onPress={() => setDetail({ ...s, category: 'Речь и голос', duration: '5 мин' })} style={{ width: 190, marginRight: 12, backgroundColor: theme.surface, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: theme.border }}>
            <Image source={s.image} style={{ width: '100%', height: 100, backgroundColor: '#fff' }} resizeMode="contain" />
            <View style={{ padding: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.text }} numberOfLines={1}>{s.title}</Text>
              <Text style={{ fontSize: 12, color: theme.text2, marginTop: 2 }} numberOfLines={1}>{s.subtitle}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionHeader>Упражнения · {list.length}</SectionHeader>
        <Pressable onPress={() => setAddSheet(true)} style={{ marginTop: 12, marginRight: 16 }}>
          <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>+ Своё</Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        {list.length === 0 ? (
          <View style={{ paddingVertical: 28, alignItems: 'center' }}>
            <Text style={{ color: theme.text2 }}>Ничего не найдено — нажмите «Подобрать»</Text>
          </View>
        ) : list.map((e) => (
          <Pressable key={e.id} onPress={() => setDetail(e)} style={({ pressed }) => [{ backgroundColor: theme.surface, borderRadius: 14, padding: 14, marginBottom: 10, opacity: pressed ? 0.7 : 1, borderWidth: 1, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: theme.text }}>{e.title}</Text>
              {favs.includes(e.id) ? <Text style={{ color: theme.accent, fontSize: 16 }}>★</Text> : null}
            </View>
            <Text style={{ fontSize: 13, color: theme.text2, marginTop: 4 }}>{e.category} · {e.duration}</Text>
            <Text style={{ fontSize: 14, color: theme.text, marginTop: 6, lineHeight: 20 }} numberOfLines={2}>{e.summary}</Text>
            <SourceTag source={e.source} />
          </Pressable>
        ))}
      </View>

      {/* Detail */}
      <Sheet visible={!!detail} onClose={() => setDetail(null)} title={detail?.title} footer={
        detail ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title={favs.includes(detail.id) ? '★ В избранном' : '☆ В избранное'} kind="secondary" onPress={() => toggleFav(detail.id)} style={{ flex: 1, marginRight: 10 }} />
            <Button title="Искать видео" onPress={() => Linking.openURL(youtubeSearch(`${detail.title} актёрское упражнение`))} style={{ flex: 1 }} />
          </View>
        ) : null
      }>
        {detail ? (
          <View>
            {detail.image ? <Image source={detail.image} style={{ width: '100%', height: 170, backgroundColor: '#fff', borderRadius: 12, marginBottom: 12 }} resizeMode="contain" /> : null}
            <Text style={{ fontSize: 13, color: theme.text2, marginBottom: 8 }}>{detail.category} · {detail.duration}</Text>
            <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }}>{detail.summary}</Text>
            {(detail.steps || []).length ? (
              <View style={{ marginTop: 12 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Как делать</Text>
                {detail.steps.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', marginBottom: 6 }}>
                    <Text style={{ width: 20, color: theme.accent, fontWeight: '700' }}>{i + 1}.</Text>
                    <Text style={{ flex: 1, color: theme.text, fontSize: 15, lineHeight: 21 }}>{s}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <SourceTag source={detail.source} />
          </View>
        ) : null}
      </Sheet>

      {/* Smart pick */}
      <Sheet visible={!!smart} onClose={() => setSmart(null)} title={smart?.mode === 'ai' ? 'Подобрано нейросетью' : 'Подобрано из книг'}>
        {(smart?.items || []).map((ex) => (
          <View key={ex.id} style={{ marginBottom: 18 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>{ex.title}</Text>
            <Text style={{ fontSize: 13, color: theme.text2, marginTop: 2 }}>{ex.category} · {ex.duration}</Text>
            <Text style={{ fontSize: 15, color: theme.text, marginTop: 6, lineHeight: 22 }}>{ex.summary}</Text>
            {(ex.steps || []).map((s, i) => <Text key={i} style={{ color: theme.text, fontSize: 14, marginTop: 4, lineHeight: 20 }}>{i + 1}. {s}</Text>)}
            <SourceTag source={ex.source} />
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              <Button title="+ В плитки" kind="secondary" onPress={() => saveToTiles(ex)} style={{ flex: 1, marginRight: 10 }} />
              <Button title="Видео" onPress={() => Linking.openURL(youtubeSearch(smart.youtubeQuery || `${ex.title} упражнение`))} style={{ flex: 1 }} />
            </View>
          </View>
        ))}
      </Sheet>

      {/* Manual add */}
      <Sheet visible={addSheet} onClose={() => setAddSheet(false)} title="Своё упражнение" footer={<Button title="Добавить" onPress={addManual} />}>
        <Field label="Название" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Название упражнения" />
        <View style={{ marginBottom: 12 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 6 }}>Категория</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {CATEGORIES.slice(1).map((c) => <Pill key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
          </ScrollView>
        </View>
        <Field label="Описание" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} multiline placeholder="Что делать и зачем" />
      </Sheet>
    </Screen>
  );
}
