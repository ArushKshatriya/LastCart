import { allergenOptions, categories, dietaryLabels, dietaryOptions, indiaDistrictsByState, indiaStatesAndTerritories, TERMS_VERSION } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Alert, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { capabilities, connected, currentAccount, merchantApplications, registerShop, resendVerification, sendReset, shopRequest, signIn, signInWithGoogle, signOut, signUp } from './api'
import { termsUrl } from './config'
import { isExpoGo, supportsNativeGoogle } from './google-auth'
import { ArrowUpRight, ShoppingBag, User } from './icons'
import { languages, useT } from './i18n'
import { QrScanner } from './qr-scanner'
import { useEntryRole, useShop } from './state'
import { useTheme, themedStyles, fonts } from './theme'
import { BrandLockup, Button, Label, OfflineBanner, Sheet } from './ui'

const roles = [
  { id: 'customer', title: 'I’M SHOPPING', copy: 'Find nearby deals and buy in store.', Icon: User },
  { id: 'shopkeeper', title: 'I RUN A SHOP', copy: 'Get your shop verified and list surplus stock.', Icon: ShoppingBag },
]
const modes = { login: 'SIGN IN', register: 'CREATE ACCOUNT', reset: 'RESET PASSWORD', verify: 'RESEND VERIFICATION' }

export function resetAccountQueries(client) {
  for (const key of ['account', 'reservations', 'customer-stats', 'followed-shops', 'pickup-preferences', 'pickup-notifications', 'shop-applications', 'merchant-stock', 'merchant-billing', 'merchant-analytics']) {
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

function Panel({ children, footer = undefined, scrollRef = undefined, refreshControl = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" refreshControl={refreshControl} contentContainerStyle={styles.scroll}>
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
  const { t, lang, setLanguage } = useT()
  const router = useRouter()
  const client = useQueryClient()
  const setEntryRole = useShop(state => state.setEntryRole)
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected, retry: 1 })
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: connected })
  const params = useLocalSearchParams()
  const paramMode = Array.isArray(params.mode) ? params.mode[0] : params.mode
  const [role, setRole] = useState(() => params.role === 'customer' ? roles[0] : null)
  const [mode, setMode] = useState(() => paramMode === 'register' || paramMode === 'reset' ? paramMode : 'login')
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
    mutationFn: /** @param {string} action */ action => {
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

  const backToProfile = params.fromProfile === '1' && router.canGoBack()
  const profileBackButton = backToProfile ? <Pressable accessibilityRole="button" disabled={auth.isPending}
    onPress={() => router.back()} style={styles.back}>
    <Label bold tone={color.acid}>‹ BACK TO PROFILE</Label>
  </Pressable> : null

  if (!role) return (
    <Panel>
      {profileBackButton}
      <View style={styles.recovery}>
        {languages.map(item => (
          <Button key={item.id} selected={lang === item.id} onPress={() => setLanguage(item.id)}>{item.label}</Button>
        ))}
      </View>
      <Masthead first="GOOD FOOD." second="LAST CALL." outline />
      <Label display size={32}>{t('rolePrompt')}</Label>
      <View style={styles.roles}>{roles.map(option => <RoleCard key={option.id} role={{
        ...option,
        title: option.id === 'customer' ? t('roleCustomerTitle') : t('roleShopTitle'),
        copy: option.id === 'customer' ? t('roleCustomerCopy') : t('roleShopCopy'),
      }} select={setRole} />)}</View>
    </Panel>
  )

  const emailEnabled = Boolean(features.data?.emailAuth)
  const googleEnabled = Boolean(features.data?.googleAuth)
  const passwordForm = mode === 'login' || mode === 'register'
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const validForm = validEmail && (!passwordForm || password.length >= (mode === 'register' ? 8 : 1))
    && (mode !== 'register' || name.trim().length >= 2)

  return (
    <Panel>
      {profileBackButton}
      <Pressable accessibilityRole="button" disabled={auth.isPending} onPress={() => { changeMode('login'); setRole(null) }} style={styles.back}>
        <Label bold tone={color.acid}>‹ {t('changeRole')}</Label>
      </Pressable>
      <Masthead first={role.id === 'customer' ? 'SHOP' : 'SELL'} second="SMARTER." outline />
      <Label display size={35}>{modes[mode]}</Label>
      {account.data && mode !== 'reset' && <Button primary onPress={() => enter(role.id)}>CONTINUE AS {account.data.email}</Button>}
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
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexBasis: '48%', flexGrow: 1, minWidth: 140, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel, gap: 4 },
  footer: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 6, backgroundColor: color.background },
}))

const merchantTermsVersion = TERMS_VERSION
/** @type {Array<[string, string, number, import('react-native').KeyboardTypeOptions?]>} */
const shopFields = [
  ['name', 'Shop name', 80], ['city', 'City', 80], ['area', 'Area / neighbourhood (optional)', 80],
  ['street', 'Street / road', 120], ['shopNumber', 'Shop number / building', 50],
  ['pin', 'PIN code', 12, 'number-pad'], ['phone', 'Contact phone', 28, 'phone-pad'],
]
/** @type {Array<[string, string, number, import('react-native').KeyboardTypeOptions?]>} */
const listingFields = [
  ['name', 'Product name', 90], ['brand', 'Brand', 60],
  ['price', 'Discounted price (₹)', 8, 'decimal-pad'], ['original', 'MRP (₹)', 8, 'decimal-pad'],
  ['stock', 'Inventory (whole pieces)', 4, 'number-pad'],
  ['pickupFrom', 'Pickup opens (YYYY-MM-DD HH:MM IST, optional)', 16],
  ['pickupUntil', 'Pickup closes (YYYY-MM-DD HH:MM IST)', 16],
  ['dateAt', 'Expiry date/time (YYYY-MM-DD HH:MM IST)', 16],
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
  invalid_batch: 'Check the required fields, prices, inventory, pickup window and expiry.',
  invalid_listing_details: 'Enter valid prices, stock, pickup window (closes before expiry) and future IST times in YYYY-MM-DD HH:MM format.',
  discount_too_low: 'The discount must be at least 15% off MRP.',
  shop_limit_reached: 'You’ve reached the maximum number of shops for this account.',
  invalid_pickup_code: 'Enter a valid 6-char code (no 0, O, 1, or I) or 64-char QR hex.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  batch_not_pending: 'Only pending listings can be withdrawn.',
  application_not_found: 'No shop application was found for this shop.',
  account_required: 'Sign in with the shop owner account to update the address.',
  listing_plan_required: 'You’ve used all your available listing credits.',
  prohibited_listing: 'This item cannot be listed under the marketplace rules.',
  shop_address_not_matched: 'The shop address could not be matched. Check the registered address before listing.',
  merchant_required: 'Merchant access expired. Sign out and sign in again.',
  challenge_failed: 'Security verification is required on this server and is unavailable in the app right now.',
}

function parseRupeesToPaise(raw) {
  const [rupees, paise = ''] = String(raw).trim().split('.')
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
}

function formatPaiseInput(paise) {
  return (paise / 100).toFixed(paise % 100 ? 2 : 0)
}

function formatIstInput(ms) {
  return new Date(ms + 19_800_000).toISOString().slice(0, 16).replace('T', ' ')
}

function parseIstInput(raw) {
  const text = raw?.trim()
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text || '')) return NaN
  const ms = Date.parse(text.replace(' ', 'T') + ':00+05:30')
  return Number.isFinite(ms) && formatIstInput(ms) === text ? ms : NaN
}

function shiftClockForward(ms, now = Date.now()) {
  const timePart = formatIstInput(ms).slice(11)
  const todayDate = formatIstInput(now).slice(0, 10)
  const todayCandidate = parseIstInput(`${todayDate} ${timePart}`)
  if (Number.isFinite(todayCandidate) && todayCandidate > now + 60_000) return todayCandidate
  const tomorrowDate = formatIstInput(now + 86_400_000).slice(0, 10)
  return parseIstInput(`${tomorrowDate} ${timePart}`)
}

function toggleDietaryList(current, id) {
  if (current.includes(id)) return current.filter(item => item !== id)
  const exclusive = {
    pure_veg: ['non_veg'],
    non_veg: ['pure_veg', 'vegan', 'jain'],
    vegan: ['non_veg', 'contains_egg', 'dairy'],
    jain: ['non_veg'],
    eggless: ['contains_egg'],
    contains_egg: ['eggless', 'vegan'],
    dairy: ['vegan'],
  }[id] ?? []
  return [...current.filter(item => !exclusive.includes(item)), id]
}

function listingPayload(fields, category, dateType, showContact = false, listingKind = 'item', dietary = []) {
  const priceFormat = /^\d+(?:\.\d{1,2})?$/
  const dateAt = parseIstInput(fields.dateAt)
  const pickupUntil = parseIstInput(fields.pickupUntil)
  const hasFrom = Boolean(fields.pickupFrom?.trim())
  const pickupFrom = hasFrom ? parseIstInput(fields.pickupFrom) : undefined
  if (!fields.name?.trim() || !fields.brand?.trim() || !priceFormat.test(fields.price?.trim() || '') ||
    !priceFormat.test(fields.original?.trim() || '') || !/^[1-9]\d{0,3}$/.test(fields.stock?.trim() || '') ||
    !Number.isFinite(dateAt) || !Number.isFinite(pickupUntil) || pickupUntil <= Date.now() || dateAt < pickupUntil ||
    (hasFrom && (!Number.isFinite(pickupFrom) || pickupFrom >= pickupUntil))) {
    throw new Error('invalid_listing_details')
  }
  return {
    name: fields.name.trim(), brand: fields.brand.trim(), description: fields.description?.trim(),
    notes: fields.notes?.trim(), category, dateType, dateAt, pickupUntil,
    ...(pickupFrom !== undefined && { pickupFrom }),
    listingKind,
    dietary,
    pricePaise: parseRupeesToPaise(fields.price), originalPaise: parseRupeesToPaise(fields.original),
    stock: Number(fields.stock.trim()), showContact: Boolean(showContact), termsVersion: merchantTermsVersion,
  }
}

function confirmAction(title, message, confirmLabel, onConfirm) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onConfirm()
    return
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ])
}

export function Shopkeeper() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang, setLanguage } = useT()
  const router = useRouter()
  const client = useQueryClient()
  const { ready, role } = useEntryRole()
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: ready && connected && role === 'shopkeeper' })
  const applications = useQuery({ queryKey: ['shop-applications'], queryFn: merchantApplications, enabled: Boolean(account.data) })
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const [selectedShop, setSelectedShop] = useState(null)
  const [shopTab, setShopTab] = useState('desk')
  const [shopForm, setShopForm] = useState(/** @type {Record<string, string>} */ ({}))
  const [shopPicker, setShopPicker] = useState(/** @type {'state' | 'district' | null} */ (null))
  const [listingForm, setListingForm] = useState(/** @type {Record<string, string>} */ ({}))
  const [pickupCode, setPickupCode] = useState('')
  const [scanningQr, setScanningQr] = useState(false)
  const [category, setCategory] = useState('Bakery')
  const [dateType, setDateType] = useState('Use by')
  const [listingKind, setListingKind] = useState('item')
  const [dietary, setDietary] = useState([])
  const [setup, setSetup] = useState(false)
  const [editingAddress, setEditingAddress] = useState(false)
  const [shopTerms, setShopTerms] = useState(false)
  const [shopValidation, setShopValidation] = useState('')
  const [listingTerms, setListingTerms] = useState(false)
  const [showContact, setShowContact] = useState(false)
  const [notice, setNotice] = useState('')
  const panelScroll = useRef(null)
  const listingOffset = useRef(0)
  const shops = applications.data?.items.filter(item => item.status === 'approved') ?? []
  const shop = shops.find(item => item.shopId === selectedShop) ?? shops[0]
  const shopId = shop?.shopId
  const stock = useQuery({
    queryKey: ['merchant-stock', shopId], queryFn: () => shopRequest(shopId, '/batches'), enabled: Boolean(shopId),
  })
  const billing = useQuery({
    queryKey: ['merchant-billing', shopId], queryFn: () => shopRequest(shopId, '/billing'), enabled: Boolean(shopId),
  })
  const analytics = useQuery({
    queryKey: ['merchant-analytics', shopId], queryFn: () => shopRequest(shopId, '/analytics'), enabled: Boolean(shopId),
  })
  const registration = useMutation({
    mutationFn: () => editingAddress
      ? shopRequest(shopId, '/location', { method: 'PATCH', body: {
          shopNumber: shopForm.shopNumber, street: shopForm.street, area: shopForm.area,
          city: shopForm.city, state: shopForm.state, district: shopForm.district, pin: shopForm.pin,
        } })
      : registerShop({ ...shopForm, termsVersion: merchantTermsVersion }),
    onSuccess: result => {
      if (!editingAddress) setSelectedShop(result.shopId)
      setShopForm({})
      setShopTerms(false)
      setShopValidation('')
      setSetup(false)
      setEditingAddress(false)
      setNotice(result.locationMatched
        ? (editingAddress ? 'Shop address updated and matched.' : 'Shop created.')
        : 'Shop saved. Its address still could not be matched.')
      void applications.refetch()
    },
  })
  const change = useMutation({
    mutationFn: /** @param {{ path: string, method?: string, body?: unknown }} req */ ({ path, method = 'POST', body }) => shopRequest(shopId, path, { method, body }),
    onSuccess: (_data, { path, method }) => {
      if (path === '/batches') {
        setListingForm({})
        setListingTerms(false)
        setShowContact(false)
        setListingKind('item')
        setDietary([])
        setNotice('Listing submitted for review.')
      } else if (path === '/pickups/redeem') {
        setPickupCode('')
        setNotice('Pickup marked collected.')
      } else if (path.endsWith('/withdraw')) {
        setNotice('Listing withdrawn and credit refunded.')
      } else if (method === 'PATCH') {
        setNotice('Stock updated.')
      } else {
        setNotice(path === '/location' ? 'Shop location matched.' : 'Item marked sold out.')
      }
      void stock.refetch()
      void billing.refetch()
      void analytics.refetch()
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

  const showSetup = setup || editingAddress || Boolean(applications.data && !shop)
  const busy = registration.isPending || change.isPending
  const canShowCreateShop = showSetup && (editingAddress || (features.isSuccess && !features.data?.merchantChallengeSiteKey))
  function submitShop() {
    Keyboard.dismiss()
    registration.reset()
    const requiredFields = editingAddress ? shopFields.slice(1, -1) : shopFields.filter(([key]) => key !== 'area')
    const missing = requiredFields.filter(([key]) => key !== 'area' && !shopForm[key]?.trim())
      .map(([, label]) => label)
    if (!shopForm.state) missing.push('State / Union Territory')
    if (!shopForm.district) missing.push('District')
    if (!editingAddress && !shopTerms) {
      setShopValidation('Accept the shopkeeper terms to continue.')
    } else if (missing.length) {
      setShopValidation('Complete the required fields: ' + missing.join(', ') + '.')
    } else {
      setShopValidation('')
      setNotice('')
      registration.mutate()
    }
  }
  const openTerms = () => {
    Linking.openURL(termsUrl).catch(() => Alert.alert('Could not open terms', 'Visit ' + termsUrl + ' in your browser.'))
  }
  function submitListing() {
    try {
      setNotice('')
      change.mutate({ path: '/batches', body: listingPayload(listingForm, category, dateType, showContact, listingKind, dietary) })
    } catch (failure) {
      setNotice(merchantErrors[/** @type {Error} */ (failure)?.message])
    }
  }
  function duplicateBatch(item) {
    const now = Date.now()
    const nextUntil = shiftClockForward(item.pickupUntil, now)
    const durationFromTo = item.pickupFrom ? Math.max(60_000, item.pickupUntil - item.pickupFrom) : 0
    const nextFrom = durationFromTo ? nextUntil - durationFromTo : undefined
    const expiryOffset = Math.max(0, (item.dateAt ?? item.pickupUntil) - item.pickupUntil)
    const nextDateAt = nextUntil + expiryOffset
    setListingKind(item.listingKind === 'surprise_bag' ? 'surprise_bag' : 'item')
    setDietary(Array.isArray(item.dietary) ? item.dietary : [])
    setCategory(categories.includes(item.category) ? item.category : 'Bakery')
    setDateType(item.dateType === 'Best before' ? 'Best before' : 'Use by')
    setShowContact(Boolean(item.showContact))
    setListingTerms(false)
    setListingForm({
      name: item.name ?? '',
      brand: item.brand ?? shop?.name ?? '',
      price: formatPaiseInput(item.pricePaise),
      original: item.originalPaise ? formatPaiseInput(item.originalPaise) : '',
      stock: item.stock > 0 ? String(item.stock) : '1',
      pickupFrom: nextFrom ? formatIstInput(nextFrom) : '',
      pickupUntil: formatIstInput(nextUntil),
      dateAt: formatIstInput(nextDateAt),
      description: item.description ?? '',
      notes: item.notes ?? '',
    })
    change.reset()
    setNotice(`Loaded template from "${item.name}". Confirm stock, times, and terms below.`)
    panelScroll.current?.scrollTo({ y: listingOffset.current, animated: true })
  }
  const field = ([key, label, maxLength, keyboardType = undefined], values, setValues) => (
    <EntryField key={key} label={label} maxLength={maxLength} keyboardType={keyboardType}
      value={values[key] ?? ''} onChangeText={value => setValues(current => ({ ...current, [key]: value }))} />
  )
  const money = paise => '₹' + (paise / 100).toFixed(paise % 100 ? 2 : 0)

  function refreshShop() {
    void applications.refetch()
    if (shopId) {
      void stock.refetch()
      void billing.refetch()
      void analytics.refetch()
    }
  }

  return (
    <Panel
      scrollRef={panelScroll}
      refreshControl={
        <RefreshControl
          refreshing={applications.isRefetching || stock.isRefetching || analytics.isRefetching}
          onRefresh={refreshShop}
          tintColor={color.acid}
          colors={[color.acid]}
        />
      }
      footer={canShowCreateShop ? <>
      {(shopValidation || registration.isError) && <Label size={12} tone={color.orange} accessibilityLiveRegion="polite">
        {shopValidation || merchantErrors[registration.error?.message] || 'Could not create the shop. Try again.'}
      </Label>}
      <Button primary disabled={busy} onPress={submitShop}>
        {registration.isPending
          ? (editingAddress ? 'UPDATING ADDRESS…' : 'CREATING SHOP…')
          : (editingAddress ? 'SAVE ADDRESS' : 'CREATE SHOP')}
      </Button>
    </> : null}>
      <Masthead first="THE SHOP" second="DESK." outline />
      <OfflineBanner
        visible={connected && (applications.isError || stock.isError || billing.isError || analytics.isError)}
        onRetry={refreshShop}
      />
      <View style={styles.recovery}>
        {languages.map(item => (
          <Button key={item.id} selected={lang === item.id} onPress={() => setLanguage(item.id)}>{item.label}</Button>
        ))}
      </View>
      <Label display size={34}>{t('shopDashboard')}</Label>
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
          setShopTab('desk')
          setListingForm({})
          setListingTerms(false)
          setShowContact(false)
          setListingKind('item')
          setDietary([])
          setCategory('Bakery')
          setDateType('Use by')
          setPickupCode('')
          setScanningQr(false)
          change.reset()
          setNotice('')
        }}>{item.name}</Button>
      )}</View>}
      {shop && <Button disabled={busy} onPress={() => {
        registration.reset()
        setShopValidation('')
        setEditingAddress(false)
        setSetup(value => editingAddress ? false : !value)
      }}>
        {showSetup ? 'BACK TO SHOP' : 'SET UP ANOTHER SHOP'}
      </Button>}
      {showSetup && <View style={styles.form}>
        <Label display size={28}>{editingAddress ? 'EDIT SHOP ADDRESS' : 'SET UP YOUR SHOP'}</Label>
        {!editingAddress && features.isPending ? <Label>Checking registration options…</Label>
          : !editingAddress && features.isError ? <Button onPress={() => features.refetch()}>RETRY REGISTRATION OPTIONS</Button>
          : !editingAddress && features.data?.merchantChallengeSiteKey ? <>
            <Label tone={color.muted}>Shop registration requires a security check that is not available in the mobile app on this server.</Label>
          </> : <>
            {!editingAddress && field(shopFields[0], shopForm, setShopForm)}
            {/** @type {Array<['state' | 'district', string, boolean]>} */ ([
              ['state', 'State / Union Territory', false],
              ['district', 'District', !shopForm.state],
            ]).map(([key, label, disabled]) => (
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
            {(editingAddress ? shopFields.slice(1, -1) : shopFields.slice(1)).map(item => field(item, shopForm, setShopForm))}
            {!editingAddress && <>
              <Button onPress={openTerms}>READ SHOPKEEPER TERMS</Button>
              <Button selected={shopTerms} onPress={() => { setShopValidation(''); setShopTerms(value => !value) }}>
                {shopTerms ? '✓ TERMS ACCEPTED' : 'ACCEPT SHOPKEEPER TERMS'}
              </Button>
            </>}
          </>}
      </View>}
      {shop && !showSetup && <>
        <Label display size={28}>{shop.name}</Label>
        <View style={styles.recovery}>
          <View style={{ flex: 1 }}>
            <Button selected={shopTab === 'desk'} onPress={() => setShopTab('desk')}>{t('deskTab')}</Button>
          </View>
          <View style={{ flex: 1 }}>
            <Button selected={shopTab === 'analytics'} onPress={() => setShopTab('analytics')}>{t('analyticsTab')}</Button>
          </View>
        </View>
        {shopTab === 'analytics' ? (
          <View style={styles.form}>
            <Label display size={24}>{t('analyticsSummaryTitle')}</Label>
            {analytics.isPending && <Label tone={color.muted}>Loading analytics…</Label>}
            {analytics.isError && <Button onPress={() => analytics.refetch()}>{t('retryNow')}</Button>}
            {analytics.data && (
              <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                  <Label size={11} bold tone={color.muted}>{t('itemsListedLabel').toUpperCase()}</Label>
                  <Label display size={34} tone={color.acid}>{analytics.data.itemsListed}</Label>
                </View>
                <View style={styles.statCard}>
                  <Label size={11} bold tone={color.muted}>{t('pickupsCompletedLabel').toUpperCase()}</Label>
                  <Label display size={34} tone={color.acid}>{analytics.data.pickupsCompleted}</Label>
                  {analytics.data.unitsRescued > 0 && (
                    <Label size={11} tone={color.muted}>{analytics.data.unitsRescued} units rescued</Label>
                  )}
                </View>
                <View style={styles.statCard}>
                  <Label size={11} bold tone={color.muted}>{t('cancelledExpiredLabel').toUpperCase()}</Label>
                  <Label display size={34} tone={color.orange}>{analytics.data.cancelledOrExpired}</Label>
                </View>
                <View style={styles.statCard}>
                  <Label size={11} bold tone={color.muted}>{t('peakRescueHourLabel').toUpperCase()}</Label>
                  <Label bold size={16} tone={analytics.data.peakRescueHour ? color.acid : color.muted}>
                    {analytics.data.peakRescueHour?.label ?? t('noPickupsYet')}
                  </Label>
                  {analytics.data.peakRescueHour && (
                    <Label size={11} tone={color.muted}>{analytics.data.peakRescueHour.count} collected</Label>
                  )}
                </View>
              </View>
            )}
          </View>
        ) : <>
        {shop.locationMatched === 0 && <View style={styles.recovery}>
          <Button disabled={busy} onPress={() => change.mutate({ path: '/location' })}>
            RETRY ADDRESS MATCH
          </Button>
          <Button disabled={busy} onPress={() => {
            registration.reset()
            setShopValidation('')
            setShopForm({})
            setEditingAddress(true)
          }}>EDIT ADDRESS</Button>
        </View>}
        {billing.data && <View style={styles.form}>
          <Label bold>{billing.data.pro ? 'Pro plan · Unlimited listings' : `${billing.data.freeRemaining} free listings · ${billing.data.credits} paid credits`}</Label>
          <Label tone={color.muted}>Monthly {money(billing.data.plans.monthly.pricePaise)} · Yearly {money(billing.data.plans.yearly.pricePaise)} · Per item {money(billing.data.plans.item.pricePaise)}</Label>
        </View>}
        {billing.isError && <Button onPress={() => billing.refetch()}>RETRY BILLING</Button>}
        <View style={styles.form} onLayout={event => { listingOffset.current = event.nativeEvent.layout.y }}>
          <Label display size={28}>{t('listProduct')}</Label>
          <Label bold>LISTING TYPE</Label>
          <View style={styles.recovery}>
            {[['item', 'Single item'], ['surprise_bag', 'Surprise bag']].map(([kind, title]) => (
              <Button key={kind} selected={listingKind === kind} onPress={() => {
                setListingKind(kind)
                if (kind === 'surprise_bag') {
                  setListingForm(current => ({
                    ...current,
                    brand: current.brand || shop.name,
                    name: current.name || 'Evening Surprise Bag',
                    description: current.description || 'Assorted fresh surplus items packed before closing.',
                  }))
                }
              }}>{title}</Button>
            ))}
          </View>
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
          <Label bold>DIETARY TAGS (OPTIONAL)</Label>
          <View style={styles.recovery}>
            {dietaryOptions.map(option => (
              <Button key={option.id} selected={dietary.includes(option.id)}
                onPress={() => setDietary(current => toggleDietaryList(current, option.id))}>{option.label}</Button>
            ))}
          </View>
          <Label bold>ALLERGENS (OPTIONAL)</Label>
          <View style={styles.recovery}>
            {allergenOptions.map(option => (
              <Button key={option.id} selected={dietary.includes(option.id)}
                onPress={() => setDietary(current => toggleDietaryList(current, option.id))}>{option.label}</Button>
            ))}
          </View>
          <Button selected={showContact} onPress={() => setShowContact(value => !value)}>
            {showContact ? '✓ SHOW SHOP PHONE ON LISTING' : 'KEEP SHOP PHONE PRIVATE'}
          </Button>
          <Button onPress={openTerms}>READ LISTING TERMS</Button>
          <Button selected={listingTerms} onPress={() => setListingTerms(value => !value)}>
            {listingTerms ? '✓ LISTING TERMS ACCEPTED' : 'CONFIRM LAWFUL FOOD AND ACCEPT TERMS'}
          </Button>
          {shop.locationMatched === 0 && (
            <Label size={12} tone={color.orange}>Match or edit your shop address above before submitting listings.</Label>
          )}
          {shop.locationMatched !== 0 && !listingTerms && (
            <Label size={12} tone={color.muted}>Accept the listing terms above to enable submission.</Label>
          )}
          <Button primary disabled={busy || !listingTerms || shop.locationMatched === 0} onPress={submitListing}>
            {change.isPending && change.variables?.path === '/batches' ? 'SUBMITTING…' : t('submitReview')}
          </Button>
        </View>
        <View style={styles.form}>
          <Label display size={28}>{t('verifyPickup')}</Label>
          <EntryField label="6-char code or full QR code" value={pickupCode} onChangeText={setPickupCode}
            maxLength={64} autoCapitalize="characters" autoCorrect={false} />
          {pickupCode.trim().length > 0 && !/^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i.test(pickupCode.trim()) && (
            <Label size={12} tone={color.orange}>Use the 6-char code (letters/digits 2–9, no 0/O/1/I) or full 64-char QR hex.</Label>
          )}
          <View style={styles.recovery}>
            <View style={{ flex: 1 }}>
              <Button primary disabled={busy || !/^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i.test(pickupCode.trim())} onPress={() => {
                setNotice('')
                const code = pickupCode.trim()
                change.mutate({ path: '/pickups/redeem', body: { code: code.length === 6 ? code.toUpperCase() : code.toLowerCase() } })
              }}>{t('redeemPickup')}</Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button disabled={busy} onPress={() => setScanningQr(value => !value)}>
                {scanningQr ? t('closeCamera') : t('scanQr')}
              </Button>
            </View>
          </View>
          {scanningQr && <QrScanner
            onClose={() => setScanningQr(false)}
            onScan={code => {
              setScanningQr(false)
              setPickupCode(code)
              setNotice('')
              change.mutate({ path: '/pickups/redeem', body: { code } })
            }}
          />}
        </View>
        <Label display size={28}>{t('inventory')}</Label>
        {stock.isPending && <Label>Loading inventory…</Label>}
        {stock.isError && <Button onPress={() => stock.refetch()}>RETRY INVENTORY</Button>}
        {stock.data?.items.length === 0 && <Label>No products listed yet.</Label>}
        {stock.data?.items.map(item => <View key={item.id} style={styles.form}>
          <Label bold>{item.name}{item.listingKind === 'surprise_bag' ? ' · Surprise bag' : ''}</Label>
          <Label tone={color.muted}>{money(item.pricePaise)} · {item.stock} left · {item.suspended ? 'Hidden' : item.moderationStatus}{item.dietary?.length ? ` · ${item.dietary.map(tag => dietaryLabels[tag] ?? tag).join(', ')}` : ''}</Label>
          <View style={styles.recovery}>
            {!item.suspended && item.moderationStatus !== 'rejected' && <>
              <Button disabled={busy || item.stock <= 0}
                onPress={() => change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { delta: -1 } })}>−1 STOCK</Button>
              <Button disabled={busy || item.stock >= 9999}
                onPress={() => change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { delta: 1 } })}>+1 STOCK</Button>
              {item.moderationStatus === 'pending' && <Button disabled={busy}
                onPress={() => confirmAction('Withdraw listing?', 'This removes the pending listing and refunds your listing credit.', 'Withdraw',
                  () => change.mutate({ path: '/batches/' + encodeURIComponent(item.id) + '/withdraw' }))}>{t('withdraw')}</Button>}
              <Button primary disabled={busy}
                onPress={() => confirmAction('Mark sold out?', 'Remove this batch from shoppers and cancel any outstanding pickups?', 'Mark sold out',
                  () => change.mutate({ path: '/batches/' + encodeURIComponent(item.id) + '/sold-out' }))}>{t('markSoldOut')}</Button>
            </>}
            {item.moderationStatus !== 'rejected' && (
              <Button disabled={busy} onPress={() => duplicateBatch(item)}>{t('duplicateRelist')}</Button>
            )}
          </View>
        </View>)}
        </>}
      </>}
      <Button disabled={busy} onPress={() => { useShop.getState().setEntryRole(null); router.replace('/welcome') }}>{t('changeRole')}</Button>
      <Button disabled={busy || exit.isPending} onPress={() => exit.mutate()}>{t('signOut')}</Button>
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
