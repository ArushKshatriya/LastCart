import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native'
import {
  capabilities, connected, currentAccount, deleteAccount, registerDevice, signOut, unregisterDevice,
} from './api'
import { resetAccountQueries } from './entry'
import { useShop } from './state'
import { Bell, ChevronRight, Key, LogOut, ShoppingBag, Trash, User } from './icons'
import { money } from './demo'
import { accentFill, onAccent, useTheme, themedStyles } from './theme'
import { Button, Label, Sheet } from './ui'

export function ProfileRow({ children, onPress, detail = undefined, subtitle = undefined, disabled = false, Icon = User, destructive = false, divided = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const change = detail === 'Change'
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
    accessibilityLabel={[children, subtitle, detail].filter(value => value != null).join(', ')}
    disabled={disabled} onPress={onPress} android_ripple={{ color: '#ffffff16' }}
    style={({ pressed }) => [pressed && !disabled && { opacity: 0.72 }]}>
    <View style={[styles.row, divided && styles.divided, destructive && styles.destructive, disabled && styles.disabled]}>
      <View style={[styles.icon, destructive && styles.deleteIcon]}>
        <Icon size={destructive ? 16 : 20} color={destructive ? color.orange : color.acid} />
      </View>
      <View style={destructive ? undefined : styles.rowLabel}>
        <Label bold size={14}>{children}</Label>
        {subtitle && <Label size={12} tone={color.muted}>{subtitle}</Label>}
      </View>
      {detail != null && <View style={change ? styles.change : styles.badge}>
        <Label bold size={11} tone={change ? color.text : onAccent}>{detail}</Label>
      </View>}
      {!change && !destructive && <ChevronRight size={17} color={Icon === ShoppingBag && detail == null ? color.acid : color.muted} />}
    </View>
  </Pressable>
}

export function ProfileCard({ children }) {
  const color = useTheme()
  const styles = getStyles(color)
  return <View style={styles.card}>{children}</View>
}

export function ProfileSectionLabel({ children }) {
  const color = useTheme()
  const styles = getStyles(color)
  return <Label accessibilityRole="header" size={11} tone={color.muted} style={styles.sectionLabel}>{children}</Label>
}

export function AccountPanel({ children, completed = undefined, savings = 0 }) {
  const color = useTheme()
  const styles = getStyles(color)
  const client = useQueryClient()
  const router = useRouter()
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: connected })
  const [mode, setMode] = useState(null)
  const [password, setPassword] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [notice, setNotice] = useState('')
  const act = useMutation({
    mutationFn: /** @param {string} next */ next => next === 'exit' ? signOut() : deleteAccount(password),
    onSuccess: () => {
      resetAccountQueries(client)
      useShop.getState().setEntryRole(null)
      router.replace('/welcome')
    },
    onError: () => client.invalidateQueries({ queryKey: ['account'] }),
  })
  const push = useMutation({
    mutationFn: /** @param {boolean} enable */ async enable => {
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
  const signedIn = account.data
  const checking = connected && account.isPending
  const openEntry = mode => router.push({ pathname: '/welcome', params: { role: 'customer', mode, fromProfile: '1' } })
  function open(next) {
    act.reset()
    setPassword('')
    setDeleteConfirm('')
    setMode(next)
  }
  return (
    <>
      <View style={styles.hero}>
        <View style={styles.identity}>
          <View style={styles.avatar}>{signedIn
            ? <Label bold size={18} tone={onAccent}>{(signedIn.name || signedIn.email).slice(0, 2).toUpperCase()}</Label>
            : <User size={22} color={onAccent} />}</View>
          <View style={styles.rowLabel}>
            <Label accessibilityRole="header" bold size={23}>
              {signedIn ? signedIn.name || 'Your account' : checking || account.isError ? 'Your profile' : 'Guest shopper'}
            </Label>
            {signedIn && <Label tone={color.muted} size={12} numberOfLines={2}>{signedIn.email}</Label>}
            {!checking && !account.isError && !signedIn && <Label tone={color.muted} size={12}>Guest reservations stay on this device.</Label>}
          </View>
          {signedIn && <Label bold size={10} tone={color.acid} style={styles.provider}>{signedIn.provider === 'google' ? 'GOOGLE' : 'EMAIL'}</Label>}
        </View>
        {completed != null && <View style={styles.stats}>
          <View style={styles.rowLabel}><ProfileSectionLabel>PICKUPS COLLECTED</ProfileSectionLabel><Label bold size={18}>{completed}</Label></View>
          <View style={styles.rowLabel}><ProfileSectionLabel>TOTAL SAVED</ProfileSectionLabel><Label bold size={18} tone={color.acid}>{money(savings)}</Label></View>
        </View>}
        {checking && <Label tone={color.muted}>Loading account…</Label>}
        {account.isError && <Button onPress={() => account.refetch()}>Retry account</Button>}
        {!checking && !account.isError && !signedIn && <View style={styles.actions}>
          <Button primary onPress={() => openEntry('login')}>Sign in</Button>
          <Button onPress={() => openEntry('register')}>Create an account</Button>
        </View>}
      </View>
      {children}
      <ProfileCard>
        <ProfileRow Icon={ShoppingBag} subtitle="List surplus stock and verify pickups" onPress={() => router.push({ pathname: '/welcome', params: { fromProfile: '1' } })}>Switch to Shopkeeper</ProfileRow>
      </ProfileCard>
      {(signedIn || features.data?.push) && <>
        <ProfileSectionLabel>ACCOUNT &amp; SECURITY</ProfileSectionLabel>
        <ProfileCard>
          {signedIn && signedIn.provider !== 'google' && features.data?.emailAuth &&
            <ProfileRow Icon={Key} subtitle="Send a password reset link" onPress={() => openEntry('reset')}>Reset password</ProfileRow>}
          {features.data?.push && <>
            <ProfileRow Icon={Bell} disabled={push.isPending} onPress={() => push.mutate(true)}>Enable notifications</ProfileRow>
            <ProfileRow Icon={Bell} divided disabled={push.isPending} onPress={() => push.mutate(false)}>Disable notifications</ProfileRow>
          </>}
          {signedIn && <ProfileRow Icon={LogOut} divided={Boolean(features.data?.push || (signedIn.provider !== 'google' && features.data?.emailAuth))}
            disabled={act.isPending} onPress={() => act.mutate('exit')}>
            {act.isPending && act.variables === 'exit' ? 'Signing out…' : 'Sign out'}
          </ProfileRow>}
        </ProfileCard>
      </>}
      {push.isError && <Label tone={color.orange}>Check notification permission and use a configured native build.</Label>}
      {notice ? <Label tone={color.acid}>{notice}</Label> : null}
      {signedIn && <ProfileRow Icon={Trash} disabled={act.isPending} destructive onPress={() => open('delete')}>Delete account</ProfileRow>}
      {act.isError && act.variables === 'exit' && <Label tone={color.orange}>Sign-out could not be confirmed. Check your connection.</Label>}
      {mode === 'delete' && <Sheet title="DELETE ACCOUNT" backLabel="Back to Profile" close={() => { if (!act.isPending) setMode(null) }}>
        {signedIn?.provider === 'google' ? <>
          <Label tone={color.orange}>
            Type DELETE to permanently delete your Google-linked account. Active pickups will be cancelled and you will lose access to your history.
          </Label>
          <TextInput placeholder="Type DELETE" placeholderTextColor={color.input.hint} accessibilityLabel="Type DELETE to confirm" underlineColorAndroid="transparent"
            autoCapitalize="characters" autoCorrect={false} maxLength={16} value={deleteConfirm} onChangeText={setDeleteConfirm} style={styles.field} />
          {act.isError && <Label tone={color.orange}>Could not delete your account. Try again.</Label>}
          <Button primary disabled={act.isPending || deleteConfirm.trim() !== 'DELETE'} onPress={() => act.mutate('delete')}>
            {act.isPending ? 'PLEASE WAIT…' : 'PERMANENTLY DELETE'}
          </Button>
        </> : <>
          <Label tone={color.orange}>
            Enter your password to permanently delete your account. Active pickups will be cancelled and you will lose access to your history.
          </Label>
          <TextInput placeholder="Password" placeholderTextColor={color.input.hint} accessibilityLabel="Password" underlineColorAndroid="transparent"
            secureTextEntry maxLength={128} autoComplete="current-password" value={password} onChangeText={setPassword} style={styles.field} />
          {act.isError && <Label tone={color.orange}>Could not delete your account. Check your password and try again.</Label>}
          <Button primary disabled={act.isPending || password.length < 8} onPress={() => act.mutate('delete')}>
            {act.isPending ? 'PLEASE WAIT…' : 'PERMANENTLY DELETE'}
          </Button>
        </>}
      </Sheet>}
    </>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  field: { borderRadius: 14, backgroundColor: color.input.fill, color: color.input.text, minHeight: 49, padding: 14 },
  card: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderRadius: 16, overflow: 'hidden' },
  hero: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 15, gap: 14 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, flexShrink: 0, backgroundColor: accentFill, alignItems: 'center', justifyContent: 'center' },
  provider: { padding: 7, borderRadius: 6, backgroundColor: color.accentSurface },
  stats: { flexDirection: 'row', gap: 12, borderTopWidth: 1, borderTopColor: color.line, paddingTop: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  icon: { width: 37, height: 37, flexShrink: 0, backgroundColor: color.accentSurface, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 14, paddingVertical: 10 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  destructive: { backgroundColor: color.dangerSurface, borderRadius: 24, minHeight: 44, justifyContent: 'center', gap: 7 },
  rowLabel: { flex: 1, minWidth: 0, gap: 3 },
  disabled: { opacity: 0.65 },
  deleteIcon: { width: 20, height: 20, backgroundColor: 'transparent' },
  badge: { backgroundColor: accentFill, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  change: { backgroundColor: color.buttonFill, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7 },
  sectionLabel: { letterSpacing: 1.2 },
}))
