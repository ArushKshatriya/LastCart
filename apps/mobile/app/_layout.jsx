import { BarlowCondensed_900Black } from '@expo-google-fonts/barlow-condensed'
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { connected, liveAlerts } from '../src/api'
import { hapticLight } from '../src/haptics'
import { translate } from '../src/i18n'
import { useEntryRole, useShop } from '../src/state'
import { showToast, ToastHost } from '../src/toast'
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
  const { ready, role } = useEntryRole()
  const lang = useShop(state => state.language)
  const navigation = color.mode === 'light' ? DefaultTheme : DarkTheme
  const [loaded, error] = useFonts({
    BarlowHeavy: BarlowCondensed_900Black,
    Space: SpaceGrotesk_500Medium,
    SpaceBold: SpaceGrotesk_700Bold,
  })
  const [pendingTarget, setPendingTarget] = useState(/** @type {{ kind: 'order', orderId: string } | { kind: 'deal', batchId: string } | null} */ (null))
  const seenNotifIdsRef = useRef(/** @type {Set<string>} */ (new Set()))
  const seenLiveAlertIdsRef = useRef(/** @type {Set<string>} */ (new Set()))
  const seededLiveAlertsRef = useRef(false)

  useEffect(() => {
    if (Constants.executionEnvironment === 'storeClient') return undefined
    let responseSub
    let receiveSub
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
      if (typeof Notifications.setNotificationHandler === 'function') {
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowAlert: true,
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
          }),
        })
      }
      Notifications.getLastNotificationResponseAsync().then(initial => {
        if (active && initial) handleNotification(initial)
      }).catch(() => {})
      responseSub = Notifications.addNotificationResponseReceivedListener(handleNotification)
      receiveSub = Notifications.addNotificationReceivedListener(notification => {
        const reqId = notification?.request?.identifier
        const content = notification?.request?.content
        const data = /** @type {any} */ (content?.data)
        const target = extractPushTarget(data)
        if (typeof reqId === 'string' && reqId) seenLiveAlertIdsRef.current.add(reqId)
        hapticLight()
        for (const key of ['deals', 'reservations', 'pickup-notifications', 'followed-shops', 'craving-alerts']) {
          void queryClient.invalidateQueries({ queryKey: [key] })
        }
        const message = String(content?.body || content?.title || '').trim()
        if (message) {
          const title = content?.body && content?.title ? String(content.title) : ''
          const tone = data?.kind === 'happy_hour' ? 'coral' : target?.kind === 'order' ? 'purple' : 'lime'
          showToast({
            title,
            message,
            seconds: 5,
            tone,
            onPress: target ? () => setPendingTarget(target) : undefined,
            action: target
              ? {
                  label: translate(lang, target.kind === 'order' ? 'toastShowQr' : 'toastView'),
                  onPress: () => setPendingTarget(target),
                }
              : undefined,
          })
        }
      })
    }).catch(() => {})
    return () => {
      active = false
      responseSub?.remove()
      receiveSub?.remove()
    }
  }, [lang])

  useEffect(() => {
    if (!connected || !ready || role !== 'customer') return undefined
    let active = true
    async function pollAlerts() {
      try {
        const res = await liveAlerts()
        if (!active || !Array.isArray(res?.items)) return
        if (!seededLiveAlertsRef.current) {
          for (const item of res.items) seenLiveAlertIdsRef.current.add(item.id)
          seededLiveAlertsRef.current = true
          return
        }
        const fresh = res.items.filter(item => item?.id && !seenLiveAlertIdsRef.current.has(item.id))
        if (!fresh.length) return
        for (const item of fresh) seenLiveAlertIdsRef.current.add(item.id)
        for (const key of ['deals', 'reservations', 'pickup-notifications', 'followed-shops', 'craving-alerts']) {
          void queryClient.invalidateQueries({ queryKey: [key] })
        }
        const newest = fresh[0]
        const target = extractPushTarget(newest)
        hapticLight()
        showToast({
          title: newest.title || '',
          message: newest.body || newest.title || 'New LastCart alert',
          seconds: 5,
          tone: newest.kind === 'happy_hour' ? 'coral' : target?.kind === 'order' ? 'purple' : 'lime',
          onPress: target ? () => setPendingTarget(target) : undefined,
          action: target
            ? {
                label: translate(lang, target.kind === 'order' ? 'toastShowQr' : 'toastView'),
                onPress: () => setPendingTarget(target),
              }
            : undefined,
        })
      } catch {}
    }
    void pollAlerts()
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void pollAlerts()
    }, 18_000)
    const appSub = AppState.addEventListener('change', state => {
      if (state === 'active') void pollAlerts()
    })
    return () => {
      active = false
      clearInterval(interval)
      appSub.remove()
    }
  }, [ready, role, lang])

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
            <ToastHost />
          </ThemeProvider>
        </QueryClientProvider>
      ) : <ActivityIndicator color={color.acid} style={{ flex: 1 }} />}
    </GestureHandlerRootView>
  )
}
