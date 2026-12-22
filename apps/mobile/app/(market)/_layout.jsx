import { Compass, Heart, Map, User } from '../../src/icons'
import { Redirect, Tabs } from 'expo-router'
import { TERMS_VERSION } from '@lastcart/shared'
import { useEntryRole, useShop } from '../../src/state'
import { fonts, useTheme } from '../../src/theme'
import { Alert, Linking } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { termsUrl } from '../../src/config'
import { useT } from '../../src/i18n'
import { Button, Label } from '../../src/ui'

const termsVersion = TERMS_VERSION

/** @type {Array<[string, string, (props: { color?: any, size?: number, strokeWidth?: number }) => any]>} */
const tabs = [
  ['index', 'tabExplore', Compass], ['radar', 'tabRadar', Map], ['saved', 'tabSaved', Heart],
  ['profile', 'tabProfile', User],
]

export default function MarketLayout() {
  const color = useTheme()
  const { t } = useT()
  const { ready, role } = useEntryRole()
  const accepted = useShop(state => state.shopperTermsVersion)
  const accept = useShop(state => state.acceptShopperTerms)
  if (!ready) return null
  if (role !== 'customer') return <Redirect href={role === 'shopkeeper' ? '/shopkeeper' : '/welcome'} />
  if (accepted !== termsVersion) return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.background }}>
      <Label display size={42}>Marketplace terms</Label>
      <Label>Independent shops sell the food and handle purchases. Please check ingredients, allergens and dates with the shop before buying.</Label>
      <Button onPress={() => Linking.openURL(termsUrl).catch(() => Alert.alert('Could not open terms', 'Visit ' + termsUrl + ' in your browser.'))}>Read LastCart terms</Button>
      <Button primary onPress={() => accept(termsVersion)}>Agree and continue</Button>
      <Button onPress={() => useShop.getState().setEntryRole(null)}>Back to role chooser</Button>
    </SafeAreaView>
  )
  return (
    <Tabs id={undefined} backBehavior="history" screenOptions={{
      headerShown: false, tabBarActiveTintColor: color.acid, tabBarInactiveTintColor: color.muted,
      tabBarStyle: { backgroundColor: color.panel, borderTopColor: color.line },
      tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 10 },
      sceneStyle: { backgroundColor: color.background },
    }}>
      <Tabs.Screen name="cart" options={{ href: null }} />
      {tabs.map(([name, titleKey, Icon]) => (
        <Tabs.Screen key={name} name={name} options={{
          title: t(titleKey),
          tabBarIcon: ({ color: tint, size }) => <Icon color={tint} size={size} strokeWidth={1.7} />,
        }} />
      ))}
    </Tabs>
  )
}
