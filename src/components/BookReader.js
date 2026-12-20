import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

/** Полноэкранная читалка главы книги. Монтируйте заново (key) при смене книги/главы. */
export default function BookReader({ visible, onClose, book, chapterId }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const chapters = book?.chapters || [];
  const [cid, setCid] = useState(chapterId || chapters[0]?.id || null);
  const [showToc, setShowToc] = useState(false);

  const chapter = chapters.find((c) => c.id === cid) || chapters[0] || null;
  const paras = useMemo(
    () => String(chapter?.text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean),
    [chapter],
  );
  const idx = chapter ? chapters.findIndex((c) => c.id === chapter.id) : -1;
  const prev = idx > 0 ? chapters[idx - 1] : null;
  const next = idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1] : null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <Pressable onPress={onClose} hitSlop={10} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>
            <Text style={{ color: theme.accent, fontSize: 17 }}>‹ Закрыть</Text>
          </Pressable>
          <View style={{ flex: 1, marginHorizontal: 8 }}>
            <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: theme.text }}>{chapter?.title || 'Книга'}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: theme.text2 }}>{book?.author || ''}{book?.title ? ` — «${book.title}»` : ''}</Text>
          </View>
          {chapters.length > 1 ? (
            <Pressable onPress={() => setShowToc((v) => !v)} hitSlop={10} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>
              <Text style={{ color: theme.accent, fontSize: 15 }}>{showToc ? 'Текст' : 'Главы'}</Text>
            </Pressable>
          ) : null}
        </View>

        {showToc ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
            {chapters.map((c, i) => {
              const active = c.id === chapter?.id;
              return (
                <Pressable
                  key={c.id || i}
                  onPress={() => { setCid(c.id); setShowToc(false); }}
                  style={{ paddingVertical: 11, paddingHorizontal: 12, borderRadius: 10, backgroundColor: active ? theme.accentSoft : 'transparent', marginBottom: 2 }}
                >
                  <Text style={{ fontSize: 15, color: active ? theme.accent : theme.text, fontWeight: active ? '700' : '500' }}>{c.title || `Глава ${i + 1}`}</Text>
                  <Text style={{ fontSize: 12, color: theme.text3, marginTop: 2 }}>{Math.round((c.text || '').length / 1000)} тыс. знаков</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: insets.bottom + 40 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text, marginBottom: 4 }}>{chapter?.title || ''}</Text>
            <Text style={{ fontSize: 13, color: theme.text2, marginBottom: 16 }}>
              {book?.author || ''}{book?.title ? ` · «${book.title}»` : ''}
            </Text>
            {paras.length === 0 ? (
              <Text style={{ fontSize: 15, color: theme.text2, lineHeight: 23 }}>
                Текст этой главы не найден. Для загруженной книги убедитесь, что при добавлении текст был распознан (txt, docx, fb2, epub, html, rtf); PDF читает нейросеть целиком.
              </Text>
            ) : paras.map((p, i) => (
              <Text key={i} selectable style={{ fontSize: 16, color: theme.text, lineHeight: 25, marginBottom: 10 }}>{p}</Text>
            ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 }}>
              {prev ? (
                <Pressable onPress={() => setCid(prev.id)} style={{ flex: 1, padding: 12, marginRight: 8, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
                  <Text style={{ fontSize: 12, color: theme.text2 }}>‹ Предыдущая</Text>
                  <Text numberOfLines={1} style={{ fontSize: 14, color: theme.text, fontWeight: '600', marginTop: 2 }}>{prev.title}</Text>
                </Pressable>
              ) : <View style={{ flex: 1, marginRight: 8 }} />}
              {next ? (
                <Pressable onPress={() => setCid(next.id)} style={{ flex: 1, padding: 12, marginLeft: 8, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 12, color: theme.text2 }}>Следующая ›</Text>
                  <Text numberOfLines={1} style={{ fontSize: 14, color: theme.text, fontWeight: '600', marginTop: 2 }}>{next.title}</Text>
                </Pressable>
              ) : <View style={{ flex: 1, marginLeft: 8 }} />}
            </View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}
