import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { usePathname } from 'expo-router'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Circle } from 'react-native-svg'
import { create } from 'zustand'
import { hapticLight } from './haptics'
import { accentFill, coralFill, fonts, purpleFill, themedStyles, useTheme } from './theme'

const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const RING_SIZE = 28
const RING_RADIUS = 11
const RING_CIRC = 2 * Math.PI * RING_RADIUS

/** @type {ReturnType<typeof setTimeout> | null} */
let activeTimer = null
let seq = 0

export const useToastStore = create(set => ({
  /** @type {{ id: string, title?: string, message: string, seconds: number, createdAt: number, expiresAt: number, tone: 'lime' | 'purple' | 'coral', action?: { label: string, onPress: () => void }, onPress?: () => void } | null} */
  toast: null,
  modalDepth: 0,
  pushModal: () => set(state => ({ modalDepth: state.modalDepth + 1 })),
  popModal: () => set(state => ({ modalDepth: Math.max(0, state.modalDepth - 1) })),
  setToast: toast => set({ toast }),
}))

export function dismissToast(id = undefined) {
  const current = useToastStore.getState().toast
  if (id && current && current.id !== id) return
  if (activeTimer) {
    clearTimeout(activeTimer)
    activeTimer = null
  }
  useToastStore.getState().setToast(null)
}

/**
 * Shows a floating capsule toast with an animated circular cooldown ring (default 5s).
 * @param {{ title?: string, message: string, seconds?: number, tone?: 'lime' | 'purple' | 'coral', action?: { label: string, onPress: () => void }, onPress?: () => void }} opts
 */
export function showToast({ title = '', message, seconds = 5, tone = 'lime', action = undefined, onPress = undefined }) {
  const msg = String(message ?? '').trim()
  if (!msg) return ''
  const secs = Math.max(1, Math.min(30, Math.round(Number(seconds) || 5)))
  const id = `toast-${Date.now()}-${++seq}`
  const now = Date.now()
  if (activeTimer) {
    clearTimeout(activeTimer)
    activeTimer = null
  }
  useToastStore.getState().setToast({
    id,
    ...(title ? { title: String(title) } : {}),
    message: msg,
    seconds: secs,
    createdAt: now,
    expiresAt: now + secs * 1000,
    tone,
    ...(action ? { action } : {}),
    ...(onPress ? { onPress } : {}),
  })
  activeTimer = setTimeout(() => {
    dismissToast(id)
  }, secs * 1000)
  return id
}

export function useModalToastLayer(visible = true) {
  useEffect(() => {
    if (!visible) return undefined
    useToastStore.getState().pushModal()
    return () => useToastStore.getState().popModal()
  }, [visible])
}

function CooldownRing({ toastId, seconds, expiresAt, ringColor, trackColor, textColor }) {
  const reduced = useReducedMotion()
  const [left, setLeft] = useState(seconds)
  const progress = useSharedValue(1)

  useEffect(() => {
    const computeRemaining = () => Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000))
    setLeft(computeRemaining())
    if (reduced) {
      progress.value = 1
    } else {
      progress.value = 1
      progress.value = withTiming(0, { duration: seconds * 1000, easing: Easing.linear })
    }
    const tick = setInterval(() => {
      const rem = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
      setLeft(Math.max(1, rem))
    }, 200)
    return () => clearInterval(tick)
  }, [toastId, seconds, expiresAt, reduced, progress])

  const arcProps = useAnimatedProps(() => {
    'worklet'
    return {
      strokeDashoffset: RING_CIRC * (1 - progress.value),
    }
  })

  return (
    <View style={ringStyles.wrap} accessible={false}>
      <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={trackColor}
          strokeWidth={2.4}
          fill="none"
        />
        <AnimatedCircle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={ringColor}
          strokeWidth={2.4}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={RING_CIRC}
          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          animatedProps={/** @type {any} */ (arcProps)}
        />
      </Svg>
      <Text style={[ringStyles.digit, { color: textColor }]}>{left}</Text>
    </View>
  )
}

const ringStyles = StyleSheet.create({
  wrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  digit: {
    position: 'absolute',
    fontSize: 11,
    fontFamily: fonts.bold,
    includeFontPadding: false,
  },
})

export function ToastHost({ inModal = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const insets = useSafeAreaInsets()
  const pathname = usePathname()
  const toast = useToastStore(state => state.toast)
  const modalDepth = useToastStore(state => state.modalDepth)
  const reduced = useReducedMotion()

  const visibleInThisLayer = Boolean(toast) && (inModal || modalDepth === 0)
  const enterY = useSharedValue(28)
  const enterOpacity = useSharedValue(0)
  const dragY = useSharedValue(0)

  useEffect(() => {
    if (!visibleInThisLayer || !toast) {
      enterOpacity.value = 0
      return undefined
    }
    dragY.value = 0
    if (reduced) {
      enterY.value = 0
      enterOpacity.value = 1
      return undefined
    }
    enterY.value = 26
    enterOpacity.value = 0
    enterY.value = withSpring(0, { damping: 16, stiffness: 280 })
    enterOpacity.value = withTiming(1, { duration: 180 })
    return undefined
  }, [visibleInThisLayer, toast?.id, reduced, enterY, enterOpacity, dragY])

  const toastId = toast?.id
  const swipe = usePanGesture({
    activeOffsetY: 8,
    onUpdate: event => {
      dragY.value = Math.max(-10, event.translationY)
    },
    onFinalize: event => {
      if (!event.canceled && dragY.value > 24 && toastId) {
        scheduleOnRN(dismissToast, toastId)
      } else {
        dragY.value = withSpring(0, { damping: 16, stiffness: 280 })
      }
    },
  })

  const motion = useAnimatedStyle(() => ({
    opacity: enterOpacity.value,
    transform: /** @type {any} */ ([{ translateY: enterY.value + dragY.value }]),
  }))

  if (!visibleInThisLayer || !toast) return null

  const hasBottomNav = !inModal && pathname !== '/welcome' && pathname !== '/+not-found'
  const bottomOffset = hasBottomNav
    ? Math.max(insets.bottom, 6) + 74
    : Math.max(insets.bottom, 12) + 12

  const ringColor = toast.tone === 'coral'
    ? (color.mode === 'light' ? color.coral : coralFill)
    : toast.tone === 'purple'
      ? (color.mode === 'light' ? color.purple : purpleFill)
      : (color.mode === 'light' ? color.acid : accentFill)
  const trackColor = color.mode === 'light' ? 'rgba(22, 26, 16, 0.14)' : 'rgba(242, 241, 232, 0.18)'

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: bottomOffset }]}>
      <GestureDetector gesture={swipe}>
        <Animated.View style={[styles.pillWrap, motion]}>
          <Pressable
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            onPress={() => {
              if (toast.onPress) {
                hapticLight()
                dismissToast(toast.id)
                toast.onPress()
              } else {
                dismissToast(toast.id)
              }
            }}
            style={styles.pill}
          >
            <CooldownRing
              toastId={toast.id}
              seconds={toast.seconds}
              expiresAt={toast.expiresAt}
              ringColor={ringColor}
              trackColor={trackColor}
              textColor={color.text}
            />
            <View style={styles.textCol}>
              {toast.title ? (
                <Text numberOfLines={1} style={[styles.title, { color: ringColor }]}>{toast.title}</Text>
              ) : null}
              <Text numberOfLines={2} style={styles.message}>{toast.message}</Text>
            </View>
            {toast.action ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={event => {
                  event?.stopPropagation?.()
                  hapticLight()
                  const cb = toast.action?.onPress
                  dismissToast(toast.id)
                  cb?.()
                }}
                style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.actionText}>{toast.action.label}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  host: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 999,
    elevation: 20,
  },
  pillWrap: {
    width: '100%',
    maxWidth: 460,
  },
  pill: {
    minHeight: 52,
    borderRadius: 999,
    paddingLeft: 14,
    paddingRight: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: color.mode === 'light' ? 'rgba(255, 255, 255, 0.97)' : 'rgba(27, 31, 22, 0.96)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: color.mode === 'light' ? 0.14 : 0.42,
    shadowRadius: 18,
    elevation: 10,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    fontSize: 11,
    fontFamily: fonts.bold,
    letterSpacing: 0.3,
  },
  message: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    color: color.text,
  },
  actionBtn: {
    minHeight: 34,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  actionText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: color.acid,
  },
}))
