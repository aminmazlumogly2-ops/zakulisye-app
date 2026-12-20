import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { listChat, addChat, clearChat, listPlays, listNotes } from '../db';
import { askMentor, getAIStatus } from '../ai';
import { pickFiles, extractTextFromUri, guessMime, kindOf } from '../files';
import { EmptyState, useToast } from './ui';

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
        <Pressable onPress={picking || disabled ? undefined : onPick} hitSlop={6} style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 21, color: picking || disabled ? theme.text3 : theme.accent }}>{picking ? '…' : '📎'}</Text>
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

/**
 * Чат с Наставником по конкретной роли. Ответы и вложения хранятся только в чате
 * (таблица chats) и не изменяют материалы роли: биографию, разбор, пьесы, медиа, замечания.
 */
export default function MentorChat({ role, ...rest }) {
  // При смене роли чат монтируется заново: история и вложения не смешиваются.
  return <MentorChatInner key={role?.id || 'none'} role={role} {...rest} />;
}

function MentorChatInner({ role, version = 0, onOpenSettings = null, emptyTitle, emptyHint }) {
  const { theme } = useTheme();
  const toast = useToast();
  const roleId = role?.id || null;
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ connected: false, label: 'Проверяю…' });
  const [attachments, setAttachments] = useState([]);
  const [picking, setPicking] = useState(false);
  const scroll = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => {
    let alive = true;
    getAIStatus()
      .then((st) => { if (alive) setStatus(st); })
      .catch(() => { if (alive) setStatus({ connected: false, label: 'Нейросеть не подключена' }); });
    return () => { alive = false; };
  }, [version]);

  useEffect(() => {
    let alive = true;
    if (roleId) {
      listChat(roleId)
        .then((list) => { if (alive) setMessages(list || []); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [roleId, version]);

  const pickAttachments = useCallback(async () => {
    if (picking) return;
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
      if (added.length) setAttachments((cur) => [...cur, ...added].slice(-MAX_ATTACH));
    } catch (e) {
      toast(`Не удалось прикрепить: ${e.message}`);
    } finally { setPicking(false); }
  }, [picking, toast]);

  const removeAttach = useCallback((id) => setAttachments((cur) => cur.filter((a) => a.id !== id)), []);

  const send = useCallback(async (text) => {
    if (!role || busyRef.current) return false;
    busyRef.current = true;
    const roleLocal = role;
    const atts = attachments;
    const history = messages.slice(-8).map((m) => ({ who: m.who, text: m.text }));
    setAttachments([]);
    setMessages((m) => [...m, { id: `u-${Date.now()}`, who: 'user', text }]);
    addChat(roleLocal.id, 'user', text).catch(() => {});
    setBusy(true);
    try {
      const [plays, notes] = await Promise.all([listPlays(roleLocal.id), listNotes(roleLocal.id)]);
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
      const res = await askMentor({ role: roleLocal, plays, notes, message: text, attachments: prepared, history });
      const answer = res.text || 'Пустой ответ';
      setMessages((m) => [...m, { id: `a-${Date.now()}`, who: 'mentor', text: answer }]);
      addChat(roleLocal.id, 'mentor', answer).catch(() => {});
      if (res.offline) toast(res.error ? 'ИИ недоступен — ответ из локальной базы' : 'Ответ из локальной базы книг');
    } catch (e) {
      const msg = `Ошибка ответа: ${e.message}`;
      setMessages((m) => [...m, { id: `a-${Date.now()}`, who: 'mentor', text: msg }]);
      toast('Ошибка ответа — попробуйте ещё раз');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    return true;
  }, [role, attachments, messages, toast]);

  const reset = useCallback(() => {
    if (!roleId) return;
    Alert.alert('Очистить чат?', 'История чата по этой роли будет удалена. Материалы роли останутся на месте.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Очистить', style: 'destructive', onPress: async () => { await clearChat(roleId); setMessages([]); } },
    ]);
  }, [roleId]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 4 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: status.connected ? theme.green : theme.text3, marginRight: 6 }} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: theme.text2 }}>
          {status.connected ? status.label : 'Офлайн-режим: отвечает база книг'}
        </Text>
        {messages.length > 0 ? (
          <Pressable onPress={reset} hitSlop={8} style={{ paddingVertical: 4, paddingLeft: 10 }}>
            <Text style={{ color: theme.danger, fontSize: 13 }}>Очистить чат</Text>
          </Pressable>
        ) : null}
      </View>

      {!status.connected ? (
        <Pressable onPress={onOpenSettings || undefined} style={{ marginHorizontal: 16, marginBottom: 6, backgroundColor: theme.accentSoft, borderRadius: 10, padding: 10 }}>
          <Text style={{ color: theme.accent, fontSize: 13 }}>
            Нейросеть не подключена. {onOpenSettings ? 'Нажмите, чтобы добавить провайдера и ключ в «Настройки → Нейросети». ' : 'Добавьте провайдера и ключ в «Настройки → Нейросети». '}Сейчас отвечает встроенная база книг.
          </Text>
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
            title={role ? (emptyTitle || `Чат по роли «${role.title}»`) : 'Сначала добавьте роль'}
            hint={role
              ? (emptyHint || 'Спросите о сверхзадаче, кусках, зажимах или попросите упражнение. Наставник читает пьесы, файлы, медиа, заметки и все книги приложения. Можно прикрепить 📎 фото, аудио, видео, PDF или текст.')
              : 'Чат с Наставником ведётся по выбранной роли. Создайте роль на вкладке «Роли».'}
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
