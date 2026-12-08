import { categories, cartTotals, localities } from '@lastcart/shared'
import * as Location from 'expo-location'
import { useRouter } from 'expo-router'
import { ArrowUpRight, ChevronDown, Search, SlidersHorizontal } from './icons'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import { AccountPanel } from './account'
import { liveRadar, RadarMap } from './radar-map'
import { connected, useDeals } from './api'
import { OrderSheet, PickupHistory, PickupUpdates, ReportListing, useReserveShop } from './pickup'
import { dateLabel, deals, money } from './demo'
import { Hero } from './hero'
import { previewMap } from './illustrations'
import { useShop } from './state'
import { color, fonts } from './theme'
import { Button, Label, ProductCard, ProductImage, Sheet } from './ui'

const defaultFilters = { maxDistance: Infinity, minDiscount: 0, sort: 'nearby' }

function Header({ openLocation }) {
  const locality = useShop(state => state.locality)
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <Label display size={18} tone={color.black} style={styles.mark}>LC</Label>
        <Label display size={29}>LASTCART</Label>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Pickup location, ${locality}`}
        onPress={openLocation} style={{ alignItems: 'flex-end', justifyContent: 'center', minHeight: 44 }}>
        <Label size={9} tone={color.muted}>PICKUP LOCATION</Label>
        <View style={styles.row}><Label bold>{locality}</Label><ChevronDown size={13} color={color.acid} /></View>
      </Pressable>
    </View>
  )
}

function Empty({ title, text }) {
  return <View style={styles.empty}><Label size={34} display>{title}</Label><Label tone={color.muted}>{text}</Label></View>
}

function useMarketSheet() {
  const [sheet, setSheet] = useState(null)
  return { sheet, setSheet, close: () => setSheet(null) }
}

function MarketSheet({ sheet, close }) {
  const locality = useShop(state => state.locality)
  const setLocality = useShop(state => state.setLocality)
  const saved = useShop(state => state.saved)
  const cart = useShop(state => state.cart)
  const change = useShop(state => state.change)
  const toggle = useShop(state => state.toggleSaved)
  if (!sheet) return null
  if (sheet === 'location') return (
    <Sheet title="PICKUP LOCATION" close={close}>
      {localities.map(city => <Button key={city} selected={city === locality}
        onPress={() => { setLocality(city); close() }}>{city}</Button>)}
    </Sheet>
  )
  const deal = sheet
  return (
    <Sheet title={deal.name.toUpperCase()} close={close}>
      <View style={{ height: 190 }}><ProductImage deal={deal} /></View>
      <Label>{deal.brand} · {deal.shop} · {deal.locality} · {deal.distance.toFixed(1)} km</Label>
      <View style={styles.row}>
        <Label size={40} display tone={color.acid}>{money(deal.pricePaise)}</Label>
        <Label tone={color.muted} style={styles.strike}>{money(deal.originalPaise)}</Label>
      </View>
      <Label tone={color.orange}>{dateLabel(deal)}{deal.shopId ? '' : ' · Sample batch date'}</Label>
      <Label tone={color.muted}>Pickup at {deal.shop}. {deal.shopId ? 'Pay at the shop when you collect your order.' : 'This sample listing has no confirmed pickup window.'}</Label>
      <Label>{deal.stock} available{deal.shopId ? '' : ' in demo stock'}</Label>
      <Button primary disabled={(cart[deal.id] ?? 0) >= deal.stock} onPress={() => change(deal, 1)}>
        {(cart[deal.id] ?? 0) >= deal.stock ? 'ALL AVAILABLE STOCK IN CART' : 'ADD TO CART'}
      </Button>
      <Button onPress={() => toggle(deal)}>{saved.includes(deal.id) ? 'REMOVE FROM SAVED' : 'SAVE DEAL'}</Button>
      {deal.shopId && <ReportListing key={deal.id} batchId={deal.id} />}
    </Sheet>
  )
}

export function Explore() {
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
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

  const feed = useDeals(locality, category, debounced, filters)
  const data = feed.data?.pages.flatMap(page => page.items) ?? []

  const header = (
    <View>
      <View className="border" style={styles.search}>
        <Search size={19} color={color.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search anything nearby…"
          accessibilityLabel="Search products" placeholderTextColor={color.muted} autoCorrect={false} returnKeyType="search"
          style={styles.input} />
        <Pressable style={styles.hit} onPress={() => setFilterOpen(true)} accessibilityRole="button" accessibilityLabel="Filters">
          <SlidersHorizontal size={19} color={color.acid} />
        </Pressable>
      </View>
      {query.trim() === '' && (
        <Hero onExplore={() => {
          setCategory('All')
          setFilters(defaultFilters)
          list.current?.scrollToOffset({ offset: dealOffset.current, animated: !reduced })
        }} />
      )}
      <View onLayout={event => { dealOffset.current = event.nativeEvent.layout.y }} style={styles.section}>
        <Label bold size={10} tone={color.acid}>{locality.toUpperCase()}{connected ? '' : ' / DEMO DEALS'}</Label>
        <Label display size={42}>{query ? 'SEARCH RESULTS' : 'THE LOCAL DROP'}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {categories.map(item => <Button key={item} selected={item === category} onPress={() => setCategory(item)}>{item}</Button>)}
        </ScrollView>
      </View>
    </View>
  )

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.black }}>
      <Header openLocation={() => setSheet('location')} />
      <FlatList ref={list} data={data} numColumns={2} keyExtractor={item => item.id}
        ListHeaderComponent={header} columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <View style={{ flex: 1, maxWidth: '49%' }}><ProductCard deal={item} index={index} onOpen={setSheet} /></View>
        )}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage()
        }}
        ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={color.acid} /> :
          feed.isFetchNextPageError ? <Button onPress={() => feed.fetchNextPage()}>RETRY MORE DEALS</Button> : null}
        ListEmptyComponent={feed.isPending ? <ActivityIndicator color={color.acid} /> :
          feed.isError ? <Button onPress={() => feed.refetch()}>RETRY DEALS</Button> :
          <Empty title="NO MATCHES" text="Try another search, category or filter." />}
      />
      <MarketSheet sheet={sheet} close={close} />
      {filterOpen && <Sheet title="FILTER DEALS" close={() => setFilterOpen(false)}>
        <Label bold>Distance</Label>
        <View style={styles.chips}>{[0.5, 1, 5, Infinity].map(distance => (
          <Button key={distance} selected={distance === filters.maxDistance}
            onPress={() => setFilters({ ...filters, maxDistance: distance })}>{distance === Infinity ? 'Any' : `${distance} km`}</Button>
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

function MarketPage({ title, children, openLocation }) {
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.black }}>
    <Header openLocation={openLocation} />
    <ScrollView contentContainerStyle={styles.content}>
      <Label display size={53} style={{ marginBottom: 12 }}>{title}</Label>
      {children}
    </ScrollView>
  </SafeAreaView>
}

export function Saved() {
  const { sheet, setSheet, close } = useMarketSheet()
  const saved = useShop(state => state.saved)
  const listings = useShop(state => state.listings)
  const items = connected
    ? saved.map(id => listings[id]).filter(deal => deal?.shopId)
    : deals.filter(item => saved.includes(item.id))
  return <>
    <MarketPage title="SAVED DEALS" openLocation={() => setSheet('location')}>
      {items.length === 0 ? <Empty title="NOTHING SAVED YET" text="Tap the heart on any deal to find it here." /> :
        <View style={styles.savedGrid}>{items.map((item, index) =>
          <View style={{ width: '48%' }} key={item.id}><ProductCard deal={item} index={index} onOpen={setSheet} /></View>)}</View>}
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} />
  </>
}

export function Cart() {
  const { sheet, setSheet, close } = useMarketSheet()
  const cart = useShop(state => state.cart)
  const change = useShop(state => state.change)
  const [review, setReview] = useState(false)
  const [order, setOrder] = useState(null)
  const [busyShop, setBusyShop] = useState(null)
  const listings = useShop(state => state.listings)
  const checkout = useReserveShop(setOrder)
  const available = connected ? Object.values(listings).filter(deal => deal.shopId) : deals
  const lines = available.filter(deal => cart[deal.id] > 0).map(deal => ({ deal, quantity: cart[deal.id] }))
  const groups = lines.reduce((result, line) => {
    const key = line.deal.shopId ?? `${line.deal.shop} · ${line.deal.locality}`
    if (!result.has(key)) result.set(key, [])
    result.get(key).push(line)
    return result
  }, new Map())
  const totals = cartTotals(lines)

  return <>
    <MarketPage title="YOUR CART" openLocation={() => setSheet('location')}>
      {lines.length === 0 ? <Empty title="CART IS EMPTY" text="Choose a deal and add it to your cart." /> : <>
        {[...groups].map(([shop, items]) => <View key={shop} style={styles.block}>
          <Label bold tone={color.acid}>{items[0].deal.shop} · {items[0].deal.locality}</Label>
          {items.map(({ deal, quantity }) => (
            <View key={deal.id} style={styles.cartLine}>
              <Pressable style={{ flex: 1, minHeight: 44 }} onPress={() => setSheet(deal)} accessibilityRole="button">
                <Label bold>{deal.name}</Label><Label tone={color.muted}>{money(deal.pricePaise * quantity)}</Label>
              </Pressable>
              <Button label={`Remove one ${deal.name}`} onPress={() => change(deal, -1)}>−</Button>
              <Label bold>{quantity}</Label>
              <Button label={`Add one ${deal.name}`} disabled={quantity >= deal.stock} onPress={() => change(deal, 1)}>+</Button>
            </View>
          ))}
          {connected && <Button primary disabled={checkout.isPending} onPress={() => {
            setBusyShop(shop)
            checkout.mutate(items)
          }}>{checkout.isPending && busyShop === shop ? 'RESERVING…' : 'RESERVE FOR PICKUP'}</Button>}
          {checkout.isError && busyShop === shop && <Label tone={color.orange}>
            {checkout.error.status === 409 ? 'Stock changed. Update your cart and try again.' : 'Reservation could not be confirmed. Retry to check the same request.'}
          </Label>}
        </View>)}
        <View style={styles.block}>
          <Label display tone={color.acid} size={38}>{money(totals.subtotal)}</Label>
          <Label>Potential savings {money(totals.savings)}</Label>
          {!connected && <Button primary onPress={() => setReview(true)}>REVIEW DEMO CART</Button>}
        </View>
      </>}
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} />
    {order && <OrderSheet order={order} close={() => setOrder(null)} />}
    {review && <Sheet title="PICKUP PREVIEW" close={() => setReview(false)}>
      <Label>{lines.reduce((sum, line) => sum + line.quantity, 0)} items across {groups.size} pickup locations.</Label>
      <Label>Estimated total {money(totals.subtotal)}.</Label>
      <Label tone={color.muted}>Reservations open when live stores join LastCart.</Label>
      <Button primary onPress={() => setReview(false)}>BACK TO CART</Button>
    </Sheet>}
  </>
}

const pickupCenters = [
  ['Thane West', 19.2183, 72.9781], ['Mumbai', 19.076, 72.8777], ['Navi Mumbai', 19.033, 73.0297],
]

export function Radar() {
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
  const [store, setStore] = useState(null)
  const [map, setMap] = useState(true)
  const [position, setPosition] = useState(null)
  const [finding, setFinding] = useState(false)
  const [locationStatus, setLocationStatus] = useState('')
  const setLocality = useShop(state => state.setLocality)
  async function locate() {
    setFinding(true)
    setLocationStatus('')
    try {
      const grant = await Location.requestForegroundPermissionsAsync()
      if (!grant.granted) {
        setLocationStatus('Choose a pickup area using the location selector.')
        return
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      const scale = Math.cos(coords.latitude * Math.PI / 180)
      const distance = ([, lat, lon]) => Math.hypot(lat - coords.latitude, (lon - coords.longitude) * scale)
      const closest = [...pickupCenters].sort((left, right) => distance(left) - distance(right))[0]
      if (distance(closest) > 0.35) {
        setLocationStatus('You are outside the current pickup area. Choose a supported locality to browse.')
        return
      }
      setLocality(closest[0])
      setPosition({ locality: closest[0], coordinates: [coords.longitude, coords.latitude] })
      setStore(null)
    } catch { setLocationStatus('Could not determine your location. Choose a pickup area manually.') }
    finally { setFinding(false) }
  }
  const feed = useDeals(locality)
  const nearby = feed.data?.pages.flatMap(page => page.items) ?? []
  const groups = [...new Map(nearby.map(item => [
    item.shopId ?? item.shop, { id: item.shopId ?? item.shop, name: item.shop, coordinates: [item.longitude, item.latitude] },
  ])).values()]
  const matchesShop = (item, id) => (item.shopId ?? item.shop) === id
  const pinStyles = [{ top: '25%', left: '60%' }, { top: '47%', left: '24%' }, { top: '68%', left: '52%' }]
  return <>
    <MarketPage title="DEAL RADAR" openLocation={() => setSheet('location')}>
      <View style={styles.chips}>
        <Button selected={map} onPress={() => setMap(true)}>Map preview</Button>
        <Button selected={!map} onPress={() => setMap(false)}>Store list</Button>
      </View>
      <View style={{ marginTop: 8, marginBottom: 8 }}>
        <Button disabled={finding} onPress={locate}>{finding ? 'FINDING LOCATION…' : 'USE MY LOCATION'}</Button>
        {locationStatus ? <Label tone={color.muted}>{locationStatus}</Label> : null}
      </View>
      {map && liveRadar && connected && <RadarMap shops={groups} locality={locality} position={position?.locality === locality ? position.coordinates : null} selected={store} select={setStore} />}
      {map && !(liveRadar && connected) && <View style={styles.map}>
        <SvgXml xml={previewMap} width="100%" height="100%" />
        {groups.slice(0, pinStyles.length).map(({ id, name }, index) => <View key={id} style={[styles.pin, pinStyles[index]]}>
          <Button selected={store === id} label={`See ${name} deals`} onPress={() => setStore(id)}>{nearby.filter(item => matchesShop(item, id)).length} deals</Button>
        </View>)}
      </View>}
      <Label tone={color.muted} style={{ marginVertical: 10 }}>{liveRadar && connected ? 'Nearby stores' : 'Illustrated map'} · {locality}</Label>
      {feed.isPending && <ActivityIndicator color={color.acid} />}
      {feed.isError && <Button onPress={() => feed.refetch()}>RETRY STORES</Button>}
      {feed.hasNextPage && <Button onPress={() => feed.fetchNextPage()}>MORE STORES</Button>}
      {groups.map(({ id, name }) => <Pressable key={id} accessibilityRole="button" onPress={() => setStore(store === id ? null : id)} style={styles.store}>
        <Label bold>{name}</Label><ArrowUpRight size={18} color={color.acid} />
      </Pressable>)}
      {store && <View style={styles.savedGrid}>{nearby.filter(item => matchesShop(item, store)).map((item, index) =>
        <View style={{ width: '48%' }} key={item.id}><ProductCard deal={item} index={index} onOpen={setSheet} /></View>)}</View>}
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} />
  </>
}

export function Profile() {
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
  const router = useRouter()
  const [order, setOrder] = useState(null)
  return <>
    <MarketPage title="YOUR PROFILE" openLocation={() => setSheet('location')}>
      <View style={styles.block}>
        <Label bold tone={color.acid}>GUEST PROFILE</Label>
        <Label bold>Pickup history</Label>
        <PickupHistory onOrder={setOrder} />
        <PickupUpdates />
        <AccountPanel />
        <Button onPress={() => setSheet('location')}>Pickup location · {locality}</Button>
        <Button onPress={() => router.navigate('/saved')}>VIEW SAVED DEALS</Button>
      </View>
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} />
    {order && <OrderSheet order={order} close={() => setOrder(null)} />}
  </>
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 17, minHeight: 64, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', borderBottomWidth: 1, borderColor: color.line },
  mark: { backgroundColor: color.acid, width: 29, height: 29, textAlign: 'center', textAlignVertical: 'center', lineHeight: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  content: { padding: 16, paddingBottom: 24 },
  search: { height: 48, marginBottom: 14, paddingLeft: 11, flexDirection: 'row', alignItems: 'center', gap: 8, borderColor: color.line, borderWidth: 1, backgroundColor: color.panel },
  input: { flex: 1, color: color.ivory, fontFamily: fonts.body, paddingVertical: 0, height: 46 },
  hit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 6 },
  section: { paddingTop: 16, paddingBottom: 12, gap: 5 },
  columns: { gap: 9, marginBottom: 9 },
  empty: { minHeight: 160, justifyContent: 'center', alignItems: 'center', padding: 12, gap: 7 },
  strike: { textDecorationLine: 'line-through' },
  savedGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  block: { borderWidth: 1, borderColor: color.line, backgroundColor: color.panel, padding: 13, gap: 9, marginBottom: 12 },
  cartLine: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderColor: color.line, paddingVertical: 8, gap: 8 },
  map: { marginTop: 12, height: 280, overflow: 'hidden', borderColor: color.line, borderWidth: 1 },
  pin: { position: 'absolute', backgroundColor: color.black },
  store: { minHeight: 48, borderBottomWidth: 1, borderColor: color.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
})
