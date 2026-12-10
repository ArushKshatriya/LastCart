import { expoClient } from '@better-auth/expo/client'
import { createAuthClient } from 'better-auth/react'
import { isRunningInExpoGo } from 'expo'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

export const isExpoGo = isRunningInExpoGo() || Constants.executionEnvironment === 'storeClient'
export const supportsNativeGoogle = Platform.OS !== 'web' && !isExpoGo
export const googleAuth = supportsNativeGoogle && process.env.EXPO_PUBLIC_API_URL ? createAuthClient({
  baseURL: process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, ''),
  plugins: [
    expoClient({
      scheme: 'lastcart',
      storagePrefix: `lastcart.${process.env.EXPO_PUBLIC_API_URL.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
      storage: SecureStore,
    }),
  ],
}) : null
