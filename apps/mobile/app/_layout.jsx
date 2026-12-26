import { BarlowCondensed_900Black } from '@expo-google-fonts/barlow-condensed'
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useEntryRole, useShop } from '../src/state'
import { AppThemeProvider, useTheme } from '../src/theme'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1 },
  },
})

/** @param {any} data @returns {{ kind: 'order', orderId: string } | { kind: 'deal', batchId: string } | null} */
function extractPushTarget(data) {
  if (!data || typeof data !== 'object') return null
  if (typeof data.orderId === 'string' && data.orderId) return { kind: 'order', orderId: data.orderId }
  if (typeof data.batchId === 'string' && data.batchId) return { kind: 'deal', batchId: data.batchId }
  if (typeof data.url === 'string' && data.url) {
    const dealMatch = data.url.match(/\/deal\/([^/?#]+)/i)
    if (dealMatch?.[1]) return { kind: 'deal', batchId: decodeURIComponent(dealMatch[1]) }
    const orderMatch = data.url.match(/[?&]order=([^&#]+)/i)
    if (orderMatch?.[1]) return { kind: 'order', orderId: decodeURIComponent(orderMatch[1]) }
  }
  return null
}

export default function Layout() {
  return <AppThemeProvider><AppLayout /></AppThemeProvider>
}

function AppLayout() {
  const color = useTheme()
  const router = useRouter()
  const { ready } = useEntryRole()
  const navigation = color.mode === 'light' ? DefaultTheme : DarkTheme
  const [loaded, error] = useFonts({
    BarlowHeavy: BarlowCondensed_900Black,
    Space: SpaceGrotesk_500Medium,
    SpaceBold: SpaceGrotesk_700Bold,
  })
  const [pendingTarget, setPendingTarget] = useState(/** @type {{ kind: 'order', orderId: string } | { kind: 'deal', batchId: string } | null} */ (null))
  const seenNotifIdsRef = useRef(/** @type {Set<string>} */ (new Set()))

  useEffect(() => {
    if (Constants.executionEnvironment === 'storeClient') return undefined
    let subscription
    let active = true
    function handleNotification(response) {
      const reqId = response?.notification?.request?.identifier
      if (typeof reqId === 'string' && reqId) {
        if (seenNotifIdsRef.current.has(reqId)) return
        seenNotifIdsRef.current.add(reqId)
      }
      const target = extractPushTarget(response?.notification?.request?.content?.data)
      if (target) setPendingTarget(target)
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
  }, [])

  useEffect(() => {
    if (!ready || !pendingTarget) return undefined
    const target = pendingTarget
    setPendingTarget(null)
    useShop.getState().setEntryRole('customer')
    const id = requestAnimationFrame(() => {
      if (target.kind === 'order') {
        router.push({ pathname: '/(market)/profile', params: { order: target.orderId } })
      } else {
        router.push(`/deal/${encodeURIComponent(target.batchId)}`)
      }
    })
    return () => cancelAnimationFrame(id)
  }, [ready, pendingTarget, router])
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
