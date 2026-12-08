import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useState } from 'react'
import { Linking, Platform, TextInput, View } from 'react-native'
import {
  capabilities, connected, currentAccount, deleteAccount, merchantUrl, registerDevice, resendVerification,
  sendReset, signIn, signOut, signUp, unregisterDevice,
} from './api'
import { color } from './theme'
import { Button, Label, Sheet } from './ui'

const field = { borderWidth: 1, borderColor: color.line, color: color.ivory, padding: 12 }
function authMessage(error, mode) {
  if (mode === 'login' && error.status === 403) return 'Verify your email before signing in.'
  if (mode === 'login' && error.status === 401) return 'Check your email and password.'
  return 'The request could not be completed. Try again.'
}

export function AccountPanel() {
  const client = useQueryClient()
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: connected })
  const [mode, setMode] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const act = useMutation({
    mutationFn: next => {
      const address = email.trim().toLowerCase()
      if (next === 'exit') return signOut()
      if (next === 'delete') return deleteAccount(password)
      if (next === 'register') return signUp(address, password, name.trim())
      if (next === 'reset') return sendReset(address)
      if (next === 'verify') return resendVerification(address)
      return signIn(address, password)
    },
    onSuccess: (_result, request) => {
      setPassword('')
      setMode(null)
      setNotice(request === 'register' || request === 'verify' ? 'Check your email for a verification link.'
        : request === 'reset' ? 'If that account exists, a reset link will arrive by email.'
          : request === 'delete' ? 'Your account was deleted.' : '')
    },
    onSettled: (_data, _error, request) => {
      if (request === 'exit' || request === 'login' || request === 'delete') {
        for (const key of ['account','reservations','pickup-preferences','pickup-notifications']) {
          client.resetQueries({ queryKey: [key] })
        }
      }
    },
  })
  const push = useMutation({
    mutationFn: async enable => {
      if (!enable) return unregisterDevice()
      const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.easConfig?.projectId
      if (!projectId || Constants.executionEnvironment === 'storeClient') throw new Error('development_build_required')
      const notifications = await import('expo-notifications')
      if (Platform.OS === 'android') await notifications.setNotificationChannelAsync('default', {
        name: 'Pickup updates', importance: notifications.AndroidImportance.DEFAULT,
      })
      const permission = await notifications.requestPermissionsAsync()
      if (!permission.granted) throw new Error('notification_permission_denied')
      const token = await notifications.getExpoPushTokenAsync({ projectId })
      await registerDevice(token.data)
    },
    onSuccess: (_result, enable) => setNotice(enable ? 'Device notifications enabled.' : 'Device notifications disabled.'),
  })
  if (!connected) return null
  function open(next) {
    act.reset()
    setPassword('')
    setMode(next)
  }
  const needsPassword = mode === 'login' || mode === 'register' || mode === 'delete'
  return (
    <View style={{ gap: 9 }}>
      {features.data?.accounts && (account.data ? <>
        <Label>{account.data.email}</Label>
        <Button disabled={act.isPending} onPress={() => act.mutate('exit')}>SIGN OUT</Button>
        <Button disabled={act.isPending} onPress={() => open('delete')}>DELETE ACCOUNT</Button>
        {act.isError && act.variables === 'exit' && <Label tone={color.orange}>Could not complete sign-out.</Label>}
      </> : <>
        <Label tone={color.muted}>Guest reservations stay with the guest session on this device.</Label>
        <Button onPress={() => open('login')}>SIGN IN</Button>
        <Button onPress={() => open('register')}>CREATE ACCOUNT</Button>
      </>)}
      <Button onPress={() => Linking.openURL(merchantUrl()).catch(() => setNotice('Could not open merchant portal.'))}>MERCHANT PORTAL</Button>
      {features.data?.push && <>
        <Button disabled={push.isPending} onPress={() => push.mutate(true)}>ENABLE DEVICE NOTIFICATIONS</Button>
        <Button disabled={push.isPending} onPress={() => push.mutate(false)}>DISABLE DEVICE NOTIFICATIONS</Button>
        {push.isError && <Label tone={color.orange}>Check notification permission and use a configured native build.</Label>}
      </>}
      {notice ? <Label tone={color.acid}>{notice}</Label> : null}
      {mode && <Sheet title={mode === 'register' ? 'CREATE ACCOUNT' : mode === 'reset' ? 'RESET PASSWORD'
        : mode === 'verify' ? 'RESEND VERIFICATION' : mode === 'delete' ? 'DELETE ACCOUNT' : 'SIGN IN'} close={() => act.isPending || setMode(null)}>
        {mode === 'register' && <TextInput placeholder="Name" placeholderTextColor={color.muted} accessibilityLabel="Name" autoComplete="name" value={name} onChangeText={setName} style={field} />}
        {mode === 'delete' && <Label tone={color.orange}>
          Enter your password to permanently delete your account. Active pickups will be cancelled and you will lose access to your history.
        </Label>}
        {mode !== 'delete' && <TextInput placeholder="Email" placeholderTextColor={color.muted} accessibilityLabel="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} style={field} />}
        {needsPassword && <TextInput placeholder="Password" placeholderTextColor={color.muted} accessibilityLabel="Password"
          secureTextEntry maxLength={128} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} style={field} />}
        {act.isError && <Label tone={color.orange}>{authMessage(act.error, mode)}</Label>}
        <Button primary disabled={act.isPending || (mode !== 'delete' && !email.trim().includes('@')) || (needsPassword && password.length < 10)
          || (mode === 'register' && !name.trim())} onPress={() => act.mutate(mode)}>
          {act.isPending ? 'PLEASE WAIT…' : mode === 'login' ? 'SIGN IN' : mode === 'delete' ? 'PERMANENTLY DELETE' : 'SUBMIT'}
        </Button>
        {mode === 'login' && <>
          <Button onPress={() => open('reset')}>FORGOT PASSWORD</Button>
          <Button onPress={() => open('verify')}>RESEND VERIFICATION</Button>
        </>}
      </Sheet>}
    </View>
  )
}
