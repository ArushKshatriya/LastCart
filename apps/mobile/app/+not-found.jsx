import { useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useEntryRole } from '../src/state'
import { useTheme } from '../src/theme'
import { Button, Label } from '../src/ui'

export default function ReturnToLastCart() {
  const router = useRouter()
  const { ready, role } = useEntryRole()
  const color = useTheme()

  if (!ready) return null

  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.background }}>
      <Label display size={40}>Return to LastCart</Label>
      <Label tone={color.muted}>This link can’t be opened here.</Label>
      <Button primary onPress={() => router.replace(role === 'customer' ? '/' : role === 'shopkeeper' ? '/shopkeeper' : '/welcome')}>
        Back to LastCart
      </Button>
    </SafeAreaView>
  )
}
