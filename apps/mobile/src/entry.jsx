import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { capabilities, connected, currentAccount, merchantApplications, merchantUrl, resendVerification, sendReset, signIn, signInWithGoogle, signOut, signUp } from './api'
import { isExpoGo, supportsNativeGoogle } from './google-auth'
import { ArrowUpRight, ShoppingBag, User } from './icons'
import { useEntryRole, useShop } from './state'
import { useTheme, themedStyles, fonts } from './theme'
import { BrandLockup, Button, Label } from './ui'

const roles = [
  { id: 'customer', title: 'I’M SHOPPING', copy: 'Find nearby deals and buy in store.', Icon: User },
  { id: 'shopkeeper', title: 'I RUN A SHOP', copy: 'Get your shop verified and list surplus stock.', Icon: ShoppingBag },
]
const modes = { login: 'SIGN IN', register: 'CREATE ACCOUNT', reset: 'RESET PASSWORD', verify: 'RESEND VERIFICATION' }

export function resetAccountQueries(client) {
  for (const key of ['account', 'reservations', 'pickup-preferences', 'pickup-notifications', 'shop-applications']) {
    void client.resetQueries({ queryKey: [key] })
  }
}

function authError(error) {
  if (error.status === 429) return 'Too many attempts. Wait a minute and try again.'
  if (error.message === 'account_not_linked') return 'This email uses another sign-in method. Sign in with that method.'
  if (error.status === 403 || error.message === 'EMAIL_NOT_VERIFIED') return 'Verify your email before signing in. You can resend the link below.'
  if (error.status === 401 || error.message === 'INVALID_EMAIL_OR_PASSWORD') return 'Check your email and password and try again.'
  if (error.status === 409 || error.message === 'USER_ALREADY_EXISTS') return 'An account already uses that email. Try signing in.'
  if (error.status === 503 || error.message === 'api_not_configured') return 'Sign-in is unavailable right now. Try again shortly.'
  return 'Could not complete the request. Check your connection and try again.'
}

function Panel({ children }) {
  const color = useTheme()
  const styles = getStyles(color)
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <View style={styles.brand}>
            <BrandLockup />
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

function Masthead({ first, second, outline = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { width } = useWindowDimensions()
  const size = Math.min(78, width * 0.193)
  return (
    <View style={styles.masthead}>
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 360 170" preserveAspectRatio="none">
        <Path d="M155 0H360V170Z" fill={color.acid} opacity={0.05} />
        <Path d="M210 0H222L360 112V126Z" fill={color.acid} opacity={0.46} />
        <Path d="M258 0H261L360 74V79Z" fill={color.acid} />
      </Svg>
      <Label display size={size} style={{ lineHeight: size * 0.91 }}>{first}</Label>
      <Label display size={size} tone={outline ? color.acid : color.text} style={{ lineHeight: size * 0.91 }}>{second}</Label>
    </View>
  )
}

function RoleCard({ role, select }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { Icon } = role
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={role.id === 'customer' ? 'Continue as a customer' : 'Continue as a shopkeeper'}
      accessibilityHint={role.copy} onPress={() => select(role)} android_ripple={{ color: '#ffffff16' }}>
      <View style={styles.role}>
        <View style={styles.roleIcon}><Icon size={22} color={color.acid} /></View>
        <View style={styles.roleCopy}>
          <Label display size={24}>{role.title}</Label>
          <Label size={12} tone={color.muted}>{role.copy}</Label>
        </View>
        <View style={styles.roleArrow}><ArrowUpRight color={color.acid} size={17} /></View>
      </View>
    </Pressable>
  )
}

function EntryField({ label, ...props }) {
  const color = useTheme()
  const styles = getStyles(color)
  return (
    <View style={styles.fieldGroup}>
      <Label bold size={11} tone={color.muted}>{label.toUpperCase()}</Label>
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={color.muted} style={styles.field} {...props} />
    </View>
  )
}

export function Welcome() {
  const color = useTheme()
  const styles = getStyles(color)
  const router = useRouter()
  const client = useQueryClient()
  const setEntryRole = useShop(state => state.setEntryRole)
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected, retry: 1 })
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: connected })
  const params = useLocalSearchParams()
  const [role, setRole] = useState(() => params.role === 'customer' ? roles[0] : null)
  const [mode, setMode] = useState(() => ['register', 'reset'].includes(params.mode) ? params.mode : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  function enter(destination) {
    setEntryRole(destination)
    router.replace(destination === 'shopkeeper' ? '/shopkeeper' : '/')
  }

  const auth = useMutation({
    mutationFn: action => {
      const address = email.trim().toLowerCase()
      if (action === 'google') return signInWithGoogle()
      if (action === 'register') return signUp(address, password, name.trim())
      if (action === 'reset') return sendReset(address)
      if (action === 'verify') return resendVerification(address)
      return signIn(address, password)
    },
    onSuccess: (result, action) => {
      setPassword('')
      if (action === 'login' || (action === 'google' && result)) {
        resetAccountQueries(client)
        client.setQueryData(['account'], result)
        enter(role.id)
        return
      }
      setNotice(action === 'google' ? 'Google sign-in was cancelled.'
        : action === 'reset' ? 'If an account exists for that email, a reset link is on its way.'
          : 'Check your email for a verification link. Then return here to sign in.')
      setMode('login')
    },
  })

  function changeMode(next) {
    auth.reset()
    setNotice('')
    setPassword('')
    setShowPassword(false)
    setMode(next)
  }

  if (!role) return (
    <Panel>
      <Masthead first="GOOD FOOD." second="LAST CALL." outline />
      <Label display size={32}>HOW WILL YOU USE LASTCART?</Label>
      <View style={styles.roles}>{roles.map(option => <RoleCard key={option.id} role={option} select={setRole} />)}</View>
    </Panel>
  )

  const emailEnabled = features.data?.emailAuth ?? features.data?.accounts ?? false
  const googleEnabled = Boolean(features.data?.googleAuth)
  const passwordForm = mode === 'login' || mode === 'register'
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const validForm = validEmail && (!passwordForm || password.length >= (mode === 'register' ? 10 : 1))
    && (mode !== 'register' || name.trim().length >= 2)

  return (
    <Panel>
      <Pressable accessibilityRole="button" disabled={auth.isPending} onPress={() => { changeMode('login'); setRole(null) }} style={styles.back}>
        <Label bold tone={color.acid}>‹ CHANGE ROLE</Label>
      </Pressable>
      <Masthead first={role.id === 'customer' ? 'SHOP' : 'SELL'} second="SMARTER." outline />
      <Label display size={35}>{modes[mode]}</Label>
      {account.data && <Button primary onPress={() => enter(role.id)}>CONTINUE AS {account.data.email}</Button>}
      {!connected && <Label tone={color.muted}>This preview is using demo data. A LastCart server is required for accounts.</Label>}
      {connected && features.isPending && <Label tone={color.muted}>Checking available sign-in options…</Label>}
      {features.isError && <Button onPress={() => features.refetch()}>RETRY CONNECTION</Button>}
      {features.data && !emailEnabled && !googleEnabled && <Label tone={color.muted}>Account sign-in is unavailable on this server.</Label>}
      {passwordForm && googleEnabled && supportsNativeGoogle && <Button disabled={auth.isPending} onPress={() => auth.mutate('google')}>
        {auth.isPending && auth.variables === 'google' ? 'OPENING GOOGLE…' : 'Continue with Google'}
      </Button>}
      {passwordForm && googleEnabled && !supportsNativeGoogle && <Label size={12} tone={color.muted}>
        {isExpoGo
          ? 'Google sign-in opens in an installed LastCart build. In Expo Go, you can browse as a guest.'
          : 'Google sign-in is available in the installed LastCart app.'}
      </Label>}
      {emailEnabled && <View style={styles.form}>
        {mode === 'register' && <EntryField label="Name" value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
        <EntryField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} />
        {passwordForm && <>
          <EntryField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} maxLength={128}
            autoCapitalize="none" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword(value => !value)} style={styles.textAction}>
            <Label bold tone={color.muted}>{showPassword ? 'HIDE PASSWORD' : 'SHOW PASSWORD'}</Label>
          </Pressable>
          {mode === 'register' && <Label size={12} tone={color.muted}>Use at least 10 characters.</Label>}
        </>}
        <Button primary disabled={auth.isPending || !validForm || !emailEnabled} onPress={() => auth.mutate(mode)}>
          {auth.isPending && auth.variables !== 'google' ? 'PLEASE WAIT…' : modes[mode]}
        </Button>
        <Button disabled={auth.isPending} onPress={() => changeMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'CREATE AN ACCOUNT' : 'BACK TO SIGN IN'}
        </Button>
        {mode === 'login' && <View style={styles.recovery}>
          <Pressable accessibilityRole="button" disabled={auth.isPending} style={styles.textAction} onPress={() => changeMode('reset')}>
            <Label bold tone={color.acid}>FORGOT PASSWORD</Label>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={auth.isPending} style={styles.textAction} onPress={() => changeMode('verify')}>
            <Label bold tone={color.acid}>RESEND VERIFICATION</Label>
          </Pressable>
        </View>}
      </View>}
      {auth.isError && <Label accessibilityLiveRegion="polite" tone={color.orange}>{authError(auth.error)}</Label>}
      {notice ? <Label accessibilityLiveRegion="polite" tone={color.acid}>{notice}</Label> : null}
      {role.id === 'customer' && <Button disabled={auth.isPending} onPress={() => enter('customer')}>BROWSE AS GUEST</Button>}
    </Panel>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.background },
  scroll: { paddingHorizontal: 16, paddingBottom: 28, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 58, borderBottomWidth: 1, borderColor: color.line },
  masthead: { paddingHorizontal: 12, paddingVertical: 20, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  roles: { gap: 8 },
  role: { minHeight: 82, borderRadius: 14, backgroundColor: color.buttonFill, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
  roleIcon: { width: 40, height: 40, flexShrink: 0, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: color.accentSurface },
  roleCopy: { flex: 1, minWidth: 0, gap: 3 },
  roleArrow: { flexShrink: 0 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: color.buttonFill, borderRadius: 9, paddingHorizontal: 12 },
  form: { gap: 9 },
  fieldGroup: { gap: 5 },
  field: { paddingHorizontal: 12, minHeight: 49, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel, color: color.text, fontFamily: fonts.body },
  textAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: color.buttonFill, borderRadius: 9, paddingHorizontal: 12 },
  recovery: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
}))

export function Shopkeeper() {
  const color = useTheme()
  const styles = getStyles(color)
  const router = useRouter()
  const client = useQueryClient()
  const { ready, role } = useEntryRole()
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: ready && connected && role === 'shopkeeper' })
  const applications = useQuery({ queryKey: ['shop-applications'], queryFn: merchantApplications, enabled: Boolean(account.data) && role === 'shopkeeper' })
  const [notice, setNotice] = useState('')
  const exit = useMutation({
    mutationFn: signOut,
    onSettled: () => {
      resetAccountQueries(client)
      useShop.getState().setEntryRole(null)
      router.replace('/welcome')
    },
  })

  if (!ready) return null
  if (role !== 'shopkeeper') return <Redirect href="/welcome" />
  if (!connected || (!account.isPending && !account.data)) return <Redirect href="/welcome" />

  function openPortal() {
    const url = merchantUrl()
    if (!url) {
      setNotice('The merchant portal is unavailable.')
      return
    }
    Linking.openURL(url).catch(() => setNotice('Could not open the merchant portal. Try again.'))
  }

  return (
    <Panel>
      <Masthead first="THE SHOP" second="DESK." outline />
      <Label display size={34}>SHOPKEEPER SETUP</Label>
      {account.data && <Label tone={color.muted}>{account.data.email}</Label>}
      {applications.isPending && <Label tone={color.muted}>Checking shop applications…</Label>}
      {applications.isError && <Button onPress={() => applications.refetch()}>RETRY STATUS CHECK</Button>}
      {applications.data?.items.map(item => (
        <View key={item.id} style={styles.role}>
          <ShoppingBag size={23} color={color.acid} />
          <View style={styles.roleCopy}>
            <Label bold>{item.name}</Label>
            <Label size={12} tone={color.acid}>{item.status.toUpperCase()}</Label>
          </View>
        </View>
      ))}
      <Label tone={color.muted}>Apply for verification, manage inventory, and verify pickups in the merchant portal.</Label>
      <Button primary onPress={openPortal}>OPEN MERCHANT PORTAL ↗</Button>
      <Button onPress={() => router.push('/welcome')}>CHANGE ROLE</Button>
      <Button disabled={exit.isPending} onPress={() => exit.mutate()}>SIGN OUT</Button>
      {notice ? <Label tone={color.orange} accessibilityLiveRegion="polite">{notice}</Label> : null}
    </Panel>
  )
}
