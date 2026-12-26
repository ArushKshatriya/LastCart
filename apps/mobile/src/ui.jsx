import { Bell, Heart, MapPin, MessageSquare, Package, Phone, Share2, Store, X, Zap } from './icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Alert, Image, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { SvgXml } from 'react-native-svg'
import { savingsPercent, shopOpenState } from '@lastcart/shared'
import { connected, followedShops, followShop, imageUrl, unfollowShop } from './api'
import { money } from './demo'
import { intlLocale, tDietary, tLocality, translate, useT } from './i18n'
import { productIllustration } from './illustrations'
import { useShop } from './state'
import { accentFill, coralFill, onAccent, purpleFill, useTheme, themedStyles, fonts } from './theme'

export function useKeyboardHeight() {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const onShow = Keyboard.addListener(showEvent, event => setHeight(event.endCoordinates?.height ?? 0))
    const onHide = Keyboard.addListener(hideEvent, () => setHeight(0))
    return () => {
      onShow.remove()
      onHide.remove()
    }
  }, [])
  return height
}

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

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** @param {any} props */
export function AnimatedPress({
  children,
  style = undefined,
  disabled = false,
  pressScale = 0.96,
  pressOpacity = 0.84,
  disabledOpacity = 1,
  onPressIn = undefined,
  onPressOut = undefined,
  ...props
}) {
  const reduced = useReducedMotion()
  const scale = useSharedValue(1)
  const opacity = useSharedValue(1)

  const motion = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: disabled ? disabledOpacity : opacity.value,
  }), [disabled, disabledOpacity])

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={event => {
        if (!reduced && !disabled) {
          scale.value = withSpring(pressScale, { damping: 18, stiffness: 380, mass: 0.6 })
          opacity.value = withTiming(pressOpacity, { duration: 90 })
        }
        onPressIn?.(event)
      }}
      onPressOut={event => {
        if (!reduced) {
          scale.value = withSpring(1, { damping: 16, stiffness: 300, mass: 0.6 })
          opacity.value = withTiming(1, { duration: 150 })
        }
        onPressOut?.(event)
      }}
      style={[motion, style]}
    >
      {children}
    </AnimatedPressable>
  )
}

/** @param {{ open: boolean, children: any, style?: any }} props */
export function Collapsible({ open, children, style = undefined }) {
  const reduced = useReducedMotion()
  const [measuredHeight, setMeasuredHeight] = useState(0)
  const progress = useSharedValue(open ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      progress.value = open ? 1 : 0
      return
    }
    progress.value = open
      ? withSpring(1, { damping: 22, stiffness: 230, mass: 0.75 })
      : withTiming(0, { duration: 190 })
  }, [open, reduced, progress])

  const containerMotion = useAnimatedStyle(() => {
    if (measuredHeight <= 0) {
      return open ? { opacity: 1 } : { height: 0, opacity: 0, overflow: 'hidden' }
    }
    return {
      height: progress.value * measuredHeight,
      opacity: progress.value,
      overflow: 'hidden',
    }
  }, [measuredHeight, open])

  const innerPositioned = measuredHeight > 0 || !open

  return (
    <Animated.View style={[containerMotion, style]}>
      <View
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        style={innerPositioned ? { position: 'absolute', top: 0, left: 0, right: 0 } : undefined}
        onLayout={event => {
          const next = Math.ceil(event.nativeEvent.layout.height)
          if (next > 0 && Math.abs(next - measuredHeight) > 1) setMeasuredHeight(next)
        }}
      >
        {children}
      </View>
    </Animated.View>
  )
}

/** @param {{ active: boolean, deg?: number, children: any, style?: any }} props */
export function AnimatedRotate({ active, deg = 90, children, style = undefined }) {
  const reduced = useReducedMotion()
  const angle = useSharedValue(active ? deg : 0)

  useEffect(() => {
    angle.value = reduced ? (active ? deg : 0) : withSpring(active ? deg : 0, { damping: 18, stiffness: 280 })
  }, [active, deg, reduced, angle])

  const motion = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.value}deg` }],
  }))

  return <Animated.View style={[motion, style]}>{children}</Animated.View>
}

export function Button({ children, onPress, primary = false, selected = false, disabled = false, label = undefined, accent = 'lime' }) {
  const color = useTheme()
  const styles = getStyles(color)
  const activeBg = accent === 'purple' ? purpleFill : accent === 'coral' ? coralFill : accentFill
  return (
    <AnimatedPress
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      disabledOpacity={0.45}
      pressScale={0.955}
      onPress={onPress}
      android_ripple={{ color: '#80808025' }}
      style={[styles.button, (primary || selected) && { backgroundColor: activeBg }]}
    >
      <Label bold style={{ textAlign: 'center' }} tone={primary || selected ? onAccent : color.text}>{children}</Label>
    </AnimatedPress>
  )
}

export function ProductImage({ deal, contain = false }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const uri = imageUrl(deal.imagePath)
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {uri && failedUrl !== uri
      ? <Image source={{ uri }} onError={() => setFailedUrl(uri)} resizeMode={contain ? 'contain' : 'cover'} style={StyleSheet.absoluteFill} />
      : <SvgXml xml={productIllustration(deal)} width="100%" height="100%" preserveAspectRatio={contain ? 'xMidYMid meet' : 'xMidYMid slice'} />}
  </View>
}

export function ExpiryCountdown({ deal }) {
  const color = useTheme()
  const { t } = useT()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!deal.dateAt) return undefined
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [deal.dateAt])
  if (!deal.dateAt) return <Label size={11} tone={color.coral}>{t('sampleExpiry')}</Label>
  const minutes = Math.ceil((deal.dateAt - now) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes % 1440 / 60)
  const mins = minutes % 60
  const timeLeft = days > 0
    ? t('durDaysHours', { days, hours })
    : hours > 0
      ? t('durHoursMins', { hours, mins })
      : t('durMins', { mins })
  return <Label bold size={11} tone={color.coral}>
    {minutes <= 0
      ? t('expiredLabel')
      : t(deal.dateType === 'Best before' ? 'bestBeforeIn' : 'expiresIn', { time: timeLeft })}
  </Label>
}

function istTime(ms, lang = 'en') {
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
    }).format(new Date(ms))
  }
}

export function formatShopClock(hhmm, lang = 'en') {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return ''
  const [h, m] = hhmm.split(':').map(Number)
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'UTC', hour: 'numeric', minute: '2-digit',
    }).format(new Date(Date.UTC(2024, 0, 1, h, m)))
  } catch {
    const suffix = h >= 12 ? 'PM' : 'AM'
    return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${suffix}`
  }
}

export function ShopStatusLine({ openTime, closeTime, detailed = false, pill = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { lang, t } = useT()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!openTime || !closeTime) return undefined
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [openTime, closeTime])
  const state = shopOpenState(openTime, closeTime, now)
  if (!state) return null
  const openStr = formatShopClock(state.openTime, lang)
  const closeStr = formatShopClock(state.closeTime, lang)
  if (pill) {
    return (
      <View style={[styles.statusPill, state.isOpen ? styles.statusPillOpen : styles.statusPillClosed]}>
        <View style={[styles.statusDot, { backgroundColor: state.isOpen ? color.acid : color.orange }]} />
        <Label bold size={10} tone={state.isOpen ? color.acid : color.orange} numberOfLines={1}>
          {state.isOpen ? t('shopOpenHoursDetail', { close: closeStr }) : t('shopClosedHoursDetail', { open: openStr })}
        </Label>
      </View>
    )
  }
  if (detailed) {
    return (
      <View style={[styles.statusPill, state.isOpen ? styles.statusPillOpen : styles.statusPillClosed, { alignSelf: 'flex-start' }]}>
        <View style={[styles.statusDot, { backgroundColor: state.isOpen ? color.acid : color.orange }]} />
        <Label bold size={12} tone={state.isOpen ? color.acid : color.orange}>
          {state.isOpen
            ? `${t('shopOpenBadge')} · ${t('shopTimingsDisplay', { open: openStr, close: closeStr })}`
            : `${t('shopClosedHoursDetail', { open: openStr })} (${t('shopTimingsDisplay', { open: openStr, close: closeStr })})`}
        </Label>
      </View>
    )
  }
  return (
    <Label bold size={11} tone={state.isOpen ? color.acid : color.orange} numberOfLines={1}>
      {state.isOpen
        ? t('shopOpenHoursDetail', { close: closeStr })
        : t('shopClosedHoursDetail', { open: openStr })}
    </Label>
  )
}

export function pickupWindowLabel(deal, lang = 'en') {
  if (!deal?.pickupUntil) return null
  if (deal.pickupFrom) {
    return translate(lang, 'pickupWindowRange', { from: istTime(deal.pickupFrom, lang), until: istTime(deal.pickupUntil, lang) })
  }
  return translate(lang, 'pickupWindowUntil', { until: istTime(deal.pickupUntil, lang) })
}

export function ShopScoreBadge({ shopRating }) {
  const color = useTheme()
  const { t } = useT()
  if (!shopRating || !shopRating.total) return null
  return (
    <Label bold size={11} tone={color.acid}>
      {t(shopRating.total === 1 ? 'shopScoreOne' : 'shopScoreMany', { pct: shopRating.scorePercent, count: shopRating.total })}
    </Label>
  )
}

export function DietaryChips({ tags }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { lang } = useT()
  if (!tags?.length) return null
  return (
    <View style={styles.chipRow}>
      {tags.map(tag => (
        <View key={tag} style={[styles.tagChip, tag === 'non_veg' || tag === 'contains_egg' || tag === 'contains_nuts' ? styles.tagWarn : null]}>
          <Label bold size={10} tone={tag === 'non_veg' || tag === 'contains_egg' || tag === 'contains_nuts' ? color.orange : color.acid}>
            {tDietary(lang, tag)}
          </Label>
        </View>
      ))}
    </View>
  )
}

export function DirectionsButton({ latitude, longitude, address = undefined, label = undefined }) {
  const { t } = useT()
  const hasCoords = Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude !== 0 || longitude !== 0)
  const cleanAddress = typeof address === 'string' ? address.trim() : ''
  if (!hasCoords && !cleanAddress) return null
  const destination = hasCoords ? `${latitude},${longitude}` : cleanAddress
  const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
  const fallback = hasCoords ? t('coordinatesText', { latitude, longitude }) : cleanAddress
  return <Button onPress={() => Linking.openURL(url).catch(() => Alert.alert(t('couldNotOpenMapsTitle'), fallback))}>{label ?? t('directions')}</Button>
}

export function ContactShop({ phone }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [failed, setFailed] = useState(false)
  if (!/^\+?[0-9]{10,15}$/.test(phone ?? '')) {
    return (
      <View style={styles.contactPrivateBox}>
        <Label size={12} tone={color.muted}>{t('contactPrivateNote')}</Label>
      </View>
    )
  }
  const digits = String(phone).replace(/\D/g, '')
  const waDigits = digits.length === 10 ? `91${digits}` : digits
  const smsUrl = `sms:${phone}`
  const waUrl = `https://wa.me/${waDigits}`
  return (
    <View style={styles.contactBox}>
      <Label size={12} bold tone={color.acid}>{t('callPhone', { phone })}</Label>
      <Label size={11} tone={color.muted}>{t('reachOutNote')}</Label>
      <View style={styles.contactActions}>
        <AnimatedPress pressScale={0.95} accessibilityRole="button" style={styles.contactActionBtn}
          onPress={() => Linking.openURL(`tel:${phone}`).catch(() => setFailed(true))}>
          <Phone size={14} color={color.acid} />
          <Label size={12} bold tone={color.text}>{t('contactShop')}</Label>
        </AnimatedPress>
        <AnimatedPress pressScale={0.95} accessibilityRole="button" style={styles.contactActionBtn}
          onPress={() => Linking.openURL(smsUrl).catch(() => setFailed(true))}>
          <MessageSquare size={14} color={color.acid} />
          <Label size={12} bold tone={color.text}>{t('smsShop')}</Label>
        </AnimatedPress>
        <AnimatedPress pressScale={0.95} accessibilityRole="button" style={styles.contactActionBtn}
          onPress={() => Linking.openURL(waUrl).catch(() => setFailed(true))}>
          <MessageSquare size={14} color={color.acid} />
          <Label size={12} bold tone={color.text}>{t('whatsappShop')}</Label>
        </AnimatedPress>
      </View>
      {failed && <Label selectable size={12} tone={color.muted}>{t('callPhone', { phone })}</Label>}
    </View>
  )
}

export function FollowShopPill({ shopId, variant = 'pill' }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const client = useQueryClient()
  const place = useShop(state => state.place)
  const radius = useShop(state => state.radius)
  const follows = useQuery({ queryKey: ['followed-shops'], queryFn: followedShops, enabled: connected })
  const isFollowing = Boolean(shopId && follows.data?.items?.some(item => item.shopId === shopId))
  const toggle = useMutation({
    mutationFn: () => {
      if (isFollowing) return unfollowShop(shopId)
      const coords = place?.coordinates
      return followShop(shopId, coords ? { latitude: coords[1], longitude: coords[0], radiusKm: radius } : {})
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['followed-shops'] })
    },
  })
  if (!connected || !shopId) return null
  if (variant === 'box') {
    return (
      <AnimatedPress
        pressScale={0.95}
        accessibilityRole="button"
        accessibilityState={{ selected: isFollowing }}
        disabled={toggle.isPending}
        onPress={() => toggle.mutate()}
        style={[styles.followBox, isFollowing && styles.followChipActive, toggle.isPending && { opacity: 0.6 }]}
      >
        <Label bold size={13} tone={isFollowing ? color.purple : color.text}>
          {isFollowing ? t('followingShort') : t('followPillLabel')}
        </Label>
      </AnimatedPress>
    )
  }
  return (
    <AnimatedPress
      pressScale={0.93}
      accessibilityRole="button"
      accessibilityState={{ selected: isFollowing }}
      disabled={toggle.isPending}
      onPress={() => toggle.mutate()}
      style={[styles.followChip, isFollowing && styles.followChipActive, toggle.isPending && { opacity: 0.6 }]}
    >
      <Bell
        size={12}
        color={isFollowing ? color.purple : color.muted}
        fill={isFollowing ? color.purple : 'none'}
      />
      <Label bold size={11} tone={isFollowing ? color.purple : color.text}>
        {isFollowing ? t('followingPillLabel') : t('followPillLabel')}
      </Label>
    </AnimatedPress>
  )
}

export function ProductCard({ deal, onOpen, index, onOpenShop = undefined, onReport = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { lang, t } = useT()
  const saved = useShop(state => state.saved.includes(deal.id))
  const toggle = useShop(state => state.toggleSaved)
  const reduced = useReducedMotion()
  const heartScale = useSharedValue(1)
  const prevSaved = useRef(saved)
  useEffect(() => {
    if (!reduced && saved && !prevSaved.current) {
      heartScale.value = withSequence(
        withSpring(1.32, { damping: 10, stiffness: 420 }),
        withSpring(1, { damping: 14, stiffness: 260 }),
      )
    }
    prevSaved.current = saved
  }, [saved, reduced, heartScale])
  const heartMotion = useAnimatedStyle(() => ({ transform: [{ scale: heartScale.value }] }))

  const discountPct = savingsPercent(deal)
  const hasCoords = Number.isFinite(deal.latitude) && Number.isFinite(deal.longitude) && (deal.latitude !== 0 || deal.longitude !== 0)
  const hasDistance = hasCoords || deal.distance > 0

  function shareDeal() {
    const link = `lastcart://deal/${deal.id}`
    void Share.share({
      title: deal.name,
      message: `${deal.name} at ${deal.shop} (${money(deal.pricePaise)}, was ${money(deal.originalPaise)}) — ${link}`,
      url: link,
    }).catch(() => {})
  }

  return (
    <Animated.View entering={reduced ? undefined : FadeInUp.delay(Math.min(index, 6) * 35).duration(220)} style={styles.card}>
      <AnimatedPress accessibilityRole="button" accessibilityLabel={`View ${deal.name}`}
        pressScale={0.99} onPress={() => onOpen(deal)} style={styles.photo}>
        <ProductImage deal={deal} />
        <View pointerEvents="box-none" style={styles.mediaTopRow}>
          {discountPct > 0 ? (
            <View style={styles.discountBadge}>
              <Label display size={16} tone={onAccent}>{t('discountOffBadge', { pct: discountPct })}</Label>
            </View>
          ) : <View />}
          <View style={styles.mediaActions}>
            <AnimatedPress accessibilityRole="button" accessibilityLabel={`${t('shareDeal')} ${deal.name}`}
              pressScale={0.86} onPress={shareDeal} style={styles.circleBtn}>
              <Share2 size={15} color="#F2F1E8" />
            </AnimatedPress>
            <AnimatedPress accessibilityRole="button" accessibilityLabel={saved ? `Unsave ${deal.name}` : `Save ${deal.name}`}
              pressScale={0.84} onPress={() => toggle(deal)} style={styles.circleBtn}>
              <Animated.View style={heartMotion}>
                <Heart size={16} color={saved ? coralFill : '#F2F1E8'} fill={saved ? coralFill : 'none'} />
              </Animated.View>
            </AnimatedPress>
          </View>
        </View>
        <View pointerEvents="none" style={styles.mediaBottomRow}>
          <View style={styles.mediaBottomLeft}>
            {deal.listingKind === 'surprise_bag' && (
              <View style={styles.overlayAccentPill}>
                <Label bold size={10} tone={onAccent}>{t('surpriseBagUpper')}</Label>
              </View>
            )}
            {(deal.happyHourTriggeredAt || deal.happyHourEnabled) && (
              <View style={styles.overlayHappyHourPill}>
                <Zap size={10} color={onAccent} fill={onAccent} />
                <Label bold size={10} tone={onAccent}>
                  {deal.happyHourTriggeredAt
                    ? t('happyHourBadgeLive')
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
          <View style={[styles.overlayQtyPill, deal.stock <= 2 && styles.overlayQtyLow]}>
            <Package size={12} color={deal.stock <= 2 ? coralFill : accentFill} />
            <Label bold size={12} tone={deal.stock <= 2 ? coralFill : '#F2F1E8'}>
              {t('qtyCardBadge', { stock: deal.stock })}
            </Label>
          </View>
        </View>
      </AnimatedPress>

      <View style={styles.info}>
        <View style={styles.shopBar}>
          {deal.shopId && onOpenShop ? (
            <AnimatedPress pressScale={0.97} accessibilityRole="button" accessibilityLabel={`Open ${deal.shop}`}
              onPress={() => onOpenShop(deal.shopId)} style={styles.shopNameBtn}>
              <Store size={15} color={color.acid} />
              <Label bold size={15} tone={color.acid} numberOfLines={1} style={{ flexShrink: 1 }}>
                {deal.shop}
              </Label>
            </AnimatedPress>
          ) : (
            <AnimatedPress pressScale={0.99} accessibilityRole="button" accessibilityLabel={`View ${deal.name}`}
              onPress={() => onOpen(deal)} style={styles.shopNameBtn}>
              <Store size={15} color={deal.shopId ? color.acid : color.muted} />
              <Label bold size={15} tone={deal.shopId ? color.acid : color.text} numberOfLines={1} style={{ flexShrink: 1 }}>
                {deal.shop}
              </Label>
            </AnimatedPress>
          )}
          <FollowShopPill shopId={deal.shopId} />
        </View>

        <AnimatedPress pressScale={0.99} onPress={() => onOpen(deal)} accessibilityRole="button" style={styles.cardBodyTap}>
          <Label bold size={17} numberOfLines={2}>{deal.name}</Label>

          <View style={styles.metaPillsRow}>
            <ShopStatusLine openTime={deal.shopOpenTime} closeTime={deal.shopCloseTime} pill />
            {(deal.locality || hasDistance) && (
              <Label size={11} tone={color.muted} numberOfLines={1}>
                {deal.locality ? tLocality(lang, deal.locality) : ''}
                {deal.locality && hasDistance ? ' · ' : ''}
                {hasDistance ? `${deal.distance.toFixed(1)} ${t('kmUnit')}` : ''}
              </Label>
            )}
            <View style={styles.expiryPill}>
              <ExpiryCountdown deal={deal} />
            </View>
          </View>

          <View style={styles.priceFooterRow}>
            <View style={styles.productPrices}>
              <Label display size={26} tone={color.acid}>{money(deal.pricePaise)}</Label>
              <Label size={12} tone={color.muted} style={{ textDecorationLine: 'line-through' }}>
                {money(deal.originalPaise)}
              </Label>
            </View>
            <View style={[styles.stockPill, deal.stock <= 2 && styles.stockPillLow]}>
              <Package size={14} color={deal.stock <= 2 ? color.orange : color.acid} />
              <Label bold size={13} tone={deal.stock <= 2 ? color.orange : color.acid}>
                {t(deal.shopId ? 'stockLeft' : 'stockLeftDemo', { stock: deal.stock })}
              </Label>
            </View>
          </View>
        </AnimatedPress>
      </View>
    </Animated.View>
  )
}

export function Sheet({ title, children, close, backLabel = undefined, fullScreen = false, compactHeader = false, footer = undefined, resetKey = undefined, headerRight = undefined, scrollEnabled = true }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const insets = useSafeAreaInsets()
  const kbHeight = useKeyboardHeight()
  const scrollRef = useRef(null)
  const translate = useSharedValue(550)
  const reduced = useReducedMotion()
  useEffect(() => {
    translate.value = reduced ? 0 : withSpring(0, { damping: 24, stiffness: 230 })
  }, [translate, reduced])
  useEffect(() => {
    if (resetKey !== undefined) {
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    }
  }, [resetKey])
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
      <KeyboardAvoidingView behavior="padding" style={styles.modal}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={close} style={StyleSheet.absoluteFill} />
        <Animated.View accessibilityViewIsModal style={[
          styles.sheet,
          fullScreen
            ? {
                flex: 1,
                maxHeight: '100%',
                marginTop: compactHeader ? 0 : Math.max(insets.top, 8),
                paddingTop: compactHeader ? insets.top : 0,
                paddingHorizontal: 0,
                backgroundColor: color.background,
                ...(compactHeader ? { borderTopLeftRadius: 0, borderTopRightRadius: 0 } : {}),
              }
            : { maxHeight: kbHeight > 0 ? '92%' : '83%' },
          motion,
        ]}>
          <GestureDetector gesture={dismiss}>
            <View style={[styles.sheetHeader, fullScreen && !compactHeader && styles.sheetHeaderFull, compactHeader && styles.sheetHeaderCompact]}>
              {!compactHeader && <View style={styles.handle} />}
              {compactHeader ? (
                <View style={styles.compactHeaderRow}>
                  <AnimatedPress pressScale={0.96} onPress={close} accessibilityRole="button" accessibilityLabel={backLabel || t('closeLabel')}
                    style={styles.compactBackBtn}>
                    <Label bold size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Label>
                  </AnimatedPress>
                  {headerRight}
                </View>
              ) : (
                <View style={[styles.priceRow, { gap: 8 }]}>
                  <Label display size={fullScreen ? 30 : 35} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>{title}</Label>
                  {headerRight}
                  <AnimatedPress pressScale={0.9} onPress={close} accessibilityRole="button" accessibilityLabel={backLabel || t('closeLabel')}
                    style={[styles.close, backLabel && { width: 'auto', paddingHorizontal: 12 }]}>
                    {backLabel ? <Label bold>‹ {t('backBtn')}</Label> : <X size={20} color={color.text} />}
                  </AnimatedPress>
                </View>
              )}
            </View>
          </GestureDetector>
          <ScrollView ref={scrollRef} scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={!fullScreen}
            contentContainerStyle={{
              paddingHorizontal: fullScreen ? 16 : 0,
              paddingTop: compactHeader ? 4 : (fullScreen ? 14 : 0),
              paddingBottom: kbHeight > 0 ? 56 : (footer ? 22 : Math.max(insets.bottom, 20) + 20),
              gap: compactHeader ? 18 : (fullScreen ? 20 : 12),
            }}>
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.sheetFooter, fullScreen && !compactHeader && styles.sheetFooterFull, compactHeader && styles.sheetFooterCompact, { paddingBottom: kbHeight > 0 ? 10 : Math.max(insets.bottom, 12) }]}>
              {footer}
            </View>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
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
        <AnimatedPress pressScale={0.92} accessibilityRole="button" onPress={onRetry} style={styles.offlineRetry}>
          <Label size={12} bold tone={color.acid}>{t('retryNow')}</Label>
        </AnimatedPress>
      )}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: color.accentSurface },
  tagWarn: { backgroundColor: color.dangerSurface },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, paddingRight: 4 },
  wordmark: { flexShrink: 1, includeFontPadding: false, letterSpacing: -0.8, transform: [{ skewX: '-11deg' }] },
  button: { backgroundColor: color.buttonFill, borderRadius: 12, overflow: 'hidden', minHeight: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: accentFill },
  card: {
    flex: 1, minWidth: 0, borderRadius: 18, backgroundColor: color.panel, overflow: 'hidden',
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 } : {}),
  },
  photo: { height: 118, overflow: 'hidden', position: 'relative' },
  mediaTopRow: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  mediaBottomRow: { position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 6 },
  mediaBottomLeft: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  mediaActions: { flexDirection: 'row', gap: 6 },
  discountBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: accentFill },
  overlayAccentPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: purpleFill },
  overlayHappyHourPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: coralFill },
  overlayQtyPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: '#080908E3' },
  overlayQtyLow: { backgroundColor: '#2E1A14EB' },
  circleBtn: { width: 34, height: 34, backgroundColor: '#080908C9', alignItems: 'center', justifyContent: 'center', borderRadius: 17 },
  info: { padding: 12, gap: 6 },
  shopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  shopNameBtn: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  followChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 28,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: color.surface, flexShrink: 0,
  },
  followChipActive: { backgroundColor: color.purpleSurface },
  followBox: {
    minHeight: 38, paddingHorizontal: 16, borderRadius: 11,
    backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  cardBodyTap: { gap: 5 },
  metaPillsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusPillOpen: { backgroundColor: color.accentSurface },
  statusPillClosed: { backgroundColor: color.coralSurface },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  expiryPill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: color.coralSurface },
  priceFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  productPrices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 7, flex: 1 },
  stockPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, backgroundColor: color.accentSurface },
  stockPillLow: { backgroundColor: color.dangerSurface },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#000A' },
  sheet: { backgroundColor: color.panel, maxHeight: '85%', paddingHorizontal: 18, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sheetHeader: { paddingTop: 10, paddingBottom: 12 },
  sheetHeaderFull: {
    paddingHorizontal: 18,
    backgroundColor: color.panel,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  sheetHeaderCompact: { paddingTop: 10, paddingBottom: 8, paddingHorizontal: 16, backgroundColor: color.background },
  compactHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  compactBackBtn: { flex: 1, minWidth: 0, minHeight: 34, flexDirection: 'row', alignItems: 'center' },
  sheetFooter: {
    paddingTop: 12,
    backgroundColor: color.panel,
  },
  sheetFooterFull: {
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 4,
  },
  sheetFooterCompact: {
    paddingTop: 8,
    paddingHorizontal: 16,
    backgroundColor: color.background,
  },
  handle: { width: 38, height: 4, borderRadius: 3, backgroundColor: color.muted, alignSelf: 'center', marginBottom: 8 },
  close: { width: 42, height: 42, backgroundColor: color.buttonFill, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  offlineBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 8, marginBottom: 4,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, backgroundColor: color.dangerSurface,
  },
  offlineRetry: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, backgroundColor: color.buttonFill },
  contactBox: { padding: 14, borderRadius: 14, backgroundColor: color.surface, gap: 8 },
  contactPrivateBox: { padding: 12, borderRadius: 14, backgroundColor: color.surface },
  contactActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  contactActionBtn: { flex: 1, minWidth: 96, minHeight: 40, paddingHorizontal: 10, borderRadius: 11, backgroundColor: color.buttonFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
}))
