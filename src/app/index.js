import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../theme';
import RolesScreen from '../screens/RolesScreen';
import RoleHomeScreen from '../screens/RoleHomeScreen';
import { BioScreen, CoreScreen, ScenesScreen, MediaScreen, NotesScreen, MentorChatScreen } from '../screens/RoleSubScreens';
import TrainingScreen from '../screens/TrainingScreen';
import MentorScreen from '../screens/MentorScreen';
import PracticeScreen from '../screens/PracticeScreen';
import SettingsScreen from '../screens/SettingsScreen';

const TABS = [
  { id: 'roles', label: 'Роли', glyph: '◫' },
  { id: 'training', label: 'Тренинг', glyph: '◎' },
  { id: 'mentor', label: 'Наставник', glyph: '✦' },
  { id: 'practice', label: 'Практика', glyph: '✓' },
  { id: 'settings', label: 'Настройки', glyph: '⚙' },
];

function TabBar({ tab, onPress }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8) }}>
      {TABS.map((t) => {
        const active = tab === t.id;
        return (
          <Pressable key={t.id} onPress={() => onPress(t.id)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}>
            <Text style={{ fontSize: 19, color: active ? theme.accent : theme.text3, marginBottom: 2 }}>{t.glyph}</Text>
            <Text style={{ fontSize: 10.5, fontWeight: active ? '700' : '500', color: active ? theme.accent : theme.text2 }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function HomeRoute() {
  const { theme, resolved, mode, setMode } = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('roles');
  const [roleId, setRoleId] = useState(null);
  const [sub, setSub] = useState(null);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const openRole = useCallback((id) => { setRoleId(id); setSub(null); }, []);
  const openSettings = useCallback(() => { setTab('settings'); setRoleId(null); setSub(null); }, []);
  const changeTab = useCallback((t) => { setTab(t); setRoleId(null); setSub(null); }, []);

  let content;
  if (roleId) {
    const backHome = () => setSub(null);
    const openMentorInRole = () => setSub('mentor');
    const common = { roleId, version, onChanged: bump, onBack: backHome, onOpenMentor: openMentorInRole };
    if (!sub) content = <RoleHomeScreen roleId={roleId} version={version} onChanged={bump} onOpenSub={setSub} onBack={() => { setRoleId(null); setSub(null); }} />;
    else if (sub === 'bio') content = <BioScreen {...common} />;
    else if (sub === 'core') content = <CoreScreen {...common} />;
    else if (sub === 'scenes') content = <ScenesScreen {...common} />;
    else if (sub === 'media') content = <MediaScreen {...common} />;
    else if (sub === 'notes') content = <NotesScreen {...common} />;
    else if (sub === 'mentor') content = <MentorChatScreen roleId={roleId} version={version} onBack={backHome} onOpenSettings={openSettings} />;
  } else if (tab === 'roles') {
    content = <RolesScreen version={version} onChanged={bump} onOpenRole={openRole} />;
  } else if (tab === 'training') {
    content = <TrainingScreen version={version} />;
  } else if (tab === 'mentor') {
    content = <MentorScreen version={version} onOpenSettings={openSettings} />;
  } else if (tab === 'practice') {
    content = <PracticeScreen version={version} />;
  } else {
    content = <SettingsScreen mode={mode} setMode={setMode} version={version} onChanged={bump} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>{content}</View>
        <TabBar tab={roleId ? 'roles' : tab} onPress={changeTab} />
      </KeyboardAvoidingView>
    </View>
  );
}
