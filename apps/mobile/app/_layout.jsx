import { BarlowCondensed_900Black } from '@expo-google-fonts/barlow-condensed'
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { ActivityIndicator } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useShop } from '../src/state'
import { AppThemeProvider, useTheme } from '../src/theme'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1 },
  },
})

export default function Layout() {
  return <AppThemeProvider><AppLayout /></AppThemeProvider>
}

function AppLayout() {
  const color = useTheme()
  const router = useRouter()
  const navigation = color.mode === 'light' ? DefaultTheme : DarkTheme
  const [loaded, error] = useFonts({
    BarlowHeavy: BarlowCondensed_900Black,
    Space: SpaceGrotesk_500Medium,
    SpaceBold: SpaceGrotesk_700Bold,
  })
  useEffect(() => {
    if (Constants.executionEnvironment === 'storeClient') return undefined
    let subscription
    let active = true
    function handleNotification(response) {
      const data = response?.notification?.request?.content?.data
      if (!data || typeof data !== 'object') return
      if (typeof data.orderId === 'string' && data.orderId) {
        useShop.getState().setEntryRole('customer')
        router.push({ pathname: '/(market)/profile', params: { order: data.orderId } })
      } else if (typeof data.batchId === 'string' && data.batchId) {
        router.push(`/deal/${encodeURIComponent(data.batchId)}`)
      }
    }
    import('expo-notifications').then(Notifications => {
      if (!active) return
      Notifications.getLastNotificationResponseAsync().then(initial => {
        if (active && initial) handleNotification(initial)
      }).catch(() => {})
      subscription = Notifications.addNotificationResponseReceivedListener(handleNotification)
    }).catch(() => {})
    return () => {
      active = false
      subscription?.remove()
    }
  }, [router])
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.background }}>
      <StatusBar style={color.mode === 'light' ? 'dark' : 'light'} />
      {loaded || error ? (
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={{ ...navigation, colors: {
            ...navigation.colors, background: color.background, card: color.panel,
            text: color.text, border: color.line, primary: color.acid,
          } }}>
            <Stack id={undefined} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background } }} />
          </ThemeProvider>
        </QueryClientProvider>
      ) : <ActivityIndicator color={color.acid} style={{ flex: 1 }} />}
    </GestureHandlerRootView>
  )
}
