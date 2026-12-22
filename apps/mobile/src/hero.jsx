import { useFocusEffect } from 'expo-router'
import { ArrowUpRight } from './icons'
import { useCallback, useState } from 'react'
import { AppState, Pressable, StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation, Easing, FadeInUp, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Path, Text as VectorText } from 'react-native-svg'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'
import { Label } from './ui'

function Campaign({ index, onExplore }) {
  const color = useTheme()
  const styles = getStyles(color)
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
            <VectorText x="0" y="64" fontFamily={fonts.display} fontSize="81" fill={color.text}>GOOD FOOD.</VectorText>
            <VectorText x="0" y="127" fontFamily={fonts.display} fontSize="84" fill={color.acid}>LAST CALL.</VectorText>
            <Path d="M0 144H340" stroke={color.line} />
            <VectorText x="0" y="167" fontFamily={fonts.bold} fontSize="11" letterSpacing="2" fill={color.text}>SHOP SMARTER. WASTE LESS.</VectorText>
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
        <Label bold tone={onAccent}>{index ? 'EXPLORE LOCAL DEALS' : 'SHOP THE DROP'}</Label>
        <ArrowUpRight size={18} color={onAccent} />
      </Pressable>
    </View>
  )
}

function Indicator({ index, progress, active, onPress }) {
  const color = useTheme()
  const styles = getStyles(color)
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

const rotationDelay = 2500
const slideSpring = { damping: 23, stiffness: 220, overshootClamping: true, reduceMotion: ReduceMotion.System }

export function Hero({ onExplore, paused = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [autoplay, setAutoplay] = useState(true)
  const reduced = useReducedMotion()
  const progress = useSharedValue(0)
  const origin = useSharedValue(0)
  const target = useSharedValue(0)
  const track = useAnimatedStyle(() => ({ transform: [{ translateX: -progress.value * width }] }))
  const select = useCallback(index => {
    setPage(index)
    target.value = index
    progress.value = withSpring(index, slideSpring)
  }, [progress, target])

  useFocusEffect(useCallback(() => {
    if (!width || paused || reduced || !autoplay || dragging) return
    let timer
    function syncRotation() {
      clearTimeout(timer)
      if (AppState.currentState === 'active') {
        timer = setTimeout(() => select(1 - page), rotationDelay)
      }
    }
    syncRotation()
    const subscription = AppState.addEventListener('change', syncRotation)
    return () => {
      clearTimeout(timer)
      subscription.remove()
    }
  }, [autoplay, dragging, page, paused, reduced, select, width]))

  const gesture = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onActivate: () => {
      cancelAnimation(progress)
      origin.value = progress.value
      scheduleOnRN(setDragging, true)
    },
    onUpdate: event => {
      progress.value = Math.max(0, Math.min(1, origin.value - event.translationX / width))
    },
    onDeactivate: event => {
      if (event.canceled) return
      target.value = Math.round(Math.max(0, Math.min(1, progress.value - event.velocityX / width * 0.16)))
      scheduleOnRN(setPage, target.value)
    },
    onFinalize: () => {
      progress.value = withSpring(target.value, slideSpring)
      scheduleOnRN(setDragging, false)
    },
  })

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
        {!reduced && <Pressable accessibilityRole="button"
          accessibilityLabel={autoplay ? 'Pause automatic banner rotation' : 'Resume automatic banner rotation'}
          onPress={() => setAutoplay(value => !value)} style={styles.rotationButton}>
          <Label size={10} tone={color.muted}>{autoplay ? 'PAUSE' : 'PLAY'}</Label>
        </Pressable>}
      </View>
      <Marquee paused={paused || !autoplay} />
    </View>
  )
}

const tickerPhrases = [
  { text: 'PICK UP LOCAL', fill: '#C8E337' },
  { text: 'SAVE MORE', fill: '#FF825B' },
  { text: 'WASTE LESS', fill: '#BCABFF' },
]
const tickerLabel = tickerPhrases.map(phrase => phrase.text).join('. ')

function TickerSegment({ phrase, index, compact = false }) {
  const styles = getStyles(useTheme())
  return <View style={[styles.tickerSegment, { backgroundColor: phrase.fill }, compact && styles.tickerCompact]}>
    <Label display size={compact ? 22 : 37} tone={onAccent}
      numberOfLines={compact ? undefined : 1} style={[styles.tickerText, index === 1 && styles.tickerSlant]}>
      {phrase.text}
    </Label>
  </View>
}

function Marquee({ paused }) {
  const styles = getStyles(useTheme())
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const shift = useSharedValue(0)
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }] }))
  useFocusEffect(useCallback(() => {
    shift.value = 0
    if (width > 0 && !reduced && !paused) {
      shift.value = withRepeat(withTiming(-width, {
        duration: width * 18,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.System,
      }), -1)
    }
    return () => cancelAnimation(shift)
  }, [width, reduced, paused, shift]))

  return (
    <View style={styles.ticker} accessible accessibilityLabel={tickerLabel}>
      {reduced ? <View style={styles.tickerStatic}>{tickerPhrases.map((phrase, index) =>
        <TickerSegment key={phrase.text} phrase={phrase} index={index} compact />)}</View> : (
        <Animated.View style={[styles.marqueeTrack, motion]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3].map(index => (
            <View key={index} style={styles.tickerSet}
              onLayout={index === 0 ? event => setWidth(event.nativeEvent.layout.width) : undefined}>
              {tickerPhrases.map((phrase, phraseIndex) =>
                <TickerSegment key={phrase.text} phrase={phrase} index={phraseIndex} />)}
            </View>
          ))}
        </Animated.View>
      )}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  viewport: { overflow: 'hidden', minHeight: 240 },
  track: { flexDirection: 'row' },
  panel: { borderColor: color.line, borderWidth: 1, padding: 14, backgroundColor: color.campaign },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  art: { aspectRatio: 340 / 185, overflow: 'hidden', marginVertical: 10 },
  cta: { minHeight: 48, paddingHorizontal: 12, backgroundColor: accentFill, borderRadius: 9, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageButton: { minWidth: 44, height: 44, justifyContent: 'center', paddingRight: 5 },
  rotationButton: { minHeight: 44, paddingHorizontal: 12, backgroundColor: color.buttonFill, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  pageTrack: { height: 3, backgroundColor: color.line },
  pageFill: { flex: 1, backgroundColor: accentFill },
  ticker: { overflow: 'hidden', backgroundColor: accentFill, borderRadius: 4 },
  marqueeTrack: { flexDirection: 'row', width: 4200 },
  tickerSet: { flexDirection: 'row', flexShrink: 0 },
  tickerStatic: { flexDirection: 'row', flexWrap: 'wrap' },
  tickerSegment: { minHeight: 59, paddingHorizontal: 22, paddingVertical: 8, justifyContent: 'center' },
  tickerCompact: { flexGrow: 1, minHeight: 46, paddingHorizontal: 10, alignItems: 'center' },
  tickerText: { letterSpacing: 0.7 },
  tickerSlant: { transform: [{ skewX: '-8deg' }] },
}))
