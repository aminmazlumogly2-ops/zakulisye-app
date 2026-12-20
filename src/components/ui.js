import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

/* ---------- Toast ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const { theme } = useTheme();
  const [msg, setMsg] = useState(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef(null);

  const show = useCallback((text) => {
    setMsg(text);
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null));
    }, 2200);
  }, [opacity]);

  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View pointerEvents="none" style={[styles.toast, { backgroundColor: theme.mode === 'dark' ? '#2c2c2e' : '#1c1c1e', opacity }]}>
          <Text style={styles.toastText}>{msg}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

/* ---------- Layout ---------- */
export function Screen({ children, scroll = true, style, contentStyle, refreshControl }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = { paddingBottom: insets.bottom + 24 };
  if (!scroll) {
    return <View style={[{ flex: 1, backgroundColor: theme.bg }, style]}>{children}</View>;
  }
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={[pad, contentStyle]}
      keyboardShouldPersistTaps="always"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export function LargeTitle({ children, sub }) {
  const { theme } = useTheme();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 }}>
      <Text style={{ fontSize: 34, fontWeight: '800', letterSpacing: -0.6, color: theme.text }}>{children}</Text>
      {sub ? <Text style={{ marginTop: 4, fontSize: 14, color: theme.text2 }}>{sub}</Text> : null}
    </View>
  );
}

export function SectionHeader({ children }) {
  const { theme } = useTheme();
  return <Text style={{ marginHorizontal: 20, marginTop: 18, marginBottom: 7, fontSize: 13, fontWeight: '600', color: theme.text2, textTransform: 'uppercase', letterSpacing: 0.4 }}>{children}</Text>;
}

export function Group({ children, style }) {
  const { theme } = useTheme();
  return (
    <View style={[{ marginHorizontal: 16, backgroundColor: theme.surface, borderRadius: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

export function Divider() {
  const { theme } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginLeft: 16 }} />;
}

export function IconTile({ letter, color, size = 30 }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: color || '#d99400', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.46 }}>{letter}</Text>
    </View>
  );
}

export function Row({ icon, iconColor, title, subtitle, value, onPress, right, last, chevron = true, destructive }) {
  const { theme } = useTheme();
  const Body = onPress ? Pressable : View;
  return (
    <Body onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.55 : 1 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 16, minHeight: 52 }}>
        {icon ? <View style={{ marginRight: 12 }}><IconTile letter={icon} color={iconColor} /></View> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, color: destructive ? theme.danger : theme.text }} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={{ fontSize: 13, color: theme.text2, marginTop: 2 }} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
        {value ? <Text style={{ fontSize: 15, color: theme.text2, marginLeft: 10 }}>{value}</Text> : null}
        {right || null}
        {onPress && chevron ? <Text style={{ color: theme.text3, fontSize: 20, marginLeft: 8 }}>›</Text> : null}
      </View>
      {!last ? <Divider /> : null}
    </Body>
  );
}

export function Pill({ label, active, onPress }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 100, backgroundColor: active ? theme.accent : theme.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: active ? theme.accent : theme.border, marginRight: 8 }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: active ? '#fff' : theme.text }}>{label}</Text>
    </Pressable>
  );
}

export function SearchBar({ value, onChangeText, placeholder = 'Поиск' }) {
  const { theme } = useTheme();
  return (
    <View style={{ marginHorizontal: 16, marginVertical: 8, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface2, borderRadius: 10, paddingHorizontal: 10, height: 38 }}>
      <Text style={{ color: theme.text3, fontSize: 16, marginRight: 6 }}>⌕</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.text3}
        style={{ flex: 1, fontSize: 16, color: theme.text, paddingVertical: 0 }}
        autoCorrect={false}
      />
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', disabled, style }) {
  const { theme } = useTheme();
  const bg = kind === 'primary' ? theme.accent : kind === 'danger' ? theme.danger : theme.surface2;
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : theme.text;
  return (
    <Pressable onPress={disabled ? undefined : onPress} style={({ pressed }) => [{ backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{title}</Text>
    </Pressable>
  );
}

export function EmptyState({ title, hint }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 32 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text2, textAlign: 'center' }}>{title}</Text>
      {hint ? <Text style={{ marginTop: 6, fontSize: 13, color: theme.text3, textAlign: 'center' }}>{hint}</Text> : null}
    </View>
  );
}

export function Loader() {
  const { theme } = useTheme();
  return <View style={{ paddingVertical: 40, alignItems: 'center' }}><ActivityIndicator color={theme.accent} /></View>;
}

/* ---------- Sheet ---------- */
export function Sheet({ visible, onClose, title, children, footer }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  // Не держим Modal смонтированным, когда он скрыт: иначе на iOS прозрачное окно
  // модалки может остаться поверх экрана и перехватывать все нажатия.
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
        <View style={{ backgroundColor: theme.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: insets.bottom + 12, maxHeight: '86%' }}>
          <View style={{ alignItems: 'center', paddingTop: 8 }}>
            <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: theme.border }} />
          </View>
          {title ? <Text style={{ fontSize: 20, fontWeight: '700', color: theme.text, paddingHorizontal: 18, paddingTop: 12 }}>{title}</Text> : null}
          <ScrollView style={{ paddingHorizontal: 18 }} keyboardShouldPersistTaps="always" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}>
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: 18, paddingTop: 8 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field({ label, value, onChangeText, placeholder, multiline, keyboardType, secureTextEntry, autoCapitalize }) {
  const { theme } = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={{ fontSize: 13, fontWeight: '600', color: theme.text2, marginBottom: 5 }}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.text3}
        multiline={multiline}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize || 'sentences'}
        style={{ backgroundColor: theme.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: multiline ? 10 : 11, fontSize: 16, color: theme.text, minHeight: multiline ? 84 : undefined, textAlignVertical: multiline ? 'top' : 'center' }}
      />
    </View>
  );
}

export function SourceTag({ source }) {
  const { theme } = useTheme();
  const isWeb = /Из интернета/i.test(source || '');
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: isWeb ? theme.accentSoft : theme.surface2, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4, marginTop: 8 }}>
      <Text style={{ fontSize: 11, color: isWeb ? theme.accent : theme.text2, fontWeight: '600' }}>{source}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute', bottom: 108, alignSelf: 'center', maxWidth: '86%',
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20,
  },
  toastText: { color: '#fff', fontSize: 14, textAlign: 'center' },
});
