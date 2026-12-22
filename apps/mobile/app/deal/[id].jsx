import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, SafeAreaView } from 'react-native'
import { useEntryRole, useShop } from '../../src/state'
import { useTheme } from '../../src/theme'

export default function DealDeepLink() {
  const { id } = useLocalSearchParams()
  const router = useRouter()
  const color = useTheme()
  const { ready, role } = useEntryRole()
  const setEntryRole = useShop(state => state.setEntryRole)
  const dealId = Array.isArray(id) ? id[0] : id

  useEffect(() => {
    if (!ready) return
    if (role !== 'customer') setEntryRole('customer')
    router.replace(dealId ? { pathname: '/(market)', params: { deal: dealId } } : '/(market)')
  }, [ready, role, dealId, setEntryRole, router])

  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: color.background }}>
      <ActivityIndicator color={color.acid} />
    </SafeAreaView>
  )
}
