import '../global.css'
import { BarlowCondensed_900Black } from '@expo-google-fonts/barlow-condensed'
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ActivityIndicator } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { color } from '../src/theme'

const queryClient = new QueryClient()

export default function Layout() {
  const [loaded, error] = useFonts({
    BarlowHeavy: BarlowCondensed_900Black,
    Space: SpaceGrotesk_500Medium,
    SpaceBold: SpaceGrotesk_700Bold,
  })
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.black }}>
      <StatusBar style="light" />
      {loaded || error ? (
        <QueryClientProvider client={queryClient}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.black } }} />
        </QueryClientProvider>
      ) : <ActivityIndicator color={color.acid} style={{ flex: 1 }} />}
    </GestureHandlerRootView>
  )
}
