import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { EXERCISES, CATEGORIES } from '../data/exercises';
import { SCHEMES, SCHEME_BY_ID } from '../data/schemes';
import {
  listCustomExercises, addCustomExercise, deleteCustomExercise, getSetting, setSetting,
} from '../db';
import {
  matchExercises, proposeExercise, explainExercise, buildTraining, youtubeSearch,
} from '../ai';
import { loadLibrary, findBookForExercise, findChapterForExercise, keywords, scoreText } from '../library';
import {
  Screen, LargeTitle, SearchBar, Pill, Sheet, Field, Button, useToast, SourceTag, SectionHeader,
} from '../components/ui';
import BookReader from '../components/BookReader';

function parseSteps(s) {
  if (!s) return [];
  if (Array.isArray(s)) return s;
  if (typeof s === 'string') {
    const t = s.trim();
    if (t.startsWith('[')) {
      try { const v = JSON.parse(t); if (Array.isArray(v)) return v; } catch { /* ignore */ }
    }
    return t.split('\n').map((x) => x.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean);
  }
  return [];
}

export default function TrainingScreen({ version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [custom, setCustom] = useState([]);
  const [hidden, setHidden] = useState([]);
  const [cat, setCat] = useState('Все');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);
  const [smart, setSmart] = useState(null);
  const [smartBusy, setSmartBusy] = useState(false);
  const [training, setTraining] = useState(null);
  const [trainingBusy, setTrainingBusy] = useState(false);
  const [favs, setFavs] = useState([]);
  const [addSheet, setAddSheet] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'Соло-тренинг', description: '' });
  const [reader, setReader] = useState(null);
  const [explain, setExplain] = useState(null);
  const [explainBusy, setExplainBusy] = useState(false);
  const [chapterMsg, setChapterMsg] = useState(null);

  useEffect(() => {
    listCustomExercises().then(setCustom).catch(() => {});
    getSetting('favs').then((v) => { try { setFavs(JSON.parse(v || '[]')); } catch { setFavs([]); } }).catch(() => {});
    getSetting('hidden_exercises').then((v) => { try { setHidden(JSON.parse(v || '[]')); } catch { setHidden([]); } }).catch(() => {});
  }, [version]);

  const all = useMemo(() => {
    const mine = custom.map((c) => {
      const sc = c.image ? SCHEME_BY_ID[c.image] : null;
      return {
        id: c.id,
        dbId: c.id,
        isCustom: true,
        title: c.title,
        category: c.category || 'Соло-тренинг',
        duration: '5 мин',
        summary: c.description || 'Своё упражнение',
        steps: parseSteps(c.steps),
        source: c.source || 'Из интернета',
        imageKey: c.image || '',
        image: sc?.image || null,
        youtubeQuery: c.youtube_query || '',
        bookId: c.book_id || '',
        chapterId: c.chapter_id || '',
      };
    });
    const schemes = SCHEMES.filter((s) => !hidden.includes(s.id)).map((s) => ({
      ...s, isScheme: true, imageKey: s.id,
    }));
    const builtin = EXERCISES.filter((e) => !hidden.includes(e.id));
    return [...mine, ...schemes, ...builtin];
  }, [custom, hidden]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((e) => {
      const okQ = !q || `${e.title} ${e.subtitle || ''} ${e.summary}`.toLowerCase().includes(q);
      if (!okQ) return false;
      if (cat === 'Все') return true;
      if (cat === 'Избранное') return favs.includes(e.id);
      return e.category === cat;
    });
  }, [all, cat, query, favs]);

  const schemeStrip = useMemo(() => SCHEMES.filter((s) => !hidden.includes(s.id)), [hidden]);

  const openDetail = useCallback((raw) => {
    setExplain(null);
    setChapterMsg(null);
    const sc = raw.imageKey ? SCHEME_BY_ID[raw.imageKey] : null;
    if (sc && !raw.isScheme) {
      setDetail({
        ...sc,
        ...raw,
        isScheme: true,
        images: sc.images,
        legend: sc.legend,
        legendTitle: sc.legendTitle,
        note: sc.note,
        figure: sc.figure,
        subtitle: sc.subtitle,
        summary: raw.summary || sc.summary,
        steps: raw.steps && raw.steps.length ? raw.steps : sc.steps,
        bookId: raw.bookId || sc.bookId,
        chapterId: raw.chapterId || sc.chapterId,
      });
    } else {
      setDetail({ ...raw, isScheme: !!raw.isScheme, imageKey: raw.imageKey || (SCHEME_BY_ID[raw.id] ? raw.id : '') });
    }
  }, []);

  async function toggleFav(id) {
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
    setFavs(next);
    await setSetting('favs', JSON.stringify(next));
    if (detail && detail.id === id) toast(next.includes(id) ? 'В избранном' : 'Убрано из избранного');
  }

  const removeItem = useCallback((e, title) => {
    Alert.alert('Удалить с плиток?', title || e.title, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          if (e.isCustom) {
            await deleteCustomExercise(e.dbId);
          } else {
            const next = Array.from(new Set([...hidden, e.id]));
            setHidden(next);
            await setSetting('hidden_exercises', JSON.stringify(next));
          }
          setDetail((d) => (d && d.id === e.id ? null : d));
          setFavs((f) => f.filter((x) => x !== e.id));
          toast('Удалено с плиток');
          listCustomExercises().then(setCustom).catch(() => {});
        },
      },
    ]);
  }, [hidden, toast]);

  async function restoreHidden() {
    setHidden([]);
    await setSetting('hidden_exercises', '[]');
    toast('Скрытые плитки возвращены');
  }

  async function runTraining() {
    if (trainingBusy) return;
    setTrainingBusy(true);
    try {
      const category = cat !== 'Все' && cat !== 'Избранное' ? cat : '';
      const res = await buildTraining({ query: query.trim(), category });
      setTraining(res);
    } catch (e) {
      toast(`Не удалось собрать тренинг: ${e.message}`);
    } finally { setTrainingBusy(false); }
  }

  async function runSmart() {
    const q = query.trim();
    if (!q) { toast('Введите запрос: что тренируем?'); return; }
    if (smartBusy) return;
    setSmartBusy(true);
    try {
      const res = await proposeExercise({ query: q, category: cat !== 'Все' && cat !== 'Избранное' ? cat : '' });
      if (res.exercise) {
        setSmart({
          mode: res.source === 'ai' ? 'ai' : 'library',
          items: [{ id: `ai-${Date.now()}`, ...res.exercise }],
          youtubeQuery: res.youtubeQuery || `${q} актёрское упражнение`,
        });
      } else {
        const local = matchExercises(q, 2);
        if (local.length) setSmart({ mode: 'library', items: local, youtubeQuery: `${q} актёрское упражнение` });
        else toast('Не удалось подобрать — попробуйте переформулировать');
      }
    } finally { setSmartBusy(false); }
  }

  async function saveToTiles(ex) {
    const schemeId = ex.schemeId || ex.imageKey || (SCHEME_BY_ID[ex.id] ? ex.id : '');
    await addCustomExercise({
      title: ex.title,
      category: ex.category || 'Соло-тренинг',
      description: ex.summary || ex.description || '',
      source: ex.source || 'Из книг приложения',
      image: schemeId || (typeof ex.imageKey === 'string' ? ex.imageKey : ''),
      youtubeQuery: ex.youtubeQuery || ex.youtube_query || '',
      steps: ex.steps || [],
      bookId: ex.bookId || '',
      chapterId: ex.chapterId || '',
    });
    setSmart(null);
    setTraining(null);
    toast('Добавлено в плитки');
    listCustomExercises().then(setCustom).catch(() => {});
  }

  async function saveTrainingAll() {
    const items = training?.items || [];
    const existing = new Set(custom.map((c) => (c.title || '').toLowerCase()));
    let added = 0;
    for (const it of items) {
      if (existing.has((it.title || '').toLowerCase())) continue;
      const schemeId = it.schemeId || (SCHEME_BY_ID[it.id] ? it.id : '');
      await addCustomExercise({
        title: it.title,
        category: it.category || 'Соло-тренинг',
        description: it.summary || '',
        source: it.source || 'Синтез по книгам приложения',
        image: schemeId || '',
        youtubeQuery: it.youtubeQuery || '',
        steps: it.steps || [],
        bookId: it.bookId || '',
        chapterId: it.chapterId || '',
      });
      added += 1;
    }
    setTraining(null);
    toast(added ? `Добавлено в плитки: ${added}` : 'Эти упражнения уже есть в плитках');
    listCustomExercises().then(setCustom).catch(() => {});
  }

  async function addManual() {
    if (!form.title.trim()) { toast('Введите название'); return; }
    await addCustomExercise({ ...form, source: 'Из интернета' });
    setForm({ title: '', category: 'Соло-тренинг', description: '' });
    setAddSheet(false);
    toast('Упражнение добавлено');
    listCustomExercises().then(setCustom).catch(() => {});
  }

  async function openChapter(item) {
    try {
      const books = await loadLibrary();
      let book = findBookForExercise(item, books);
      let ch = book ? findChapterForExercise(item, book) : null;
      if (!ch) {
        // Упражнение без привязки к книге: ищем ближайшую главу по смыслу среди всех книг с текстом.
        const tokens = keywords(`${item.title || ''} ${item.subtitle || ''} ${item.summary || ''} ${item.category || ''} ${(item.steps || []).join(' ')}`);
        let best = null;
        let bestBook = null;
        let bestScore = 0;
        for (const b of books) {
          for (const c of b.chapters || []) {
            if (!(c.text || '').trim()) continue;
            const s = scoreText(`${c.title} ${c.title} ${c.text.slice(0, 4000)}`, tokens);
            if (s > bestScore) { bestScore = s; best = c; bestBook = b; }
          }
        }
        if (best && bestScore >= 2) { book = bestBook; ch = best; }
      }
      if (!book || !ch) {
        setChapterMsg('Для этого упражнения не указана книга-источник с текстом. Добавьте книгу в «Настройки → Книги» или выберите упражнение из книги.');
        return;
      }
      setChapterMsg(null);
      setExplain(null);
      setDetail(null);
      setReader({
        book: { id: book.id, title: book.title, author: book.author, chapters: book.chapters },
        chapterId: ch.id,
      });
    } catch (e) {
      setChapterMsg(`Не удалось открыть книгу: ${e.message}`);
    }
  }

  async function runExplain() {
    if (!detail || explainBusy) return;
    setExplainBusy(true);
    setExplain(null);
    try {
      const res = await explainExercise({ exercise: detail });
      setExplain(res);
      if (res?.error) toast('ИИ ответил с ошибкой — подробности в объяснении');
    } catch (e) {
      const msg = `Не удалось получить объяснение: ${e.message}`;
      setExplain({ text: msg, error: true });
      toast(msg);
    } finally { setExplainBusy(false); }
  }

  const hiddenCount = hidden.length;
  const visibleExercises = EXERCISES.length - hidden.filter((id) => EXERCISES.some((e) => e.id === id)).length;
  const videoQuery = detail ? (detail.youtubeQuery || `${detail.title} актёрское упражнение`) : '';

  if (reader) {
    return (
      <BookReader
        key={`${reader.book?.id}:${reader.chapterId}`}
        onClose={() => setReader(null)}
        book={reader.book}
        chapterId={reader.chapterId}
      />
    );
  }

  return (
    <Screen>
      <LargeTitle sub={`${visibleExercises} встроенных · ${schemeStrip.length} схем · ${custom.length} своих`}>Тренинг</LargeTitle>

      <SearchBar value={query} onChangeText={setQuery} placeholder="Что тренируем: внимание, речь…" />

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 4 }}>
        <Button title={trainingBusy ? 'ИИ собирает тренинг…' : '⟳ Обновить тренинг'} onPress={trainingBusy ? undefined : runTraining} style={{ flex: 1, marginRight: 8 }} />
        <Button title={smartBusy ? 'Подбираю…' : 'Подобрать'} kind="secondary" onPress={smartBusy ? undefined : runSmart} style={{ flex: 0.8 }} />
      </View>
      <Text style={{ marginHorizontal: 20, marginTop: 2, fontSize: 12, color: theme.text3, lineHeight: 17 }}>
        «Обновить тренинг» — нейросеть ищет по всем книгам (встроенным и загруженным) и собирает тренинг с картинками-схемами и ссылками на видео.
      </Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingVertical: 8 }}>
        <Pill label="Избранное" active={cat === 'Избранное'} onPress={() => setCat('Избранное')} />
        {CATEGORIES.map((c) => <Pill key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}
      </View>

      <SectionHeader>Схемы «Искусства речи»</SectionHeader>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {schemeStrip.map((s) => (
          <Pressable key={s.id} onPress={() => openDetail({ ...s, category: 'Речь и голос', duration: '5 мин' })} style={{ width: 190, marginRight: 12, backgroundColor: theme.surface, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: theme.border }}>
            <Image source={s.image} style={{ width: '100%', height: 100, backgroundColor: '#fff' }} resizeMode="contain" />
            <Pressable onPress={() => removeItem(s)} hitSlop={8} style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 17, lineHeight: 19 }}>×</Text>
            </Pressable>
            <View style={{ padding: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent, marginBottom: 2 }}>{s.figure}</Text>
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.text }} numberOfLines={1}>{s.title}</Text>
              <Text style={{ fontSize: 12, color: theme.text2, marginTop: 2 }} numberOfLines={1}>{s.subtitle}</Text>
            </View>
          </Pressable>
        ))}
        {schemeStrip.length === 0 ? (
          <Text style={{ color: theme.text2, paddingVertical: 12 }}>Все схемы скрыты — верните их кнопкой ниже.</Text>
        ) : null}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionHeader>Упражнения · {list.length}</SectionHeader>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, marginRight: 16 }}>
          {hiddenCount > 0 ? (
            <Pressable onPress={restoreHidden} style={{ marginRight: 14 }}>
              <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>Вернуть скрытые ({hiddenCount})</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => setAddSheet(true)}>
            <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>+ Своё</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        {list.length === 0 ? (
          <View style={{ paddingVertical: 28, alignItems: 'center' }}>
            <Text style={{ color: theme.text2, textAlign: 'center' }}>Ничего не найдено — нажмите «Подобрать» или «Обновить тренинг»</Text>
          </View>
        ) : list.map((e) => (
          <Pressable key={e.id} onPress={() => openDetail(e)} style={({ pressed }) => [{ backgroundColor: theme.surface, borderRadius: 14, padding: 14, marginBottom: 10, opacity: pressed ? 0.75 : 1, borderWidth: 1, borderColor: theme.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              {e.image ? <Image source={e.image} style={{ width: 58, height: 58, borderRadius: 10, backgroundColor: '#fff', marginRight: 10 }} resizeMode="contain" /> : null}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: theme.text }}>{e.title}</Text>
                  {favs.includes(e.id) ? <Text style={{ color: theme.accent, fontSize: 16, marginLeft: 6 }}>★</Text> : null}
                  <Pressable onPress={() => removeItem(e)} hitSlop={12} style={{ paddingLeft: 10, paddingRight: 2 }}>
                    <Text style={{ color: theme.text3, fontSize: 20, lineHeight: 21 }}>×</Text>
                  </Pressable>
                </View>
                <Text style={{ fontSize: 13, color: theme.text2, marginTop: 4 }}>
                  {e.isScheme ? `${e.figure} · ` : ''}{e.category} · {e.duration}
                </Text>
                <Text style={{ fontSize: 14, color: theme.text, marginTop: 6, lineHeight: 20 }} numberOfLines={2}>{e.summary}</Text>
                <SourceTag source={e.source} />
              </View>
            </View>
          </Pressable>
        ))}
      </View>

      {/* Detail */}
      <Sheet
        visible={!!detail}
        onClose={() => { setDetail(null); setExplain(null); setChapterMsg(null); }}
        title={detail?.title}
        footer={detail ? (
          <View>
            <View style={{ flexDirection: 'row', marginBottom: 8 }}>
              <Button title={favs.includes(detail.id) ? '★ В избранном' : '☆ В избранное'} kind="secondary" onPress={() => toggleFav(detail.id)} style={{ flex: 1, marginRight: 8 }} />
              <Button title="Искать видео" onPress={() => Linking.openURL(youtubeSearch(videoQuery))} style={{ flex: 1 }} />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Button title="Читать главу книги" kind="secondary" onPress={() => openChapter(detail)} style={{ flex: 1, marginRight: 8 }} />
              <Button title={explainBusy ? 'ИИ объясняет…' : 'Объяснить с ИИ'} kind="secondary" onPress={explainBusy ? undefined : runExplain} style={{ flex: 1 }} />
            </View>
          </View>
        ) : null}
      >
        {detail ? (
          <View>
            {(detail.images && detail.images.length ? detail.images : detail.image ? [{ src: detail.image, caption: '' }] : []).map((im, i) => (
              <View key={i} style={{ marginBottom: 10 }}>
                <Image source={im.src} style={{ width: '100%', height: detail.images?.length > 1 ? 190 : 210, backgroundColor: '#fff', borderRadius: 12 }} resizeMode="contain" />
                {im.caption ? <Text style={{ fontSize: 12, color: theme.text2, textAlign: 'center', marginTop: 4 }}>{im.caption}</Text> : null}
              </View>
            ))}
            {detail.figure ? <Text style={{ fontSize: 13, fontWeight: '700', color: theme.accent, marginBottom: 2 }}>{detail.figure}{detail.subtitle ? ` · ${detail.subtitle}` : ''}</Text> : null}
            <Text style={{ fontSize: 13, color: theme.text2, marginBottom: 8 }}>{detail.category} · {detail.duration}</Text>
            <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{detail.summary}</Text>

            {detail.legend?.length ? (
              <View style={{ marginTop: 14, backgroundColor: theme.surface2, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 8 }}>{detail.legendTitle || 'Что обозначают цифры'}</Text>
                {detail.legend.map((g, gi) => (
                  <View key={gi} style={{ marginBottom: gi === detail.legend.length - 1 ? 0 : 10 }}>
                    {g.label ? <Text style={{ fontSize: 13, fontWeight: '700', color: theme.accent, marginBottom: 5 }}>{g.label}</Text> : null}
                    {(g.items || []).map((it, ii) => (
                      <View key={ii} style={{ flexDirection: 'row', marginBottom: 4 }}>
                        <View style={{ minWidth: 34, paddingHorizontal: 6, height: 22, borderRadius: 6, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: theme.accent }}>{it.n}</Text>
                        </View>
                        <Text style={{ flex: 1, fontSize: 14, color: theme.text, lineHeight: 21 }}>{it.t}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ) : null}

            {(detail.steps || []).length ? (
              <View style={{ marginTop: 14 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Как делать</Text>
                {detail.steps.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', marginBottom: 6 }}>
                    <Text style={{ width: 20, color: theme.accent, fontWeight: '700' }}>{i + 1}.</Text>
                    <Text style={{ flex: 1, color: theme.text, fontSize: 15, lineHeight: 21 }}>{s}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {detail.note ? (
              <Text style={{ marginTop: 10, fontSize: 13, color: theme.text2, lineHeight: 19 }}>{detail.note}</Text>
            ) : null}
            <SourceTag source={detail.source} />

            {chapterMsg ? (
              <View style={{ marginTop: 14, backgroundColor: theme.accentSoft, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 14, color: theme.accent, lineHeight: 21 }}>{chapterMsg}</Text>
              </View>
            ) : null}

            {explainBusy ? (
              <View style={{ marginTop: 16, padding: 12, backgroundColor: theme.surface2, borderRadius: 12, alignItems: 'center' }}>
                <ActivityIndicator color={theme.accent} />
                <Text style={{ marginTop: 6, fontSize: 13, color: theme.text2 }}>Нейросеть объясняет упражнение…</Text>
              </View>
            ) : null}
            {explain ? (
              <View style={{ marginTop: 16, backgroundColor: theme.surface2, borderRadius: 12, padding: 12 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 8 }}>Объяснение от ИИ</Text>
                <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{explain.text}</Text>
                <SourceTag source={explain.offline ? 'Офлайн-база книг' : explain.model ? `Модель: ${explain.model}${explain.providerName ? ` · ${explain.providerName}` : ''}` : 'Нейросеть'} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Sheet>

      {/* AI training */}
      <Sheet
        visible={!!training}
        onClose={() => setTraining(null)}
        title={training?.title || 'Тренинг'}
        footer={training ? <Button title="Сохранить тренинг в плитки" onPress={saveTrainingAll} /> : null}
      >
        {training ? (
          <View>
            {training.intro ? <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22, marginBottom: 8 }}>{training.intro}</Text> : null}
            {training.message ? <Text style={{ fontSize: 13, color: theme.accent, marginBottom: 8, lineHeight: 19 }}>{training.message}</Text> : null}
            {training.mode === 'ai' ? (
              <Text style={{ fontSize: 12, color: theme.text3, marginBottom: 10 }}>Собрано нейросетью{training.model ? ` (${training.model})` : ''} по книгам приложения</Text>
            ) : null}
            {(training.items || []).map((it, idx) => {
              const sc = it.schemeId ? SCHEME_BY_ID[it.schemeId] : null;
              const steps = Array.isArray(it.steps) ? it.steps : parseSteps(it.steps);
              return (
                <View key={idx} style={{ marginBottom: 18, paddingBottom: 14, borderBottomWidth: idx === training.items.length - 1 ? 0 : 1, borderBottomColor: theme.border }}>
                  {sc ? <Image source={sc.image} style={{ width: '100%', height: 170, backgroundColor: '#fff', borderRadius: 12, marginBottom: 8 }} resizeMode="contain" /> : null}
                  <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>{it.title}</Text>
                  <Text style={{ fontSize: 13, color: theme.text2, marginTop: 2 }}>{it.category} · {it.duration || '5 мин'}{sc ? ` · ${sc.figure}` : ''}</Text>
                  <Text style={{ fontSize: 15, color: theme.text, marginTop: 6, lineHeight: 22 }}>{it.summary || it.description}</Text>
                  {steps.length ? steps.map((s, i) => <Text key={i} style={{ color: theme.text, fontSize: 14, marginTop: 4, lineHeight: 20 }}>{i + 1}. {s}</Text>) : null}
                  {it.source ? <SourceTag source={it.source} /> : null}
                  <View style={{ flexDirection: 'row', marginTop: 10 }}>
                    <Button title="+ В плитки" kind="secondary" onPress={() => saveToTiles({ ...it, schemeId: it.schemeId || sc?.id || '', steps })} style={{ flex: 1, marginRight: 10 }} />
                    <Button title="Видео" onPress={() => Linking.openURL(youtubeSearch(it.youtubeQuery || `${it.title} актёрское упражнение`))} style={{ flex: 1 }} />
                  </View>
                </View>
              );
            })}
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
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {CATEGORIES.slice(1).map((c) => <Pill key={c} label={c} active={form.category === c} onPress={() => setForm({ ...form, category: c })} />)}
          </View>
        </View>
        <Field label="Описание" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} multiline placeholder="Что делать и зачем" />
      </Sheet>

    </Screen>
  );
}
