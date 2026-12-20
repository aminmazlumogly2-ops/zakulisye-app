import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { listRoles, listChat, addChat, clearChat, listPlays, listNotes } from '../db';
import { askMentor, getAIStatus } from '../ai';
import { pickFiles, extractTextFromUri, guessMime, kindOf } from '../files';
import { LargeTitle, Pill, useToast, EmptyState } from '../components/ui';

const MAX_ATTACH = 4;

const MessageBubble = React.memo(function MessageBubble({ who, text, bgUser, bgMentor, border, textColor }) {
  const isUser = who === 'user';
  return (
    <View style={{ alignSelf: isUser ? 'flex-end' : 'flex-start', maxWidth: '88%', marginBottom: 10 }}>
      <View style={{ backgroundColor: isUser ? bgUser : bgMentor, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, borderWidth: isUser ? 0 : 1, borderColor: border }}>
        <Text selectable style={{ color: isUser ? '#fff' : textColor, fontSize: 15, lineHeight: 21 }}>{text}</Text>
      </View>
    </View>
  );
});

const Composer = React.memo(function Composer({ onSend, busy, disabled, placeholder, theme, attachments, onPick, onRemoveAttach, picking }) {
  const [text, setText] = useState('');
  const canSend = !busy && !disabled && text.trim().length > 0;

  const press = useCallback(async () => {
    const t = text.trim();
    if (!t || busy || disabled) return;
    setText('');
    const ok = await onSend(t);
    if (!ok) setText((cur) => (cur ? cur : t));
  }, [text, busy, disabled, onSend]);

  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: 8, paddingTop: 8, backgroundColor: theme.bg, borderTopWidth: 1, borderTopColor: theme.border }}>
      {attachments.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
          {attachments.map((a) => (
            <Pressable key={a.id} onPress={() => onRemoveAttach(a.id)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface2, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginRight: 6, marginBottom: 4 }}>
              <Text style={{ fontSize: 12, color: theme.text, maxWidth: 190 }} numberOfLines={1}>📎 {a.name}</Text>
              <Text style={{ fontSize: 13, color: theme.text3, marginLeft: 6 }}>×</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Pressable onPress={picking ? undefined : onPick} style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 21, color: picking ? theme.text3 : theme.accent }}>{picking ? '…' : '📎'}</Text>
        </Pressable>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={theme.text3}
          editable={!disabled && !busy}
          multiline
          style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: theme.text, maxHeight: 110, borderWidth: 1, borderColor: theme.border }}
        />
        <Pressable onPress={press} disabled={!canSend} style={{ marginLeft: 8, width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', opacity: canSend ? 1 : 0.4 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>↑</Text>
        </Pressable>
      </View>
    </View>
  );
});

export default function MentorScreen({ onOpenSettings, version }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [roleId, setRoleId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ connected: false, label: 'Проверяю…' });
  const [attachments, setAttachments] = useState([]);
  const [picking, setPicking] = useState(false);
  const scroll = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => {
    listRoles().then((r) => {
      setRoles(r);
      setRoleId((cur) => (cur && r.some((x) => x.id === cur) ? cur : r[0] ? r[0].id : null));
    });
    getAIStatus().then(setStatus).catch(() => setStatus({ connected: false, label: 'Нейросеть не подключена' }));
  }, [version]);

  useEffect(() => {
    if (roleId) listChat(roleId).then(setMessages);
    else setMessages([]);
  }, [roleId, version]);

  const role = useMemo(() => roles.find((r) => r.id === roleId) || null, [roles, roleId]);

  const pickAttachments = useCallback(async () => {
    setPicking(true);
    try {
      const files = await pickFiles({ type: '*/*', multiple: true });
      if (!files.length) return;
      const added = [];
      for (const f of files) {
        const name = f.fileName || f.name || `файл-${Date.now()}`;
        const mime = guessMime(name, f.mimeType || f.mime || '');
        const kind = kindOf(name, mime);
        if (!['image', 'audio', 'video', 'pdf', 'text'].includes(kind)) {
          toast(`Формат «${name}» не поддерживается как вложение`);
          continue;
        }
        added.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, uri: f.uri, mime, kind });
      }
      setAttachments((cur) => [...cur, ...added].slice(-MAX_ATTACH));
    } catch (e) {
      toast(`Не удалось прикрепить: ${e.message}`);
    } finally { setPicking(false); }
  }, [toast]);

  const removeAttach = useCallback((id) => setAttachments((cur) => cur.filter((a) => a.id !== id)), []);

  const send = useCallback(async (text) => {
    if (!role || busyRef.current) return false;
    busyRef.current = true;
    const roleIdLocal = role.id;
    const atts = attachments;
    setAttachments([]);
    setMessages((m) => [...m, { id: `u-${Date.now()}`, who: 'user', text }]);
    addChat(roleIdLocal, 'user', text).catch(() => {});
    setBusy(true);
    try {
      const [plays, notes] = await Promise.all([listPlays(roleIdLocal), listNotes(roleIdLocal)]);
      const prepared = [];
      for (const a of atts) {
        if (a.kind === 'text') {
          try {
            const res = await extractTextFromUri(a.uri, a.name, a.mime);
            prepared.push({ name: a.name, text: res.text || '', kind: 'text' });
          } catch { prepared.push({ name: a.name, text: '', kind: 'text' }); }
        } else {
          prepared.push({ name: a.name, uri: a.uri, mime: a.mime, kind: a.kind });
        }
      }
      const history = messages.slice(-8).map((m) => ({ who: m.who, text: m.text }));
      const res = await askMentor({ role, plays, notes, message: text, attachments: prepared, history });
      const answer = res.text || 'Пустой ответ';
      setMessages((m) => [...m, { id: `a-${Date.now()}`, who: 'mentor', text: answer }]);
      addChat(roleIdLocal, 'mentor', answer).catch(() => {});
      if (res.offline) toast(res.error ? 'ИИ недоступен — ответ из локальной базы' : 'Ответ из локальной базы книг');
    } catch (e) {
      setMessages((m) => [...m, { id: `a-${Date.now()}`, who: 'mentor', text: `Ошибка ответа: ${e.message}` }]);
      toast('Ошибка ответа — попробуйте ещё раз');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    return true;
  }, [role, attachments, messages, toast]);

  const reset = useCallback(() => {
    if (!roleId) return;
    Alert.alert('Очистить чат?', 'История по этой роли будет удалена.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Очистить', style: 'destructive', onPress: async () => { await clearChat(roleId); setMessages([]); } },
    ]);
  }, [roleId]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LargeTitle sub={status.connected ? status.label : 'Офлайн-режим: отвечает база книг'} >Наставник</LargeTitle>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 6 }}>
        {roles.map((r) => <Pill key={r.id} label={r.title} active={r.id === roleId} onPress={() => setRoleId(r.id)} />)}
      </View>

      {!status.connected ? (
        <Pressable onPress={onOpenSettings} style={{ marginHorizontal: 16, marginBottom: 8, backgroundColor: theme.accentSoft, borderRadius: 10, padding: 10 }}>
          <Text style={{ color: theme.accent, fontSize: 13 }}>Нейросеть не подключена. Нажмите, чтобы добавить провайдера и ключ в «Настройки → Нейросети». Сейчас отвечает встроенная база книг.</Text>
        </Pressable>
      ) : null}

      {messages.length > 0 ? (
        <Pressable onPress={reset} style={{ alignSelf: 'flex-end', marginHorizontal: 16, marginBottom: 2, paddingVertical: 4 }}>
          <Text style={{ color: theme.danger, fontSize: 13 }}>Очистить чат</Text>
        </Pressable>
      ) : null}

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 12 }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="interactive"
      >
        {messages.length === 0 ? (
          <EmptyState
            title={role ? `Чат по роли «${role.title}»` : 'Выберите роль'}
            hint="Спросите о сверхзадаче, кусках, зажимах или попросите упражнение. Наставник читает пьесу, файлы, медиа, заметки и все книги приложения. Можно прикрепить 📎 фото, аудио, видео, PDF или текст."
          />
        ) : messages.map((m) => (
          <MessageBubble key={m.id} who={m.who} text={m.text} bgUser={theme.accent} bgMentor={theme.surface} border={theme.border} textColor={theme.text} />
        ))}
        {busy ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: theme.surface, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: theme.border }}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : null}
      </ScrollView>

      <Composer
        onSend={send}
        busy={busy}
        disabled={!role}
        placeholder={role ? 'Спросите Наставника…' : 'Сначала выберите роль'}
        theme={theme}
        attachments={attachments}
        onPick={pickAttachments}
        onRemoveAttach={removeAttach}
        picking={picking}
      />
    </View>
  );
}
