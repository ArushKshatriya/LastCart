import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { Check, Package, ScanLine } from './icons'
import { useT } from './i18n'
import { hapticLight, hapticMedium } from './haptics'
import { accentFill, coralFill, onAccent, purpleFill, themedStyles, useTheme } from './theme'
import { AnimatedPress, Button, Label, ProductImage } from './ui'

const AnimatedPath = Animated.createAnimatedComponent(Path)

const BURST_ANGLES = [
  { dx: -68, dy: -46, color: '#C8E337', size: 8, delay: 0 },
  { dx: 74, dy: -42, color: '#BCABFF', size: 9, delay: 30 },
  { dx: -86, dy: 10, color: '#FFFFFF', size: 6, delay: 50 },
  { dx: 90, dy: 14, color: '#C8E337', size: 7, delay: 20 },
  { dx: -44, dy: -70, color: '#FF825B', size: 7, delay: 40 },
  { dx: 48, dy: -72, color: '#C8E337', size: 8, delay: 15 },
  { dx: -56, dy: 52, color: '#BCABFF', size: 7, delay: 60 },
  { dx: 60, dy: 48, color: '#FFFFFF', size: 6, delay: 35 },
]

function BurstParticle({ dx, dy, color, size, delay, triggerKey }) {
  const reduced = useReducedMotion()
  const progress = useSharedValue(0)

  useEffect(() => {
    if (reduced) {
      progress.value = 0
      return undefined
    }
    progress.value = 0
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: 720, easing: Easing.out(Easing.cubic) }),
    )
    return undefined
  }, [triggerKey, delay, reduced, progress])

  const style = useAnimatedStyle(() => {
    const p = progress.value
    const scale = p < 0.25 ? p * 4 : Math.max(0, 1 - (p - 0.25) / 0.75)
    return {
      opacity: p === 0 || p >= 0.99 ? 0 : Math.max(0, 1 - p),
      transform: /** @type {any} */ ([
        { translateX: dx * p },
        { translateY: dy * p },
        { scale },
      ]),
    }
  })

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  )
}

function AnimatedSealBadge({ triggerKey, mode = 'ready' }) {
  const reduced = useReducedMotion()
  const pulseScale = useSharedValue(0.85)
  const pulseAlpha = useSharedValue(0.65)
  const badgePop = useSharedValue(0.6)
  const badgeTilt = useSharedValue(-14)
  const checkDraw = useSharedValue(36)

  useEffect(() => {
    if (reduced) {
      badgePop.value = 1
      badgeTilt.value = 0
      checkDraw.value = 0
      pulseScale.value = 1
      pulseAlpha.value = 0
      return undefined
    }
    badgePop.value = 0.52
    badgePop.value = withSequence(
      withSpring(1.16, { damping: 9, stiffness: 360 }),
      withSpring(1, { damping: 14, stiffness: 260 }),
    )
    badgeTilt.value = -16
    badgeTilt.value = withSpring(0, { damping: 11, stiffness: 240 })

    checkDraw.value = 36
    checkDraw.value = withDelay(110, withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) }))

    pulseScale.value = 0.85
    pulseAlpha.value = 0.75
    pulseScale.value = withRepeat(
      withTiming(1.95, { duration: 1500, easing: Easing.out(Easing.quad) }),
      mode === 'collected' ? 2 : -1,
      false,
    )
    pulseAlpha.value = withRepeat(
      withTiming(0, { duration: 1500, easing: Easing.out(Easing.quad) }),
      mode === 'collected' ? 2 : -1,
      false,
    )
    return undefined
  }, [triggerKey, mode, reduced, pulseScale, pulseAlpha, badgePop, badgeTilt, checkDraw])

  const ringStyle = useAnimatedStyle(() => ({
    opacity: pulseAlpha.value,
    transform: [{ scale: pulseScale.value }],
  }))

  const sealStyle = useAnimatedStyle(() => ({
    transform: /** @type {any} */ ([{ scale: badgePop.value }, { rotate: `${badgeTilt.value}deg` }]),
  }))

  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: checkDraw.value,
  }))

  return (
    <View style={sealStyles.wrap}>
      <Animated.View pointerEvents="none" style={[sealStyles.pulseRing, ringStyle]} />
      {BURST_ANGLES.map((particle, idx) => (
        <BurstParticle key={idx} {...particle} triggerKey={triggerKey} />
      ))}
      <Animated.View style={[sealStyles.sealCore, sealStyle]}>
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" accessible={false}>
          <AnimatedPath
            d="M4.5 12.5 9.5 17.5 19.5 6.5"
            stroke={onAccent}
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={36}
            animatedProps={/** @type {any} */ (checkProps)}
          />
        </Svg>
      </Animated.View>
    </View>
  )
}

const sealStyles = StyleSheet.create({
  wrap: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  pulseRing: {
    position: 'absolute', width: 48, height: 48, borderRadius: 24, backgroundColor: accentFill,
  },
  sealCore: {
    width: 44, height: 44, borderRadius: 15, backgroundColor: accentFill,
    alignItems: 'center', justifyContent: 'center',
  },
})

export function VerifyHandoverCard({
  preview,
  stockItems = [],
  money,
  collecting = false,
  streakCount = 0,
  onCollectAndNext,
  onCollectOnly,
  onDismiss,
}) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const reduced = useReducedMotion()

  const cardScale = useSharedValue(reduced ? 1 : 0.88)
  const cardY = useSharedValue(reduced ? 0 : 22)
  const cardOpacity = useSharedValue(reduced ? 1 : 0)
  const qtyScale = useSharedValue(reduced ? 1 : 0.72)
  const sheenX = useSharedValue(-140)
  const triggerKey = `${preview?.id ?? ''}:${preview?.code ?? ''}`

  useEffect(() => {
    if (reduced) {
      cardScale.value = 1
      cardY.value = 0
      cardOpacity.value = 1
      qtyScale.value = 1
      return undefined
    }
    cardScale.value = 0.86
    cardY.value = 24
    cardOpacity.value = 0
    qtyScale.value = 0.68

    cardOpacity.value = withTiming(1, { duration: 220 })
    cardScale.value = withSequence(
      withSpring(1.025, { damping: 12, stiffness: 280 }),
      withSpring(1, { damping: 16, stiffness: 240 }),
    )
    cardY.value = withSpring(0, { damping: 15, stiffness: 230 })
    qtyScale.value = withDelay(
      120,
      withSequence(
        withSpring(1.18, { damping: 9, stiffness: 360 }),
        withSpring(1, { damping: 14, stiffness: 260 }),
      ),
    )

    sheenX.value = -140
    sheenX.value = withRepeat(
      withSequence(
        withDelay(750, withTiming(380, { duration: 920, easing: Easing.inOut(Easing.quad) })),
        withTiming(-140, { duration: 0 }),
      ),
      -1,
      false,
    )
    return undefined
  }, [triggerKey, reduced, cardScale, cardY, cardOpacity, qtyScale, sheenX])

  const cardMotion = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: /** @type {any} */ ([{ translateY: cardY.value }, { scale: cardScale.value }]),
  }))

  const qtyMotion = useAnimatedStyle(() => ({
    transform: [{ scale: qtyScale.value }],
  }))

  const sheenMotion = useAnimatedStyle(() => ({
    transform: /** @type {any} */ ([{ translateX: sheenX.value }, { skewX: '-22deg' }]),
  }))

  const items = Array.isArray(preview?.items) ? preview.items : []
  const stockMap = new Map(stockItems.map(item => [item.id, item]))
  const minsLeft = preview?.expiresAt
    ? Math.max(1, Math.ceil((preview.expiresAt - Date.now()) / 60_000))
    : null

  return (
    <Animated.View style={[styles.handoverCard, cardMotion]}>
      <View style={styles.handoverHeader}>
        <AnimatedSealBadge triggerKey={triggerKey} mode="ready" />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <View style={styles.readyBadge}>
              <Label bold size={10} tone={onAccent}>{t('verifyReadyBadge')}</Label>
            </View>
            {minsLeft != null && (
              <View style={styles.minsBadge}>
                <Label bold size={10} tone={color.acid}>{t('verifyExpiresIn', { mins: minsLeft })}</Label>
              </View>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <Label display size={30} tone={color.acid}>
              {preview?.totalPaise != null ? money(preview.totalPaise) : ''}
            </Label>
            {streakCount > 0 && (
              <View style={styles.streakMini}>
                <Label bold size={10} tone={color.purple}>{t('verifyStreakLabel', { count: streakCount })}</Label>
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={{ gap: 10 }}>
        {items.map((line, index) => {
          const cached = stockMap.get(line.batchId)
          const dealModel = {
            id: line.batchId,
            name: line.name,
            category: line.category || cached?.category || 'Produce',
            listingKind: line.listingKind || cached?.listingKind || 'item',
            imagePath: line.imagePath ?? cached?.imagePath ?? null,
          }
          const lowStock = Number(line.remainingStock) <= 2
          return (
            <View key={`${line.batchId}-${index}`} style={styles.lineCard}>
              <View style={styles.photoBox}>
                <ProductImage deal={dealModel} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Label bold size={16} tone={color.text} numberOfLines={2}>{line.name}</Label>
                <View style={styles.metricsRow}>
                  <Animated.View style={[styles.handOverPill, qtyMotion]}>
                    <Label bold size={10} tone={onAccent}>{t('verifyHandOverLabel')}</Label>
                    <Label display size={24} tone={onAccent}>{t('verifyQtyUnits', { qty: line.quantity })}</Label>
                  </Animated.View>
                  <View style={[styles.stockPill, lowStock && styles.stockPillLow]}>
                    <Package size={12} color={lowStock ? coralFill : color.acid} />
                    <Label bold size={11} tone={lowStock ? color.coral : color.acid}>
                      {t('verifyRemainingStock', { stock: line.remainingStock })}
                    </Label>
                  </View>
                </View>
              </View>
            </View>
          )
        })}
      </View>

      <AnimatedPress
        pressScale={0.96}
        disabled={collecting}
        disabledOpacity={0.55}
        accessibilityRole="button"
        onPress={() => {
          hapticMedium()
          onCollectAndNext()
        }}
        style={styles.ctaHero}
      >
        <Animated.View pointerEvents="none" style={[styles.ctaSheen, sheenMotion]} />
        <ScanLine size={19} color={onAccent} />
        <Label bold size={14} tone={onAccent} style={{ letterSpacing: 0.4 }}>
          {collecting ? t('verifyCollectingBtn') : t('verifyCollectAndNext')}
        </Label>
      </AnimatedPress>

      <View style={styles.secondaryRow}>
        <View style={{ flex: 1 }}>
          <Button
            accent="purple"
            disabled={collecting}
            onPress={() => {
              hapticMedium()
              onCollectOnly()
            }}
          >
            {t('verifyCollectOnly')}
          </Button>
        </View>
        <AnimatedPress
          pressScale={0.95}
          disabled={collecting}
          accessibilityRole="button"
          onPress={() => {
            hapticLight()
            onDismiss()
          }}
          style={styles.dismissBtn}
        >
          <Label bold size={12} tone={color.muted}>{t('verifyScanAgain')}</Label>
        </AnimatedPress>
      </View>
    </Animated.View>
  )
}

export function VerifyCollectedBanner({ celebration, streakCount = 0, onDismiss }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const reduced = useReducedMotion()
  const scale = useSharedValue(reduced ? 1 : 0.88)
  const opacity = useSharedValue(reduced ? 1 : 0)
  const keyStr = `${celebration?.id ?? ''}-${celebration?.at ?? 0}`

  useEffect(() => {
    if (reduced) {
      scale.value = 1
      opacity.value = 1
      return undefined
    }
    scale.value = 0.88
    opacity.value = 0
    opacity.value = withTiming(1, { duration: 180 })
    scale.value = withSequence(
      withSpring(1.03, { damping: 11, stiffness: 320 }),
      withSpring(1, { damping: 15, stiffness: 240 }),
    )
    return undefined
  }, [keyStr, reduced, scale, opacity])

  const motion = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }))

  if (!celebration) return null
  return (
    <Animated.View style={[styles.celebrateCard, motion]}>
      <AnimatedSealBadge triggerKey={keyStr} mode="collected" />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Label bold size={12} tone={color.acid}>{t('verifyCollectedHeadline')}</Label>
          {streakCount > 0 && (
            <View style={styles.streakMini}>
              <Label bold size={10} tone={color.purple}>{t('verifyStreakLabel', { count: streakCount })}</Label>
            </View>
          )}
        </View>
        <Label bold size={14} tone={color.text} numberOfLines={2}>{celebration.summary}</Label>
      </View>
      <AnimatedPress pressScale={0.88} accessibilityRole="button" onPress={onDismiss} style={styles.closeMini}>
        <Check size={16} color={color.acid} />
      </AnimatedPress>
    </Animated.View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  handoverCard: {
    borderRadius: 22,
    padding: 16,
    gap: 14,
    backgroundColor: color.accentSurface,
    shadowColor: accentFill,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: color.mode === 'light' ? 0.14 : 0.22,
    shadowRadius: 16,
    elevation: 4,
  },
  handoverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  readyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: accentFill,
  },
  minsBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: color.panel,
  },
  streakMini: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: color.purpleSurface,
  },
  lineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 11,
    borderRadius: 16,
    backgroundColor: color.panel,
  },
  photoBox: {
    width: 74,
    height: 74,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: color.surface,
    flexShrink: 0,
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  handOverPill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 11,
    backgroundColor: accentFill,
  },
  stockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: color.surface,
  },
  stockPillLow: {
    backgroundColor: color.dangerSurface,
  },
  ctaHero: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: accentFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  ctaSheen: {
    position: 'absolute',
    top: -12,
    bottom: -12,
    width: 56,
    backgroundColor: 'rgba(255,255,255,0.34)',
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dismissBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: color.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  celebrateCard: {
    borderRadius: 18,
    padding: 12,
    backgroundColor: color.accentSurface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  closeMini: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: color.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
