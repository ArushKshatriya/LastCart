import { categories, indiaDistrictsByState, indiaStatesAndTerritories } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { capabilities, connected, currentAccount, merchantApplications, merchantUrl, registerShop, resendVerification, sendReset, shopRequest, signIn, signInWithGoogle, signOut, signUp } from './api'
import { isExpoGo, supportsNativeGoogle } from './google-auth'
import { ArrowUpRight, ShoppingBag, User } from './icons'
import { useEntryRole, useShop } from './state'
import { useTheme, themedStyles, fonts } from './theme'
import { BrandLockup, Button, Label, Sheet } from './ui'

const roles = [
  { id: 'customer', title: 'I’M SHOPPING', copy: 'Find nearby deals and buy in store.', Icon: User },
  { id: 'shopkeeper', title: 'I RUN A SHOP', copy: 'Get your shop verified and list surplus stock.', Icon: ShoppingBag },
]
const modes = { login: 'SIGN IN', register: 'CREATE ACCOUNT', reset: 'RESET PASSWORD', verify: 'RESEND VERIFICATION' }

export function resetAccountQueries(client) {
  for (const key of ['account', 'reservations', 'pickup-preferences', 'pickup-notifications', 'shop-applications', 'merchant-stock', 'merchant-billing']) {
    void client.resetQueries({ queryKey: [key] })
  }
}

function authError(error) {
  if (error.message === 'AUTH_EMAIL_PAUSED') return 'Account emails are temporarily paused. Please try again tomorrow.'
  if (error.status === 429) return 'Too many attempts. Wait a minute and try again.'
  if (error.message === 'account_not_linked') return 'This email uses another sign-in method. Sign in with that method.'
  if (error.status === 403 || error.message === 'EMAIL_NOT_VERIFIED') return 'Verify your email before signing in. You can resend the link below.'
  if (error.status === 401 || error.message === 'INVALID_EMAIL_OR_PASSWORD') return 'Check your email and password and try again.'
  if (error.status === 409 || error.message === 'USER_ALREADY_EXISTS') return 'An account already uses that email. Try signing in.'
  if (error.status === 503 || error.message === 'api_not_configured') return 'Sign-in is unavailable right now. Try again shortly.'
  return 'Could not complete the request. Check your connection and try again.'
}

function Panel({ children, footer }) {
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
        {footer && <View style={styles.footer}>{footer}</View>}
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
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={color.input.hint}
        underlineColorAndroid="transparent" style={styles.field} {...props} />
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
      if (action === 'verify') return resendVerification(address, password)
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

  const backToProfile = params.fromProfile === '1' && router.canGoBack()
  const profileBackButton = backToProfile ? <Pressable accessibilityRole="button" disabled={auth.isPending}
    onPress={() => router.back()} style={styles.back}>
    <Label bold tone={color.acid}>‹ BACK TO PROFILE</Label>
  </Pressable> : null

  if (!role) return (
    <Panel>
      {profileBackButton}
      <Masthead first="GOOD FOOD." second="LAST CALL." outline />
      <Label display size={32}>HOW WILL YOU USE LASTCART?</Label>
      <View style={styles.roles}>{roles.map(option => <RoleCard key={option.id} role={option} select={setRole} />)}</View>
    </Panel>
  )

  const emailEnabled = Boolean(features.data?.emailAuth)
  const googleEnabled = Boolean(features.data?.googleAuth)
  const passwordForm = mode === 'login' || mode === 'register'
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const needsPassword = passwordForm || (mode === 'verify' && features.data?.firebaseEmailAuth)
  const validForm = validEmail && (!needsPassword || password.length >= (mode === 'register' ? 8 : 1))
    && (mode !== 'register' || name.trim().length >= 2)

  return (
    <Panel>
      {profileBackButton}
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
          ? 'Google sign-in opens in an installed LastCart build.'
          : 'Google sign-in is available in the installed LastCart app.'}
      </Label>}
      {role.id === 'shopkeeper' && passwordForm && (!googleEnabled || !supportsNativeGoogle) &&
        <Button onPress={() => Linking.openURL('https://lastcart.arush-kshatriya.workers.dev/merchant').catch(
          () => setNotice('Could not open the merchant portal.'),
        )}>GOOGLE SIGN-IN ON WEB</Button>}
      {emailEnabled && <View style={styles.form}>
        {mode === 'register' && <EntryField label="Name" value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
        <EntryField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} />
        {needsPassword && <>
          <EntryField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} maxLength={128}
            autoCapitalize="none" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword(value => !value)} style={styles.textAction}>
            <Label bold tone={color.muted}>{showPassword ? 'HIDE PASSWORD' : 'SHOW PASSWORD'}</Label>
          </Pressable>
          {mode === 'register' && <Label size={12} tone={color.muted}>Use at least 8 characters.</Label>}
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
  field: { paddingHorizontal: 14, minHeight: 49, borderRadius: 14, backgroundColor: color.input.fill, color: color.input.text, fontFamily: fonts.body },
  textAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: color.buttonFill, borderRadius: 9, paddingHorizontal: 12 },
  recovery: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  footer: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 6, backgroundColor: color.background },
}))

const merchantTermsVersion = '2026-12-09'
const shopFields = [
  ['name', 'Shop name', 80], ['city', 'City', 80], ['area', 'Area / neighbourhood (optional)', 80],
  ['street', 'Street / road', 120], ['shopNumber', 'Shop number / building', 50],
  ['pin', 'PIN code', 12, 'number-pad'], ['phone', 'Contact phone', 28, 'phone-pad'],
]
const listingFields = [
  ['name', 'Product name', 90], ['brand', 'Brand', 60],
  ['price', 'Discounted price (₹)', 8, 'decimal-pad'], ['original', 'MRP (₹)', 8, 'decimal-pad'],
  ['stock', 'Inventory (whole pieces)', 4, 'number-pad'], ['dateAt', 'Expiry (YYYY-MM-DD HH:MM IST)', 16],
  ['description', 'Description (optional)', 420], ['notes', 'Notes for shoppers (optional)', 220],
]
const merchantErrors = {
  invalid_shop_name: 'Enter a shop name with at least 2 characters.',
  invalid_shop_number: 'Enter a shop number or building name.',
  invalid_shop_street: 'Enter a street or road name with at least 2 characters.',
  invalid_shop_area: 'Use 80 characters or fewer for the area.',
  invalid_shop_city: 'Enter a city with at least 2 characters.',
  invalid_shop_district: 'Select a district in the chosen state or union territory.',
  invalid_shop_state: 'Select an Indian state or union territory.',
  invalid_shop_pin: 'Enter a 6-digit PIN code that does not start with zero.',
  invalid_shop_phone: 'Enter a valid phone number, such as 9876543210 or +91 98765 43210.',
  invalid_shop_terms: 'Accept the current shopkeeper terms and try again.',

  invalid_application: 'Check the shop address, PIN code and phone number.',
  invalid_batch: 'Check the required fields, prices, inventory and expiry.',
  invalid_listing_details: 'Enter the product name, brand, both prices, whole-piece inventory and a future expiry in YYYY-MM-DD HH:MM format.',
  discount_too_low: 'The discount must round up to at least 15%.',
  listing_plan_required: 'You’ve used all your available listing credits.',
  prohibited_listing: 'This item cannot be listed under the marketplace rules.',
  shop_address_not_matched: 'The shop address could not be matched. Check the registered address before listing.',
  merchant_required: 'Merchant access expired. Sign out and sign in again.',
  challenge_failed: 'Complete shop registration in the web portal to pass the security check.',
}

function listingPayload(fields, category, dateType) {
  const priceFormat = /^\d+(?:\.\d{1,2})?$/
  const expiry = fields.dateAt?.trim()
  const dateAt = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(expiry || '')
    ? Date.parse(expiry.replace(' ', 'T') + ':00+05:30') : NaN
  if (!fields.name?.trim() || !fields.brand?.trim() || !priceFormat.test(fields.price || '') ||
    !priceFormat.test(fields.original || '') || !/^[1-9]\d{0,3}$/.test(fields.stock || '') ||
    !Number.isFinite(dateAt) || dateAt <= Date.now() ||
    new Date(dateAt + 19_800_000).toISOString().slice(0, 16).replace('T', ' ') !== expiry) {
    throw new Error('invalid_listing_details')
  }
  return {
    name: fields.name.trim(), brand: fields.brand.trim(), description: fields.description?.trim(),
    notes: fields.notes?.trim(), category, dateType, dateAt, pickupUntil: dateAt,
    pricePaise: Math.round(Number(fields.price) * 100), originalPaise: Math.round(Number(fields.original) * 100),
    stock: Number(fields.stock), showContact: true, termsVersion: merchantTermsVersion,
  }
}

export function Shopkeeper() {
  const color = useTheme()
  const styles = getStyles(color)
  const router = useRouter()
  const client = useQueryClient()
  const { ready, role } = useEntryRole()
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: ready && connected && role === 'shopkeeper' })
  const applications = useQuery({ queryKey: ['shop-applications'], queryFn: merchantApplications, enabled: Boolean(account.data) })
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const [selectedShop, setSelectedShop] = useState(null)
  const [shopForm, setShopForm] = useState({})
  const [shopPicker, setShopPicker] = useState(null)
  const [listingForm, setListingForm] = useState({})
  const [pickupCode, setPickupCode] = useState('')
  const [category, setCategory] = useState('Bakery')
  const [dateType, setDateType] = useState('Use by')
  const [setup, setSetup] = useState(false)
  const [shopTerms, setShopTerms] = useState(false)
  const [shopValidation, setShopValidation] = useState('')
  const [listingTerms, setListingTerms] = useState(false)
  const [notice, setNotice] = useState('')
  const shops = applications.data?.items.filter(item => item.status === 'approved') ?? []
  const shop = shops.find(item => item.shopId === selectedShop) ?? shops[0]
  const shopId = shop?.shopId
  const stock = useQuery({
    queryKey: ['merchant-stock', shopId], queryFn: () => shopRequest(shopId, '/batches'), enabled: Boolean(shopId),
  })
  const billing = useQuery({
    queryKey: ['merchant-billing', shopId], queryFn: () => shopRequest(shopId, '/billing'), enabled: Boolean(shopId),
  })
  const registration = useMutation({
    mutationFn: () => registerShop({ ...shopForm, termsVersion: merchantTermsVersion }),
    onSuccess: result => {
      setSelectedShop(result.shopId)
      setShopForm({})
      setShopTerms(false)
      setShopValidation('')
      setSetup(false)
      setNotice(result.locationMatched ? 'Shop created.' : 'Shop created. Match its address before listing items.')
      void applications.refetch()
    },
  })
  const change = useMutation({
    mutationFn: ({ path, body }) => shopRequest(shopId, path, { method: 'POST', body }),
    onSuccess: (_data, { path }) => {
      if (path === '/batches') {
        setListingForm({})
        setListingTerms(false)
        setNotice('Listing submitted for review.')
      } else if (path === '/pickups/redeem') {
        setPickupCode('')
        setNotice('Pickup marked collected.')
      } else {
        setNotice(path === '/location' ? 'Shop location matched.' : 'Item marked sold out.')
      }
      void stock.refetch()
      void billing.refetch()
      void applications.refetch()
    },
  })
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

  const showSetup = setup || Boolean(applications.data && !shop)
  const busy = registration.isPending || change.isPending
  const canShowCreateShop = showSetup && features.isSuccess && !features.data?.merchantChallengeSiteKey
  function submitShop() {
    Keyboard.dismiss()
    registration.reset()
    const missing = shopFields.filter(([key]) => key !== 'area' && !shopForm[key]?.trim())
      .map(([, label]) => label)
    if (!shopForm.state) missing.push('State / Union Territory')
    if (!shopForm.district) missing.push('District')
    if (!shopTerms) {
      setShopValidation('Accept the shopkeeper terms to continue.')
    } else if (missing.length) {
      setShopValidation('Complete the required fields: ' + missing.join(', ') + '.')
    } else {
      setShopValidation('')
      setNotice('')
      registration.mutate()
    }
  }
  const openWeb = path => {
    const portal = merchantUrl()
    if (portal) Linking.openURL(path === '/terms' ? portal.replace(/\/merchant$/, '/terms') : portal)
      .catch(() => setNotice('Could not open the link.'))
  }
  function submitListing() {
    try {
      setNotice('')
      change.mutate({ path: '/batches', body: listingPayload(listingForm, category, dateType) })
    } catch (failure) {
      setNotice(merchantErrors[failure.message])
    }
  }
  const field = ([key, label, maxLength, keyboardType], values, setValues) => (
    <EntryField key={key} label={label} maxLength={maxLength} keyboardType={keyboardType}
      value={values[key] ?? ''} onChangeText={value => setValues(current => ({ ...current, [key]: value }))} />
  )
  const money = paise => '₹' + (paise / 100).toFixed(paise % 100 ? 2 : 0)

  return (
    <Panel footer={canShowCreateShop ? <>
      {(shopValidation || registration.isError) && <Label size={12} tone={color.orange} accessibilityLiveRegion="polite">
        {shopValidation || merchantErrors[registration.error?.message] || 'Could not create the shop. Try again.'}
      </Label>}
      <Button primary disabled={busy} onPress={submitShop}>
        {registration.isPending ? 'CREATING SHOP…' : 'CREATE SHOP'}
      </Button>
    </> : null}>
      <Masthead first="THE SHOP" second="DESK." outline />
      <Label display size={34}>SHOPKEEPER DASHBOARD</Label>
      {account.data && <Label tone={color.muted}>Signed in as {account.data.email}</Label>}
      {applications.isPending && <Label tone={color.muted}>Loading shops…</Label>}
      {applications.isError && <Button onPress={() => applications.refetch()}>RETRY LOADING SHOPS</Button>}
      {notice ? <Label accessibilityLiveRegion="polite">{notice}</Label> : null}
      {change.isError && <Label tone={color.orange} accessibilityLiveRegion="polite">
        {merchantErrors[change.error.message] || 'Could not complete the request. Try again.'}
      </Label>}
      {shops.length > 1 && <View style={styles.recovery}>{shops.map(item =>
        <Button key={item.shopId} selected={shopId === item.shopId} disabled={busy} onPress={() => {
          setSelectedShop(item.shopId)
          setListingForm({})
          setListingTerms(false)
          setPickupCode('')
          change.reset()
          setNotice('')
        }}>{item.name}</Button>
      )}</View>}
      {shop && <Button disabled={busy} onPress={() => { registration.reset(); setSetup(value => !value) }}>
        {showSetup ? 'BACK TO SHOP' : 'SET UP ANOTHER SHOP'}
      </Button>}
      {showSetup && <View style={styles.form}>
        <Label display size={28}>SET UP YOUR SHOP</Label>
        {features.isPending ? <Label>Checking registration options…</Label>
          : features.isError ? <Button onPress={() => features.refetch()}>RETRY REGISTRATION OPTIONS</Button>
          : features.data?.merchantChallengeSiteKey ? <>
            <Label>Shop registration requires a browser security check on this server.</Label>
            <Button onPress={() => openWeb('/merchant')}>COMPLETE SECURITY CHECK ON WEB</Button>
          </> : <>
            {field(shopFields[0], shopForm, setShopForm)}
            {[
              ['state', 'State / Union Territory', false],
              ['district', 'District', !shopForm.state],
            ].map(([key, label, disabled]) => (
              <View key={key} style={styles.fieldGroup}>
                <Label bold size={12} tone={color.muted}>{label.toUpperCase()}</Label>
                <Pressable accessibilityRole="button" accessibilityLabel={shopForm[key] || label}
                  accessibilityState={{ disabled, expanded: shopPicker === key }} disabled={disabled}
                  style={[styles.field, { justifyContent: 'center' }]} onPress={() => setShopPicker(key)}>
                  <Label tone={shopForm[key] ? color.input.text : color.input.hint}>
                    {shopForm[key] || (disabled ? 'Select a state first' : 'Select ' + label.toLowerCase())} ▾
                  </Label>
                </Pressable>
              </View>
            ))}
            {shopFields.slice(1).map(item => field(item, shopForm, setShopForm))}
            <Button onPress={() => openWeb('/terms')}>READ SHOPKEEPER TERMS</Button>
            <Button selected={shopTerms} onPress={() => { setShopValidation(''); setShopTerms(value => !value) }}>
              {shopTerms ? '✓ TERMS ACCEPTED' : 'ACCEPT SHOPKEEPER TERMS'}
            </Button>
          </>}
      </View>}
      {shop && !showSetup && <>
        <Label display size={28}>{shop.name}</Label>
        {shop.locationMatched === 0 && <Button disabled={busy} onPress={() => change.mutate({ path: '/location' })}>
          RETRY SHOP ADDRESS MATCH
        </Button>}
        {billing.data && <View style={styles.form}>
          <Label bold>{billing.data.pro ? 'Pro plan · Unlimited listings' : `${billing.data.freeRemaining} free listings · ${billing.data.credits} paid credits`}</Label>
          <Label tone={color.muted}>Monthly {money(billing.data.plans.monthly.pricePaise)} · Yearly {money(billing.data.plans.yearly.pricePaise)} · Per item {money(billing.data.plans.item.pricePaise)}</Label>
        </View>}
        {billing.isError && <Button onPress={() => billing.refetch()}>RETRY BILLING</Button>}
        <View style={styles.form}>
          <Label display size={28}>LIST A PRODUCT</Label>
          {listingFields.slice(0, 2).map(item => field(item, listingForm, setListingForm))}
          <Label bold>CATEGORY</Label>
          <View style={styles.recovery}>{categories.slice(1).map(value =>
            <Button key={value} selected={category === value} onPress={() => setCategory(value)}>{value}</Button>
          )}</View>
          <Label bold>DATE TYPE</Label>
          <View style={styles.recovery}>{['Use by', 'Best before'].map(value =>
            <Button key={value} selected={dateType === value} onPress={() => setDateType(value)}>{value}</Button>
          )}</View>
          {listingFields.slice(2).map(item => field(item, listingForm, setListingForm))}
          <Button onPress={() => openWeb('/terms')}>READ LISTING TERMS</Button>
          <Button selected={listingTerms} onPress={() => setListingTerms(value => !value)}>
            {listingTerms ? '✓ LISTING TERMS ACCEPTED' : 'CONFIRM LAWFUL FOOD AND ACCEPT TERMS'}
          </Button>
          <Button primary disabled={busy || !listingTerms || shop.locationMatched === 0} onPress={submitListing}>
            {change.isPending && change.variables?.path === '/batches' ? 'SUBMITTING…' : 'SUBMIT FOR REVIEW'}
          </Button>
        </View>
        <View style={styles.form}>
          <Label display size={28}>VERIFY A PICKUP</Label>
          <EntryField label="Pickup code" value={pickupCode} onChangeText={setPickupCode}
            maxLength={64} autoCapitalize="none" autoCorrect={false} />
          <Button disabled={busy || !/^[a-f0-9]{64}$/i.test(pickupCode.trim())} onPress={() => {
            setNotice('')
            change.mutate({ path: '/pickups/redeem', body: { code: pickupCode.trim() } })
          }}>REDEEM PICKUP</Button>
        </View>
        <Label display size={28}>INVENTORY</Label>
        {stock.isPending && <Label>Loading inventory…</Label>}
        {stock.isError && <Button onPress={() => stock.refetch()}>RETRY INVENTORY</Button>}
        {stock.data?.items.length === 0 && <Label>No products listed yet.</Label>}
        {stock.data?.items.map(item => <View key={item.id} style={styles.form}>
          <Label bold>{item.name}</Label>
          <Label tone={color.muted}>{money(item.pricePaise)} · {item.stock} left · {item.suspended ? 'Hidden' : item.moderationStatus}</Label>
          {!item.suspended && item.stock > 0 && <Button primary disabled={busy}
            onPress={() => change.mutate({ path: '/batches/' + item.id + '/sold-out' })}>MARK SOLD OUT</Button>}
        </View>)}
      </>}
      <Button disabled={busy} onPress={() => router.push('/welcome')}>CHANGE ROLE</Button>
      <Button disabled={busy || exit.isPending} onPress={() => exit.mutate()}>SIGN OUT</Button>
      {shopPicker && <Sheet title={shopPicker === 'state' ? 'STATE / UNION TERRITORY' : 'DISTRICT'} close={() => setShopPicker(null)}>
        {(shopPicker === 'state' ? indiaStatesAndTerritories : indiaDistrictsByState[shopForm.state] ?? []).map(value =>
          <Button key={value} selected={shopForm[shopPicker] === value} onPress={() => {
            setShopForm(current => ({
              ...current, [shopPicker]: value,
              ...(shopPicker === 'state' && current.state !== value && { district: '' }),
            }))
            setShopPicker(null)
          }}>{value}</Button>
        )}
      </Sheet>}
    </Panel>
  )
}
