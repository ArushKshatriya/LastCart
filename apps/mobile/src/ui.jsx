import { Heart, Plus, X } from 'lucide-react-native'
import * as Haptics from 'expo-haptics'
import { useEffect, useState } from 'react'
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { SvgXml } from 'react-native-svg'
import { savingsPercent } from '@lastcart/shared'
import { imageUrl } from './api'
import { dateLabel, money } from './demo'
import { illustrations } from './illustrations'
import { useShop } from './state'
import { color, fonts } from './theme'

export function Label({ children, size = 13, tone = color.ivory, bold, display, style, ...props }) {
  return <Text {...props} style={[
    { color: tone, fontSize: size, fontFamily: display ? fonts.display : bold ? fonts.bold : fonts.body }, style,
  ]}>{children}</Text>
}

export function Button({ children, onPress, primary = false, selected = false, disabled = false, label }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      style={[styles.button, (primary || selected) && styles.selected, disabled && { opacity: 0.45 }]}>
      <Label bold tone={primary || selected ? color.black : color.ivory}>{children}</Label>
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
  const saved = useShop(state => state.saved.includes(deal.id))
  const quantity = useShop(state => state.cart[deal.id] ?? 0)
  const toggle = useShop(state => state.toggleSaved)
  const change = useShop(state => state.change)
  const reduced = useReducedMotion()

  return (
    <Animated.View entering={reduced ? undefined : FadeInUp.delay(Math.min(index, 5) * 30).duration(220)} style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${deal.name}`}
        onPress={() => onOpen(deal)} style={styles.photo}>
        <ProductImage deal={deal} />
        <Label display size={23} tone={color.black} style={styles.discount}>−{savingsPercent(deal)}%</Label>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? `Unsave ${deal.name}` : `Save ${deal.name}`}
        onPress={() => toggle(deal)} style={styles.heart}>
        <Heart size={20} color={saved ? color.acid : color.ivory} fill={saved ? color.acid : 'none'} />
      </Pressable>
      <View style={styles.info}>
        <Label size={10} tone={color.muted} numberOfLines={1}>{deal.shop.toUpperCase()} · {deal.distance.toFixed(1)} KM</Label>
        <Pressable onPress={() => onOpen(deal)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Label bold>{deal.name} ↗</Label>
        </Pressable>
        <Label size={11} tone={color.orange}>{dateLabel(deal)}</Label>
        <View style={styles.priceRow}>
          <View>
            <Label display size={26} tone={color.acid}>{money(deal.pricePaise)}</Label>
            <Label size={11} tone={color.muted} style={{ textDecorationLine: 'line-through' }}>{money(deal.originalPaise)}</Label>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Add ${deal.name} to cart`}
            accessibilityState={{ disabled: quantity >= deal.stock }} disabled={quantity >= deal.stock}
            style={[styles.add, quantity >= deal.stock && { opacity: 0.45 }]}
            onPress={() => { change(deal, 1); void Haptics.selectionAsync().catch(() => {}) }}>
            <Plus size={22} color={color.black} />
          </Pressable>
        </View>
        <Label size={10} tone={color.muted}>{deal.stock} available{deal.shopId ? '' : ' · demo'}</Label>
      </View>
    </Animated.View>
  )
}

export function Sheet({ title, children, close }) {
  const translate = useSharedValue(550)
  const reduced = useReducedMotion()
  useEffect(() => {
    translate.value = reduced ? 0 : withSpring(0, { damping: 24, stiffness: 230 })
  }, [translate, reduced])
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: translate.value }] }))
  const dismiss = Gesture.Pan().activeOffsetY(8).onUpdate(event => {
    translate.value = Math.max(0, event.translationY)
  }).onFinalize(() => {
    if (translate.value > 70) scheduleOnRN(close)
    else translate.value = withSpring(0, { reduceMotion: ReduceMotion.System })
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
                  <X size={20} color={color.ivory} />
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

const styles = StyleSheet.create({
  button: { borderColor: color.line, borderWidth: 1, minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: color.acid, borderColor: color.acid },
  card: { flex: 1, minWidth: 0, borderColor: color.line, borderWidth: 1, backgroundColor: color.panel, overflow: 'hidden' },
  photo: { height: 132 },
  discount: { position: 'absolute', left: 0, top: 0, paddingHorizontal: 6, backgroundColor: color.acid },
  heart: { position: 'absolute', right: 4, top: 4, width: 44, height: 44, backgroundColor: '#080908DB', alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  info: { padding: 9, gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  add: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: color.acid },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  sheet: { backgroundColor: color.panel, maxHeight: '83%', paddingHorizontal: 18, borderWidth: 1, borderColor: color.line, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  sheetHeader: { paddingTop: 10, paddingBottom: 12 },
  handle: { width: 36, height: 4, borderRadius: 3, backgroundColor: color.muted, alignSelf: 'center', marginBottom: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
})
