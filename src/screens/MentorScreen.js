import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles, listChat, addChat, clearChat, listPlays, listNotes } from '../db';
import { askMentor, getApiKey } from '../ai';
import { Screen, LargeTitle, Pill, useToast, EmptyState } from '../components/ui';

export default function MentorScreen({ onOpenSettings, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [roleId, setRoleId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const scroll = useRef(null);

  useEffect(() => {
    listRoles().then((r) => {
      setRoles(r);
      setRoleId((cur) => cur || (r[0] ? r[0].id : null));
    });
    getApiKey().then((k) => setHasKey(!!k));
  }, [version]);

  useEffect(() => {
    if (roleId) listChat(roleId).then(setMessages);
  }, [roleId, version]);

  const role = roles.find((r) => r.id === roleId);

  async function send() {
    const text = input.trim();
    if (!text || busy || !role) return;
    setInput('');
    const userMsg = { id: `u-${Date.now()}`, who: 'user', text };
    setMessages((m) => [...m, userMsg]);
    await addChat(roleId, 'user', text);
    setBusy(true);
    try {
      const [plays, notes] = await Promise.all([listPlays(roleId), listNotes(roleId)]);
      const res = await askMentor({ role, plays, notes, message: text });
      setMessages((m) => [...m, { id: `a-${Date.now()}`, who: 'mentor', text: res.text }]);
      await addChat(roleId, 'mentor', res.text);
      if (res.fallback) toast('Основная модель занята — ответила резервная');
    } catch {
      toast('Ошибка ответа — попробуйте ещё раз');
    } finally { setBusy(false); }
  }

  function reset() {
    Alert.alert('Очистить чат?', 'История по этой роли будет удалена.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Очистить', style: 'destructive', onPress: async () => { await clearChat(roleId); setMessages([]); } },
    ]);
  }

  return (
    <Screen scroll={false}>
      <LargeTitle sub={hasKey ? 'Gemini подключён' : 'Офлайн-режим: работает база книг'}>Наставник</LargeTitle>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        {roles.map((r) => <Pill key={r.id} label={r.title} active={r.id === roleId} onPress={() => setRoleId(r.id)} />)}
      </ScrollView>

      {!hasKey ? (
        <Pressable onPress={onOpenSettings} style={{ marginHorizontal: 16, marginBottom: 8, backgroundColor: theme.accentSoft, borderRadius: 10, padding: 10 }}>
          <Text style={{ color: theme.accent, fontSize: 13 }}>Нейросеть не подключена. Нажмите, чтобы добавить ключ Gemini в Настройках. Сейчас отвечает встроенная база книг.</Text>
        </Pressable>
      ) : null}

      {messages.length > 0 ? (
        <Pressable onPress={reset} style={{ alignSelf: 'flex-end', marginHorizontal: 16, marginBottom: 4, paddingVertical: 4 }}>
          <Text style={{ color: theme.danger, fontSize: 13 }}>Очистить чат</Text>
        </Pressable>
      ) : null}

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 16 }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 ? (
          <EmptyState title={role ? `Чат по роли «${role.title}»` : 'Выберите роль'} hint="Спросите о сверхзадаче, кусках, зажимах или попросите упражнение." />
        ) : messages.map((m) => (
          <View key={m.id} style={{ alignSelf: m.who === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%', marginBottom: 10 }}>
            <View style={{ backgroundColor: m.who === 'user' ? theme.accent : theme.surface, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, borderWidth: m.who === 'user' ? 0 : 1, borderColor: theme.border }}>
              <Text style={{ color: m.who === 'user' ? '#fff' : theme.text, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
            </View>
          </View>
        ))}
        {busy ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: theme.surface, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: theme.border }}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : null}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingBottom: 8, paddingTop: 8, backgroundColor: theme.bg, borderTopWidth: 1, borderTopColor: theme.border }}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={role ? 'Спросите Наставника…' : 'Сначала выберите роль'}
          placeholderTextColor={theme.text3}
          editable={!!role && !busy}
          multiline
          style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: theme.text, maxHeight: 110, borderWidth: 1, borderColor: theme.border }}
        />
        <Pressable onPress={send} disabled={busy || !input.trim()} style={{ marginLeft: 8, width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', opacity: busy || !input.trim() ? 0.4 : 1 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>↑</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
