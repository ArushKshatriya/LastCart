import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, StyleSheet, View } from 'react-native'
import { Button, Label } from './ui'
import { accentFill, themedStyles, useTheme } from './theme'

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
          {Platform.OS === 'web'
            ? 'Camera QR scanning requires the native LastCart app. Enter the 6-char code above.'
            : 'Camera scanning requires a build with expo-camera. Enter the 6-char code above.'}
        </Label>
        <Button onPress={onClose}>CLOSE</Button>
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
        <Label tone={color.muted}>Allow camera access to scan customer pickup QR codes in one tap.</Label>
        {permission?.canAskAgain === false
          ? <Button onPress={() => Linking.openSettings().catch(() => {})}>OPEN SETTINGS</Button>
          : <Button primary disabled={requesting} onPress={askPermission}>
            {requesting ? 'REQUESTING…' : 'ALLOW CAMERA'}
          </Button>}
        <Button onPress={onClose}>CANCEL</Button>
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
            onScan(raw.length === 6 ? raw.toUpperCase() : raw.toLowerCase())
          }}
        />
        <View pointerEvents="none" style={styles.frame} />
      </View>
      <Label size={12} tone={color.muted}>Point the camera at the customer’s pickup QR code.</Label>
      <Button onPress={onClose}>STOP SCANNING</Button>
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  box: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  viewport: { height: 240, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { width: 164, height: 164, borderWidth: 2, borderColor: accentFill, borderRadius: 16 },
}))
