import { expoClient } from '@better-auth/expo/client'
import { createAuthClient } from 'better-auth/react'
import { isRunningInExpoGo } from 'expo'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

import { apiOrigin } from './config'

export const isExpoGo = isRunningInExpoGo() || Constants.executionEnvironment === 'storeClient'
export const supportsNativeGoogle = Platform.OS !== 'web'
export const googleAuth = supportsNativeGoogle && apiOrigin ? createAuthClient({
  baseURL: apiOrigin,
  plugins: [
    expoClient({
      scheme: isExpoGo ? undefined : 'lastcart',
      storagePrefix: `lastcart.${apiOrigin.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
      storage: SecureStore,
    }),
  ],
}) : null
