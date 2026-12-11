import { categories } from '@lastcart/shared'
import { useQuery } from '@tanstack/react-query'
import * as Location from 'expo-location'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Bell, Clock, Compass, Heart, List, Map, Search, ShoppingBag, SlidersHorizontal } from './icons'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AccountPanel, ProfileCard, ProfileRow, ProfileSectionLabel } from './account'
import { RadarMap } from './radar-map'
import { connected, pickupPreferences, reservations, useDeals, useNearbyShops, useSavedDeals } from './api'
import { OrderSheet, PickupHistory, PickupUpdates, ReportListing } from './pickup'
import { dateLabel, deals, money } from './demo'
import { Hero } from './hero'
import { useShop } from './state'
import { PlaceSearch } from './place-search'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'
import { BrandLockup, Button, ContactShop, ExpiryCountdown, Label, ProductCard, ProductImage, Sheet } from './ui'

const defaultFilters = { maxDistance: Infinity, minDiscount: 0, sort: 'nearby' }

function Header() {
  const styles = getStyles(useTheme())
  return <View style={styles.header}>
    <BrandLockup />
  </View>
}

function Empty({ title, text }) {
  const color = useTheme()
  const styles = getStyles(color)
  return <View style={styles.empty}><Label size={34} display>{title}</Label><Label tone={color.muted}>{text}</Label></View>
}

function useMarketSheet() {
  const [sheet, setSheet] = useState(null)
  return { sheet, setSheet, close: () => setSheet(null) }
}

function MarketSheet({ sheet, close, open }) {
  const color = useTheme()
  const styles = getStyles(color)
  const saved = useShop(state => state.saved)
  const toggle = useShop(state => state.toggleSaved)
  if (!sheet) return null
  if (sheet.reportBatchId) return <Sheet title="REPORT A PROBLEM" close={close}>
    <ReportListing key={sheet.reportBatchId} batchId={sheet.reportBatchId} close={close} />
  </Sheet>
  const deal = sheet
  return (
    <Sheet title={deal.name.toUpperCase()} close={close}>
      <View style={{ height: 190, overflow: 'hidden' }}><ProductImage deal={deal} /></View>
      <Label>{deal.brand} · {deal.shop} · {deal.locality} · {deal.distance.toFixed(1)} km</Label>
      <View style={styles.row}>
        <Label size={40} display tone={color.acid}>{money(deal.pricePaise)}</Label>
        <Label tone={color.muted} style={styles.strike}>{money(deal.originalPaise)}</Label>
      </View>
      <ExpiryCountdown deal={deal} />
      <Label tone={color.orange}>{dateLabel(deal)}{deal.shopId ? '' : ' · Sample batch date'}</Label>
      <Label tone={color.muted}>Pickup at {deal.shop}. {deal.shopId ? 'Buy in store. Stock may change before you arrive.' : 'This sample listing has no confirmed pickup window.'}</Label>
      {deal.description ? <Label>{deal.description}</Label> : null}
      {deal.notes ? <Label tone={color.muted}>Shop notes · {deal.notes}</Label> : null}
      <Label>{deal.stock} available{deal.shopId ? '' : ' in demo stock'}</Label>
      {deal.shopAddress ? <Label tone={color.muted}>{deal.shopAddress}</Label> : null}
      <ContactShop phone={deal.shopPhone} />
      <Button onPress={() => toggle(deal)}>{saved.includes(deal.id) ? 'REMOVE FROM SAVED' : 'SAVE DEAL'}</Button>
      {deal.shopId && <Button onPress={() => open({ reportBatchId: deal.id })}>Report</Button>}
    </Sheet>
  )
}

export function Explore() {
  const color = useTheme()
  const styles = getStyles(color)
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
  const place = useShop(state => state.place)
  const radius = useShop(state => state.radius)
  const setRadius = useShop(state => state.setRadius)
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [filters, setFilters] = useState(defaultFilters)
  const [filterOpen, setFilterOpen] = useState(false)
  const list = useRef(null)
  const dealOffset = useRef(0)
  const reduced = useReducedMotion()

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250)
    return () => clearTimeout(timer)
  }, [query])

  const feed = useDeals(locality, category, debounced, { ...filters, maxDistance: radius }, undefined, place?.coordinates)
  const data = feed.data?.pages.flatMap(page => page.items) ?? []
  const hasDealFilters = Boolean(debounced.trim()) || category !== 'All' || filters.minDiscount > 0

  const header = (
    <View>
      <PlaceSearch />
      <View style={styles.search}>
        <Search size={19} color={color.input.hint} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search anything nearby…"
          accessibilityLabel="Search products" placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" autoCorrect={false} returnKeyType="search"
          style={styles.input} />
        <Pressable style={styles.hit} onPress={() => setFilterOpen(true)} accessibilityRole="button" accessibilityLabel="Filters">
          <SlidersHorizontal size={19} color={color.input.accent} />
        </Pressable>
      </View>
      {query.trim() === '' && (
        <Hero paused={Boolean(sheet) || filterOpen} onExplore={() => {
          setCategory('All')
          setFilters(defaultFilters)
          list.current?.scrollToOffset({ offset: dealOffset.current, animated: !reduced })
        }} />
      )}
      <View onLayout={event => { dealOffset.current = event.nativeEvent.layout.y }} style={styles.section}>
        <Label bold size={10} tone={color.acid}>{radius} KM RADIUS{connected ? '' : ' / DEMO DEALS'}</Label>
        <Label display size={42}>{query ? 'SEARCH RESULTS' : 'THE LOCAL DROP'}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {categories.map(item => <Button key={item} selected={item === category} onPress={() => setCategory(item)}>{item}</Button>)}
        </ScrollView>
      </View>
    </View>
  )

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
      <Header />
      <FlatList ref={list} data={data} numColumns={2} keyExtractor={item => item.id}
        ListHeaderComponent={header} columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <View style={{ flex: 1, maxWidth: '49%' }}><ProductCard deal={item} index={index} onOpen={setSheet} onReport={setSheet} /></View>
        )}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage()
        }}
        ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={color.acid} /> :
          feed.isFetchNextPageError ? <Button onPress={() => feed.fetchNextPage()}>RETRY MORE DEALS</Button> : null}
        ListEmptyComponent={feed.isPending ? <ActivityIndicator color={color.acid} /> :
          feed.isError ? <Button onPress={() => feed.refetch()}>RETRY DEALS</Button> :
          hasDealFilters
            ? <Empty title="NO DEALS FOUND" text="No deals match your search or filters in this area." />
            : <Empty title="NO DEALS LISTED YET" text="Shops in this area haven’t listed any deals yet. Check back for new listings." />}
      />
      <MarketSheet sheet={sheet} close={close} open={setSheet} />
      {filterOpen && <Sheet title="FILTER DEALS" close={() => setFilterOpen(false)}>
        <Label bold>Distance</Label>
        <View style={styles.chips}>{[3, 10, 25].map(distance => (
          <Button key={distance} selected={distance === radius}
            onPress={() => setRadius(distance)}>{distance} km</Button>
        ))}</View>
        <Label bold>Minimum discount</Label>
        <View style={styles.chips}>{[0, 40, 50, 60].map(percent => (
          <Button key={percent} selected={percent === filters.minDiscount}
            onPress={() => setFilters({ ...filters, minDiscount: percent })}>{percent}%</Button>
        ))}</View>
        <Label bold>Sort by</Label>
        <View style={styles.chips}>{['nearby', 'price', 'discount'].map(sort => (
          <Button key={sort} selected={sort === filters.sort} onPress={() => setFilters({ ...filters, sort })}>{sort}</Button>
        ))}</View>
        <Button primary onPress={() => setFilterOpen(false)}>SHOW DEALS</Button>
      </Sheet>}
    </SafeAreaView>
  )
}

function MarketPage({ title, children }) {
  const color = useTheme()
  const styles = getStyles(color)
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
    <Header />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label display size={53} style={{ marginBottom: 12 }}>{title}</Label>
      {children}
    </ScrollView>
  </SafeAreaView>
}

export function Saved() {
  const router = useRouter()
  const { fromProfile } = useLocalSearchParams()
  const color = useTheme()
  const styles = getStyles(color)
  const { sheet, setSheet, close } = useMarketSheet()
  const saved = useShop(state => state.saved)
  const query = useSavedDeals(saved.filter(id => !id.startsWith('demo-')))
  const items = connected ? query.data ?? [] : deals.filter(item => saved.includes(item.id))
  return <>
    <MarketPage title="SAVED DEALS">
      {fromProfile === '1' && <Button onPress={() => router.navigate('/profile')}>‹ Back to Profile</Button>}
      {connected && saved.some(id => !id.startsWith('demo-')) && query.isPending ? <ActivityIndicator color={color.acid} /> :
        connected && query.isError ? <Button onPress={() => query.refetch()}>Retry saved deals</Button> :
        items.length === 0 ? <Empty title={saved.length ? 'NO ACTIVE SAVED DEALS' : 'NOTHING SAVED YET'}
          text={saved.length ? 'Saved deals appear here while they’re available.' : 'Tap the heart on any deal to find it here.'} /> :
        <View style={styles.savedGrid}>{items.map((item, index) =>
          <View style={{ width: '48%' }} key={item.id}><ProductCard deal={item} index={index} onOpen={setSheet} onReport={setSheet} /></View>)}</View>}
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} open={setSheet} />
  </>
}

const pickupCenters = {
  'Thane West': [72.9781, 19.2183],
  Mumbai: [72.8777, 19.076],
  'Navi Mumbai': [73.0297, 19.033],
}
const emptyShops = []

function RadarShop({ shop, onOpen }) {
  const color = useTheme()
  const styles = getStyles(color)
  const feed = useDeals(shop.locality, 'All', '', { ...defaultFilters, discounted: true }, shop.id)
  const items = feed.data?.pages.flatMap(page => page.items) ?? []
  return <View style={{ gap: 10 }}>
    {feed.isPending && <ActivityIndicator color={color.acid} />}
    {feed.isError && <Button onPress={() => feed.refetch()}>Retry shop deals</Button>}
    {feed.isSuccess && !items.length && <Label tone={color.muted}>No active deals at this shop.</Label>}
    <View style={styles.savedGrid}>{items.map((item, index) =>
      <View style={{ width: '48%' }} key={item.id}><ProductCard deal={item} index={index} onOpen={onOpen} onReport={onOpen} /></View>)}</View>
    {feed.hasNextPage && <Button disabled={feed.isFetchingNextPage} onPress={() => feed.fetchNextPage()}>More deals</Button>}
  </View>
}

export function Radar() {
  const color = useTheme()
  const styles = getStyles(color)
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
  const [selected, setSelected] = useState(null)
  const [showMap, setShowMap] = useState(false)
  const place = useShop(state => state.place)
  const setPlace = useShop(state => state.setPlace)
  const radius = useShop(state => state.radius)
  const setRadius = useShop(state => state.setRadius)
  const [finding, setFinding] = useState(false)
  const [locationStatus, setLocationStatus] = useState('')
  const center = place?.coordinates ?? pickupCenters[locality] ?? pickupCenters['Thane West']
  const nearby = useNearbyShops(center, radius)
  const shops = nearby.data?.items ?? emptyShops
  const store = shops.find(shop => shop.id === selected)

  async function locate() {
    setFinding(true)
    setLocationStatus('')
    let timeout
    try {
      const grant = await Location.requestForegroundPermissionsAsync()
      if (!grant.granted) {
        setLocationStatus('Location access is off. Allow it in Settings or search for an address.')
        return
      }
      if (!await Location.hasServicesEnabledAsync()) {
        setLocationStatus('Turn on Location Services on your phone and try again.')
        return
      }
      const { coords } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('location_timeout')), 15000) }),
      ])
      setPlace({ label: 'Current location', coordinates: [coords.longitude, coords.latitude], gps: true })
      setSelected(null)
      if (coords.accuracy != null && coords.accuracy > 100) {
        setLocationStatus('Your phone returned an approximate location. Enable precise location for closer results.')
      }
    } catch {
      setLocationStatus('Could not get your location. Try outdoors or search for an address.')
    } finally {
      clearTimeout(timeout)
      setFinding(false)
    }
  }

  return <>
    <MarketPage title="DEAL RADAR">
      <ProfileSectionLabel>SEARCH AREA</ProfileSectionLabel>
      <View style={styles.radarSection}>
        <PlaceSearch />
        <ProfileCard>
          <ProfileRow Icon={Compass} disabled={finding} onPress={locate}
            subtitle={locationStatus || (place?.gps ? 'Searching around your current location' : undefined)}>
            {finding ? 'Finding your location…' : 'Use my location'}
          </ProfileRow>
          <View style={styles.radarRadius}>
            <ProfileSectionLabel>SEARCH RADIUS</ProfileSectionLabel>
            <View style={styles.radarToggle}>
              {[3, 10, 25].map(km => <Pressable key={km} accessibilityRole="button"
                accessibilityState={{ selected: radius === km }} onPress={() => {
                  setRadius(km)
                  setSelected(null)
                }} style={styles.radarOption}>
                <View style={[styles.radarChip, radius === km && styles.radarChipActive]}>
                  <Label bold tone={radius === km ? onAccent : color.text}>{km} km</Label>
                </View>
              </Pressable>)}
            </View>
          </View>
        </ProfileCard>
      </View>
      <View style={styles.radarSection}>
        <ProfileSectionLabel>NEARBY DEALS</ProfileSectionLabel>
        <ProfileCard>
          <ProfileRow Icon={showMap ? List : Map} onPress={() => setShowMap(value => !value)}
            subtitle={nearby.isSuccess ? `${shops.length} ${shops.length === 1 ? 'shop' : 'shops'} within ${radius} km` : undefined}>
            {showMap ? 'Back to shop list' : 'Open map'}
          </ProfileRow>
        </ProfileCard>
        {showMap && <RadarMap center={center} radius={radius} shops={shops} showPosition={Boolean(place?.gps)} select={setSelected} />}
        {!connected && <ProfileCard><Label tone={color.muted} style={styles.radarMessage}>Connect to LastCart to see verified shop locations.</Label></ProfileCard>}
        {connected && nearby.isPending && <ProfileCard><ActivityIndicator style={styles.radarMessage} color={color.acid} accessibilityLabel="Loading nearby shops" /></ProfileCard>}
        {nearby.isError && <ProfileCard><ProfileRow Icon={Search} onPress={() => nearby.refetch()}>Could not load shops. Retry</ProfileRow></ProfileCard>}
        {nearby.isSuccess && !shops.length && <ProfileCard>
          <View style={styles.radarEmpty}>
            <View style={styles.radarEmptyIcon}><ShoppingBag size={21} color={color.acid} /></View>
            <View style={styles.radarEmptyText}>
              <Label bold>No shops with active discounts</Label>
              <Label size={12} tone={color.muted}>Try a wider radius or search a different address.</Label>
            </View>
          </View>
        </ProfileCard>}
        {(showMap ? (store ? [store] : emptyShops) : shops).map(shop => <ProfileCard key={shop.id}>
          <ProfileRow Icon={ShoppingBag} detail={`${shop.distance.toFixed(1)} km`}
            subtitle={`${shop.locality} · ${shop.dealCount} active ${shop.dealCount === 1 ? 'deal' : 'deals'}`}
            onPress={() => setSelected(store?.id === shop.id ? null : shop.id)}>
            {shop.name}
          </ProfileRow>
          {store?.id === shop.id && <View style={{ padding: 12 }}>
            <RadarShop shop={store} onOpen={setSheet} />
          </View>}
        </ProfileCard>)}
      </View>
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} open={setSheet} />
  </>
}

export function Profile() {
  const color = useTheme()
  const styles = getStyles(color)
  const { sheet, setSheet, close } = useMarketSheet()
  const appearance = useShop(state => state.appearance)
  const setAppearance = useShop(state => state.setAppearance)
  const savedCount = useShop(state => Object.values(state.listings).filter(deal => state.saved.includes(deal.id) && (!connected || deal.shopId)).length)
  const history = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected })
  const preferences = useQuery({ queryKey: ['pickup-preferences'], queryFn: pickupPreferences, enabled: connected })
  const collected = history.data?.items.filter(item => item.status === 'collected')
  const savings = collected?.reduce((sum, order) => sum + order.items.reduce(
    (orderSum, item) => orderSum + (item.originalPaise - item.pricePaise) * item.quantity, 0), 0)
  const router = useRouter()
  const [order, setOrder] = useState(null)
  return <>
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
      <View style={styles.profileHeader}>
        <BrandLockup compact />
        <ProfileSectionLabel>PROFILE</ProfileSectionLabel>
      </View>
      <ScrollView contentContainerStyle={styles.profileContent} keyboardShouldPersistTaps="handled">
        <AccountPanel completed={collected?.length} savings={savings}>
          <ProfileSectionLabel>SEARCH AREA</ProfileSectionLabel>
          <PlaceSearch />
          <ProfileSectionLabel>ACTIVITY &amp; PREFERENCES</ProfileSectionLabel>
          <ProfileCard>
            <ProfileRow Icon={Heart} subtitle={`${savedCount} ${savedCount === 1 ? 'deal' : 'deals'} saved`} onPress={() => router.navigate({ pathname: '/saved', params: { fromProfile: '1' } })}>Saved deals</ProfileRow>
            <ProfileRow Icon={Clock} divided subtitle={collected ? `${collected.length} completed` : 'View your reservations'}
              onPress={() => setSheet('history')}>Pickup history</ProfileRow>
            <ProfileRow Icon={Bell} divided subtitle={preferences.data ? (preferences.data.pickupUpdates ? 'Updates enabled' : 'Updates off') : undefined}
              onPress={() => setSheet('updates')}>Pickup update preferences</ProfileRow>
            <ProfileRow Icon={SlidersHorizontal} divided subtitle={appearanceLabels[appearance]}
              onPress={() => setSheet('appearance')}>Preferences</ProfileRow>
            <ProfileRow Icon={List} divided onPress={() => {
              const origin = process.env.EXPO_PUBLIC_API_URL || 'https://lastcart.arush-kshatriya.workers.dev'
              void Linking.openURL(origin.replace(/\/$/, '') + '/terms').catch(() => {})
            }}>Marketplace terms</ProfileRow>
          </ProfileCard>
        </AccountPanel>
      </ScrollView>
    </SafeAreaView>
    {sheet === 'appearance' && <Sheet title="PREFERENCES" backLabel="Back to Profile" close={close}>
      <Label bold>Appearance</Label>
      <ProfileCard>
        {Object.entries(appearanceLabels).map(([value, label], index) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === appearance }}
            onPress={() => setAppearance(value)}>
            <View style={[styles.appearanceRow, index > 0 && styles.appearanceDivider]}>
              <Label bold>{label}</Label>
              <View style={[styles.radio, value === appearance && styles.radioSelected]}>
                {value === appearance && <View style={styles.radioDot} />}
              </View>
            </View>
          </Pressable>
        ))}
      </ProfileCard>
    </Sheet>}
    {sheet === 'history' && <Sheet title="PICKUP HISTORY" backLabel="Back to Profile" close={close}>
      <PickupHistory onOrder={item => { close(); setOrder(item) }} />
    </Sheet>}
    {sheet === 'updates' && <Sheet title="PICKUP UPDATE PREFERENCES" backLabel="Back to Profile" close={close}>
      {preferences.data ? <PickupUpdates /> : <Label tone={color.muted}>{connected ? 'Pickup preferences are unavailable right now.' : 'Connect to LastCart to manage updates.'}</Label>}
      {connected && preferences.isError && <Button onPress={() => preferences.refetch()}>Retry</Button>}
    </Sheet>}
    {order && <OrderSheet order={order} backLabel="Back to pickup history" close={() => { setOrder(null); setSheet('history') }} />}
  </>
}

const appearanceLabels = { dark: 'Dark mode', light: 'Light mode', system: 'Same as system' }

const getStyles = themedStyles(color => StyleSheet.create({
  appearanceRow: { minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  appearanceDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  radio: { width: 20, height: 20, borderRadius: 10, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { backgroundColor: accentFill },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: onAccent },
  profileHeader: { minHeight: 54, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  profileContent: { paddingHorizontal: 15, paddingTop: 20, paddingBottom: 30, gap: 13 },
  header: { paddingHorizontal: 17, minHeight: 64, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', borderBottomWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  content: { padding: 16, paddingBottom: 24 },
  search: { height: 48, marginBottom: 14, paddingLeft: 11, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, backgroundColor: color.input.fill },
  input: { flex: 1, color: color.input.text, fontFamily: fonts.body, paddingVertical: 0, height: 46 },
  hit: { width: 44, height: 44, backgroundColor: color.buttonFill, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 6 },
  section: { paddingTop: 16, paddingBottom: 12, gap: 5 },
  columns: { gap: 9, marginBottom: 9 },
  empty: { minHeight: 160, justifyContent: 'center', alignItems: 'center', padding: 12, gap: 7 },
  strike: { textDecorationLine: 'line-through' },
  savedGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  block: { borderWidth: 1, borderColor: color.line, backgroundColor: color.panel, padding: 13, gap: 9, marginBottom: 12 },
  radarSection: { gap: 9, marginTop: 10, marginBottom: 16 },
  radarRadius: { paddingHorizontal: 14, paddingVertical: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  radarToggle: { flexDirection: 'row', gap: 6, borderRadius: 12, backgroundColor: color.background, padding: 4 },
  radarOption: { flex: 1, minWidth: 0 },
  radarChip: { minHeight: 44, padding: 5, borderRadius: 8, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  radarChipActive: { backgroundColor: accentFill },
  radarMessage: { padding: 14 },
  radarEmpty: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  radarEmptyIcon: { width: 37, height: 37, borderRadius: 10, backgroundColor: color.accentSurface, alignItems: 'center', justifyContent: 'center' },
  radarEmptyText: { flex: 1, gap: 3 },
}))
