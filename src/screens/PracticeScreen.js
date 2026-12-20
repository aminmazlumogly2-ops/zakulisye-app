import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles, addNote } from '../db';
import { analyzeStamps } from '../ai';
import { Screen, LargeTitle, Pill, Group, Button, useToast, SectionHeader } from '../components/ui';

const SAMPLE = 'Она почувствовала, как ком в горле подступил, а слёзы навернулись на глаза. В глазах читалось страдание, душа разрывалась, и он очень сильно переживал.';

export default function PracticeScreen({ version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [roleId, setRoleId] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => { listRoles().then(setRoles); }, [version]);

  function check() {
    if (!text.trim()) { toast('Вставьте текст сцены или опишите действие'); return; }
    setResult(analyzeStamps(text));
  }

  async function saveAsNote() {
    if (!roleId) { toast('Выберите роль, чтобы сохранить замечание'); return; }
    await addNote(roleId, `Практика: штампов — ${result.found.length}. ${result.found.map((f) => `«${f.phrase}»`).join(', ') || 'чисто'}`);
    toast('Сохранено в замечания роли');
  }

  const tone = result ? (result.score >= 75 ? theme.green : result.score >= 45 ? theme.accent : theme.danger) : theme.text;

  return (
    <Screen>
      <LargeTitle sub="Проверка текста на речевые штампы и «игру чувства»">Практика</LargeTitle>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Pill label="Без роли" active={!roleId} onPress={() => setRoleId('')} />
        {roles.map((r) => <Pill key={r.id} label={r.title} active={roleId === r.id} onPress={() => setRoleId(r.id)} />)}
      </ScrollView>

      <Group style={{ marginHorizontal: 16, marginBottom: 12 }}>
        <TextInput
          value={text}
          onChangeText={(v) => { setText(v); setResult(null); }}
          multiline
          placeholder="Вставьте описание сцены или реплику…"
          placeholderTextColor={theme.text3}
          style={{ minHeight: 150, padding: 14, fontSize: 16, color: theme.text, textAlignVertical: 'top', lineHeight: 22 }}
        />
      </Group>

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8 }}>
        <Button title="Проверить" onPress={check} style={{ flex: 1, marginRight: 10 }} />
        <Button title="Пример" kind="secondary" onPress={() => { setText(SAMPLE); setResult(null); }} style={{ flex: 1 }} />
      </View>

      {result ? (
        <>
          <SectionHeader>Результат</SectionHeader>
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

          <Pressable onPress={saveAsNote} style={{ marginHorizontal: 16, marginBottom: 12 }}>
            <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>Сохранить в замечания роли</Text>
          </Pressable>

          <Text style={{ marginHorizontal: 16, fontSize: 12, color: theme.text3, marginBottom: 10 }}>
            Штампы определяются по локальным правилам. Оценка условна: цель — перевести чувство в действие.
          </Text>
        </>
      ) : null}
    </Screen>
  );
}
