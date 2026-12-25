import { createContext, createElement, useContext } from 'react'
import { useColorScheme } from 'react-native'
import { useShop } from './state'

const darkInput = { fill: '#1C2017', text: '#F2F1E8', hint: '#8E9382', accent: '#C8E337' }
const lightInput = { fill: '#E5ECDA', text: '#161A10', hint: '#454D3B', accent: '#354C00' }

const palettes = {
  dark: {
    mode: 'dark', input: darkInput,
    background: '#090B08', acid: '#C8E337', text: '#F2F1E8', orange: '#FF704C',
    coral: '#FF825B', coralSurface: '#2E1A14',
    purple: '#BCABFF', purpleSurface: '#1F1A36',
    panel: '#141711', surface: '#1B1F16', buttonFill: '#252A1E', line: '#262B20', muted: '#AAAE9F',
    accentSurface: '#273009', campaign: '#11140E', dangerSurface: '#34130D',
  },
  light: {
    mode: 'light', input: lightInput,
    background: '#EFF3E8', acid: '#354C00', text: '#161A10', orange: '#B32F19',
    coral: '#B83920', coralSurface: '#FCE6DF',
    purple: '#5438B8', purpleSurface: '#EAE3FF',
    panel: '#FFFFFF', surface: '#E4EAD8', buttonFill: '#D6E0C5', line: '#D2DBC2', muted: '#454D3B',
    accentSurface: '#DCEB9E', campaign: '#FFFFFF', dangerSurface: '#FCE8E3',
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
export const coralFill = '#FF825B'
export const purpleFill = '#BCABFF'
export const onAccent = '#080908'
export const fonts = { display: 'BarlowHeavy', body: 'Space', bold: 'SpaceBold' }
