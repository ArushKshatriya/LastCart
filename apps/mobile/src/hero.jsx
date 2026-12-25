import { useFocusEffect } from 'expo-router'
import { ArrowUpRight } from './icons'
import { useCallback, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation, Easing, FadeInUp, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Path, Text as VectorText } from 'react-native-svg'
import { useT } from './i18n'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'
import { AnimatedPress, Label } from './ui'

function Campaign({ index, onExplore }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const reduced = useReducedMotion()
  const devanagari = lang === 'hi' || lang === 'mr'
  return (
    <View style={styles.panel}>
      <Label size={10} bold tone={index ? color.purple : color.coral}>{index ? t('heroManifesto') : t('heroDailyDrop')}</Label>
      <Animated.View entering={reduced ? undefined : FadeInUp.duration(420)} style={styles.art}>
        <Svg width="100%" height="100%" viewBox="0 0 340 164" accessible
          accessibilityLabel={index ? `${t('heroGoodFood')} ${t('heroLastCall')} ${t('heroTagline')}` : `${t('heroLastWord')} ${t('heroCallWord')} ${t('heroUpTo')} 60% ${t('heroOffWord')}`}>
          <Path d="M242 0H340V98Z" fill={index ? color.purple : color.coral} opacity={0.14} />
          <Path d="M256 0H270L340 76V92Z" fill={index ? color.acid : color.purple} opacity={index ? 0.55 : 0.24} />
          {index ? <>
            <VectorText x="0" y="56" fontFamily={fonts.display} fontSize={devanagari ? '52' : '72'} fill={color.text}>{t('heroGoodFood')}</VectorText>
            <VectorText x="0" y="114" fontFamily={fonts.display} fontSize={devanagari ? '52' : '74'} fill={color.acid}>{t('heroLastCall')}</VectorText>
            <Path d="M0 130H340" stroke={color.line} />
            <VectorText x="0" y="151" fontFamily={fonts.bold} fontSize={devanagari ? '12' : '11'} letterSpacing={devanagari ? '0.4' : '2'} fill={color.text}>{t('heroTagline')}</VectorText>
          </> : <>
            <VectorText x="2" y="68" fontFamily={fonts.display} fontSize={devanagari ? '50' : '74'} fill="none" stroke={color.acid} strokeWidth="1.3">{t('heroLastWord')}</VectorText>
            <VectorText x="2" y="136" fontFamily={fonts.display} fontSize={devanagari ? '50' : '74'} fill="none" stroke={color.acid} strokeWidth="1.3">{t('heroCallWord')}</VectorText>
            <VectorText x="156" y="38" fontFamily={fonts.display} fontSize={devanagari ? '20' : '22'} fill={color.acid}>{t('heroUpTo')}</VectorText>
            <VectorText x="152" y="116" fontFamily={fonts.display} fontSize="104" fill={color.acid}>60</VectorText>
            <VectorText x="256" y="80" fontFamily={fonts.display} fontSize="42" fill={color.acid}>%</VectorText>
            <VectorText x="256" y="110" fontFamily={fonts.display} fontSize={devanagari ? '24' : '28'} fill={color.acid}>{t('heroOffWord')}</VectorText>
            <VectorText x="156" y="140" fontFamily={fonts.display} fontSize={devanagari ? '18' : '22'} fill={color.acid}>{t('heroSelectedItems')}</VectorText>
          </>}
        </Svg>
      </Animated.View>
      <AnimatedPress pressScale={0.96} accessibilityRole="button" onPress={onExplore} style={styles.cta}>
        <Label bold tone={onAccent}>{index ? t('heroExploreCta') : t('heroShopCta')}</Label>
        <ArrowUpRight size={18} color={onAccent} />
      </AnimatedPress>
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
    <AnimatedPress pressScale={0.9} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
      accessibilityRole="button" accessibilityLabel={`Campaign ${index + 1} of 2`}
      accessibilityState={{ selected: active }} onPress={onPress} style={styles.pageButton}>
      <View style={styles.pageTrack}><Animated.View style={[styles.pageFill, fill]} /></View>
    </AnimatedPress>
  )
}

const rotationDelay = 2500
const slideSpring = { damping: 23, stiffness: 220, overshootClamping: true, reduceMotion: ReduceMotion.System }

export function Hero({ onExplore, paused = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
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
    <View style={styles.wrap}>
      <View style={styles.viewport}>
        <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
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
      </View>
      <View style={styles.meta}>
        <View style={styles.indicators}>{[0, 1].map(index =>
          <Indicator key={index} index={index} progress={progress} active={page === index} onPress={() => select(index)} />)}</View>
        {!reduced && <AnimatedPress pressScale={0.92} hitSlop={{ top: 10, bottom: 10, left: 12, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={autoplay ? t('heroPause') : t('heroPlay')}
          onPress={() => setAutoplay(value => !value)}>
          <Label size={11} bold tone={color.muted}>{autoplay ? t('heroPause') : t('heroPlay')}</Label>
        </AnimatedPress>}
      </View>
      <Marquee paused={paused || !autoplay} />
    </View>
  )
}

const tickerColors = ['#C8E337', '#FF825B', '#BCABFF']

function TickerSegment({ phrase, index, compact = false }) {
  const styles = getStyles(useTheme())
  return <View style={[styles.tickerSegment, { backgroundColor: phrase.fill }, compact && styles.tickerCompact]}>
    <Label display size={compact ? 20 : 32} tone={onAccent}
      numberOfLines={compact ? undefined : 1} style={[styles.tickerText, index === 1 && styles.tickerSlant]}>
      {phrase.text}
    </Label>
  </View>
}

function Marquee({ paused }) {
  const styles = getStyles(useTheme())
  const { t } = useT()
  const tickerPhrases = [
    { key: 'local', text: t('tickerLocal'), fill: tickerColors[0] },
    { key: 'save', text: t('tickerSave'), fill: tickerColors[1] },
    { key: 'waste', text: t('tickerWaste'), fill: tickerColors[2] },
  ]
  const tickerLabel = tickerPhrases.map(phrase => phrase.text).join('. ')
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
        <TickerSegment key={phrase.key} phrase={phrase} index={index} compact />)}</View> : (
        <Animated.View style={[styles.marqueeTrack, motion]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3].map(index => (
            <View key={index} style={styles.tickerSet}
              onLayout={index === 0 ? event => setWidth(event.nativeEvent.layout.width) : undefined}>
              {tickerPhrases.map((phrase, phraseIndex) =>
                <TickerSegment key={phrase.key} phrase={phrase} index={phraseIndex} />)}
            </View>
          ))}
        </Animated.View>
      )}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  wrap: { gap: 8 },
  viewport: {
    overflow: 'hidden', borderRadius: 18, backgroundColor: color.campaign,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 } : {}),
  },
  track: { flexDirection: 'row' },
  panel: { padding: 15, gap: 10 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  indicators: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  art: { aspectRatio: 340 / 164, overflow: 'hidden' },
  cta: { minHeight: 46, paddingHorizontal: 14, backgroundColor: accentFill, borderRadius: 11, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageButton: { width: 28, paddingVertical: 6, justifyContent: 'center' },
  pageTrack: { height: 3, borderRadius: 2, backgroundColor: color.line, overflow: 'hidden' },
  pageFill: { flex: 1, backgroundColor: color.acid },
  ticker: { overflow: 'hidden', backgroundColor: accentFill, borderRadius: 10 },
  marqueeTrack: { flexDirection: 'row', width: 4200 },
  tickerSet: { flexDirection: 'row', flexShrink: 0 },
  tickerStatic: { flexDirection: 'row', flexWrap: 'wrap' },
  tickerSegment: { minHeight: 48, paddingHorizontal: 20, paddingVertical: 6, justifyContent: 'center' },
  tickerCompact: { flexGrow: 1, minHeight: 42, paddingHorizontal: 10, alignItems: 'center' },
  tickerText: { letterSpacing: 0.7 },
  tickerSlant: { transform: [{ skewX: '-8deg' }] },
}))
