import { Platform } from 'react-native'

/** @type {typeof import('expo-haptics') | null} */
let Haptics = null
if (Platform.OS !== 'web') {
  try {
    Haptics = require('expo-haptics')
  } catch {}
}

export function hapticLight() {
  if (!Haptics?.impactAsync) return
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  } catch {}
}

export function hapticMedium() {
  if (!Haptics?.impactAsync) return
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
  } catch {}
}

export function hapticSelect() {
  if (!Haptics?.selectionAsync) return
  try {
    void Haptics.selectionAsync()
  } catch {}
}

export function hapticSuccess() {
  if (!Haptics?.notificationAsync) return
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  } catch {}
}

export function hapticWarning() {
  if (!Haptics?.notificationAsync) return
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
  } catch {}
}
