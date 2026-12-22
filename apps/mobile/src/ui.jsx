import { Heart, X } from './icons'
import { useEffect, useState } from 'react'
import { Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { SvgXml } from 'react-native-svg'
import { dietaryLabels, savingsPercent } from '@lastcart/shared'
import { imageUrl } from './api'
import { money } from './demo'
import { useT } from './i18n'
import { illustrations } from './illustrations'
import { useShop } from './state'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'

export function Label({ children, size = 13, tone = undefined, bold = false, display = false, style = undefined, ...props }) {
  const color = useTheme()
  return <Text {...props} style={[
    { color: tone ?? color.text, fontSize: size, fontFamily: display ? fonts.display : bold ? fonts.bold : fonts.body }, style,
  ]}>{children}</Text>
}

export function BrandLockup({ compact = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const markSize = compact ? 29 : 40
  const wordSize = compact ? 24 : 34
  return <View accessible accessibilityLabel="LastCart" style={styles.brandLockup}>
    <Image source={require('../assets/lastcart-logo.png')} accessible={false} resizeMode="contain"
      style={{ width: markSize, height: markSize, tintColor: color.acid }} />
    <Label display size={wordSize} tone={color.acid} numberOfLines={1}
      style={[styles.wordmark, { lineHeight: wordSize + 3 }]}>LASTCART</Label>
  </View>
}

export function Button({ children, onPress, primary = false, selected = false, disabled = false, label = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      android_ripple={{ color: '#80808025' }}
      style={({ pressed }) => [
        styles.button,
        (primary || selected) && styles.selected,
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.72 },
      ]}>
      <Label bold style={{ textAlign: 'center' }} tone={primary || selected ? onAccent : color.text}>{children}</Label>
    </Pressable>
  )
}

export function ProductImage({ deal }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const uri = imageUrl(deal.imagePath)
  return <View style={StyleSheet.absoluteFill}>
    {uri && failedUrl !== uri
      ? <Image source={{ uri }} onError={() => setFailedUrl(uri)} resizeMode="cover" style={StyleSheet.absoluteFill} />
      : <SvgXml xml={illustrations[deal.art] ?? illustrations.bread} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />}
  </View>
}

export function ExpiryCountdown({ deal }) {
  const color = useTheme()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!deal.dateAt) return undefined
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [deal.dateAt])
  if (!deal.dateAt) return <Label size={11} tone={color.orange}>Sample expiry</Label>
  const minutes = Math.ceil((deal.dateAt - now) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes % 1440 / 60)
  const timeLeft = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
  return <Label bold size={11} tone={color.orange}>
    {minutes <= 0 ? 'Expired' : `${deal.dateType === 'Best before' ? 'Best before' : 'Expires'} in ${timeLeft}`}
  </Label>
}

const istTime = ms => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
}).format(new Date(ms))

export function pickupWindowLabel(deal) {
  if (!deal?.pickupUntil) return null
  if (deal.pickupFrom) return `Pickup ${istTime(deal.pickupFrom)} – ${istTime(deal.pickupUntil)} IST`
  return `Pickup until ${istTime(deal.pickupUntil)} IST`
}

export function ShopScoreBadge({ shopRating }) {
  const color = useTheme()
  if (!shopRating || !shopRating.total) return null
  return (
    <Label bold size={11} tone={color.acid}>
      ★ {shopRating.scorePercent}% positive ({shopRating.total} verified {shopRating.total === 1 ? 'pickup' : 'pickups'})
    </Label>
  )
}

export function DietaryChips({ tags }) {
  const color = useTheme()
  const styles = getStyles(color)
  if (!tags?.length) return null
  return (
    <View style={styles.chipRow}>
      {tags.map(tag => (
        <View key={tag} style={[styles.tagChip, tag === 'non_veg' || tag === 'contains_egg' || tag === 'contains_nuts' ? styles.tagWarn : null]}>
          <Label bold size={10} tone={tag === 'non_veg' || tag === 'contains_egg' || tag === 'contains_nuts' ? color.orange : color.acid}>
            {dietaryLabels[tag] ?? tag}
          </Label>
        </View>
      ))}
    </View>
  )
}

export function DirectionsButton({ latitude, longitude, label = 'Directions' }) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) return null
  const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}`
  return <Button onPress={() => Linking.openURL(url).catch(() => Alert.alert('Could not open maps', `Coordinates: ${latitude}, ${longitude}`))}>{label}</Button>
}

export function ContactShop({ phone }) {
  const color = useTheme()
  const [failed, setFailed] = useState(false)
  if (!/^\+?[0-9]{10,15}$/.test(phone ?? '')) return null
  return <>
    <Button onPress={() => Linking.openURL(`tel:${phone}`).catch(() => setFailed(true))}>Contact shop</Button>
    {failed && <Label selectable tone={color.muted}>Call {phone}</Label>}
  </>
}

export function ProductCard({ deal, onOpen, index }) {
  const color = useTheme()
  const styles = getStyles(color)
  const saved = useShop(state => state.saved.includes(deal.id))
  const toggle = useShop(state => state.toggleSaved)
  const reduced = useReducedMotion()

  return (
    <Animated.View entering={reduced ? undefined : FadeInUp.delay(Math.min(index, 5) * 30).duration(220)} style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${deal.name}`}
        onPress={() => onOpen(deal)} style={styles.photo}>
        <ProductImage deal={deal} />
        {savingsPercent(deal) > 0 && <Label display size={23} tone={onAccent} style={styles.discount}>−{savingsPercent(deal)}%</Label>}
        {deal.listingKind === 'surprise_bag' && (
          <Label bold size={10} tone={color.acid} style={styles.bagBadge}>SURPRISE BAG</Label>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? `Unsave ${deal.name}` : `Save ${deal.name}`}
        onPress={() => toggle(deal)} style={styles.heart}>
        <Heart size={20} color={saved ? accentFill : '#F2F1E8'} fill={saved ? accentFill : 'none'} />
      </Pressable>
      <Pressable onPress={() => onOpen(deal)} accessibilityRole="button" style={styles.info}>
        <Label size={10} tone={color.muted} numberOfLines={1}>
          {deal.shop.toUpperCase()} · {deal.distance.toFixed(1)} KM{deal.shopRating?.total ? ` · ★ ${deal.shopRating.scorePercent}%` : ''}
        </Label>
        <Label bold numberOfLines={2}>{deal.name}</Label>
        {deal.dietary?.length ? (
          <Label size={10} tone={deal.dietary.includes('non_veg') ? color.orange : color.acid} numberOfLines={1}>
            {deal.dietary.slice(0, 3).map(tag => dietaryLabels[tag] ?? tag).join(' · ')}
          </Label>
        ) : null}
        {pickupWindowLabel(deal) && <Label size={11} tone={color.acid}>{pickupWindowLabel(deal)}</Label>}
        <ExpiryCountdown deal={deal} />
        <View style={styles.productPrices}>
          <Label display size={31} tone={color.acid}>{money(deal.pricePaise)}</Label>
          <Label size={11} tone={color.muted} style={{ textDecorationLine: 'line-through' }}>MRP {money(deal.originalPaise)}</Label>
        </View>
        <Label size={10} tone={color.muted}>{deal.stock} left{deal.shopId ? '' : ' · demo'}</Label>
      </Pressable>
    </Animated.View>
  )
}

export function Sheet({ title, children, close, backLabel = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const translate = useSharedValue(550)
  const reduced = useReducedMotion()
  useEffect(() => {
    translate.value = reduced ? 0 : withSpring(0, { damping: 24, stiffness: 230 })
  }, [translate, reduced])
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: translate.value }] }))
  const dismiss = usePanGesture({
    activeOffsetY: 16,
    onUpdate: event => {
      translate.value = Math.max(0, event.translationY)
    },
    onFinalize: event => {
      if (!event.canceled && translate.value > 70) scheduleOnRN(close)
      else translate.value = withSpring(0, { reduceMotion: ReduceMotion.System })
    },
  })
  return (
    <Modal transparent visible onRequestClose={close} animationType="none">
      <View style={styles.modal}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={close} style={StyleSheet.absoluteFill} />
        <Animated.View accessibilityViewIsModal style={[styles.sheet, motion]}>
          <GestureDetector gesture={dismiss}>
            <View style={styles.sheetHeader}>
              <View style={styles.handle} />
              <View style={styles.priceRow}>
                <Label display size={35} style={{ flex: 1 }}>{title}</Label>
                <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={backLabel || "Close"}
                  style={[styles.close, backLabel && { width: "auto", paddingHorizontal: 12 }]}>
                  {backLabel ? <Label bold>‹ Back</Label> : <X size={20} color={color.text} />}
                </Pressable>
              </View>
            </View>
          </GestureDetector>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32, gap: 12 }}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  )
}

export function OfflineBanner({ visible, onRetry = undefined, message = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  if (!visible) return null
  return (
    <View accessibilityRole="alert" style={styles.offlineBanner}>
      <Label size={12} bold tone={color.orange} style={{ flex: 1 }}>{message || t('offlineBannerText')}</Label>
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.offlineRetry}>
          <Label size={12} bold tone={color.acid}>{t('retryNow')}</Label>
        </Pressable>
      )}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: color.accentSurface, borderWidth: 1, borderColor: color.line },
  tagWarn: { backgroundColor: color.dangerSurface },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, paddingRight: 4 },
  wordmark: { flexShrink: 1, includeFontPadding: false, letterSpacing: -0.8, transform: [{ skewX: '-11deg' }] },
  button: { backgroundColor: color.buttonFill, borderRadius: 9, overflow: 'hidden', minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: accentFill },
  card: { flex: 1, minWidth: 0, borderColor: color.line, borderWidth: 1, backgroundColor: color.panel, overflow: 'hidden' },
  photo: { height: 132, overflow: 'hidden' },
  discount: { position: 'absolute', left: 0, top: 0, paddingHorizontal: 6, backgroundColor: accentFill },
  bagBadge: { position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: '#080908E0' },
  heart: { position: 'absolute', right: 4, top: 4, width: 44, height: 44, backgroundColor: '#080908DB', alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  info: { padding: 9, gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  productPrices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  sheet: { backgroundColor: color.panel, maxHeight: '83%', paddingHorizontal: 18, borderWidth: 1, borderColor: color.line, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  sheetHeader: { paddingTop: 10, paddingBottom: 12 },
  handle: { width: 36, height: 4, borderRadius: 3, backgroundColor: color.muted, alignSelf: 'center', marginBottom: 8 },
  close: { width: 44, height: 44, backgroundColor: color.buttonFill, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  offlineBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 8, marginBottom: 4,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1,
    borderColor: color.orange, backgroundColor: color.dangerSurface,
  },
  offlineRetry: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: color.buttonFill },
}))
