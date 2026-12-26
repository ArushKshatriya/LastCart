import { categories, dietaryOptions, savingsPercent, shopOpenState } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Crypto from 'expo-crypto'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { Bell, ChevronLeft, Clock, Compass, Flag, Heart, List, Map, MapPin, Package, ScanLine, Search, Share2, ShieldCheck, ShoppingBag, SlidersHorizontal, Store, X, Zap } from './icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, FlatList, KeyboardAvoidingView, Linking, Modal, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { AccountPanel, ProfileCard, ProfileRow, ProfileSectionLabel } from './account'
import { RadarMap } from './radar-map'
import { capabilities, connected, customerStats, deleteCravingAlert, pickupPreferences, reservation, reservations, reserveOrder, saveCravingAlert, unfollowShop, useCravingAlerts, useDeal, useDeals, useFollowedShops, useNearbyShops, useRelatedDeals, useSavedDeals, useShopSummary } from './api'
import { privacyUrl, termsUrl } from './config'
import { OrderSheet, PickupHistory, PickupUpdates, RecentOrdersPreview, ReportListing } from './pickup'
import { dateLabel, deals, money } from './demo'
import { hapticLight, hapticMedium, hapticSelect, hapticSuccess, hapticWarning } from './haptics'
import { Hero } from './hero'
import { intlLocale, languages, tCategory, tDietary, tLocality, tRatingTag, useT } from './i18n'
import { useShop } from './state'
import { PlaceSearch, useLocateMe } from './place-search'
import { accentFill, coralFill, onAccent, purpleFill, useTheme, themedStyles, fonts } from './theme'
import { showToast, ToastHost, useModalToastLayer } from './toast'
import { AnimatedPress, BrandLockup, Button, Collapsible, ContactShop, DealCardSkeleton, DietaryChips, DirectionsButton, ExpiryCountdown, ExploreFeedSkeleton, FollowShopPill, Label, LiquidHeart, OfflineBanner, ProductCard, ProductImage, RelatedDealSkeletonRow, Sheet, ShopScoreBadge, ShopSectionSkeleton, ShopStatusLine, useFollowShop, useKeyboardHeight } from './ui'

const defaultFilters = { maxDistance: Infinity, minDiscount: 0, sort: 'nearby', listingKind: undefined, dietary: [] }
const sortOptions = [
  ['nearby', 'sortNearby'],
  ['ending_soon', 'sortEndingSoon'],
  ['newest', 'sortNewest'],
  ['price', 'sortPrice'],
  ['discount', 'sortDiscount'],
]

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

function formatShortIstDate(ms, lang = 'en') {
  if (!Number.isFinite(ms)) return ''
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    }).format(new Date(ms))
  } catch {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    }).format(new Date(ms))
  }
}

function formatHeroShelfDateTime(deal, lang = 'en') {
  const ms = Number.isFinite(deal.dateAt)
    ? deal.dateAt
    : Number.isFinite(deal.pickupUntil)
      ? deal.pickupUntil
      : Date.now() + (deal.days ?? 1) * 86_400_000
  const datePart = formatShortIstDate(ms, lang).toUpperCase()
  try {
    const timePart = new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
    }).format(new Date(ms)).toUpperCase()
    return `${datePart} · ${timePart}`
  } catch {
    return datePart
  }
}

function formatIstDateTime(ms, lang = 'en') {
  if (!Number.isFinite(ms)) return ''
  try {
    return `${new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(ms))} IST`
  } catch {
    return `${new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(ms))} IST`
  }
}

function SpecRow({ label, value, valueTone = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  if (!value) return null
  return (
    <View style={styles.specRow}>
      <Label size={13} tone={color.muted} style={styles.specLabel}>{label}</Label>
      <Label size={14} bold selectable tone={valueTone ?? color.text} style={styles.specValue}>{value}</Label>
    </View>
  )
}

function StorefrontSheet({ shopId, close, onOpenDeal }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const summary = useShopSummary(shopId)
  const shop = summary.data
  const tagEntries = shop?.shopRating?.tags ? Object.entries(shop.shopRating.tags).filter(([, count]) => count > 0) : []
  return (
    <Sheet
      fullScreen
      title={(shop?.name || t('viewShop')).toUpperCase()}
      headerRight={<FollowShopPill shopId={shop?.id ?? shopId} shopName={shop?.name} />}
      close={close}
    >
      {summary.isPending && <ExploreFeedSkeleton count={2} />}
      {summary.isError && <Button onPress={() => summary.refetch()}>{t('retryNow')}</Button>}
      {shop && <>
        <Label bold size={13} tone={color.muted}>
          {tLocality(lang, shop.locality)} · {t(shop.dealCount === 1 ? 'activeDealOne' : 'activeDealMany', { count: shop.dealCount })}
        </Label>
        {shop.address ? <Label tone={color.muted}>{shop.address}</Label> : null}
        <ShopStatusLine openTime={shop.openTime} closeTime={shop.closeTime} detailed />
        <ShopScoreBadge shopRating={shop.shopRating} />
        {tagEntries.length > 0 && (
          <View style={styles.tagSummaryRow}>
            {tagEntries.map(([tagId, count]) => (
              <View key={tagId} style={styles.tagSummaryPill}>
                <Label size={11} bold tone={color.acid}>{tRatingTag(lang, tagId)} · {count}</Label>
              </View>
            ))}
          </View>
        )}
        <RadarShop shop={shop} showFollow={false} onOpen={onOpenDeal} onReport={item => onOpenDeal({ reportBatchId: item.id })} />
      </>}
    </Sheet>
  )
}

function RelatedDealTile({ item, onPress }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { lang, t } = useT()
  const tileMs = item.dateAt ?? item.pickupUntil ?? (Date.now() + (item.days ?? 1) * 86_400_000)
  const shortDate = formatShortIstDate(tileMs, lang)
  return (
    <AnimatedPress pressScale={0.97} accessibilityRole="button"
      accessibilityLabel={`View ${item.name}, ${money(item.pricePaise)}`}
      onPress={() => onPress(item)} style={styles.relatedTile}>
      <View style={styles.relatedTileMedia}>
        <View style={styles.relatedArtBox}>
          <ProductImage deal={item} contain />
        </View>
      </View>
      <View style={styles.relatedTileBody}>
        <Label bold size={15} numberOfLines={2} style={{ lineHeight: 20 }} tone={color.text}>{item.name}</Label>
        <Label size={12} tone={color.muted} numberOfLines={1}>
          {shortDate ? `${shortDate} · ` : ''}{t(item.shopId ? 'heroStockLeft' : 'heroStockLeftDemo', { stock: item.stock })}
        </Label>
        <View style={styles.relatedPriceRow}>
          <Label display size={22} tone={color.text} style={{ flex: 1 }}>{money(item.pricePaise)}</Label>
          <Label size={12} tone={color.muted} style={styles.relatedOriginalPrice}>{money(item.originalPaise)}</Label>
        </View>
      </View>
    </AnimatedPress>
  )
}

function MarketSheet({ sheet, close, open }) {
  const color = useTheme()
  const styles = getStyles(color)
  const insets = useSafeAreaInsets()
  const { t, lang } = useT()
  const client = useQueryClient()
  const saved = useShop(state => state.saved)
  const toggle = useShop(state => state.toggleSaved)
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const ordersQuery = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected })
  const isStorefront = Boolean(sheet?.shopId && !sheet?.id)
  useModalToastLayer(Boolean(sheet && !sheet.reservedOrder && !isStorefront && !sheet.reportBatchId))
  const liveDeal = useDeal(connected && sheet && !sheet.reportBatchId && !isStorefront && !sheet.reservedOrder && !String(sheet.id ?? '').startsWith('demo-') ? sheet.id : null)
  const rawDeal = sheet && !sheet.reportBatchId && !isStorefront && !sheet.reservedOrder ? sheet : null
  const deal = rawDeal ? (liveDeal.data ? { ...rawDeal, ...liveDeal.data } : rawDeal) : null
  const related = useRelatedDeals(deal)
  const detailScrollRef = useRef(null)
  const [qty, setQty] = useState(1)
  useEffect(() => {
    setQty(1)
    detailScrollRef.current?.scrollTo({ y: 0, animated: true })
  }, [deal?.id])
  const reserve = useMutation({
    mutationFn: () => reserveOrder(deal.shopId, [{ batchId: deal.id, quantity: qty }], Crypto.randomUUID()),
    onSuccess: order => {
      hapticSuccess()
      for (const key of ['deals', 'saved-deals', 'deal', 'related-deals', 'nearby-shops', 'shop-summary', 'followed-shops', 'reservations', 'customer-stats', 'merchant-stock', 'merchant-pickups', 'merchant-analytics']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      showToast({
        message: t('toastReservedQrReady', { name: deal?.name || 'LastCart' }),
        seconds: 5,
      })
      open({ reservedOrder: order })
    },
    onError: () => {
      hapticWarning()
    },
  })
  if (!sheet) return null
  if (sheet.reservedOrder) return <OrderSheet key={sheet.reservedOrder.id} order={sheet.reservedOrder} close={close} />
  if (isStorefront) return <StorefrontSheet shopId={sheet.shopId} close={close} onOpenDeal={open} />
  if (sheet.reportBatchId) return <Sheet fullScreen title={t('report').toUpperCase()} close={close}>
    <ReportListing key={`${sheet.reportBatchId}-${sheet.reportReason || ''}`} batchId={sheet.reportBatchId}
      initialReason={sheet.reportReason} initialTarget={sheet.reportTarget} close={close} />
  </Sheet>
  const maxQty = Math.max(1, Math.min(3, deal.stock ?? 1))
  const discountPct = savingsPercent(deal)
  const savedPaise = Math.max(0, (deal.originalPaise ?? 0) - (deal.pricePaise ?? 0))
  const totalSavedPaise = savedPaise * qty
  const isSaved = saved.includes(deal.id)
  const hasCoords = Number.isFinite(deal.latitude) && Number.isFinite(deal.longitude) && (deal.latitude !== 0 || deal.longitude !== 0)
  const hasDistance = hasCoords || deal.distance > 0
  const hasDirections = hasCoords || Boolean(deal.shopAddress?.trim())
  const existingOrder = connected && deal.id
    ? ordersQuery.data?.items?.find(o => o.status === 'reserved' && o.items?.some(i => i.batchId === deal.id))
    : null
  const reservationsAllowed = connected && Boolean(deal.shopId) && deal.stock > 0 && features.data?.reservations !== false
  const reserveErrorText = reserve.error?.message === 'active_hold_limit'
    ? t('holdLimitError')
    : reserve.error?.message === 'stock_unavailable'
      ? t('reserveUnavailable')
      : t('reserveFailed')
  function openDirections() {
    const dest = hasCoords ? `${deal.latitude},${deal.longitude}` : deal.shopAddress.trim()
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`
    const fallback = hasCoords ? t('coordinatesText', { latitude: deal.latitude, longitude: deal.longitude }) : deal.shopAddress
    Linking.openURL(url).catch(() => Alert.alert(t('couldNotOpenMapsTitle'), fallback))
  }
  function shareDeal() {
    const link = `lastcart://deal/${deal.id}`
    void Share.share({
      title: deal.name,
      message: `${deal.name} at ${deal.shop} (${money(deal.pricePaise)}, was ${money(deal.originalPaise)}) — ${link}`,
      url: link,
    }).catch(() => {})
  }
  const shopHoursSummary = deal.shopOpenTime && deal.shopCloseTime
    ? t('shopTimingsDisplay', { open: deal.shopOpenTime, close: deal.shopCloseTime })
    : t('shopTimingsNotSet')
  const shopState = shopOpenState(deal.shopOpenTime, deal.shopCloseTime)
  const hasPublicPhone = /^\+?[0-9]{10,15}$/.test(deal.shopPhone ?? '')
  const dietaryText = deal.dietary?.length
    ? deal.dietary.map(tag => tDietary(lang, tag)).join(', ')
    : ''
  const heroSubtitle = [
    deal.category ? tCategory(lang, deal.category) : '',
    deal.listingKind === 'surprise_bag' ? t('formatSurpriseBag') : (deal.brand || ''),
  ].filter(Boolean).join(' · ')
  const stickyFooter = existingOrder ? (
    <View style={styles.stickyFooterBar}>
      <View style={styles.stickyFooterRow}>
        <View style={styles.stickyPriceCol}>
          <Label size={10} bold tone={color.acid}>{t('statusReserved')}</Label>
          <Label display size={26} tone={color.acid}>{existingOrder.pickupShortCode || money(existingOrder.totalPaise)}</Label>
        </View>
        <AnimatedPress pressScale={0.96} accessibilityRole="button" onPress={() => open({ reservedOrder: existingOrder })} style={styles.stickyCtaBtn}>
          <ScanLine size={18} color={onAccent} />
          <Label bold size={13} tone={onAccent}>{t('showQr').toUpperCase()}</Label>
        </AnimatedPress>
      </View>
    </View>
  ) : reservationsAllowed ? (
    <View style={styles.stickyFooterBar}>
      {reserve.isError && <Label size={12} tone={color.orange}>{reserveErrorText}</Label>}
      <View style={styles.stickyFooterRow}>
        <View style={styles.stickyQtyStepper}>
          <AnimatedPress pressScale={0.9} disabled={qty <= 1 || reserve.isPending} accessibilityRole="button"
            onPress={() => {
              hapticSelect()
              setQty(q => Math.max(1, q - 1))
            }} style={[styles.qtyStepBtn, qty <= 1 && { opacity: 0.35 }]}>
            <Label bold size={17}>−</Label>
          </AnimatedPress>
          <Label bold size={15} style={{ minWidth: 20, textAlign: 'center' }}>{qty}</Label>
          <AnimatedPress pressScale={0.9} disabled={qty >= maxQty || reserve.isPending} accessibilityRole="button"
            onPress={() => {
              hapticSelect()
              setQty(q => Math.min(maxQty, q + 1))
            }} style={[styles.qtyStepBtn, qty >= maxQty && { opacity: 0.35 }]}>
            <Label bold size={17}>+</Label>
          </AnimatedPress>
        </View>
        <View style={styles.stickyPriceCol}>
          <Label display size={24} tone={color.acid}>{money(deal.pricePaise * qty)}</Label>
          {totalSavedPaise > 0 && (
            <Label size={11} bold tone={color.muted} numberOfLines={1}>{t('saveMoneyShort', { amount: money(totalSavedPaise) })}</Label>
          )}
        </View>
        <AnimatedPress pressScale={0.96} accessibilityRole="button" disabled={reserve.isPending}
          onPress={() => {
            hapticMedium()
            reserve.mutate()
          }} style={[styles.stickyCtaBtn, reserve.isPending && { opacity: 0.65 }]}>
          <ScanLine size={17} color={onAccent} />
          <Label bold size={13} tone={onAccent}>
            {reserve.isPending ? t('reserving') : t('getQrCodeShort')}
          </Label>
        </AnimatedPress>
      </View>
    </View>
  ) : null
  return (
    <Modal visible statusBarTranslucent onRequestClose={close} animationType="slide">
      <View style={[styles.detailScreenRoot, { paddingTop: Math.max(insets.top, 8), paddingBottom: insets.bottom }]}>
        <View style={styles.detailTopBar}>
          <AnimatedPress
            pressScale={0.94}
            onPress={() => {
              hapticLight()
              close()
            }}
            accessibilityRole="button"
            accessibilityLabel={t('backBtn')}
            style={styles.detailBackBtn}
          >
            <ChevronLeft size={19} color={color.text} />
            <Label bold size={13} tone={color.text}>{t('backBtn')}</Label>
          </AnimatedPress>
          <View style={styles.detailTitleBtn}>
            <Label bold size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{t('productDetailsTitle')}</Label>
          </View>
          <View style={styles.topHeaderActions}>
            <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel={t('shareDeal')}
              onPress={shareDeal} style={styles.topIconBtn}>
              <Share2 size={20} color={color.text} />
            </AnimatedPress>
            <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel={isSaved ? t('removeSaved') : t('saveDeal')}
              onPress={() => {
                const wasSaved = isSaved
                hapticLight()
                toggle(deal)
                showToast({
                  message: t(wasSaved ? 'toastRemovedSavedItem' : 'toastSavedItem', { name: deal.name }),
                  seconds: 5,
                  action: { label: t('toastUndo'), onPress: () => toggle(deal) },
                })
              }} style={styles.topIconBtn}>
              <LiquidHeart size={20} filled={isSaved} strokeColor={color.text} />
            </AnimatedPress>
          </View>
        </View>

        <ScrollView ref={detailScrollRef} showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.detailScrollContent}>
          {/* HERO CARD */}
          <View style={styles.heroPassCard}>
            <View style={styles.heroPassTopRow}>
              <Label bold size={15} tone={onAccent} style={styles.heroBrandText}>LastCart</Label>
              <View style={[styles.heroSamplePill, deal.listingKind === 'surprise_bag' && { backgroundColor: purpleFill }]}>
                <Label bold size={12} tone={deal.listingKind === 'surprise_bag' ? onAccent : '#FFFFFF'} style={{ letterSpacing: 0.9 }}>
                  {!deal.shopId
                    ? t('sampleListingBadge')
                    : deal.listingKind === 'surprise_bag'
                      ? t('surpriseBagUpper')
                      : discountPct > 0
                        ? t('discountOffBadge', { pct: discountPct })
                        : t('verifiedDropBadge')}
                </Label>
              </View>
            </View>

            <View style={styles.heroPassBody}>
              <View style={styles.heroPassTextCol}>
                <Label bold size={12} tone={onAccent} style={styles.heroOverline}>{t('heroOverlineFind')}</Label>
                <Label bold size={22} tone={onAccent} style={styles.heroTitle}>{deal.name}</Label>
                {heroSubtitle ? (
                  <Label bold size={12} tone={onAccent} style={{ marginTop: 4 }} numberOfLines={2}>{heroSubtitle}</Label>
                ) : null}
                <View style={styles.heroPriceRow}>
                  <Label display size={34} tone={onAccent} style={{ lineHeight: 40 }}>{money(deal.pricePaise)}</Label>
                  <Label size={12} tone={onAccent} style={styles.heroOriginalPrice}>{money(deal.originalPaise)}</Label>
                </View>
                {savedPaise > 0 && (
                  <Label bold size={12} tone={onAccent} style={{ marginTop: 3 }}>
                    {t('heroSavingsLine', { pct: discountPct, amount: money(savedPaise) })}
                  </Label>
                )}
                {Boolean(deal.happyHourTriggeredAt || deal.happyHourEnabled) && (
                  <View style={styles.heroHappyHourPill}>
                    <Zap size={12} color="#FFFFFF" fill="#FFFFFF" />
                    <Label bold size={11} tone="#FFFFFF">
                      {deal.happyHourTriggeredAt
                        ? t('happyHourTriggeredLine')
                        : t('happyHourScheduledBadge', {
                            pct: deal.happyHourExtraPct || 15,
                            lead: (deal.happyHourLeadMins || 60) >= 1440
                              ? `${Math.round((deal.happyHourLeadMins || 60) / 1440)}d`
                              : (deal.happyHourLeadMins || 60) >= 60
                                ? `${Math.round((deal.happyHourLeadMins || 60) / 60)}h`
                                : `${deal.happyHourLeadMins || 60}m`,
                          })}
                    </Label>
                  </View>
                )}
              </View>
              <View style={styles.heroArtColumn}>
                <ProductImage deal={deal} contain />
              </View>
            </View>

            <View style={styles.heroShelfFooter}>
              <View style={styles.heroShelfCol}>
                <Label bold size={12} tone="rgba(255,255,255,0.75)" style={{ letterSpacing: 1 }}>
                  {deal.dateType === 'Best before' ? t('bestBeforeLabel') : t('useByLabel')}
                </Label>
                <Label bold size={15} tone="#FFFFFF" numberOfLines={1}>
                  {formatHeroShelfDateTime(deal, lang)}
                </Label>
              </View>
              <View style={styles.heroShelfDivider} />
              <View style={styles.heroShelfCol}>
                <Label bold size={12} tone="rgba(255,255,255,0.75)" style={{ letterSpacing: 1 }}>{t('onTheShelfLabel')}</Label>
                <Label bold size={15} tone="#FFFFFF">
                  {t(deal.shopId ? 'heroStockLeft' : 'heroStockLeftDemo', { stock: deal.stock })}
                </Label>
              </View>
            </View>
          </View>

          {/* THE SHOP */}
          <View style={styles.sectionWrap}>
            <Label bold size={22} style={styles.sectionHeading}>{t('sectionTheShop')}</Label>
            <View style={styles.detailCard}>
              <View style={styles.shopCardHead}>
                <AnimatedPress pressScale={0.97} disabled={!deal.shopId} accessibilityRole="button"
                  onPress={() => { if (deal.shopId) open({ shopId: deal.shopId }) }} style={styles.shopLogoTile}>
                  <Store size={23} color={color.purple} />
                </AnimatedPress>
                <AnimatedPress pressScale={0.98} disabled={!deal.shopId} accessibilityRole="button"
                  onPress={() => { if (deal.shopId) open({ shopId: deal.shopId }) }} style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Label bold size={15} tone={color.text} style={{ lineHeight: 20 }} numberOfLines={1}>{deal.shop}</Label>
                  <Label size={12} tone={color.muted} numberOfLines={1}>
                    {tLocality(lang, deal.locality)}{hasDistance ? ` · ${deal.distance.toFixed(1)} ${t('kmUnit')}` : ''}
                    {deal.shopRating?.total ? ` · ★ ${deal.shopRating.scorePercent}%` : ''}
                  </Label>
                </AnimatedPress>
                {connected && deal.shopId ? (
                  <FollowShopPill shopId={deal.shopId} shopName={deal.shop} variant="box" />
                ) : (
                  <AnimatedPress pressScale={0.95} accessibilityRole="button"
                    onPress={() => Alert.alert(t('followPillLabel'), t('connectFollowing'))} style={styles.sampleFollowBox}>
                    <Label bold size={12} tone={color.text}>{t('followPillLabel')}</Label>
                  </AnimatedPress>
                )}
              </View>

              <View style={styles.shopCardDivider} />

              <AnimatedPress pressScale={0.98} disabled={!hasDirections} accessibilityRole="button"
                onPress={openDirections} style={styles.shopMetaRow}>
                <MapPin size={19} color={color.muted} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Label bold size={12} tone={color.muted}>{t('addressLabelShort')}</Label>
                  <Label selectable size={15} tone={color.text} style={{ lineHeight: 22 }}>
                    {deal.shopAddress || tLocality(lang, deal.locality)}
                  </Label>
                </View>
              </AnimatedPress>

              <View style={styles.shopMetaRow}>
                <Clock size={19} color={color.muted} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Label bold size={12} tone={color.muted}>{t('shopHoursFieldLabel')}</Label>
                  <Label size={15} tone={color.text} style={{ lineHeight: 22 }}>
                    {shopHoursSummary}
                    {shopState ? ` · ${shopState.isOpen ? t('storeOpenPill') : t('storeClosedPill')}` : ''}
                  </Label>
                </View>
              </View>

              {hasPublicPhone && <ContactShop phone={deal.shopPhone} />}
            </View>
          </View>

          {/* ABOUT THIS ITEM */}
          <View style={styles.sectionWrapLarge}>
            <Label bold size={22} style={styles.sectionHeading}>{t('sectionAboutThisItem')}</Label>
            <Label size={15} tone={color.text} style={styles.bodyCopy}>
              {deal.description || t('aboutItemFallback', { name: deal.name, shop: deal.shop })}
            </Label>
            {deal.notes ? (
              <Label size={14} tone={color.muted} style={{ lineHeight: 20, marginTop: 6 }}>{t('shopNotesPrefix', { notes: deal.notes })}</Label>
            ) : null}
          </View>

          {/* PRODUCT DETAILS */}
          <View style={styles.sectionWrap}>
            <Label bold size={22} style={styles.sectionHeading}>{t('sectionProductDetailsTitle')}</Label>
            <View style={styles.specList}>
              <SpecRow label={t('brandFieldLabel')} value={deal.brand || t('brandHouseMade')} />
              <SpecRow label={t('categoryFieldLabel')} value={deal.category ? tCategory(lang, deal.category) : null} />
              <SpecRow
                label={t('listingFormatLabel')}
                value={deal.listingKind === 'surprise_bag' ? t('formatSurpriseBag') : t('formatSingleProduct')}
              />
              <SpecRow
                label={t('stockFieldLabel')}
                value={t(deal.shopId ? 'stockAvailable' : 'stockAvailableDemo', { stock: deal.stock })}
              />
              <SpecRow
                label={t('expiryDateFieldLabel')}
                value={`${dateLabel(deal, lang)}${deal.shopId ? '' : ` · ${t('sampleBatchDate')}`}`}
              />
            </View>
          </View>

          {/* DIETARY & AVAILABILITY */}
          <View style={styles.sectionWrap}>
            <Label bold size={22} style={styles.sectionHeading}>{t('sectionDietaryAllergens')}</Label>
            <Label size={15} tone={color.text} style={styles.bodyCopy}>
              {dietaryText ? `${dietaryText}.` : t('noDietaryTagsNote')}
            </Label>
            <Label size={15} tone={color.muted} style={styles.subCopy}>{t('availabilityCheckBody')}</Label>
          </View>

          {/* 3-CELL METRIC STRIP */}
          <View style={styles.sectionWrap}>
            <Label bold size={22} style={styles.sectionHeading}>{t('sectionDealSnapshot')}</Label>
            <View style={styles.snapshotRow}>
              <View style={styles.snapshotTile}>
                <Label bold size={12} tone={color.muted} numberOfLines={1}>{t('pricePerUnitLabel')}</Label>
                <Label bold size={15} tone={color.text} numberOfLines={1}>{money(deal.pricePaise)}</Label>
              </View>
              <View style={styles.snapshotTile}>
                <Label bold size={12} tone={color.muted} numberOfLines={1}>{t('youSaveMetric')}</Label>
                <Label bold size={15} tone={color.text} numberOfLines={1}>{money(savedPaise)}</Label>
              </View>
              <View style={styles.snapshotTile}>
                <Label bold size={12} tone={color.muted} numberOfLines={1}>{t('snapshotSavingsLabel')}</Label>
                <Label bold size={15} tone={color.text} numberOfLines={1}>{t('snapshotSavingsValue', { pct: discountPct })}</Label>
              </View>
            </View>
          </View>

          {/* PICKUP WINDOW */}
          <View style={styles.pickupWindowBox}>
            <Label bold size={12} tone={color.muted} style={{ letterSpacing: 1.4 }}>{t('pickupWindowHeader')}</Label>
            <View style={styles.pickupWindowRow}>
              <Clock size={20} color={color.purple} />
              <Label bold size={15} tone={color.text} style={{ flex: 1 }}>
                {formatShortIstDate(deal.dateAt ?? deal.pickupUntil ?? (Date.now() + (deal.days ?? 1) * 86_400_000), lang)}
                {deal.shopOpenTime && deal.shopCloseTime ? ` · ${shopHoursSummary}` : deal.pickupUntil ? ` · ${formatIstDateTime(deal.pickupUntil, lang)}` : ''}
              </Label>
            </View>
          </View>

          {/* REPORT LISTING */}
          <AnimatedPress pressScale={0.97} accessibilityRole="button"
            onPress={() => deal.shopId ? open({ reportBatchId: deal.id }) : Alert.alert(t('report'), t('reportSampleNote'))}
            style={styles.reportRedBtn}>
            <Flag size={20} color={color.mode === 'light' ? '#FFFFFF' : onAccent} />
            <Label bold size={15} tone={color.mode === 'light' ? '#FFFFFF' : onAccent} style={{ flex: 1, textAlign: 'center' }}>
              {t('reportListingBtn')}
            </Label>
            <View style={{ width: 20 }} />
          </AnimatedPress>

          {/* MORE FROM THIS SHOP */}
          <View style={styles.sectionWrapLarge}>
            <View style={styles.carouselHeaderRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Label bold size={22} style={styles.sectionHeading}>{t('sectionMoreFromStoreHeading')}</Label>
                <Label size={12} tone={color.muted} style={{ marginTop: 2 }} numberOfLines={1}>{deal.shop}</Label>
              </View>
              {deal.shopId && (
                <AnimatedPress pressScale={0.94} accessibilityRole="button" onPress={() => open({ shopId: deal.shopId })}>
                  <Label size={13} bold tone={color.purple}>{t('seeAllFromStore')}</Label>
                </AnimatedPress>
              )}
            </View>
            {related.isPending ? (
              <RelatedDealSkeletonRow count={3} />
            ) : related.data?.moreFromStore?.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedStrip}>
                {related.data.moreFromStore.map(item => (
                  <RelatedDealTile key={item.id} item={item} onPress={open} />
                ))}
              </ScrollView>
            ) : (
              <Label size={13} tone={color.muted} style={{ marginTop: 8 }}>{t('noMoreFromStore')}</Label>
            )}
          </View>

          {/* SIMILAR ITEMS */}
          <View style={styles.sectionWrapLarge}>
            <View>
              <Label bold size={22} style={styles.sectionHeading}>{t('sectionSimilarItemsHeading')}</Label>
              <Label size={12} tone={color.muted} style={{ marginTop: 2 }}>{t('similarItemsSub')}</Label>
            </View>
            {related.isPending ? (
              <RelatedDealSkeletonRow count={3} />
            ) : related.data?.similarItems?.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedStrip}>
                {related.data.similarItems.map(item => (
                  <RelatedDealTile key={item.id} item={item} onPress={open} />
                ))}
              </ScrollView>
            ) : (
              <Label size={13} tone={color.muted} style={{ marginTop: 8 }}>{t('noSimilarItemsYet')}</Label>
            )}
          </View>
        </ScrollView>
        {stickyFooter}
        <ToastHost inModal />
      </View>
    </Modal>
  )
}

export function Explore() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const { deal: deepLinkDealId } = useLocalSearchParams()
  const requestedDealId = Array.isArray(deepLinkDealId) ? deepLinkDealId[0] : deepLinkDealId
  const { sheet, setSheet, close } = useMarketSheet()
  const openedDeepLink = useRef(null)
  const router = useRouter()
  const linkedDeal = useDeal(requestedDealId)
  const locality = useShop(state => state.locality)
  const place = useShop(state => state.place)
  const radius = useShop(state => state.radius)
  const setRadius = useShop(state => state.setRadius)
  const recentSearches = useShop(state => state.recentSearches)
  const addRecentSearch = useShop(state => state.addRecentSearch)
  const clearRecentSearches = useShop(state => state.clearRecentSearches)
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [filters, setFilters] = useState(defaultFilters)
  const [filterOpen, setFilterOpen] = useState(false)
  const [draftRadius, setDraftRadius] = useState(radius)
  const [draftFilters, setDraftFilters] = useState(defaultFilters)
  const list = useRef(null)
  const dealOffset = useRef(0)
  const reduced = useReducedMotion()
  const kbHeight = useKeyboardHeight()

  useEffect(() => {
    if (!requestedDealId || openedDeepLink.current === requestedDealId) return
    if (linkedDeal.isSuccess) {
      openedDeepLink.current = requestedDealId
      if (linkedDeal.data) setSheet(linkedDeal.data)
      else Alert.alert(t('dealUnavailableTitle'), t('dealUnavailableBody'))
    }
  }, [requestedDealId, linkedDeal.isSuccess, linkedDeal.data, setSheet, t])

  function openFilters() {
    setDraftRadius(radius)
    setDraftFilters(filters)
    setFilterOpen(true)
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query)
      if (query.trim().length >= 2) addRecentSearch(query)
    }, 350)
    return () => clearTimeout(timer)
  }, [query, addRecentSearch])

  const feed = useDeals(locality, category, debounced, { ...filters, maxDistance: radius }, undefined, place?.coordinates)
  const refetchFeed = useRef(feed.refetch)
  refetchFeed.current = feed.refetch
  useFocusEffect(useCallback(() => {
    if (connected) void refetchFeed.current()
  }, []))
  const data = feed.data?.pages.flatMap(page => page.items) ?? []
  const hasDealFilters = Boolean(debounced.trim()) || category !== 'All' || filters.minDiscount > 0 || Boolean(filters.listingKind) || Boolean(filters.dietary?.length)

  function toggleExploreDietary(tagId) {
    setFilters(current => {
      const exists = (current.dietary ?? []).includes(tagId)
      return {
        ...current,
        dietary: exists ? current.dietary.filter(id => id !== tagId) : [...(current.dietary ?? []), tagId],
      }
    })
  }

  const header = (
    <View>
      <PlaceSearch />
      <View style={styles.search}>
        <Search size={19} color={color.input.hint} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('searchPlaceholder')}
          onSubmitEditing={() => { if (query.trim()) addRecentSearch(query) }}
          accessibilityLabel={t('searchProductsA11y')} placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" autoCorrect={false} returnKeyType="search"
          style={styles.input} />
        <AnimatedPress pressScale={0.88} style={styles.hit} onPress={openFilters} accessibilityRole="button" accessibilityLabel={t('filtersA11y')}>
          <SlidersHorizontal size={19} color={color.purple} />
        </AnimatedPress>
      </View>
      {connected && !query.trim() && (
        <AnimatedPress pressScale={0.98} accessibilityRole="button" onPress={() => router.navigate('/following')}
          style={styles.cravingShortcutPill}>
          <Bell size={14} color={color.purple} />
          <Label bold size={12} tone={color.purple} style={{ flex: 1 }}>{t('cravingExploreBanner')}</Label>
          <Label bold size={11} tone={color.acid}>→</Label>
        </AnimatedPress>
      )}
      {recentSearches.length > 0 && !query.trim() && (
        <View style={styles.recentWrap}>
          <View style={styles.recentHead}>
            <Label size={10} bold tone={color.muted}>{t('recentSearches')}</Label>
            <AnimatedPress pressScale={0.92} accessibilityRole="button" onPress={clearRecentSearches}>
              <Label size={11} bold tone={color.muted}>{t('clear')}</Label>
            </AnimatedPress>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chips}>
            {recentSearches.map(term => (
              <Button key={term} onPress={() => { setQuery(term); setDebounced(term) }}>{term}</Button>
            ))}
          </ScrollView>
        </View>
      )}
      {query.trim() === '' && (
        <Hero paused={Boolean(sheet) || filterOpen} onExplore={() => {
          setCategory('All')
          setFilters(defaultFilters)
          list.current?.scrollToOffset({ offset: dealOffset.current, animated: !reduced })
        }} />
      )}
      <View onLayout={event => { dealOffset.current = event.nativeEvent.layout.y }} style={styles.section}>
        <Label bold size={10} tone={color.coral}>{t(connected ? 'radiusLabel' : 'radiusDemoLabel', { radius })}</Label>
        <Label display size={42}>{query.trim() ? t('searchResults') : t('localDrop')}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {categories.map(item => <Button key={item} selected={item === category} accent="lime" onPress={() => setCategory(item)}>{tCategory(lang, item)}</Button>)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {sortOptions.map(([sortKey, labelKey]) => (
            <Button key={sortKey} selected={filters.sort === sortKey} accent="purple"
              onPress={() => setFilters(current => ({ ...current, sort: sortKey }))}>{t(labelKey)}</Button>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {dietaryOptions.map(option => (
            <Button key={option.id} selected={(filters.dietary ?? []).includes(option.id)} accent="coral"
              onPress={() => toggleExploreDietary(option.id)}>{tDietary(lang, option.id)}</Button>
          ))}
        </ScrollView>
      </View>
    </View>
  )

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
      <Header />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <OfflineBanner
        visible={connected && feed.isError}
        onRetry={() => { void feed.refetch() }}
      />
      <FlatList ref={list} data={data} keyExtractor={item => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={[styles.content, { paddingBottom: kbHeight > 0 ? 72 : 24 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching && !feed.isFetchingNextPage}
            onRefresh={() => { void feed.refetch() }}
            tintColor={color.acid}
            colors={[color.acid]}
          />
        }
        renderItem={({ item, index }) => (
          <View style={styles.cardRowWrap}>
            <ProductCard deal={item} index={index} onOpen={setSheet}
              onReport={d => setSheet({ reportBatchId: d.id })} />
          </View>
        )}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage()
        }}
        ListFooterComponent={feed.isFetchingNextPage ? <View style={styles.cardRowWrap}><DealCardSkeleton /></View> :
          feed.isFetchNextPageError ? <Button onPress={() => feed.fetchNextPage()}>{t('retryMoreDeals')}</Button> : null}
        ListEmptyComponent={feed.isPending ? <ExploreFeedSkeleton count={3} /> :
          feed.isError ? <Button onPress={() => feed.refetch()}>{t('retryDeals')}</Button> :
          hasDealFilters
            ? <View style={{ gap: 10 }}>
              <Empty title={t('noDealsFound')} text={t('noDealsFoundDesc')} />
              <Button onPress={() => { setQuery(''); setDebounced(''); setCategory('All'); setFilters(defaultFilters); setRadius(25) }}>{t('clearFilters')}</Button>
            </View>
            : <View style={{ gap: 10 }}>
              <Empty title={t('noDealsYet')} text={t('noDealsYetDesc')} />
              {radius < 25 && (
                <Button onPress={() => setRadius(25)}>{t('widenSearch25')}</Button>
              )}
              {Boolean(place) && (
                <Button onPress={() => { useShop.getState().setPlace(null); setRadius(25) }}>{t('resetLocationDefault')}</Button>
              )}
            </View>}
      />
      <MarketSheet sheet={sheet} close={close} open={setSheet} />
      {filterOpen && <Sheet title={t('filterDeals')} close={() => setFilterOpen(false)}>
        <Label bold>{t('distanceLabel')}</Label>
        <View style={styles.chips}>{[3, 10, 25].map(distance => (
          <Button key={distance} selected={distance === draftRadius}
            onPress={() => setDraftRadius(distance)}>{distance} {t('kmUnit')}</Button>
        ))}</View>
        <Label bold>{t('minDiscountLabel')}</Label>
        <View style={styles.chips}>{[0, 40, 50, 60].map(percent => (
          <Button key={percent} selected={percent === draftFilters.minDiscount}
            onPress={() => setDraftFilters({ ...draftFilters, minDiscount: percent })}>{percent === 0 ? t('anyDiscount') : `${percent}%+`}</Button>
        ))}</View>
        <Label bold>{t('listingTypeLabel')}</Label>
        <View style={styles.chips}>{[[undefined, tCategory(lang, 'All')], ['item', t('listingTypeItems')], ['surprise_bag', t('listingTypeBags')]].map(([kind, title], index) => (
          <Button key={String(kind ?? index)} selected={kind === draftFilters.listingKind}
            onPress={() => setDraftFilters({ ...draftFilters, listingKind: kind })}>{title}</Button>
        ))}</View>
        <Label bold>{t('sortByLabel')}</Label>
        <View style={styles.chips}>{sortOptions.map(([sort, labelKey]) => (
          <Button key={sort} selected={sort === draftFilters.sort} onPress={() => setDraftFilters({ ...draftFilters, sort })}>{t(labelKey)}</Button>
        ))}</View>
        <View style={styles.chips}>
          <View style={{ flex: 1 }}>
            <Button onPress={() => {
              setDraftRadius(25)
              setDraftFilters(defaultFilters)
            }}>{t('reset')}</Button>
          </View>
          <View style={{ flex: 1 }}>
            <Button primary onPress={() => {
              setRadius(draftRadius)
              setFilters(draftFilters)
              setFilterOpen(false)
            }}>{t('showDeals')}</Button>
          </View>
        </View>
      </Sheet>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function MarketPage({ title, children, refreshControl = undefined, banner = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const kbHeight = useKeyboardHeight()
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
    <Header />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      {banner}
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: kbHeight > 0 ? 72 : 24 }]} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        <Label display size={53} style={{ marginBottom: 12 }}>{title}</Label>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>
}

function FollowedShopSection({ shop, onOpen, onOpenShop, onReport, onUnfollow, unfollowing }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const feed = useDeals(shop.locality || 'Thane West', 'All', '', defaultFilters, shop.shopId)
  const items = feed.data?.pages.flatMap(page => page.items) ?? []
  const count = items.length || shop.dealCount || 0
  return (
    <View style={styles.followedShopSection}>
      <View style={styles.followedShopCard}>
        <View style={styles.followedShopTop}>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Store size={16} color={color.acid} />
              <Label bold size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{shop.name}</Label>
            </View>
            <Label size={12} tone={color.muted}>
              {tLocality(lang, shop.locality)} · {t(count === 1 ? 'activeDealOne' : 'activeDealMany', { count })}
            </Label>
          </View>
          <View style={styles.followedCountPill}>
            <Label bold size={11} tone={color.acid}>{t('followedShopListedHeader', { count })}</Label>
          </View>
        </View>
        <ShopStatusLine openTime={shop.openTime} closeTime={shop.closeTime} detailed />
        {shop.address ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
            <MapPin size={14} color={color.muted} />
            <Label size={12} tone={color.muted} style={{ flex: 1 }}>{shop.address}</Label>
          </View>
        ) : null}
        <View style={styles.followedShopBtns}>
          <View style={{ flex: 1 }}>
            <Button primary onPress={() => onOpenShop(shop.shopId)}>{t('viewShop')}</Button>
          </View>
          {(shop.address || (shop.latitude != null && shop.longitude != null && (shop.latitude !== 0 || shop.longitude !== 0))) && (
            <View style={{ flex: 1 }}>
              <DirectionsButton latitude={shop.latitude} longitude={shop.longitude} address={shop.address} label={t('directions')} />
            </View>
          )}
          <Button disabled={unfollowing} onPress={() => onUnfollow(shop.shopId)}>{t('unfollow')}</Button>
        </View>
      </View>

      {feed.isPending && <ExploreFeedSkeleton count={2} />}
      {feed.isError && <Button onPress={() => feed.refetch()}>{t('retryShopDeals')}</Button>}
      {feed.isSuccess && items.length === 0 && (
        <View style={styles.followedEmptyItemsBox}>
          <Label size={12} tone={color.muted}>{t('noShopDeals')}</Label>
        </View>
      )}
      {items.length > 0 && (
        <View style={styles.savedGrid}>
          {items.map((item, index) => (
            <ProductCard
              key={item.id}
              deal={item}
              index={index}
              onOpen={onOpen}
              onReport={onReport}
            />
          ))}
        </View>
      )}
      {feed.hasNextPage && (
        <Button disabled={feed.isFetchingNextPage} onPress={() => feed.fetchNextPage()}>{t('moreDeals')}</Button>
      )}
    </View>
  )
}

function SmartCravingAlertsSection() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const client = useQueryClient()
  const place = useShop(state => state.place)
  const locality = useShop(state => state.locality)
  const radius = useShop(state => state.radius)
  const cravings = useCravingAlerts()
  const [keyword, setKeyword] = useState('')
  const [minDiscount, setMinDiscount] = useState(40)
  const [alertRadius, setAlertRadius] = useState(() => (radius >= 3 && radius <= 25 ? radius : 5))
  const [statusNotice, setStatusNotice] = useState('')

  const createAlert = useMutation({
    mutationFn: () => {
      const coords = place?.coordinates
      return saveCravingAlert({
        keyword: keyword.trim(),
        locality: place?.label || locality || 'Mumbai',
        minDiscount,
        radiusKm: alertRadius,
        ...(coords ? { latitude: coords[1], longitude: coords[0] } : {}),
      })
    },
    onSuccess: () => {
      const savedTerm = keyword.trim()
      setKeyword('')
      setStatusNotice(t('cravingSavedNotice', { keyword: savedTerm }))
      void client.invalidateQueries({ queryKey: ['craving-alerts'] })
    },
  })

  const removeAlert = useMutation({
    mutationFn: /** @param {string} id */ id => deleteCravingAlert(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['craving-alerts'] })
    },
  })

  if (!connected) return null
  const items = cravings.data?.items ?? []

  return (
    <View style={styles.cravingCard}>
      <View style={styles.cravingHeadRow}>
        <Bell size={18} color={color.purple} />
        <View style={{ flex: 1, gap: 2 }}>
          <Label bold size={14} tone={color.purple}>{t('cravingCardTitle')}</Label>
          <Label size={12} tone={color.muted}>{t('cravingCardSub')}</Label>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {['Sourdough', 'Paneer', 'Alphonso Mango', 'Croissant', 'Milk'].map(sample => (
          <Button key={sample} selected={keyword.toLowerCase() === sample.toLowerCase()} accent="purple"
            onPress={() => { setStatusNotice(''); setKeyword(sample) }}>
            {sample}
          </Button>
        ))}
      </ScrollView>

      <TextInput
        accessibilityLabel={t('cravingCardTitle')}
        placeholder={t('cravingKeywordPlaceholder')}
        placeholderTextColor={color.input.hint}
        selectionColor={color.input.accent}
        style={styles.cravingInput}
        value={keyword}
        onChangeText={val => { setStatusNotice(''); setKeyword(val) }}
        maxLength={40}
      />

      <Label size={11} bold tone={color.muted}>{t('cravingDiscountLabel')}</Label>
      <View style={styles.chips}>
        {[30, 40, 50, 60].map(pct => (
          <Button key={pct} selected={minDiscount === pct} accent="lime" onPress={() => setMinDiscount(pct)}>
            {pct}%+
          </Button>
        ))}
      </View>

      <Label size={11} bold tone={color.muted}>{t('cravingRadiusLabel')}</Label>
      <View style={styles.chips}>
        {[3, 5, 10, 25].map(km => (
          <Button key={km} selected={alertRadius === km} accent="coral" onPress={() => setAlertRadius(km)}>
            {km} {t('kmUnit')}
          </Button>
        ))}
      </View>

      <Button primary disabled={createAlert.isPending || keyword.trim().length < 2}
        onPress={() => createAlert.mutate()}>
        {t('cravingAddBtn')}
      </Button>

      {statusNotice ? <Label size={12} bold tone={color.acid}>{statusNotice}</Label> : null}

      {items.length === 0 ? (
        <Label size={12} tone={color.muted}>{t('cravingEmptyHint')}</Label>
      ) : (
        <View style={{ gap: 8 }}>
          {items.map(alert => (
            <View key={alert.id} style={styles.cravingAlertRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Label bold size={14}>{alert.keyword}</Label>
                <Label size={11} tone={color.muted}>
                  {t('cravingRuleSummary', { discount: alert.minDiscount, radius: alert.radiusKm })}
                  {alert.locality ? ` · ${alert.locality}` : ''}
                </Label>
              </View>
              <AnimatedPress pressScale={0.94} disabled={removeAlert.isPending}
                onPress={() => removeAlert.mutate(alert.id)} style={styles.cravingDeleteBtn}>
                <Label bold size={11} tone={color.coral}>{t('cravingRemoveBtn')}</Label>
              </AnimatedPress>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

export function Following() {
  const router = useRouter()
  const client = useQueryClient()
  const { fromProfile } = useLocalSearchParams()
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const { sheet, setSheet, close } = useMarketSheet()
  const follows = useFollowedShops()
  const [selectedShopId, setSelectedShopId] = useState(null)
  const unfollow = useMutation({
    mutationFn: /** @param {string} shopId */ shopId => unfollowShop(shopId),
    onSuccess: (_, shopId) => {
      if (selectedShopId === shopId) setSelectedShopId(null)
      void client.invalidateQueries({ queryKey: ['followed-shops'] })
    },
  })
  const refetchFollows = useRef(follows.refetch)
  refetchFollows.current = follows.refetch
  useFocusEffect(useCallback(() => {
    if (connected) {
      void refetchFollows.current()
      void client.invalidateQueries({ queryKey: ['craving-alerts'] })
    }
  }, [client]))

  const followedList = follows.data?.items ?? []
  const visibleShops = selectedShopId
    ? followedList.filter(shop => shop.shopId === selectedShopId)
    : followedList

  async function refreshAll() {
    if (!connected) return
    await Promise.all([
      follows.refetch(),
      client.invalidateQueries({ queryKey: ['craving-alerts'] }),
      client.invalidateQueries({ queryKey: ['deals'] }),
    ])
  }

  return <>
    <MarketPage
      title={t('followedShopsPageTitle')}
      banner={<OfflineBanner visible={connected && follows.isError} onRetry={() => { void refreshAll() }} />}
      refreshControl={
        <RefreshControl
          refreshing={connected && follows.isRefetching}
          onRefresh={() => { void refreshAll() }}
          tintColor={color.acid}
          colors={[color.acid]}
        />
      }
    >
      {fromProfile === '1' && <Button onPress={() => router.navigate('/profile')}>{t('backToProfileShort')}</Button>}
      <SmartCravingAlertsSection />
      {!connected ? (
        <View style={styles.detailCard}>
          <Label tone={color.muted}>{t('connectFollowing')}</Label>
        </View>
      ) : follows.isPending ? (
        <ShopSectionSkeleton count={3} />
      ) : follows.isError ? (
        <Button onPress={() => follows.refetch()}>{t('retryNow')}</Button>
      ) : followedList.length === 0 ? (
        <View style={{ gap: 12 }}>
          <Empty title={t('noFollowedTitle')} text={t('noFollowedDesc')} />
          <View style={styles.chips}>
            <View style={{ flex: 1 }}>
              <Button primary onPress={() => router.navigate('/')}>{t('exploreDealsNav')}</Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button onPress={() => router.navigate('/radar')}>{t('openRadarNav')}</Button>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Button selected={selectedShopId === null} onPress={() => setSelectedShopId(null)}>
              {t('allFollowedShops', { count: followedList.length })}
            </Button>
            {followedList.map(shop => (
              <Button
                key={shop.shopId}
                selected={selectedShopId === shop.shopId}
                onPress={() => setSelectedShopId(current => current === shop.shopId ? null : shop.shopId)}
              >
                {shop.name}{shop.dealCount ? ` (${shop.dealCount})` : ''}
              </Button>
            ))}
          </ScrollView>

          {visibleShops.map(shop => (
            <FollowedShopSection
              key={shop.shopId}
              shop={shop}
              onOpen={setSheet}
              onOpenShop={id => setSheet({ shopId: id })}
              onReport={d => setSheet({ reportBatchId: d.id })}
              onUnfollow={id => unfollow.mutate(id)}
              unfollowing={unfollow.isPending}
            />
          ))}
        </View>
      )}
    </MarketPage>
    <MarketSheet sheet={sheet} close={close} open={setSheet} />
  </>
}

export function Saved() {
  const router = useRouter()
  const client = useQueryClient()
  const { fromProfile } = useLocalSearchParams()
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const { sheet, setSheet, close } = useMarketSheet()
  const saved = useShop(state => state.saved)
  const clearSaved = useShop(state => state.clearSaved)
  const query = useSavedDeals(saved.filter(id => !id.startsWith('demo-')))
  const follows = useFollowedShops()
  const unfollow = useMutation({
    mutationFn: /** @param {string} shopId */ shopId => unfollowShop(shopId),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['followed-shops'] }) },
  })
  const items = connected ? query.data ?? [] : deals.filter(item => saved.includes(item.id))
  const followedList = follows.data?.items ?? []
  return <>
    <MarketPage
      title={t('savedDeals')}
      banner={<OfflineBanner visible={connected && (query.isError || follows.isError)} onRetry={() => { void query.refetch(); void follows.refetch() }} />}
      refreshControl={
        <RefreshControl
          refreshing={connected && (query.isRefetching || follows.isRefetching)}
          onRefresh={() => { if (connected) { void query.refetch(); void follows.refetch() } }}
          tintColor={color.acid}
          colors={[color.acid]}
        />
      }
    >
      {fromProfile === '1' && <Button onPress={() => router.navigate('/profile')}>{t('backToProfileShort')}</Button>}
      {connected && followedList.length > 0 && (
        <View style={{ gap: 8, marginBottom: 18 }}>
          <ProfileSectionLabel>{t('followedShopsTitle')}</ProfileSectionLabel>
          <ProfileCard>
            {followedList.map((shop, idx) => (
              <View key={shop.shopId} style={[styles.followRow, idx > 0 && styles.appearanceDivider]}>
                <AnimatedPress pressScale={0.98} accessibilityRole="button" onPress={() => setSheet({ shopId: shop.shopId })} style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Label bold size={14} numberOfLines={1}>{shop.name}</Label>
                  <Label size={12} tone={color.muted} numberOfLines={1}>
                    {tLocality(lang, shop.locality)}{shop.dealCount != null ? ` · ${t(shop.dealCount === 1 ? 'activeDealOne' : 'activeDealMany', { count: shop.dealCount })}` : ''}
                  </Label>
                </AnimatedPress>
                <Button onPress={() => setSheet({ shopId: shop.shopId })}>{t('viewShop')}</Button>
                <Button disabled={unfollow.isPending} onPress={() => unfollow.mutate(shop.shopId)}>{t('unfollow')}</Button>
              </View>
            ))}
          </ProfileCard>
          <Button onPress={() => router.navigate('/following')}>{t('viewAllFollowedBtn', { count: followedList.length })}</Button>
        </View>
      )}
      {connected && saved.some(id => !id.startsWith('demo-')) && query.isPending ? <ExploreFeedSkeleton count={2} /> :
        connected && query.isError ? <Button onPress={() => query.refetch()}>{t('retryNow')}</Button> :
        items.length === 0 ? <View style={{ gap: 10 }}>
          <Empty title={saved.length ? t('nothingSavedActiveTitle') : t('nothingSavedTitle')}
            text={saved.length ? t('nothingSavedActiveDesc') : t('nothingSavedDesc')} />
          {saved.length > 0 && <Button onPress={clearSaved}>{t('clearSaved')}</Button>}
        </View> :
        <View style={styles.savedGrid}>{items.map((item, index) =>
          <ProductCard key={item.id} deal={item} index={index} onOpen={setSheet}
            onReport={d => setSheet({ reportBatchId: d.id })} />)}</View>}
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

function RadarShop({ shop, onOpen, onReport = undefined, showFollow = true }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const follow = useFollowShop(shop.id, shop.name)
  const feed = useDeals(shop.locality, 'All', '', { ...defaultFilters, discounted: true }, shop.id)
  const items = feed.data?.pages.flatMap(page => page.items) ?? []
  return <View style={{ gap: 10 }}>
    <View style={styles.chips}>
      <View style={{ flex: 1 }}><DirectionsButton latitude={shop.latitude} longitude={shop.longitude} address={shop.address} label={t('directions')} /></View>
      {showFollow && follow.ready && <View style={{ flex: 1 }}>
        <Button selected={follow.isFollowing} onPress={() => {
          hapticLight()
          follow.toggle.mutate(!follow.isFollowing)
        }}>
          {follow.toggle.isPending
            ? `${follow.isFollowing ? t('followingShort') : t('followShort')} · ${t('optimisticSyncingPill')}`
            : (follow.isFollowing ? t('followingShort') : t('followShort'))}
        </Button>
      </View>}
    </View>
    {feed.isPending && <ExploreFeedSkeleton count={2} />}
    {feed.isError && <Button onPress={() => feed.refetch()}>{t('retryShopDeals')}</Button>}
    {feed.isSuccess && !items.length && <Label tone={color.muted}>{t('noShopDeals')}</Label>}
    <View style={styles.savedGrid}>{items.map((item, index) =>
      <ProductCard key={item.id} deal={item} index={index} onOpen={onOpen} onReport={onReport} />)}</View>
    {feed.hasNextPage && <Button disabled={feed.isFetchingNextPage} onPress={() => feed.fetchNextPage()}>{t('moreDeals')}</Button>}
  </View>
}

function RadarShopAccordion({ shop, expanded, onOpen, onReport = undefined }) {
  const mounted = useRef(expanded)
  if (expanded) mounted.current = true
  if (!mounted.current) return null
  return (
    <Collapsible open={expanded}>
      <View style={{ padding: 12 }}>
        <RadarShop shop={shop} onOpen={onOpen} onReport={onReport} />
      </View>
    </Collapsible>
  )
}

export function Radar() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const { sheet, setSheet, close } = useMarketSheet()
  const locality = useShop(state => state.locality)
  const [selected, setSelected] = useState(null)
  const [showMap, setShowMap] = useState(false)
  const [radarShopSheet, setRadarShopSheet] = useState(null)
  const place = useShop(state => state.place)
  const radius = useShop(state => state.radius)
  const setRadius = useShop(state => state.setRadius)
  const { locate, finding, locationStatus } = useLocateMe(() => setSelected(null))
  const center = place?.coordinates ?? pickupCenters[locality] ?? pickupCenters['Thane West']
  const nearby = useNearbyShops(center, radius)
  const shops = nearby.data?.items ?? emptyShops
  const store = shops.find(shop => shop.id === selected)

  return <>
    <MarketPage
      title={t('dealRadar')}
      banner={<OfflineBanner visible={connected && nearby.isError} onRetry={() => { void nearby.refetch() }} />}
      refreshControl={
        <RefreshControl
          refreshing={connected && nearby.isRefetching}
          onRefresh={() => { if (connected) void nearby.refetch() }}
          tintColor={color.acid}
          colors={[color.acid]}
        />
      }
    >
      <ProfileSectionLabel>{t('searchAreaTitle')}</ProfileSectionLabel>
      <View style={styles.radarSection}>
        <PlaceSearch />
        <ProfileCard>
          <ProfileRow Icon={Compass} disabled={finding} onPress={locate}
            subtitle={locationStatus || (place?.gps ? t('searchingCurrentLoc') : undefined)}>
            {finding ? t('findingLocation') : t('useMyLocation')}
          </ProfileRow>
          <View style={styles.radarRadius}>
            <ProfileSectionLabel>{t('searchRadiusTitle')}</ProfileSectionLabel>
            <View style={styles.radarToggle}>
              {[3, 10, 25].map(km => <AnimatedPress key={km} pressScale={0.93} accessibilityRole="button"
                accessibilityState={{ selected: radius === km }} onPress={() => {
                  setRadius(km)
                  setSelected(null)
                }} style={styles.radarOption}>
                <View style={[styles.radarChip, radius === km && styles.radarChipActive]}>
                  <Label bold tone={radius === km ? onAccent : color.text}>{km} {t('kmUnit')}</Label>
                </View>
              </AnimatedPress>)}
            </View>
          </View>
        </ProfileCard>
      </View>
      <View style={styles.radarSection}>
        <ProfileSectionLabel>{t('nearbyDealsTitle')}</ProfileSectionLabel>
        <ProfileCard>
          <ProfileRow Icon={showMap ? List : Map} onPress={() => setShowMap(value => !value)}
            subtitle={nearby.isSuccess ? t(shops.length === 1 ? 'shopsWithinRadiusOne' : 'shopsWithinRadiusMany', { count: shops.length, radius }) : undefined}>
            {showMap ? t('backToList') : t('openMap')}
          </ProfileRow>
        </ProfileCard>
        {showMap && (
          <View style={styles.mapFrame}>
            <RadarMap center={center} radius={radius} shops={shops} selectedShopId={selected} showPosition={Boolean(place?.gps)} select={setSelected} />
            {store && (
              <View style={styles.mapPreview}>
                <View style={styles.mapPreviewHead}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Label bold size={15} numberOfLines={1}>{store.name}</Label>
                    <Label size={12} tone={color.muted} numberOfLines={1}>
                      {store.distance.toFixed(1)} {t('kmUnit')} · {tLocality(lang, store.locality)} · {t(store.dealCount === 1 ? 'dealCountOne' : 'dealCountMany', { count: store.dealCount })}
                    </Label>
                    <ShopStatusLine openTime={store.openTime} closeTime={store.closeTime} />
                    <ShopScoreBadge shopRating={store.shopRating} />
                  </View>
                  <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel="Dismiss shop preview" onPress={() => setSelected(null)} style={styles.previewClose}>
                    <X size={16} color={color.muted} />
                  </AnimatedPress>
                </View>
                <View style={styles.chips}>
                  <View style={{ flex: 1 }}>
                    <Button primary onPress={() => setRadarShopSheet(store)}>{t('viewDeals')}</Button>
                  </View>
                  <View style={{ flex: 1 }}>
                    <DirectionsButton latitude={store.latitude} longitude={store.longitude} label={t('directions')} />
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
        {!connected && <ProfileCard><Label tone={color.muted} style={styles.radarMessage}>{t('connectRadar')}</Label></ProfileCard>}
        {connected && nearby.isPending && <ShopSectionSkeleton count={3} />}
        {nearby.isError && <ProfileCard><ProfileRow Icon={Search} onPress={() => nearby.refetch()}>{t('radarLoadError')}</ProfileRow></ProfileCard>}
        {nearby.isSuccess && !shops.length && <ProfileCard>
          <View style={styles.radarEmpty}>
            <View style={styles.radarEmptyIcon}><ShoppingBag size={21} color={color.acid} /></View>
            <View style={styles.radarEmptyText}>
              <Label bold>{t('noNearbyShopsTitle')}</Label>
              <Label size={12} tone={color.muted}>{t('noNearbyShopsDesc')}</Label>
            </View>
          </View>
        </ProfileCard>}
        {(!showMap ? shops : emptyShops).map(shop => <ProfileCard key={shop.id}>
          <ProfileRow Icon={ShoppingBag} detail={`${shop.distance.toFixed(1)} ${t('kmUnit')}`}
            subtitle={`${tLocality(lang, shop.locality)} · ${t(shop.dealCount === 1 ? 'activeDealOne' : 'activeDealMany', { count: shop.dealCount })}${shop.shopRating?.total ? ` · ★ ${shop.shopRating.scorePercent}% (${shop.shopRating.total})` : ''}`}
            onPress={() => setSelected(store?.id === shop.id ? null : shop.id)}>
            {shop.name}
          </ProfileRow>
          <RadarShopAccordion shop={shop} expanded={store?.id === shop.id} onOpen={setSheet} onReport={d => setSheet({ reportBatchId: d.id })} />
        </ProfileCard>)}
      </View>
    </MarketPage>
    {radarShopSheet && <Sheet
      fullScreen
      title={radarShopSheet.name.toUpperCase()}
      headerRight={<FollowShopPill shopId={radarShopSheet.id} shopName={radarShopSheet.name} />}
      backLabel={t('backToList')}
      close={() => setRadarShopSheet(null)}
    >
      <RadarShop shop={radarShopSheet} showFollow={false} onOpen={deal => { setRadarShopSheet(null); setSheet(deal) }} onReport={d => { setRadarShopSheet(null); setSheet({ reportBatchId: d.id }) }} />
    </Sheet>}
    <MarketSheet sheet={sheet} close={close} open={setSheet} />
  </>
}

export function Profile() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang, setLanguage } = useT()
  const { sheet, setSheet, close } = useMarketSheet()
  const appearance = useShop(state => state.appearance)
  const setAppearance = useShop(state => state.setAppearance)
  const radius = useShop(state => state.radius)
  const setRadius = useShop(state => state.setRadius)
  const savedIds = useShop(state => state.saved)
  const serverSaved = useSavedDeals(savedIds.filter(id => !id.startsWith('demo-')))
  const savedCount = connected
    ? (serverSaved.data ? serverSaved.data.length : savedIds.filter(id => !id.startsWith('demo-')).length)
    : savedIds.length
  const stats = useQuery({ queryKey: ['customer-stats'], queryFn: customerStats, enabled: connected })
  const preferences = useQuery({ queryKey: ['pickup-preferences'], queryFn: pickupPreferences, enabled: connected })
  const ordersQuery = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected })
  const followsQuery = useFollowedShops()
  const followedCount = followsQuery.data?.items?.length ?? 0
  const client = useQueryClient()
  const [refreshingProfile, setRefreshingProfile] = useState(false)
  const completed = stats.data?.completedOrders
  const savings = stats.data?.totalSavedPaise
  const router = useRouter()
  const { order: linkedOrderIdParam } = useLocalSearchParams()
  const linkedOrderId = Array.isArray(linkedOrderIdParam) ? linkedOrderIdParam[0] : linkedOrderIdParam
  const openedOrderParam = useRef(null)
  const [order, setOrder] = useState(null)
  const kbHeight = useKeyboardHeight()
  useEffect(() => {
    if (!linkedOrderId || openedOrderParam.current === linkedOrderId) return
    const match = ordersQuery.data?.items?.find(item => item.id === linkedOrderId)
    if (match) {
      openedOrderParam.current = linkedOrderId
      setOrder(match)
      return undefined
    }
    if (!connected || ordersQuery.isPending) return undefined
    let active = true
    reservation(linkedOrderId).then(fetched => {
      if (!active || !fetched) return
      openedOrderParam.current = linkedOrderId
      setOrder(fetched)
    }).catch(() => {})
    return () => { active = false }
  }, [linkedOrderId, ordersQuery.data, ordersQuery.isPending])
  async function refreshProfile() {
    setRefreshingProfile(true)
    try {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['reservations'] }),
        ...(connected ? [stats.refetch(), preferences.refetch(), serverSaved.refetch(), followsQuery.refetch()] : []),
      ])
    } finally {
      setRefreshingProfile(false)
    }
  }
  return <>
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
      <View style={styles.profileHeader}>
        <BrandLockup compact />
        <ProfileSectionLabel>{t('tabProfile').toUpperCase()}</ProfileSectionLabel>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <OfflineBanner
        visible={connected && (stats.isError || preferences.isError || serverSaved.isError)}
        onRetry={() => { void refreshProfile() }}
      />
      <ScrollView
        contentContainerStyle={[styles.profileContent, { paddingBottom: kbHeight > 0 ? 72 : 30 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshingProfile}
            onRefresh={() => { void refreshProfile() }}
            tintColor={color.acid}
            colors={[color.acid]}
          />
        }
      >
        <AccountPanel completed={completed} savings={savings}>
          <ProfileSectionLabel>{t('searchAreaTitle')}</ProfileSectionLabel>
          <PlaceSearch />
          <ProfileSectionLabel>{t('orderHistoryTitle')}</ProfileSectionLabel>
          <RecentOrdersPreview onOrder={item => setOrder(item)} onViewAll={() => setSheet('history')} />
          <ProfileSectionLabel>{t('activityPrefsTitle')}</ProfileSectionLabel>
          <ProfileCard>
            <ProfileRow Icon={Heart} subtitle={t(savedCount === 1 ? 'savedDealOne' : 'savedDealMany', { count: savedCount })} onPress={() => router.navigate({ pathname: '/saved', params: { fromProfile: '1' } })}>{t('savedDeals')}</ProfileRow>
            <ProfileRow Icon={Store} divided subtitle={followedCount > 0 ? t(followedCount === 1 ? 'followedShopsCountOne' : 'followedShopsCountMany', { count: followedCount }) : t('followedShopsSub')} onPress={() => router.navigate({ pathname: '/following', params: { fromProfile: '1' } })}>{t('followedShopsTitle')}</ProfileRow>
            <ProfileRow Icon={Clock} divided subtitle={completed != null ? t('completedOrdersCount', { count: completed }) : t('viewYourOrders')}
              onPress={() => setSheet('history')}>{t('orderHistoryTitle')}</ProfileRow>
            <ProfileRow Icon={Bell} divided subtitle={preferences.data ? (preferences.data.pickupUpdates ? t('updatesEnabled') : t('updatesOff')) : undefined}
              onPress={() => setSheet('updates')}>{t('pickupUpdatesRow')}</ProfileRow>
            <ProfileRow Icon={SlidersHorizontal} divided subtitle={`${t(appearanceLabelKeys[appearance])} · ${languages.find(item => item.id === lang)?.label ?? 'English'} · ${radius} ${t('kmUnit')}`}
              onPress={() => setSheet('appearance')}>{t('preferencesRow')}</ProfileRow>
            <ProfileRow Icon={List} divided onPress={() => {
              void Linking.openURL(termsUrl).catch(() => Alert.alert(t('couldNotOpenTermsTitle'), t('couldNotOpenTermsBody', { url: termsUrl })))
            }}>{t('marketTermsTitle')}</ProfileRow>
            <ProfileRow Icon={ShieldCheck} divided subtitle={t('privacyPolicySub')} onPress={() => {
              void Linking.openURL(privacyUrl).catch(() => Alert.alert(t('couldNotOpenPrivacyTitle'), t('couldNotOpenTermsBody', { url: privacyUrl })))
            }}>{t('privacyPolicyTitle')}</ProfileRow>
          </ProfileCard>
        </AccountPanel>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    {sheet === 'appearance' && <Sheet title={t('preferencesTitle')} backLabel={t('backToProfileLabel')} close={close}>
      <Label bold>{t('appearanceLabel')}</Label>
      <ProfileCard>
        {Object.entries(appearanceLabelKeys).map(([value, key], index) => (
          <AnimatedPress key={value} pressScale={0.98} accessibilityRole="radio" accessibilityState={{ checked: value === appearance }}
            onPress={() => setAppearance(value)}>
            <View style={[styles.appearanceRow, index > 0 && styles.appearanceDivider]}>
              <Label bold>{t(key)}</Label>
              <View style={[styles.radio, value === appearance && styles.radioSelected]}>
                {value === appearance && <View style={styles.radioDot} />}
              </View>
            </View>
          </AnimatedPress>
        ))}
      </ProfileCard>
      <Label bold>{t('languageLabel')}</Label>
      <ProfileCard>
        {languages.map((item, index) => (
          <AnimatedPress key={item.id} pressScale={0.98} accessibilityRole="radio" accessibilityState={{ checked: item.id === lang }}
            onPress={() => setLanguage(item.id)}>
            <View style={[styles.appearanceRow, index > 0 && styles.appearanceDivider]}>
              <Label bold>{item.label}</Label>
              <View style={[styles.radio, item.id === lang && styles.radioSelected]}>
                {item.id === lang && <View style={styles.radioDot} />}
              </View>
            </View>
          </AnimatedPress>
        ))}
      </ProfileCard>
      <Label bold>{t('searchRadiusTitle')}</Label>
      <ProfileCard>
        {[3, 10, 25].map((km, index) => (
          <AnimatedPress key={km} pressScale={0.98} accessibilityRole="radio" accessibilityState={{ checked: km === radius }}
            onPress={() => setRadius(km)}>
            <View style={[styles.appearanceRow, index > 0 && styles.appearanceDivider]}>
              <Label bold>{km} {t('kmUnit')}</Label>
              <View style={[styles.radio, km === radius && styles.radioSelected]}>
                {km === radius && <View style={styles.radioDot} />}
              </View>
            </View>
          </AnimatedPress>
        ))}
      </ProfileCard>
    </Sheet>}
    {sheet === 'history' && <Sheet title={t('orderHistoryTitle')} backLabel={t('backToProfileLabel')} close={close}>
      <PickupHistory onOrder={item => { close(); setOrder(item) }} />
    </Sheet>}
    {sheet === 'updates' && <Sheet title={t('pickupUpdatesTitle')} backLabel={t('backToProfileLabel')} close={close}>
      {preferences.data ? <PickupUpdates /> : <Label tone={color.muted}>{connected ? t('pickupPrefsUnavailable') : t('pickupPrefsConnect')}</Label>}
      {connected && preferences.isError && <Button onPress={() => preferences.refetch()}>{t('retryNow')}</Button>}
    </Sheet>}
    {order && <OrderSheet key={order.id} order={order} backLabel={t('backToOrdersLabel')} close={() => { setOrder(null); setSheet('history') }} />}
  </>
}

const appearanceLabelKeys = { dark: 'appearanceDark', light: 'appearanceLight', system: 'appearanceSystem' }

const getStyles = themedStyles(color => {
  const cardShadow = color.mode === 'light'
    ? { shadowColor: '#1C2414', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 }
    : {}
  return StyleSheet.create({
  appearanceRow: { minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  appearanceDivider: { paddingTop: 2 },
  radio: { width: 20, height: 20, borderRadius: 10, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { backgroundColor: accentFill },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: onAccent },
  profileHeader: { minHeight: 54, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: color.background },
  profileContent: { paddingHorizontal: 15, paddingTop: 20, paddingBottom: 30, gap: 13 },
  header: { paddingHorizontal: 17, minHeight: 62, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', backgroundColor: color.background },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  content: { padding: 16, paddingBottom: 24 },
  search: { height: 48, marginBottom: 14, paddingLeft: 12, paddingRight: 4, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, backgroundColor: color.input.fill },
  input: { flex: 1, color: color.input.text, fontFamily: fonts.body, paddingVertical: 0, height: 46 },
  hit: { width: 42, height: 42, backgroundColor: color.buttonFill, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 8 },
  section: { paddingTop: 16, paddingBottom: 12, gap: 6 },
  cardRowWrap: { marginBottom: 14 },
  empty: { minHeight: 160, justifyContent: 'center', alignItems: 'center', padding: 12, gap: 7 },
  strike: { textDecorationLine: 'line-through' },
  savedGrid: { gap: 12 },
  block: { borderRadius: 16, backgroundColor: color.panel, padding: 14, gap: 9, marginBottom: 12, ...cardShadow },
  radarSection: { gap: 9, marginTop: 10, marginBottom: 16 },
  radarRadius: { paddingHorizontal: 14, paddingVertical: 12, gap: 8, backgroundColor: color.surface, margin: 8, borderRadius: 12 },
  radarToggle: { flexDirection: 'row', gap: 6, borderRadius: 12, backgroundColor: color.background, padding: 4 },
  radarOption: { flex: 1, minWidth: 0 },
  radarChip: { minHeight: 44, padding: 5, borderRadius: 9, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  radarChipActive: { backgroundColor: accentFill },
  radarMessage: { padding: 14 },
  radarEmpty: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  radarEmptyIcon: { width: 37, height: 37, borderRadius: 10, backgroundColor: color.accentSurface, alignItems: 'center', justifyContent: 'center' },
  radarEmptyText: { flex: 1, gap: 3 },
  recentWrap: { gap: 6, marginBottom: 12 },
  recentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mapFrame: { position: 'relative' },
  mapPreview: {
    position: 'absolute', left: 10, right: 10, bottom: 10,
    borderRadius: 16, backgroundColor: color.panel, padding: 12, gap: 10,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 4 } : {}),
  },
  mapPreviewHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  previewClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  detailScreenRoot: { flex: 1, backgroundColor: color.background },
  detailTopBar: {
    minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
  detailBackBtn: {
    minHeight: 36, paddingLeft: 8, paddingRight: 12, borderRadius: 18,
    backgroundColor: color.surface, flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0,
  },
  detailTitleBtn: { flex: 1, minWidth: 0, justifyContent: 'center', minHeight: 40 },
  detailScrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  topHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  topIconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heroPassCard: { borderRadius: 22, overflow: 'hidden', backgroundColor: accentFill, ...cardShadow },
  heroPassTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  heroBrandText: { flex: 1, letterSpacing: 1.2 },
  heroSamplePill: {
    minHeight: 28, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#000000',
    alignItems: 'center', justifyContent: 'center',
  },
  heroPassBody: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  heroPassTextCol: { flex: 1, minWidth: 0 },
  heroOverline: { letterSpacing: 1.4, opacity: 0.85 },
  heroTitle: { lineHeight: 26, marginTop: 4 },
  heroPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 12 },
  heroHappyHourPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    marginTop: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#000000',
  },
  cravingShortcutPill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12,
    paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, backgroundColor: color.purpleSurface,
  },
  cravingCard: { padding: 16, borderRadius: 18, backgroundColor: color.panel, gap: 10, marginBottom: 14, ...cardShadow },
  cravingHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cravingInput: {
    minHeight: 46, borderRadius: 14, backgroundColor: color.input.fill, color: color.input.text,
    paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 14,
  },
  cravingAlertRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12,
    backgroundColor: color.surface, paddingHorizontal: 12, paddingVertical: 10,
  },
  cravingDeleteBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, backgroundColor: color.coralSurface },
  heroOriginalPrice: { width: 68, textAlign: 'right', textDecorationLine: 'line-through', opacity: 0.72 },
  heroArtColumn: { width: 136, height: 112, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  heroShelfFooter: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#000000', paddingHorizontal: 16, paddingVertical: 14,
  },
  heroShelfCol: { flex: 1, minWidth: 0, gap: 4 },
  heroShelfDivider: { width: 1, height: 34, backgroundColor: 'rgba(255,255,255,0.28)' },
  sectionWrap: { marginTop: 22 },
  sectionWrapLarge: { marginTop: 28 },
  sectionHeading: { lineHeight: 26 },
  bodyCopy: { marginTop: 10, lineHeight: 22 },
  subCopy: { marginTop: 6, lineHeight: 22 },
  detailCard: { marginTop: 10, padding: 16, borderRadius: 18, backgroundColor: color.panel, ...cardShadow },
  shopCardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sampleFollowBox: {
    minHeight: 44, minWidth: 72, paddingHorizontal: 14, borderRadius: 10,
    backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  shopLogoTile: {
    width: 48, height: 48, borderRadius: 10, backgroundColor: color.purpleSurface,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  shopCardDivider: { height: 1, backgroundColor: color.line, marginVertical: 14 },
  shopMetaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
  specList: { marginTop: 10, gap: 6 },
  specRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
  specLabel: { width: 104, flexShrink: 0 },
  specValue: { flex: 1, lineHeight: 22 },
  snapshotRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  snapshotTile: { flex: 1, padding: 14, borderRadius: 10, backgroundColor: color.surface, gap: 3 },
  pickupWindowBox: { marginTop: 22, padding: 16, borderRadius: 18, backgroundColor: color.panel, gap: 8, ...cardShadow },
  pickupWindowRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reportRedBtn: {
    marginTop: 22, minHeight: 48, borderRadius: 10, paddingHorizontal: 16,
    backgroundColor: color.mode === 'light' ? '#C7442B' : coralFill,
    flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  carouselHeaderRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  stickyFooterBar: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: color.background, gap: 6 },
  stickyFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stickyQtyStepper: {
    flexDirection: 'row', alignItems: 'center', gap: 2, padding: 4, borderRadius: 12, backgroundColor: color.surface,
  },
  qtyStepBtn: { width: 34, height: 38, borderRadius: 9, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  stickyPriceCol: { flex: 1, minWidth: 0, gap: 1 },
  stickyCtaBtn: {
    minHeight: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: accentFill,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  tagSummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagSummaryPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: color.accentSurface },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  followedShopSection: { gap: 12, marginBottom: 10 },
  followedShopCard: { padding: 16, borderRadius: 18, backgroundColor: color.panel, gap: 10, ...cardShadow },
  followedShopTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  followedCountPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, backgroundColor: color.accentSurface },
  followedShopBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  followedEmptyItemsBox: { padding: 14, borderRadius: 14, backgroundColor: color.surface },
  advisoryBox: { padding: 13, borderRadius: 14, backgroundColor: color.dangerSurface, gap: 6 },
  relatedStrip: { gap: 12, paddingTop: 12, paddingRight: 16 },
  relatedTile: { width: 232, borderRadius: 18, backgroundColor: color.panel, overflow: 'hidden', ...cardShadow },
  relatedTileMedia: {
    height: 158, backgroundColor: accentFill, paddingHorizontal: 14, paddingVertical: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  relatedArtBox: { width: '100%', height: '100%', borderRadius: 12, overflow: 'hidden' },
  relatedTileBody: { padding: 14, gap: 6 },
  relatedPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  relatedOriginalPrice: { width: 52, textAlign: 'right', textDecorationLine: 'line-through' },
}) })
