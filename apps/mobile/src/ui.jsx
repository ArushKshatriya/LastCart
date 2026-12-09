import { Heart, X } from './icons'
import { useEffect, useState } from 'react'
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, { FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { SvgXml } from 'react-native-svg'
import { savingsPercent } from '@lastcart/shared'
import { imageUrl } from './api'
import { dateLabel, money } from './demo'
import { illustrations } from './illustrations'
import { useShop } from './state'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'

export function Label({ children, size = 13, tone, bold, display, style, ...props }) {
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

export function Button({ children, onPress, primary = false, selected = false, disabled = false, label }) {
  const color = useTheme()
  const styles = getStyles(color)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      android_ripple={{ color: '#80808025' }}
      style={[styles.button, (primary || selected) && styles.selected, disabled && { opacity: 0.45 }]}>
      <Label bold tone={primary || selected ? onAccent : color.text}>{children}</Label>
    </Pressable>
  )
}

export function ProductImage({ deal }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const uri = imageUrl(deal.imagePath)
  if (uri && failedUrl !== uri) {
    return <Image source={{ uri }} onError={() => setFailedUrl(uri)} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
  }
  return <SvgXml xml={illustrations[deal.art] ?? illustrations.bread} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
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
        <Label display size={23} tone={onAccent} style={styles.discount}>−{savingsPercent(deal)}%</Label>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? `Unsave ${deal.name}` : `Save ${deal.name}`}
        onPress={() => toggle(deal)} style={styles.heart}>
        <Heart size={20} color={saved ? accentFill : '#F2F1E8'} fill={saved ? accentFill : 'none'} />
      </Pressable>
      <View style={styles.info}>
        <Label size={10} tone={color.muted} numberOfLines={1}>{deal.shop.toUpperCase()} · {deal.distance.toFixed(1)} KM</Label>
        <Pressable onPress={() => onOpen(deal)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Label bold>{deal.name} ↗</Label>
        </Pressable>
        <Label size={11} tone={color.orange}>{dateLabel(deal)}</Label>
        <View style={styles.productPrices}>
          <Label display size={26} tone={color.acid}>{money(deal.pricePaise)}</Label>
          <Label size={11} tone={color.muted} style={{ textDecorationLine: 'line-through' }}>{money(deal.originalPaise)}</Label>
        </View>
        <Button primary onPress={() => onOpen(deal)}>View deal</Button>
        <Label size={10} tone={color.muted}>{deal.stock} available{deal.shopId ? '' : ' · demo'}</Label>
      </View>
    </Animated.View>
  )
}

export function Sheet({ title, children, close }) {
  const color = useTheme()
  const styles = getStyles(color)
  const translate = useSharedValue(550)
  const reduced = useReducedMotion()
  useEffect(() => {
    translate.value = reduced ? 0 : withSpring(0, { damping: 24, stiffness: 230 })
  }, [translate, reduced])
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: translate.value }] }))
  const dismiss = usePanGesture({
    activeOffsetY: 8,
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
                <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
                  <X size={20} color={color.text} />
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

const getStyles = themedStyles(color => StyleSheet.create({
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, paddingRight: 4 },
  wordmark: { flexShrink: 1, includeFontPadding: false, letterSpacing: -0.8, transform: [{ skewX: '-11deg' }] },
  button: { backgroundColor: color.buttonFill, borderRadius: 9, overflow: 'hidden', minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: accentFill },
  card: { flex: 1, minWidth: 0, borderColor: color.line, borderWidth: 1, backgroundColor: color.panel, overflow: 'hidden' },
  photo: { height: 132 },
  discount: { position: 'absolute', left: 0, top: 0, paddingHorizontal: 6, backgroundColor: accentFill },
  heart: { position: 'absolute', right: 4, top: 4, width: 44, height: 44, backgroundColor: '#080908DB', alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  info: { padding: 9, gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  productPrices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  sheet: { backgroundColor: color.panel, maxHeight: '83%', paddingHorizontal: 18, borderWidth: 1, borderColor: color.line, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  sheetHeader: { paddingTop: 10, paddingBottom: 12 },
  handle: { width: 36, height: 4, borderRadius: 3, backgroundColor: color.muted, alignSelf: 'center', marginBottom: 8 },
  close: { width: 44, height: 44, backgroundColor: color.buttonFill, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
}))
