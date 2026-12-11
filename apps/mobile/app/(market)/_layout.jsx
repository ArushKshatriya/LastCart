import { Compass, Heart, Map, User } from '../../src/icons'
import { Redirect, Tabs } from 'expo-router'
import { useEntryRole, useShop } from '../../src/state'
import { fonts, useTheme } from '../../src/theme'
import { Linking } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Label } from '../../src/ui'

const termsVersion = '2026-12-09'
const termsUrl = (process.env.EXPO_PUBLIC_API_URL || 'https://lastcart.arush-kshatriya.workers.dev').replace(/\/$/, '') + '/terms'

const tabs = [
  ['index', 'Explore', Compass], ['radar', 'Radar', Map], ['saved', 'Saved', Heart],
  ['profile', 'Profile', User],
]

export default function MarketLayout() {
  const color = useTheme()
  const { ready, role } = useEntryRole()
  const accepted = useShop(state => state.shopperTermsVersion)
  const accept = useShop(state => state.acceptShopperTerms)
  if (!ready) return null
  if (role !== 'customer') return <Redirect href={role === 'shopkeeper' ? '/shopkeeper' : '/welcome'} />
  if (accepted !== termsVersion) return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.background }}>
      <Label display size={42}>Marketplace terms</Label>
      <Label>Independent shops sell the food and handle purchases. Please check ingredients, allergens and dates with the shop before buying.</Label>
      <Button onPress={() => Linking.openURL(termsUrl).catch(() => {})}>Read LastCart terms</Button>
      <Button primary onPress={() => accept(termsVersion)}>Agree and continue</Button>
    </SafeAreaView>
  )
  return (
    <Tabs backBehavior="history" screenOptions={{
      headerShown: false, tabBarActiveTintColor: color.acid, tabBarInactiveTintColor: color.muted,
      tabBarStyle: { backgroundColor: color.panel, borderTopColor: color.line },
      tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 10 },
      sceneStyle: { backgroundColor: color.background },
    }}>
      <Tabs.Screen name="cart" options={{ href: null }} />
      {tabs.map(([name, title, Icon]) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          tabBarIcon: ({ color: tint, size }) => <Icon color={tint} size={size} strokeWidth={1.7} />,
        }} />
      ))}
    </Tabs>
  )
}
