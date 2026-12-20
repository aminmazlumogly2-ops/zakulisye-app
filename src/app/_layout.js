import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeProvider, useTheme } from '../theme';
import { ToastProvider } from '../components/ui';
import { getDb } from '../db';

function Inside() {
  const { theme, resolved } = useTheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    getDb()
      .then(() => setReady(true))
      .catch((e) => {
        console.error('DB init', e);
        setReady(true);
      });
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' }}>
        <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />
        <ActivityIndicator color={theme.accent} />
        <Text style={{ marginTop: 10, color: theme.text2 }}>Загружаем заметки актёра…</Text>
      </View>
    );
  }

  return (
    <ToastProvider>
      <Slot />
    </ToastProvider>
  );
}

export default function RootLayout() {
  const [mode, setModeState] = useState('auto');

  useEffect(() => {
    AsyncStorage.getItem('zakulisye_theme')
      .then((v) => {
        if (v) setModeState(v);
      })
      .catch(() => {});
  }, []);

  const setMode = (m) => {
    setModeState(m);
    AsyncStorage.setItem('zakulisye_theme', m).catch(() => {});
  };

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={mode} setMode={setMode}>
        <Inside />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
