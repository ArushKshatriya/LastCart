import { useFocusEffect } from 'expo-router'
import { ArrowUpRight } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation, Easing, FadeInUp, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Path, Text as VectorText } from 'react-native-svg'
import { color, fonts } from './theme'
import { Label } from './ui'

function Campaign({ index, onExplore }) {
  const reduced = useReducedMotion()
  return (
    <View style={styles.panel}>
      <View style={styles.meta}>
        <Label size={10} tone={color.acid}>{index ? 'THE LASTCART MANIFESTO' : '●  THE DAILY DROP'}</Label>
        <Label size={10} tone={color.muted}>00{index + 1} / 002</Label>
      </View>
      <Animated.View entering={reduced ? undefined : FadeInUp.duration(420)} style={styles.art}>
        <Svg width="100%" height="100%" viewBox="0 0 340 185" accessible
          accessibilityLabel={index ? 'Good food. Last call. Shop smarter. Waste less.' : 'Last call. Up to sixty percent off selected items.'}>
          <Path d="M230 0H340V120Z" fill={color.acid} opacity={0.09} />
          <Path d="M245 0H260L340 90V108Z" fill={color.acid} opacity={index ? 0.6 : 0.16} />
          {index ? <>
            <VectorText x="0" y="64" fontFamily={fonts.display} fontSize="81" fill={color.ivory}>GOOD FOOD.</VectorText>
            <VectorText x="0" y="127" fontFamily={fonts.display} fontSize="84" fill={color.acid}>LAST CALL.</VectorText>
            <Path d="M0 144H340" stroke={color.line} />
            <VectorText x="0" y="167" fontFamily={fonts.bold} fontSize="11" letterSpacing="2" fill={color.ivory}>SHOP SMARTER. WASTE LESS.</VectorText>
          </> : <>
            <VectorText x="2" y="77" fontFamily={fonts.display} fontSize="82" fill="none" stroke={color.acid} strokeWidth="1.3">LAST</VectorText>
            <VectorText x="2" y="151" fontFamily={fonts.display} fontSize="82" fill="none" stroke={color.acid} strokeWidth="1.3">CALL</VectorText>
            <VectorText x="161" y="45" fontFamily={fonts.display} fontSize="24" fill={color.acid}>UP TO</VectorText>
            <VectorText x="155" y="128" fontFamily={fonts.display} fontSize="116" fill={color.acid}>60</VectorText>
            <VectorText x="270" y="91" fontFamily={fonts.display} fontSize="46" fill={color.acid}>%</VectorText>
            <VectorText x="270" y="123" fontFamily={fonts.display} fontSize="32" fill={color.acid}>OFF</VectorText>
            <VectorText x="161" y="153" fontFamily={fonts.display} fontSize="25" fill={color.acid}>SELECTED ITEMS</VectorText>
          </>}
        </Svg>
      </Animated.View>
      <Pressable accessibilityRole="button" onPress={onExplore} style={styles.cta}>
        <Label bold tone={color.black}>{index ? 'EXPLORE LOCAL DEALS' : 'SHOP THE DROP'}</Label>
        <ArrowUpRight size={18} color={color.black} />
      </Pressable>
    </View>
  )
}

function Indicator({ index, progress, active, onPress }) {
  const fill = useAnimatedStyle(() => ({
    opacity: interpolate(Math.min(1, Math.abs(index - progress.value)), [0, 1], [1, 0]),
  }))
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Campaign ${index + 1} of 2`}
      accessibilityState={{ selected: active }} onPress={onPress} style={styles.pageButton}>
      <View style={styles.pageTrack}><Animated.View style={[styles.pageFill, fill]} /></View>
    </Pressable>
  )
}

export function Hero({ onExplore }) {
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(0)
  const progress = useSharedValue(0)
  const origin = useSharedValue(0)
  const target = useSharedValue(0)
  const track = useAnimatedStyle(() => ({ transform: [{ translateX: -progress.value * width }] }))
  const spring = { damping: 23, stiffness: 220, overshootClamping: true, reduceMotion: ReduceMotion.System }

  const gesture = Gesture.Pan().activeOffsetX([-12, 12]).failOffsetY([-14, 14])
    .onStart(() => { origin.value = progress.value })
    .onUpdate(event => { progress.value = Math.max(0, Math.min(1, origin.value - event.translationX / width)) })
    .onEnd(event => {
      target.value = Math.round(Math.max(0, Math.min(1, progress.value - event.velocityX / width * 0.16)))
      scheduleOnRN(setPage, target.value)
    })
    .onFinalize(() => { progress.value = withSpring(target.value, spring) })
  function select(index) {
    setPage(index)
    target.value = index
    progress.value = withSpring(index, spring)
  }

  return (
    <View>
      <View style={styles.viewport} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && <GestureDetector gesture={gesture}>
          <Animated.View style={[styles.track, track]}>
            {[0, 1].map(index => (
              <View key={index} style={{ width }} accessibilityElementsHidden={page !== index}
                importantForAccessibility={page === index ? 'auto' : 'no-hide-descendants'}>
                <Campaign index={index} onExplore={onExplore} />
              </View>
            ))}
          </Animated.View>
        </GestureDetector>}
      </View>
      <View style={styles.meta}>
        <View style={{ flexDirection: 'row' }}>{[0, 1].map(index =>
          <Indicator key={index} index={index} progress={progress} active={page === index} onPress={() => select(index)} />)}</View>
        <Label size={10} tone={color.muted}>FEATURED CAMPAIGNS</Label>
      </View>
      <Marquee />
    </View>
  )
}

const message = 'PICK UP LOCAL   /   SAVE MORE   /   WASTE LESS'

function Marquee() {
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const shift = useSharedValue(0)
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }] }))
  useFocusEffect(useCallback(() => {
    shift.value = 0
    if (width > 0 && !reduced) {
      shift.value = withRepeat(withTiming(-width, {
        duration: width * 28,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.System,
      }), -1)
    }
    return () => cancelAnimation(shift)
  }, [width, reduced, shift]))

  return (
    <View style={styles.ticker} accessible accessibilityLabel={message}>
      {reduced ? <Label size={11} bold tone={color.acid}>{message}</Label> : (
        <Animated.View style={[styles.marqueeTrack, motion]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3].map(index => (
            <View key={index} onLayout={index === 0 ? event => setWidth(event.nativeEvent.layout.width) : undefined}
              style={{ paddingRight: 28, flexShrink: 0 }}>
              <Label size={11} bold tone={color.acid} numberOfLines={1}>{message}</Label>
            </View>
          ))}
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  viewport: { overflow: 'hidden', minHeight: 240 },
  track: { flexDirection: 'row' },
  panel: { borderColor: color.line, borderWidth: 1, padding: 14, backgroundColor: '#10120D' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  art: { aspectRatio: 340 / 185, overflow: 'hidden', marginVertical: 10 },
  cta: { minHeight: 48, paddingHorizontal: 12, backgroundColor: color.acid, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageButton: { minWidth: 44, height: 44, justifyContent: 'center', paddingRight: 5 },
  pageTrack: { height: 3, backgroundColor: color.line },
  pageFill: { flex: 1, backgroundColor: color.acid },
  ticker: { borderColor: color.line, borderTopWidth: 1, borderBottomWidth: 1, overflow: 'hidden', paddingVertical: 9 },
  marqueeTrack: { flexDirection: 'row', width: 1800 },
})
