import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../theme';
import { BOOKS } from '../data/books';
import { exportAll, importAll, listCustomExercises } from '../db';
import { getApiKey, setApiKey, PRIMARY_MODEL, FALLBACK_MODEL } from '../ai';
import { Screen, LargeTitle, Group, Row, SectionHeader, Pill, Sheet, Field, Button, useToast, SourceTag } from '../components/ui';

export default function SettingsScreen({ mode, setMode, onChanged, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [key, setKey] = useState('');
  const [keySaved, setKeySaved] = useState(false);
  const [book, setBook] = useState(null);
  const [customCount, setCustomCount] = useState(0);

  useEffect(() => {
    getApiKey().then((k) => { setKey(k); setKeySaved(!!k); });
    listCustomExercises().then((c) => setCustomCount(c.length));
  }, [version]);

  async function saveKey() {
    await setApiKey(key);
    setKeySaved(!!key.trim());
    toast(key.trim() ? 'Ключ сохранён в Keychain' : 'Ключ удалён');
    onChanged();
  }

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
      const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
      if (res.canceled) return;
      const text = await new File(res.assets[0].uri).text();
      const payload = JSON.parse(text);
      Alert.alert('Импортировать данные?', 'Текущие роли, заметки и настройки будут заменены.', [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Импортировать', style: 'destructive', onPress: async () => {
          try { await importAll(payload); toast('Данные импортированы'); onChanged(); }
          catch (e) { toast(`Ошибка импорта: ${e.message}`); }
        } },
      ]);
    } catch (e) { toast(`Не удалось прочитать файл: ${e.message}`); }
  }

  return (
    <Screen>
      <LargeTitle>Настройки</LargeTitle>

      <SectionHeader>Оформление</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        <View style={{ padding: 14 }}>
          <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 10 }}>Тема приложения</Text>
          <View style={{ flexDirection: 'row' }}>
            <Pill label="Авто" active={mode === 'auto'} onPress={() => setMode('auto')} />
            <Pill label="Светлая" active={mode === 'light'} onPress={() => setMode('light')} />
            <Pill label="Тёмная" active={mode === 'dark'} onPress={() => setMode('dark')} />
          </View>
        </View>
      </Group>

      <SectionHeader>Нейросеть</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        <View style={{ padding: 14 }}>
          <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 8 }}>
            {keySaved ? 'Ключ Gemini сохранён в Keychain устройства.' : 'Ключ не задан — Наставник работает по локальной базе книг.'}
          </Text>
          <Field label="API-ключ Gemini" value={key} onChangeText={setKey} placeholder="AIza…" secureTextEntry autoCapitalize="none" />
          <Button title={key.trim() ? 'Сохранить ключ' : 'Удалить ключ'} onPress={saveKey} style={{ marginBottom: 10 }} />
          <Text style={{ fontSize: 12, color: theme.text3, lineHeight: 17 }}>
            Основная модель: {PRIMARY_MODEL}. При ответе 503 — авто-переключение на {FALLBACK_MODEL}. Ключ хранится только на устройстве. Совет: если совет взят из книги, Наставник указывает «Из книги: автор — название».
          </Text>
        </View>
      </Group>

      <SectionHeader>Книги в базе ({BOOKS.length})</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        {BOOKS.map((b, i) => (
          <Row
            key={b.id}
            icon={String(i + 1)}
            iconColor={b.color}
            title={b.title}
            subtitle={`${b.author} · ${b.tag}`}
            last={i === BOOKS.length - 1}
            onPress={() => setBook(b)}
          />
        ))}
      </Group>

      <SectionHeader>Данные</SectionHeader>
      <Group style={{ marginBottom: 12 }}>
        <Row icon="↗" iconColor="#0a84ff" title="Экспорт JSON" subtitle="Все роли, пьесы, заметки и настройки" onPress={doExport} />
        <Row icon="↘" iconColor="#34c759" title="Импорт JSON" subtitle="Заменить данные из файла" onPress={doImport} last />
      </Group>

      <Text style={{ marginHorizontal: 20, fontSize: 12, color: theme.text3, lineHeight: 17 }}>
        Хранение локальное: SQLite-база zakulisye.db и папка media лежат в Documents приложения. Облачной синхронизации между устройствами нет. Пользовательских упражнений: {customCount}. Версия 1.0.
      </Text>

      <Sheet visible={!!book} onClose={() => setBook(null)} title={book?.title}>
        {book ? (
          <View>
            <Text style={{ fontSize: 14, color: theme.text2, marginBottom: 10 }}>{book.author} · {book.year}</Text>
            <Text style={{ fontSize: 15, color: theme.text, lineHeight: 22, marginBottom: 12 }}>{book.summary}</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 6 }}>Ключевые идеи</Text>
            {book.keyIdeas.map((k, i) => (
              <Text key={i} style={{ fontSize: 14, color: theme.text, lineHeight: 21, marginBottom: 4 }}>• {k}</Text>
            ))}
            <SourceTag source={`Из книги: ${book.author} — «${book.title}»`} />
            <Text style={{ fontSize: 12, color: theme.text3, marginTop: 12 }}>Файл книги: {book.file} · Упражнений в приложении: {book.exercises}</Text>
            <Button title="Понятно" kind="secondary" onPress={() => setBook(null)} style={{ marginTop: 14 }} />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
