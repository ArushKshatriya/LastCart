import { createContext, createElement, useContext } from 'react'
import { useColorScheme } from 'react-native'
import { useShop } from './state'

const inputColors = { fill: '#FFFFFF', text: '#191D12', hint: '#535B49', accent: '#486000' }

const palettes = {
  dark: {
    mode: 'dark', input: inputColors,
    background: '#080908', acid: '#C8E337', text: '#F2F1E8', orange: '#FF6742',
    panel: '#151711', buttonFill: '#2A3020', line: '#363A2E', muted: '#AAAE9F',
    accentSurface: '#303906', campaign: '#10120D', dangerSurface: '#350D06',
  },
  light: {
    mode: 'light', input: inputColors,
    background: '#F7F8F1', acid: '#486000', text: '#191D12', orange: '#A8311C',
    panel: '#FFFFFF', buttonFill: '#E4EAD8', line: '#D6DBCA', muted: '#535B49',
    accentSurface: '#EAF1CC', campaign: '#F0F4E3', dangerSurface: '#FCEAE5',
  },
}

const ThemeContext = createContext(palettes.dark)

export function AppThemeProvider({ children }) {
  const system = useColorScheme()
  const preference = useShop(state => state.appearance)
  const light = preference === 'light' || (preference === 'system' && system === 'light')
  return createElement(ThemeContext.Provider, { value: light ? palettes.light : palettes.dark }, children)
}

export function useTheme() {
  return useContext(ThemeContext)
}

export function themedStyles(create) {
  const styles = new Map(Object.values(palettes).map(color => [color, create(color)]))
  return color => styles.get(color)
}

export const accentFill = '#C8E337'
export const onAccent = '#080908'
export const fonts = { display: 'BarlowHeavy', body: 'Space', bold: 'SpaceBold' }
