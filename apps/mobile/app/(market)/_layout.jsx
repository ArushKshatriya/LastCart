import { Compass, Heart, Map, Store, User } from '../../src/icons'
import { useQuery } from '@tanstack/react-query'
import { Redirect, Tabs } from 'expo-router'
import { TERMS_VERSION } from '@lastcart/shared'
import { connected, currentAccount } from '../../src/api'
import { useEntryRole, useShop } from '../../src/state'
import { fonts, useTheme } from '../../src/theme'
import { Alert, Linking } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { termsUrl } from '../../src/config'
import { useT } from '../../src/i18n'
import { AnimatedPress, Button, Label } from '../../src/ui'

const termsVersion = TERMS_VERSION

/** @param {any} props */
function MarketTabButton({ style, accessibilityState, children, ...props }) {
  const color = useTheme()
  const selected = Boolean(accessibilityState?.selected || props['aria-selected'])
  return (
    <AnimatedPress
      pressScale={0.92}
      accessibilityState={accessibilityState}
      {...props}
      style={[
        style,
        {
          marginHorizontal: 3,
          marginVertical: 4,
          borderRadius: 14,
          paddingVertical: 4,
          overflow: 'hidden',
          ...(selected ? { backgroundColor: color.accentSurface } : null),
        },
      ]}
    >
      {children}
    </AnimatedPress>
  )
}

/** @type {Array<[string, string, (props: { color?: any, size?: number, strokeWidth?: number }) => any]>} */
const tabs = [
  ['index', 'tabExplore', Compass], ['radar', 'tabRadar', Map], ['following', 'tabFollowing', Store],
  ['saved', 'tabSaved', Heart], ['profile', 'tabProfile', User],
]

export default function MarketLayout() {
  const color = useTheme()
  const insets = useSafeAreaInsets()
  const { t } = useT()
  const { ready, role } = useEntryRole()
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: ready && connected })
  const accepted = useShop(state => state.shopperTermsVersion)
  const accept = useShop(state => state.acceptShopperTerms)
  if (!ready) return null
  if (role !== 'customer') return <Redirect href={role === 'shopkeeper' ? '/shopkeeper' : '/welcome'} />
  if (account.data?.provider === 'google' && !account.data?.profileCompleted) {
    return <Redirect href="/welcome?role=customer&mode=google_details" />
  }
  if (accepted !== termsVersion) return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.background }}>
      <Label display size={42}>{t('marketTermsTitle')}</Label>
      <Label>{t('marketTermsBody')}</Label>
      <Button onPress={() => Linking.openURL(termsUrl).catch(() => Alert.alert(t('couldNotOpenTermsTitle'), t('couldNotOpenTermsBody', { url: termsUrl })))}>{t('readLastCartTerms')}</Button>
      <Button primary onPress={() => accept(termsVersion)}>{t('agreeContinue')}</Button>
      <Button onPress={() => useShop.getState().setEntryRole(null)}>{t('backToRoleChooser')}</Button>
    </SafeAreaView>
  )
  const inactiveLilac = color.mode === 'light' ? '#7868AD' : '#8B7EC2'
  return (
    <Tabs id={undefined} backBehavior="history" screenOptions={{
      headerShown: false, tabBarActiveTintColor: color.purple, tabBarInactiveTintColor: inactiveLilac,
      tabBarStyle: {
        backgroundColor: color.panel,
        borderTopWidth: 0,
        elevation: 0,
        height: 62 + Math.max(insets.bottom, 6),
        paddingTop: 2,
        paddingBottom: Math.max(insets.bottom, 6),
        paddingHorizontal: 4,
      },
      tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 10 },
      tabBarButton: props => <MarketTabButton {...props} />,
      sceneStyle: { backgroundColor: color.background },
    }}>
      <Tabs.Screen name="cart" options={{ href: null }} />
      {tabs.map(([name, titleKey, Icon]) => (
        <Tabs.Screen key={name} name={name} options={{
          title: t(titleKey),
          tabBarIcon: ({ focused, color: tint, size }) => <Icon color={tint} size={size} strokeWidth={focused ? 2.2 : 1.7} />,
          tabBarLabel: ({ focused }) => <Label bold={focused} size={10} numberOfLines={1} tone={focused ? color.acid : color.muted}>{t(titleKey)}</Label>,
        }} />
      ))}
    </Tabs>
  )
}
