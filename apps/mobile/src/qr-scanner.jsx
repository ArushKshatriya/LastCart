import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, StyleSheet, View } from 'react-native'
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated'
import { useT } from './i18n'
import { hapticLight } from './haptics'
import { Button, Label } from './ui'
import { accentFill, onAccent, purpleFill, themedStyles, useTheme } from './theme'

const validPickupCode = /^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i
const VIEWPORT_H = 248
const RETICLE = 174

let cameraModule = null
if (Platform.OS !== 'web') {
  try {
    cameraModule = require('expo-camera')
  } catch {}
}

export function QrScanner({ onScan, onClose }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const locked = useRef(false)
  const [permission, setPermission] = useState(null)
  const [requesting, setRequesting] = useState(false)
  const reduced = useReducedMotion()
  const laserY = useSharedValue(10)
  const reticleScale = useSharedValue(1)

  useEffect(() => {
    if (reduced) return undefined
    laserY.value = withRepeat(
      withSequence(
        withTiming(RETICLE - 12, { duration: 1450, easing: Easing.inOut(Easing.quad) }),
        withTiming(10, { duration: 1450, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    )
    reticleScale.value = withRepeat(
      withSequence(
        withTiming(1.03, { duration: 950, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.985, { duration: 950, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    )
    return undefined
  }, [reduced, laserY, reticleScale])

  const laserStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: laserY.value }],
  }))

  const reticleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reticleScale.value }],
  }))

  useEffect(() => {
    let active = true
    async function check() {
      if (!cameraModule?.Camera?.getCameraPermissionsAsync) return
      try {
        const result = await cameraModule.Camera.getCameraPermissionsAsync()
        if (active) setPermission(result)
      } catch {}
    }
    void check()
    return () => { active = false }
  }, [])

  if (!cameraModule?.CameraView) {
    return (
      <View style={styles.box}>
        <Label tone={color.muted}>
          {Platform.OS === 'web' ? t('qrWebUnsupported') : t('qrBuildUnsupported')}
        </Label>
        <Button onPress={onClose}>{t('closeLabel')}</Button>
      </View>
    )
  }

  async function askPermission() {
    setRequesting(true)
    try {
      const result = await cameraModule.Camera.requestCameraPermissionsAsync()
      setPermission(result)
    } finally {
      setRequesting(false)
    }
  }

  if (!permission?.granted) {
    return (
      <View style={styles.box}>
        <Label tone={color.muted}>{t('qrAllowPrompt')}</Label>
        {permission?.canAskAgain === false
          ? <Button onPress={() => Linking.openSettings().catch(() => {})}>{t('openSettings')}</Button>
          : <Button primary disabled={requesting} onPress={askPermission}>
            {requesting ? t('requesting') : t('allowCamera')}
          </Button>}
        <Button onPress={onClose}>{t('cancelBtn')}</Button>
      </View>
    )
  }

  const CameraView = cameraModule.CameraView
  return (
    <View style={styles.box}>
      <View style={styles.viewport}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (locked.current) return
            const raw = String(data ?? '').trim()
            if (!validPickupCode.test(raw)) return
            locked.current = true
            hapticLight()
            onScan(raw.length === 6 ? raw.toUpperCase() : raw.toLowerCase())
          }}
        />
        <Animated.View pointerEvents="none" style={[styles.reticle, reticleStyle]}>
          <View style={[styles.corner, { top: 0, left: 0 }]}>
            <View style={[styles.barH, { top: 0, left: 0 }]} />
            <View style={[styles.barV, { top: 0, left: 0 }]} />
          </View>
          <View style={[styles.corner, { top: 0, right: 0 }]}>
            <View style={[styles.barH, { top: 0, right: 0 }]} />
            <View style={[styles.barV, { top: 0, right: 0 }]} />
          </View>
          <View style={[styles.corner, { bottom: 0, left: 0 }]}>
            <View style={[styles.barH, { bottom: 0, left: 0 }]} />
            <View style={[styles.barV, { bottom: 0, left: 0 }]} />
          </View>
          <View style={[styles.corner, { bottom: 0, right: 0 }]}>
            <View style={[styles.barH, { bottom: 0, right: 0 }]} />
            <View style={[styles.barV, { bottom: 0, right: 0 }]} />
          </View>
          <Animated.View style={[styles.laserGlow, laserStyle]}>
            <View style={styles.laserCore} />
          </Animated.View>
        </Animated.View>
        <View pointerEvents="none" style={styles.hintPill}>
          <Label bold size={10} tone={onAccent}>{t('qrAlignHint')}</Label>
        </View>
      </View>
      <Label size={12} tone={color.muted}>{t('qrPointCamera')}</Label>
      <Button onPress={onClose}>{t('stopScanning')}</Button>
    </View>
  )
}

const CORNER_LEN = 26
const CORNER_THICK = 4

const getStyles = themedStyles(color => StyleSheet.create({
  box: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: color.surface },
  viewport: { height: VIEWPORT_H, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  reticle: { width: RETICLE, height: RETICLE, position: 'relative' },
  corner: { position: 'absolute', width: CORNER_LEN, height: CORNER_LEN },
  barH: { position: 'absolute', width: CORNER_LEN, height: CORNER_THICK, borderRadius: 2, backgroundColor: accentFill },
  barV: { position: 'absolute', width: CORNER_THICK, height: CORNER_LEN, borderRadius: 2, backgroundColor: accentFill },
  laserGlow: {
    position: 'absolute', left: 10, right: 10, height: 10, borderRadius: 5,
    backgroundColor: 'rgba(200, 227, 55, 0.28)', justifyContent: 'center',
  },
  laserCore: {
    height: 3, borderRadius: 2, backgroundColor: accentFill,
    shadowColor: accentFill, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.95, shadowRadius: 8,
  },
  hintPill: {
    position: 'absolute', bottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: purpleFill,
  },
}))
