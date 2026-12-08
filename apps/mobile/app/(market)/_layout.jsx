import { Compass, Heart, Map, ShoppingBag, User } from 'lucide-react-native'
import { Tabs } from 'expo-router'
import { useShop } from '../../src/state'
import { color, fonts } from '../../src/theme'

const tabs = [
  ['index', 'Explore', Compass], ['radar', 'Radar', Map], ['saved', 'Saved', Heart],
  ['cart', 'Cart', ShoppingBag], ['profile', 'Profile', User],
]

export default function MarketLayout() {
  const count = useShop(state => Object.values(state.cart).reduce((sum, quantity) => sum + quantity, 0))
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: color.acid, tabBarInactiveTintColor: color.muted,
      tabBarStyle: { backgroundColor: color.panel, borderTopColor: color.line },
      tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 10 },
      sceneStyle: { backgroundColor: color.black },
    }}>
      {tabs.map(([name, title, Icon]) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          tabBarIcon: ({ color: tint, size }) => <Icon color={tint} size={size} strokeWidth={1.7} />,
          tabBarBadge: name === 'cart' && count > 0 ? count : undefined,
          tabBarBadgeStyle: { backgroundColor: color.acid, color: color.black },
        }} />
      ))}
    </Tabs>
  )
}
