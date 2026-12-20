import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

export const palettes = {
  light: {
    mode: 'light',
    bg: '#f2f2f7',
    surface: '#ffffff',
    surface2: '#f4f4f8',
    text: '#1c1c1e',
    text2: '#6e6e73',
    text3: '#a1a1a6',
    accent: '#d99400',
    accentSoft: 'rgba(217,148,0,0.14)',
    border: '#e3e3e8',
    danger: '#d92c20',
    green: '#34c759',
    blue: '#0a84ff',
    shadow: 'rgba(0,0,0,0.08)',
  },
  dark: {
    mode: 'dark',
    bg: '#000000',
    surface: '#1c1c1e',
    surface2: '#2c2c2e',
    text: '#ffffff',
    text2: '#98989f',
    text3: '#636366',
    accent: '#ffb340',
    accentSoft: 'rgba(255,179,64,0.18)',
    border: '#38383a',
    danger: '#ff453a',
    green: '#30d158',
    blue: '#0a84ff',
    shadow: 'rgba(0,0,0,0.5)',
  },
};

const ThemeContext = createContext({ theme: palettes.light, mode: 'light', setMode: () => {} });

export function ThemeProvider({ mode = 'auto', setMode = () => {}, children }) {
  const system = useColorScheme();
  const resolved = mode === 'auto' ? (system === 'dark' ? 'dark' : 'light') : mode;
  const value = useMemo(
    () => ({ theme: palettes[resolved], mode, setMode, resolved }),
    [resolved, mode, setMode],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
