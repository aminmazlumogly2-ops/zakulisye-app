import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles, addNote } from '../db';
import { analyzeStamps, analyzePractice } from '../ai';
import { Screen, LargeTitle, Pill, Group, Button, useToast, SectionHeader, SourceTag } from '../components/ui';

const SAMPLE = 'Она почувствовала, как ком в горле подступил, а слёзы навернулись на глаза. В глазах читалось страдание, душа разрывалась, и он очень сильно переживал.';

export default function PracticeScreen({ version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [roleId, setRoleId] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [aiResult, setAiResult] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => { listRoles().then(setRoles).catch(() => {}); }, [version]);

  const role = useMemo(() => roles.find((r) => r.id === roleId) || null, [roles, roleId]);

  function resetResult() { setResult(null); setAiResult(null); }

  function check() {
    if (!text.trim()) { toast('Вставьте текст сцены или опишите действие'); return; }
    setResult(analyzeStamps(text));
  }

  async function checkAI() {
    if (!text.trim()) { toast('Вставьте текст сцены или опишите действие'); return; }
    if (!result) setResult(analyzeStamps(text));
    setAiBusy(true);
    setAiResult(null);
    try {
      const res = await analyzePractice({ text, role });
      setAiResult(res);
      if (res.offline) toast('Нейросеть не подключена — настройте её в Настройках');
    } catch (e) {
      toast(`Ошибка: ${e.message}`);
    } finally { setAiBusy(false); }
  }

  async function saveAsNote() {
    if (!roleId) { toast('Выберите роль, чтобы сохранить замечание'); return; }
    const local = result || analyzeStamps(text);
    const parts = [`Практика: штампов — ${local.found.length}. ${local.found.map((f) => `«${f.phrase}»`).join(', ') || 'чисто'}`];
    if (aiResult?.text) parts.push(`ИИ: ${aiResult.text.slice(0, 600)}`);
    await addNote(roleId, parts.join('\n'), 'mine');
    toast('Сохранено в «Мои замечания» роли');
  }

  const tone = result ? (result.score >= 75 ? theme.green : result.score >= 45 ? theme.accent : theme.danger) : theme.text;

  return (
    <Screen>
      <LargeTitle sub="Проверка текста на речевые штампы и «игру чувства» — локально и с нейросетью">Практика</LargeTitle>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Pill label="Без роли" active={!roleId} onPress={() => setRoleId('')} />
        {roles.map((r) => <Pill key={r.id} label={r.title} active={roleId === r.id} onPress={() => setRoleId(r.id)} />)}
      </ScrollView>

      <Group style={{ marginHorizontal: 16, marginBottom: 12 }}>
        <TextInput
          value={text}
          onChangeText={(v) => { setText(v); resetResult(); }}
          multiline
          placeholder="Вставьте описание сцены или реплику…"
          placeholderTextColor={theme.text3}
          style={{ minHeight: 150, padding: 14, fontSize: 16, color: theme.text, textAlignVertical: 'top', lineHeight: 22 }}
        />
      </Group>

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8 }}>
        <Button title="Проверить" kind="secondary" onPress={check} style={{ flex: 1, marginRight: 8 }} />
        <Button title={aiBusy ? 'ИИ разбирает…' : 'Проверить с ИИ'} onPress={aiBusy ? undefined : checkAI} style={{ flex: 1, marginRight: 8 }} />
        <Button title="Пример" kind="secondary" onPress={() => { setText(SAMPLE); resetResult(); }} style={{ flex: 0.7 }} />
      </View>

      {result ? (
        <>
          <SectionHeader>Локальная проверка</SectionHeader>
          <Group style={{ marginBottom: 12 }}>
            <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 68, height: 68, borderRadius: 34, borderWidth: 6, borderColor: tone, alignItems: 'center', justifyContent: 'center', marginRight: 16 }}>
                <Text style={{ fontSize: 22, fontWeight: '800', color: tone }}>{result.score}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>
                  {result.found.length === 0 ? 'Штампов не найдено' : `Найдено штампов: ${result.found.length}`}
                </Text>
                <Text style={{ fontSize: 13, color: theme.text2, marginTop: 3 }}>Слов: {result.words}. Чем больше глаголов действия, тем выше точность.</Text>
              </View>
            </View>
          </Group>

          {result.found.length > 0 ? (
            <>
              <SectionHeader>Что заменить</SectionHeader>
              <Group style={{ marginBottom: 12 }}>
                {result.found.map((f, i) => (
                  <View key={i} style={{ padding: 14, borderBottomWidth: i === result.found.length - 1 ? 0 : 0.5, borderColor: theme.border }}>
                    <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 15 }}>«{f.phrase}»</Text>
                    <Text style={{ color: theme.text, fontSize: 14, marginTop: 4, lineHeight: 20 }}>{f.tip}</Text>
                  </View>
                ))}
              </Group>
            </>
          ) : null}

          <SectionHeader>Сильные стороны</SectionHeader>
          <Group style={{ marginBottom: 12 }}>
            {result.strengths.map((s, i) => (
              <View key={i} style={{ padding: 14, borderBottomWidth: i === result.strengths.length - 1 ? 0 : 0.5, borderColor: theme.border }}>
                <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20 }}>• {s}</Text>
              </View>
            ))}
          </Group>
        </>
      ) : null}

      {aiBusy ? (
        <View style={{ paddingVertical: 20, alignItems: 'center' }}><ActivityIndicator color={theme.accent} /></View>
      ) : null}

      {aiResult ? (
        <>
          <SectionHeader>Разбор нейросети</SectionHeader>
          <Group style={{ marginBottom: 12 }}>
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22 }} selectable>{aiResult.text}</Text>
              <SourceTag source={aiResult.offline ? 'Офлайн-режим' : `Модель: ${aiResult.model}${aiResult.providerName ? ` · ${aiResult.providerName}` : ''}`} />
            </View>
          </Group>
        </>
      ) : null}

      {result || aiResult ? (
        <Pressable onPress={saveAsNote} style={{ marginHorizontal: 16, marginBottom: 12 }}>
          <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>Сохранить в замечания роли</Text>
        </Pressable>
      ) : null}

      <Text style={{ marginHorizontal: 16, fontSize: 12, color: theme.text3, marginBottom: 10 }}>
        Локальная проверка работает всегда. Кнопка «Проверить с ИИ» обращается к подключённой нейросети и книгам приложения (включая загруженные).
      </Text>
    </Screen>
  );
}
