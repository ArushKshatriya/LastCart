import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, StyleSheet, View } from 'react-native'
import { useT } from './i18n'
import { hapticLight } from './haptics'
import { Button, Label } from './ui'
import { purpleFill, themedStyles, useTheme } from './theme'

const validPickupCode = /^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i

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
        <View pointerEvents="none" style={styles.frame} />
      </View>
      <Label size={12} tone={color.muted}>{t('qrPointCamera')}</Label>
      <Button onPress={onClose}>{t('stopScanning')}</Button>
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  box: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: color.surface },
  viewport: { height: 240, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { width: 164, height: 164, borderWidth: 2, borderColor: purpleFill, borderRadius: 16 },
}))
