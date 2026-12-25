import { useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useT } from '../src/i18n'
import { useEntryRole } from '../src/state'
import { useTheme } from '../src/theme'
import { Button, Label } from '../src/ui'

export default function ReturnToLastCart() {
  const router = useRouter()
  const { ready, role } = useEntryRole()
  const { t } = useT()
  const color = useTheme()

  if (!ready) return null

  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.background }}>
      <Label display size={40}>{t('notFoundTitle')}</Label>
      <Label tone={color.muted}>{t('notFoundBody')}</Label>
      <Button primary onPress={() => router.replace(role === 'customer' ? '/' : role === 'shopkeeper' ? '/shopkeeper' : '/welcome')}>
        {t('backToLastCart')}
      </Button>
    </SafeAreaView>
  )
}
