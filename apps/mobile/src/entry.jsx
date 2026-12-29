import { allergenOptions, categories, dietaryOptions, hasRequiredDietaryTag, indiaDistrictsByState, indiaStatesAndTerritories, inIndiaBounds, isStrongPassword, savingsPercent, TERMS_VERSION } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as ImagePicker from 'expo-image-picker'
import * as ExpoLinking from 'expo-linking'
import * as Location from 'expo-location'
import * as WebBrowser from 'expo-web-browser'
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Alert, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { capabilities, changePassword, completeProfile, connected, createBillingPortal, currentAccount, deleteAccount, lookupPin, merchantApplications, parseVoiceListing, registerShop, resendVerification, resetAccountQueries, sendReset, shopRequest, signIn, signInWithGoogle, signOut, signUp, uploadBatchImage } from './api'
import { ChangePasswordSheet, DeleteAccountSheet, EditOwnerProfileSheet, PasswordChecklist, ProfileCard, ProfileRow, ProfileSectionLabel } from './account'
import { apiOrigin, privacyUrl, publicBaseOrigin, termsUrl } from './config'
import { supportsNativeGoogle } from './google-auth'
import { ArrowUpRight, BarChart, Clock, CreditCard, Edit, Key, LogOut, MapPin, Package, PlusSquare, ScanLine, ShoppingBag, Trash, User, Zap } from './icons'
import { languages, tAuthError, tCategory, tDateType, tDietary, tLocality, tMerchantError, tModeration, useT } from './i18n'
import { detectCurrentLocation } from './location'
import { hapticLight, hapticMedium, hapticSuccess, hapticWarning } from './haptics'
import { QrScanner } from './qr-scanner'
import { playCollectedChime, playErrorBuzz, playScanBeep } from './sounds'
import { BillingSection, ExpiryCalendarSheet, formatClockTime, formatIstDateDisplay, formatIstInput, parseIstInput, proPlanSummaryKey, ShopPinPickerSheet, ShopTimePickerSheet } from './shop-pickers'
import { useEntryRole, useShop } from './state'
import { StoryPosterModal } from './story-poster'
import { showToast } from './toast'
import { accentFill, onAccent, useTheme, themedStyles, fonts } from './theme'
import { AnimatedPress, AnimatedRotate, BrandLockup, Button, HoldToActivateButton, Label, OfflineBanner, ProductImage, Sheet, StatsGridSkeleton, StockListSkeleton, useKeyboardHeight } from './ui'
import { VerifyCollectedBanner, VerifyHandoverCard } from './verify-card'
import { VoiceBagItemCard, VoiceListCard } from './voice-list'

const roles = [
  { id: 'customer', title: 'I’M SHOPPING', copy: 'Find nearby deals and buy in store.', Icon: User },
  { id: 'shopkeeper', title: 'I RUN A SHOP', copy: 'Get your shop verified and list surplus stock.', Icon: ShoppingBag },
]
const modeKeys = {
  login: 'modeLogin',
  register: 'modeRegister',
  verify_wait: 'modeVerifyWait',
  reset: 'modeReset',
  verify: 'modeVerify',
  google_details: 'modeGoogleDetails',
}

/** @param {(key: string, vars?: Record<string, string | number>) => string} t @param {string | { key: string, vars?: Record<string, string | number> } | null | undefined} msg */
function resolveMsg(t, msg) {
  if (!msg) return ''
  return typeof msg === 'string' ? msg : t(msg.key, msg.vars)
}

function Panel({ children, footer = undefined, scrollRef = undefined, refreshControl = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const kbHeight = useKeyboardHeight()
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
          contentContainerStyle={[styles.scroll, { paddingBottom: kbHeight > 0 ? 72 : 28 }]}>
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

function RoleCard({ role, a11yLabel, select }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { Icon } = role
  return (
    <AnimatedPress pressScale={0.975} accessibilityRole="button" accessibilityLabel={a11yLabel}
      accessibilityHint={role.copy} onPress={() => select(role)} android_ripple={{ color: '#80808025' }}>
      <View style={styles.role}>
        <View style={styles.roleIcon}><Icon size={22} color={color.acid} /></View>
        <View style={styles.roleCopy}>
          <Label display size={24}>{role.title}</Label>
          <Label size={12} tone={color.muted}>{role.copy}</Label>
        </View>
        <View style={styles.roleArrow}><ArrowUpRight color={color.acid} size={17} /></View>
      </View>
    </AnimatedPress>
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
  const paramRole = Array.isArray(params.role) ? params.role[0] : params.role
  const [role, setRole] = useState(() => roles.find(item => item.id === paramRole) ?? null)
  const [mode, setMode] = useState(() => paramMode === 'register' || paramMode === 'reset' || paramMode === 'google_details' ? paramMode : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [profileTerms, setProfileTerms] = useState(false)
  const [pendingCreds, setPendingCreds] = useState(null)
  const [verifyStatus, setVerifyStatus] = useState(/** @type {any} */ (null))
  const [notice, setNotice] = useState(/** @type {any} */ (null))
  const [showPassword, setShowPassword] = useState(false)
  const prefilledResetEmail = useRef(false)
  const prefilledGoogleName = useRef(false)
  const checkingVerify = useRef(false)

  useEffect(() => {
    if (!prefilledResetEmail.current && paramMode === 'reset' && account.data?.email && !email) {
      prefilledResetEmail.current = true
      setEmail(account.data.email)
    }
  }, [paramMode, account.data?.email, email])

  useEffect(() => {
    if (account.data?.provider === 'google' && !account.data?.profileCompleted) {
      setRole(current => current ?? roles[0])
      setMode('google_details')
      if (!prefilledGoogleName.current && account.data.name) {
        prefilledGoogleName.current = true
        setName(current => current || account.data.name)
      }
    }
  }, [account.data?.provider, account.data?.profileCompleted, account.data?.name])

  function enter(destination) {
    setEntryRole(destination)
    router.replace(destination === 'shopkeeper' ? '/shopkeeper' : '/')
  }

  function finishSignIn(accountResult) {
    resetAccountQueries(client)
    client.setQueryData(['account'], accountResult)
    setPendingCreds(null)
    setVerifyStatus(null)
    if (accountResult.provider === 'google' && !accountResult.profileCompleted) {
      setName(accountResult.name || '')
      setNotice({ key: 'completeDetailsNotice' })
      setMode('google_details')
      return
    }
    enter(role?.id ?? 'customer')
  }

  const useFirebaseEmail = Boolean(features.data?.firebaseEmailAuth)

  const auth = useMutation({
    mutationFn: /** @param {string} action */ async action => {
      const address = email.trim().toLowerCase()
      if (action === 'google') return signInWithGoogle()
      if (action === 'profile') {
        const updated = await completeProfile({ name: name.trim(), phone: phone.trim(), termsVersion: TERMS_VERSION })
        useShop.getState().acceptShopperTerms(TERMS_VERSION)
        return updated
      }
      if (action === 'register') {
        await signUp(address, password, name.trim(), useFirebaseEmail)
        return { email: address, password }
      }
      if (action === 'reset') {
        await sendReset(address, useFirebaseEmail)
        return { email: address }
      }
      if (action === 'verify') {
        const targetEmail = pendingCreds?.email || address
        const targetPassword = pendingCreds?.password || password
        const res = await resendVerification(targetEmail, targetPassword, useFirebaseEmail)
        return { email: targetEmail, alreadyVerified: Boolean(res?.alreadyVerified) }
      }
      if (action === 'verify_login') {
        if (!pendingCreds?.password) throw Object.assign(new Error('EMAIL_NOT_VERIFIED'), { status: 403 })
        return signIn(pendingCreds.email, pendingCreds.password, useFirebaseEmail)
      }
      return signIn(address, password, useFirebaseEmail)
    },
    onSuccess: (result, action) => {
      if (action === 'login' || action === 'verify_login' || action === 'profile' || (action === 'google' && result)) {
        setPassword('')
        finishSignIn(result)
        return
      }
      if (action === 'register') {
        setPassword('')
        setPendingCreds(result)
        setVerifyStatus(null)
        setNotice({ key: 'verifyWaitSentNotice', vars: { email: result.email } })
        setMode('verify_wait')
        return
      }
      if (action === 'verify') {
        setVerifyStatus(null)
        if (result.alreadyVerified) {
          setNotice({ key: 'alreadyVerifiedNotice' })
          setPendingCreds(null)
          setMode('login')
          return
        }
        setNotice({ key: 'verifySentSignInNotice', vars: { email: result.email } })
        if (pendingCreds?.password) setMode('verify_wait')
        else {
          setPassword('')
          setMode('login')
        }
        return
      }
      if (action === 'reset') {
        setPassword('')
        setNotice({ key: 'resetSentNotice', vars: { email: result.email } })
        setMode('login')
        return
      }
      setNotice({ key: 'googleCancelledNotice' })
    },
    onError: (error, action) => {
      const code = /** @type {{ message?: string }} */ (error)?.message
      if (action === 'verify_login' && code === 'EMAIL_NOT_VERIFIED') {
        setVerifyStatus({ key: 'errVerifyPollNotYet' })
      } else if (action === 'login' && code === 'EMAIL_NOT_VERIFIED' && password) {
        setPendingCreds({ email: email.trim().toLowerCase(), password })
      }
    },
  })

  useEffect(() => {
    if (mode !== 'verify_wait' || !pendingCreds?.password || !role) return undefined
    async function tryAutoLogin() {
      if (checkingVerify.current || auth.isPending) return
      checkingVerify.current = true
      try {
        await auth.mutateAsync('verify_login')
      } catch {}
      finally {
        checkingVerify.current = false
      }
    }
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void tryAutoLogin()
    })
    let onFocus
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      onFocus = () => { void tryAutoLogin() }
      window.addEventListener('focus', onFocus)
    }
    return () => {
      sub.remove()
      if (onFocus && typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
    }
  }, [mode, pendingCreds, role])

  function changeMode(next) {
    auth.reset()
    setNotice(null)
    setVerifyStatus(null)
    setShowPassword(false)
    if (next === 'verify' && useFirebaseEmail && pendingCreds?.email === email.trim().toLowerCase() && pendingCreds?.password) {
      setPassword(pendingCreds.password)
    } else {
      setPassword('')
    }
    if (next === 'login' || next === 'register') setPendingCreds(null)
    setMode(next)
  }

  const backToProfile = params.fromProfile === '1' && router.canGoBack()
  const profileBackButton = backToProfile ? <AnimatedPress pressScale={0.93} disabledOpacity={0.45} accessibilityRole="button" disabled={auth.isPending}
    onPress={() => router.back()} style={styles.back}>
    <Label bold tone={color.acid}>{t('backToProfileUpper')}</Label>
  </AnimatedPress> : null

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
      <View style={styles.roles}>{roles.map(option => <RoleCard key={option.id}
        a11yLabel={t(option.id === 'customer' ? 'roleCustomerA11y' : 'roleShopA11y')}
        role={{
          ...option,
          title: option.id === 'customer' ? t('roleCustomerTitle') : t('roleShopTitle'),
          copy: option.id === 'customer' ? t('roleCustomerCopy') : t('roleShopCopy'),
        }} select={setRole} />)}</View>
    </Panel>
  )

  const emailEnabled = Boolean(features.data?.emailAuth)
  const googleEnabled = Boolean(features.data?.googleAuth)
  const passwordForm = mode === 'login' || mode === 'register' || (mode === 'verify' && useFirebaseEmail)
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const validForm = validEmail && (!passwordForm || (mode === 'register' ? isStrongPassword(password) : password.length >= 1))
    && (mode !== 'register' || name.trim().length >= 2)
  const cleanPhoneDigits = phone.replace(/[\s().-]/g, '')
  const validGoogleProfile = name.trim().length >= 2 && /^\+?[0-9]{10,15}$/.test(cleanPhoneDigits) && profileTerms
  const emailHint = email.trim().length > 0 && !validEmail ? t('validEmailHint')
    : mode === 'register' && name.trim().length > 0 && name.trim().length < 2 ? t('errValidNameHint')
      : mode === 'register' && password.length > 0 && !isStrongPassword(password) ? t('errPasswordRequirements')
        : ''
  const verifyNoticeText = resolveMsg(t, verifyStatus)
  const noticeText = resolveMsg(t, notice)

  return (
    <Panel>
      {profileBackButton}
      <AnimatedPress pressScale={0.93} disabledOpacity={0.45} accessibilityRole="button" disabled={auth.isPending} onPress={() => { changeMode('login'); setRole(null) }} style={styles.back}>
        <Label bold tone={color.acid}>‹ {t('changeRole')}</Label>
      </AnimatedPress>
      <Masthead first={role.id === 'customer' ? 'SHOP' : 'SELL'} second="SMARTER." outline />
      <Label display size={35}>{t(modeKeys[mode])}</Label>
      {account.data && mode !== 'reset' && mode !== 'google_details' && (
        <Button primary onPress={() => {
          if (account.data.provider === 'google' && !account.data.profileCompleted) {
            setName(account.data.name || '')
            setMode('google_details')
            return
          }
          enter(role.id)
        }}>{t('continueAsEmail', { email: account.data.email })}</Button>
      )}
      {!connected && <Label tone={color.muted}>{t('demoAccountsNotice')}</Label>}
      {connected && features.isPending && <Label tone={color.muted}>{t('checkingSignInOptions')}</Label>}
      {features.isError && <Button onPress={() => features.refetch()}>{t('retryConnection')}</Button>}
      {features.data && !emailEnabled && !googleEnabled && <Label tone={color.muted}>{t('signInUnavailableServer')}</Label>}
      {mode === 'google_details' && <View style={styles.form}>
        <Label tone={color.muted}>{t('completeProfileCopy')}</Label>
        <EntryField label={t('fieldFullName')} value={name} onChangeText={setName} autoComplete="name" maxLength={80} />
        <EntryField label={t('fieldPhoneWithHint')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={20} />
        <Button onPress={() => Linking.openURL(termsUrl).catch(() => Alert.alert(t('couldNotOpenTermsTitle'), t('couldNotOpenTermsBody', { url: termsUrl })))}>{t('readLastCartTermsUpper')}</Button>
        <Button onPress={() => Linking.openURL(privacyUrl).catch(() => Alert.alert(t('couldNotOpenPrivacyTitle'), t('couldNotOpenTermsBody', { url: privacyUrl })))}>{t('privacyPolicyReadBtn')}</Button>
        <Button selected={profileTerms} onPress={() => setProfileTerms(value => !value)}>
          {profileTerms ? t('termsAcceptedCheck') : t('termsAcceptCheck')}
        </Button>
        <Button primary disabled={auth.isPending || !validGoogleProfile} onPress={() => auth.mutate('profile')}>
          {auth.isPending ? t('savingUpper') : t('saveAndContinue')}
        </Button>
        <Button disabled={auth.isPending} onPress={() => signOut().then(() => { resetAccountQueries(client); changeMode('login') })}>
          {t('signOutUpper')}
        </Button>
      </View>}
      {mode === 'verify_wait' && <View style={styles.form}>
        <Label size={13} tone={color.text}>{t('checkEmailSpamWait', { email: pendingCreds?.email || email.trim().toLowerCase() })}</Label>
        {verifyNoticeText ? <Label tone={color.orange} accessibilityLiveRegion="polite">{verifyNoticeText}</Label> : null}
        {pendingCreds?.password ? (
          <Button primary disabled={auth.isPending} onPress={() => auth.mutate('verify_login')}>
            {auth.isPending && auth.variables === 'verify_login' ? t('checkingBtn') : t('iVerifiedMyEmail')}
          </Button>
        ) : null}
        <Button disabled={auth.isPending} onPress={() => auth.mutate('verify')}>
          {auth.isPending && auth.variables === 'verify' ? t('sendingUpper') : t('resendVerificationEmailBtn')}
        </Button>
        <Button disabled={auth.isPending} onPress={() => changeMode('login')}>
          {t('backToSignIn')}
        </Button>
      </View>}
      {(mode === 'login' || mode === 'register') && googleEnabled && supportsNativeGoogle && <Button disabled={auth.isPending} onPress={() => auth.mutate('google')}>
        {auth.isPending && auth.variables === 'google' ? t('openingGoogle') : t('continueWithGoogle')}
      </Button>}
      {(mode === 'login' || mode === 'register') && features.data && !googleEnabled && __DEV__ && <Label size={12} tone={color.muted}>
        {t('devGoogleNote')}
      </Label>}
      {emailEnabled && mode !== 'verify_wait' && mode !== 'google_details' && <View style={styles.form}>
        {mode === 'register' && <EntryField label={t('fieldName')} value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
        <EntryField label={t('fieldEmail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} />
        {passwordForm && <>
          <EntryField label={t('fieldPassword')} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} maxLength={128}
            autoCapitalize="none" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          <AnimatedPress pressScale={0.94} accessibilityRole="button" accessibilityLabel={showPassword ? t('hidePassword') : t('showPassword')}
            onPress={() => setShowPassword(value => !value)} style={styles.textAction}>
            <Label bold tone={color.muted}>{showPassword ? t('hidePassword') : t('showPassword')}</Label>
          </AnimatedPress>
          {mode === 'register' && <PasswordChecklist password={password} />}
          {mode === 'register' && <Label size={12} tone={color.muted}>{t('passwordMinHint')}</Label>}
        </>}
        {emailHint ? <Label size={12} tone={color.orange}>{emailHint}</Label> : null}
        <Button primary disabled={auth.isPending || !validForm || !emailEnabled} onPress={() => auth.mutate(mode)}>
          {auth.isPending && auth.variables !== 'google' ? t('pleaseWaitUpper') : t(modeKeys[mode])}
        </Button>
        <Button disabled={auth.isPending} onPress={() => changeMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? t('switchToRegister') : t('switchToLogin')}
        </Button>
        {mode === 'login' && <View style={styles.recovery}>
          <AnimatedPress pressScale={0.94} disabledOpacity={0.45} accessibilityRole="button" disabled={auth.isPending} style={styles.textAction} onPress={() => changeMode('reset')}>
            <Label bold tone={color.acid}>{t('forgotPasswordUpper')}</Label>
          </AnimatedPress>
          <AnimatedPress pressScale={0.94} disabledOpacity={0.45} accessibilityRole="button" disabled={auth.isPending} style={styles.textAction} onPress={() => changeMode('verify')}>
            <Label bold tone={color.acid}>{t('resendVerificationUpper')}</Label>
          </AnimatedPress>
        </View>}
      </View>}
      {auth.isError && !(mode === 'verify_wait' && verifyNoticeText) && (
        <Label accessibilityLiveRegion="polite" tone={color.orange}>{tAuthError(lang, auth.error)}</Label>
      )}
      {noticeText ? <Label accessibilityLiveRegion="polite" tone={color.acid}>{noticeText}</Label> : null}
      {noticeText && features.data?.localMailbox && apiOrigin ? (
        <Button onPress={() => Linking.openURL(`${apiOrigin}/__local/mailbox`).catch(() => {})}>
          {t('openLocalInbox')}
        </Button>
      ) : null}
      {role.id === 'customer' && mode !== 'google_details' && <Button disabled={auth.isPending} onPress={() => enter('customer')}>{t('browseAsGuest')}</Button>}
    </Panel>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.background },
  scroll: { paddingHorizontal: 16, paddingBottom: 28, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 58 },
  masthead: { paddingHorizontal: 14, paddingVertical: 20, backgroundColor: color.panel, borderRadius: 18, overflow: 'hidden' },
  roles: { gap: 8 },
  role: {
    minHeight: 82, borderRadius: 14, backgroundColor: color.mode === 'light' ? color.panel : color.buttonFill,
    padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 } : {}),
  },
  roleIcon: { width: 40, height: 40, flexShrink: 0, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: color.accentSurface },
  roleCopy: { flex: 1, minWidth: 0, gap: 3 },
  roleArrow: { flexShrink: 0 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: color.buttonFill, borderRadius: 9, paddingHorizontal: 12 },
  form: { gap: 9 },
  fieldGroup: { gap: 5 },
  field: { paddingHorizontal: 14, minHeight: 49, borderRadius: 14, backgroundColor: color.input.fill, color: color.input.text, fontFamily: fonts.body },
  pickerBtn: { paddingHorizontal: 14, minHeight: 49, borderRadius: 14, backgroundColor: color.input.fill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: { minWidth: 48, minHeight: 49, borderRadius: 14, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  bagItemCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: color.surface },
  pinStatusBox: { padding: 12, borderRadius: 12, backgroundColor: color.surface, gap: 8 },
  textAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: color.buttonFill, borderRadius: 9, paddingHorizontal: 12 },
  recovery: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    flexBasis: '48%', flexGrow: 1, minWidth: 140, padding: 14, borderRadius: 14, backgroundColor: color.panel, gap: 4,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 } : {}),
  },
  footer: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 6, backgroundColor: color.background },
  shopHeader: { minHeight: 54, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: color.background },
  shopSectionCard: {
    padding: 15, borderRadius: 16, backgroundColor: color.panel, gap: 10,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 } : {}),
  },
  shopNoticeBox: { padding: 12, borderRadius: 12, backgroundColor: color.accentSurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  shopNavBar: { flexDirection: 'row', backgroundColor: color.panel, paddingTop: 5, paddingHorizontal: 4, gap: 2 },
  shopNavTab: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 3, position: 'relative', paddingHorizontal: 2, paddingVertical: 6, borderRadius: 14, overflow: 'hidden' },
  shopNavTabActive: { backgroundColor: color.accentSurface },
  shopNavIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  shopNavBadge: { position: 'absolute', right: -11, top: -5, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: accentFill, alignItems: 'center', justifyContent: 'center' },
  stockItemHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stockThumb: { width: 58, height: 58, borderRadius: 12, overflow: 'hidden', backgroundColor: color.surface, flexShrink: 0 },
  stockStatusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, flexShrink: 0 },
  stockControlBox: { padding: 11, borderRadius: 12, backgroundColor: color.surface, gap: 8 },
  stockStepRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stockInput: { minWidth: 54, height: 42, borderRadius: 10, paddingHorizontal: 8, backgroundColor: color.input.fill, color: color.input.text, fontFamily: fonts.bold, textAlign: 'center' },
  stockMiniBtn: { minWidth: 42, height: 42, borderRadius: 10, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
}))

const merchantTermsVersion = TERMS_VERSION
/** @type {Array<[string, string, number, import('react-native').KeyboardTypeOptions?]>} */
const shopFields = [
  ['name', 'fieldShopName', 80],
  ['pin', 'fieldPinCode', 12, 'number-pad'],
  ['area', 'fieldAreaOpt', 80],
  ['city', 'fieldCity', 80],
  ['street', 'fieldStreet', 120],
  ['shopNumber', 'fieldShopNumber', 50],
  ['phone', 'fieldContactPhone', 28, 'phone-pad'],
]
/** @type {Array<[string, string, number, import('react-native').KeyboardTypeOptions?]>} */
const listingFields = [
  ['name', 'fieldProductName', 90], ['brand', 'fieldBrand', 60],
  ['price', 'fieldDiscountedPrice', 8, 'decimal-pad'], ['original', 'fieldMrp', 8, 'decimal-pad'],
  ['stock', 'fieldInventoryStock', 4, 'number-pad'],
  ['dateAt', 'fieldExpiryAt', 16],
  ['description', 'fieldDescriptionOpt', 420], ['notes', 'fieldNotesOpt', 220],
]

function parseRupeesToPaise(raw) {
  const [rupees, paise = ''] = String(raw).trim().split('.')
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'))
}

function formatPaiseInput(paise) {
  return (paise / 100).toFixed(paise % 100 ? 2 : 0)
}

function buildBagDescription(bagItems, extraDescription) {
  const itemsPart = bagItems.map(item => `${item.qty}× ${item.name}`).join(', ')
  const prefix = itemsPart ? `Includes: ${itemsPart}` : ''
  const extra = (extraDescription ?? '').trim()
  if (!prefix) return extra.slice(0, 420)
  if (!extra || extra === prefix || extra.startsWith('Includes:')) return prefix.slice(0, 420)
  return `${prefix} · ${extra}`.slice(0, 420)
}

function parseBagDescription(rawDescription) {
  const text = String(rawDescription ?? '').trim()
  if (!text.startsWith('Includes:')) return { items: [], rest: text }
  const dotIdx = text.indexOf(' · ')
  const head = (dotIdx >= 0 ? text.slice(9, dotIdx) : text.slice(9)).trim()
  const rest = dotIdx >= 0 ? text.slice(dotIdx + 3).trim() : ''
  const items = head.split(',').map((part, idx) => {
    const chunk = part.trim()
    const match = chunk.match(/^(\d+)\s*[×xX]\s+(.+)$/)
    if (match) {
      return { id: `dup-${idx}-${Date.now()}`, qty: Math.max(1, Math.min(99, Number(match[1]))), name: match[2].trim(), mrp: '' }
    }
    return chunk ? { id: `dup-${idx}-${Date.now()}`, qty: 1, name: chunk, mrp: '' } : null
  }).filter(Boolean)
  return { items, rest }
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

function parseHappyHourHoursToMins(rawHours) {
  const clean = String(rawHours ?? '').trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return 0
  const num = Number(clean)
  if (!Number.isFinite(num) || num <= 0) return 0
  return Math.round(num * 60)
}

function formatHappyHourLead(mins) {
  const m = Math.max(15, Number(mins) || 60)
  if (m < 60) return `${m}m`
  const hrs = Number((m / 60).toFixed(1))
  if (m % 1440 === 0) {
    const d = m / 1440
    return `${d}d (${m / 60}h)`
  }
  return `${hrs}h`
}

function formatHoursInputFromMins(mins) {
  const m = Number(mins)
  if (!Number.isFinite(m) || m < 15 || m > 2880) return '1'
  return String(Number((m / 60).toFixed(2)))
}

const happyHourTimePresets = [
  ['30m', '0.5'],
  ['1h', '1'],
  ['6h', '6'],
  ['12h', '12'],
  ['1d', '24'],
  ['2d', '48'],
]

function listingPayload(fields, category, dateType, showContact = false, listingKind = 'item', dietary = [], bagItems = [], happyHourEnabled = false, happyHourExtraPct = 15, happyHourLeadMins = 60) {
  const priceFormat = /^\d+(?:\.\d{1,2})?$/
  const dateAt = parseIstInput(fields.dateAt)
  if ((fields.name?.trim() || '').length < 2 || !priceFormat.test(fields.price?.trim() || '') ||
    !priceFormat.test(fields.original?.trim() || '') || !/^[1-9]\d{0,3}$/.test(fields.stock?.trim() || '') ||
    !Number.isFinite(dateAt) || dateAt <= Date.now()) {
    throw new Error('invalid_listing_details')
  }
  if (listingKind === 'surprise_bag' && bagItems.length === 0) {
    throw new Error('bag_items_required')
  }
  if (!hasRequiredDietaryTag(dietary)) {
    throw new Error('dietary_required')
  }
  const pricePaise = parseRupeesToPaise(fields.price)
  const originalPaise = parseRupeesToPaise(fields.original)
  if (pricePaise < 100 || originalPaise <= pricePaise) {
    throw new Error('listing_price_not_discounted')
  }
  if (100 * (originalPaise - pricePaise) < 15 * originalPaise) {
    throw new Error('listing_discount_too_low')
  }
  const description = listingKind === 'surprise_bag'
    ? buildBagDescription(bagItems, fields.description)
    : fields.description?.trim()
  return {
    name: fields.name.trim(), brand: fields.brand?.trim() ?? '', description,
    notes: fields.notes?.trim(), category, dateType, dateAt, pickupUntil: dateAt,
    listingKind,
    dietary,
    pricePaise, originalPaise,
    stock: Number(fields.stock.trim()), showContact: Boolean(showContact), termsVersion: merchantTermsVersion,
    ...(happyHourEnabled ? { happyHourEnabled: true, happyHourExtraPct, happyHourLeadMins } : {}),
  }
}

function TurnstileSheet({ siteKey, close, onToken }) {
  const { t } = useT()
  if (Platform.OS === 'web') {
    return (
      <Sheet title={t('verifyHumanity')} close={close}>
        <Label>{t('securityWidgetNativeRequired')}</Label>
        <Button onPress={close}>{t('closeTitleCase')}</Button>
      </Sheet>
    )
  }
  const { WebView } = require('react-native-webview')
  const safeKey = JSON.stringify(String(siteKey || '')).replace(/</g, '\\u003c')
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0;background:#151711;color:#f2f1e8;display:flex;align-items:center;justify-content:center;min-height:180px;font-family:system-ui}</style>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></head>
    <body><div id="ts"></div><script>
    window.addEventListener('load',function(){
      if(!window.turnstile)return;
      window.turnstile.render('#ts',{
        sitekey:${safeKey},
        action:'merchant_application',
        theme:'dark',
        callback:function(token){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'turnstile',token:token}))}
      });
    });
    </script></body></html>`
  return (
    <Sheet title={t('verifyHumanity')} close={close}>
      <View style={{ height: 190, borderRadius: 12, overflow: 'hidden', backgroundColor: '#151711' }}>
        <WebView
          source={{ baseUrl: publicBaseOrigin, html }}
          originWhitelist={['about:blank', publicBaseOrigin, 'https://challenges.cloudflare.com']}
          onMessage={({ nativeEvent }) => {
            try {
              const msg = JSON.parse(nativeEvent.data)
              if (msg?.type === 'turnstile' && typeof msg.token === 'string' && msg.token) {
                onToken(msg.token)
                close()
              }
            } catch {}
          }}
        />
      </View>
    </Sheet>
  )
}

function confirmAction(title, message, confirmLabel, cancelLabel, onConfirm) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onConfirm()
    return
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ])
}

function hasDraftContent(draft) {
  if (!draft) return false
  const f = draft.listingForm || {}
  const bd = draft.bagDraft || {}
  if (String(f.name || '').trim() || String(f.brand || '').trim() || String(f.price || '').trim()
    || String(f.original || '').trim() || String(f.dateAt || '').trim()
    || String(f.description || '').trim() || String(f.notes || '').trim()) return true
  if (String(f.stock || '1').trim() !== '1') return true
  if (Array.isArray(draft.bagItems) && draft.bagItems.length > 0) return true
  if (String(bd.name || '').trim() || String(bd.mrp || '').trim() || String(bd.qty || '1').trim() !== '1') return true
  if (String(draft.photoUri || '').trim()) return true
  if (Array.isArray(draft.dietary) && draft.dietary.length > 0) return true
  if (Boolean(draft.happyHourEnabled)) return true
  return false
}

const shopAppearanceKeys = { dark: 'appearanceDark', light: 'appearanceLight', system: 'appearanceSystem' }

/** @type {Array<[string, string, (props: { color?: any, size?: number, strokeWidth?: number }) => any]>} */
const shopNavTabs = [
  ['list', 'shopNavList', PlusSquare],
  ['stock', 'shopNavStock', Package],
  ['verify', 'shopNavVerify', ScanLine],
  ['stats', 'shopNavStats', BarChart],
  ['billing', 'shopNavBilling', CreditCard],
  ['shop', 'shopNavShop', ShoppingBag],
]

export function Shopkeeper() {
  const color = useTheme()
  const styles = getStyles(color)
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const { t, lang, setLanguage } = useT()
  const appearance = useShop(state => state.appearance)
  const setAppearance = useShop(state => state.setAppearance)
  const router = useRouter()
  const { billing: billingParam, tab: tabParam } = useLocalSearchParams()
  const client = useQueryClient()
  const { ready, role } = useEntryRole()
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: ready && connected && role === 'shopkeeper' })
  const applications = useQuery({ queryKey: ['shop-applications'], queryFn: merchantApplications, enabled: Boolean(account.data) })
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const [selectedShop, setSelectedShop] = useState(null)
  const [shopTab, setShopTab] = useState('list')
  const [checkoutPlan, setCheckoutPlan] = useState(/** @type {string | null} */ (null))
  const kbHeight = useKeyboardHeight()
  const keyboardOpen = kbHeight > 0
  const [shopForm, setShopForm] = useState(/** @type {Record<string, string>} */ ({}))
  const [shopPicker, setShopPicker] = useState(/** @type {'state' | 'district' | null} */ (null))
  const [listingForm, setListingForm] = useState(/** @type {Record<string, string>} */ ({ stock: '1' }))
  const [listingSubmitError, setListingSubmitError] = useState(/** @type {any} */ (null))
  const [bagItems, setBagItems] = useState(/** @type {Array<{ id: string, name: string, qty: number, mrp?: string }>} */ ([]))
  const [bagDraft, setBagDraft] = useState({ name: '', qty: '1', mrp: '' })
  const [bagError, setBagError] = useState('')
  const [datePickerField, setDatePickerField] = useState(/** @type {'dateAt' | null} */ (null))
  const [shopTimings, setShopTimings] = useState(/** @type {{ openTime: string, closeTime: string }} */ ({ openTime: '', closeTime: '' }))
  const [shopTimePicker, setShopTimePicker] = useState(/** @type {'setupOpen' | 'setupClose' | 'shopOpen' | 'shopClose' | null} */ (null))
  const [pinPickerOpen, setPinPickerOpen] = useState(false)
  const [pinCoords, setPinCoords] = useState(/** @type {{ latitude: number, longitude: number, source: 'pin' | 'gps' | 'map' | 'saved' } | null} */ (null))
  const [pinLookup, setPinLookup] = useState(/** @type {{ pin: string, loading: boolean, areas: string[], city: string, state: string, district: string, latitude: number | null, longitude: number | null, notFound: boolean }} */ ({ pin: '', loading: false, areas: [], city: '', state: '', district: '', latitude: null, longitude: null, notFound: false }))
  const [locatingGps, setLocatingGps] = useState(false)
  const [loadingEditAddress, setLoadingEditAddress] = useState(false)
  const lastAutoPinRef = useRef('')
  const autoGpsTriedRef = useRef(false)
  const editedShopFieldsRef = useRef(/** @type {Set<string>} */ (new Set()))
  const savedShopAddresses = useShop(state => state.savedShopAddresses)
  const saveShopAddress = useShop(state => state.saveShopAddress)
  const listingDrafts = useShop(state => state.listingDrafts)
  const saveListingDraft = useShop(state => state.saveListingDraft)
  const clearListingDraft = useShop(state => state.clearListingDraft)
  const [draftBanner, setDraftBanner] = useState(false)
  const restoredDraftShopRef = useRef('')
  const latestDraftRef = useRef(/** @type {{ shopId: string, snapshot: any } | null} */ (null))
  const [pickupCode, setPickupCode] = useState('')
  const [scanningQr, setScanningQr] = useState(false)
  const [verifyPreview, setVerifyPreview] = useState(/** @type {any} */ (null))
  const [verifyCelebration, setVerifyCelebration] = useState(/** @type {{ id: string, summary: string, at: number } | null} */ (null))
  const [verifyStreak, setVerifyStreak] = useState(0)
  const [verifyErrorMsg, setVerifyErrorMsg] = useState('')
  const [pendingStockMap, setPendingStockMap] = useState(/** @type {Record<string, number>} */ ({}))
  const scanNextAfterRedeemRef = useRef(false)
  const verifyShake = useSharedValue(0)
  const verifyShakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: verifyShake.value }] }))
  function triggerVerifyShake() {
    if (reduced) return
    verifyShake.value = withSequence(
      withTiming(-9, { duration: 48 }),
      withTiming(9, { duration: 48 }),
      withTiming(-7, { duration: 45 }),
      withTiming(7, { duration: 45 }),
      withTiming(-3, { duration: 38 }),
      withTiming(0, { duration: 38 }),
    )
  }
  const [stockFilter, setStockFilter] = useState(/** @type {'all' | 'live' | 'off'} */ ('all'))
  const [stockDrafts, setStockDrafts] = useState(/** @type {Record<string, string>} */ ({}))
  const [editingCostId, setEditingCostId] = useState(/** @type {string | null} */ (null))
  const [costDrafts, setCostDrafts] = useState(/** @type {Record<string, string>} */ ({}))
  const [category, setCategory] = useState('Bakery')
  const [dateType, setDateType] = useState('Use by')
  const [listingKind, setListingKind] = useState('item')
  const [dietary, setDietary] = useState([])
  const [happyHourEnabled, setHappyHourEnabled] = useState(false)
  const [happyHourPctText, setHappyHourPctText] = useState('15')
  const [happyHourHoursText, setHappyHourHoursText] = useState('1')
  const [editingHappyHourId, setEditingHappyHourId] = useState(/** @type {string | null} */ (null))
  const [happyHourDrafts, setHappyHourDrafts] = useState(/** @type {Record<string, { pct: string, hours: string }>} */ ({}))
  const happyHourPctTrim = happyHourPctText.trim()
  const happyHourExtraPct = /^\d{1,2}$/.test(happyHourPctTrim) ? Number(happyHourPctTrim) : 0
  const happyHourPctValid = !happyHourEnabled || (happyHourExtraPct >= 15 && happyHourExtraPct <= 50)
  const happyHourLeadMins = parseHappyHourHoursToMins(happyHourHoursText)
  const happyHourLeadValid = !happyHourEnabled || (happyHourLeadMins >= 15 && happyHourLeadMins <= 2880)
  const [lastCreatedDeal, setLastCreatedDeal] = useState(/** @type {any} */ (null))
  const [posterDeal, setPosterDeal] = useState(/** @type {any} */ (null))
  const [setup, setSetup] = useState(false)
  const [editingAddress, setEditingAddress] = useState(false)
  const [shopTerms, setShopTerms] = useState(false)
  const [shopValidation, setShopValidation] = useState(/** @type {any} */ (null))
  const [listingTerms, setListingTerms] = useState(false)
  const [showContact, setShowContact] = useState(true)
  const [challengeToken, setChallengeToken] = useState('')
  const [challengeOpen, setChallengeOpen] = useState(false)
  const [photoUri, setPhotoUri] = useState('')
  const [photoUploading, setPhotoUploading] = useState(false)
  const [savingTimings, setSavingTimings] = useState(false)
  const [notice, setNotice] = useState(/** @type {any} */ (null))
  const panelScroll = useRef(null)
  const listingOffset = useRef(0)
  const shops = applications.data?.items.filter(item => item.status === 'approved') ?? []
  const shop = shops.find(item => item.shopId === selectedShop) ?? shops[0]
  const shopId = shop?.shopId
  const stock = useQuery({
    queryKey: ['merchant-stock', shopId], queryFn: () => shopRequest(shopId, '/batches'), enabled: Boolean(shopId), refetchInterval: 20_000,
  })
  const billing = useQuery({
    queryKey: ['merchant-billing', shopId], queryFn: () => shopRequest(shopId, '/billing'), enabled: Boolean(shopId),
  })
  const analytics = useQuery({
    queryKey: ['merchant-analytics', shopId], queryFn: () => shopRequest(shopId, '/analytics'), enabled: Boolean(shopId), refetchInterval: 20_000,
  })
  const pickups = useQuery({
    queryKey: ['merchant-pickups', shopId], queryFn: () => shopRequest(shopId, '/pickups'), enabled: Boolean(shopId), refetchInterval: 20_000,
  })
  const focusSyncRef = useRef({ shopId, stock: stock.refetch, billing: billing.refetch, pickups: pickups.refetch, analytics: analytics.refetch })
  focusSyncRef.current = { shopId, stock: stock.refetch, billing: billing.refetch, pickups: pickups.refetch, analytics: analytics.refetch }
  useFocusEffect(useCallback(() => {
    if (!focusSyncRef.current.shopId) return
    void focusSyncRef.current.stock()
    void focusSyncRef.current.billing()
    void focusSyncRef.current.pickups()
    void focusSyncRef.current.analytics()
  }, []))
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active' && focusSyncRef.current.shopId) {
        void focusSyncRef.current.billing()
        void focusSyncRef.current.stock()
      } else if ((nextState === 'background' || nextState === 'inactive') && latestDraftRef.current?.shopId) {
        const { shopId: targetId, snapshot } = latestDraftRef.current
        if (hasDraftContent(snapshot)) saveListingDraft(targetId, snapshot)
      }
    })
    return () => sub.remove()
  }, [saveListingDraft])

  function resetListingDraftFields({ keepKind = false } = {}) {
    setListingForm({ stock: '1' })
    setListingSubmitError(null)
    setBagItems([])
    setBagDraft({ name: '', qty: '1', mrp: '' })
    setBagError('')
    setListingTerms(false)
    setShowContact(true)
    if (!keepKind) setListingKind('item')
    setCategory('Bakery')
    setDateType('Use by')
    setDietary([])
    setHappyHourEnabled(false)
    setHappyHourPctText('15')
    setHappyHourHoursText('1')
    setPhotoUri('')
    setDraftBanner(false)
    if (shopId) clearListingDraft(shopId)
  }

  useEffect(() => {
    if (!ready || !shopId || restoredDraftShopRef.current === shopId) return
    restoredDraftShopRef.current = shopId
    const saved = listingDrafts?.[shopId]
    if (!hasDraftContent(saved)) return
    if (saved.listingForm && typeof saved.listingForm === 'object') setListingForm({ stock: '1', ...saved.listingForm })
    if (Array.isArray(saved.bagItems)) setBagItems(saved.bagItems)
    if (saved.bagDraft && typeof saved.bagDraft === 'object') setBagDraft({ name: '', qty: '1', mrp: '', ...saved.bagDraft })
    if (categories.includes(saved.category)) setCategory(saved.category)
    if (saved.dateType === 'Best before' || saved.dateType === 'Use by') setDateType(saved.dateType)
    if (saved.listingKind === 'surprise_bag' || saved.listingKind === 'item') setListingKind(saved.listingKind)
    if (Array.isArray(saved.dietary)) setDietary(saved.dietary)
    if (typeof saved.showContact === 'boolean') setShowContact(saved.showContact)
    if (typeof saved.happyHourEnabled === 'boolean') setHappyHourEnabled(saved.happyHourEnabled)
    if (typeof saved.happyHourPctText === 'string') setHappyHourPctText(saved.happyHourPctText)
    if (typeof saved.happyHourHoursText === 'string') setHappyHourHoursText(saved.happyHourHoursText)
    if (typeof saved.photoUri === 'string') setPhotoUri(saved.photoUri)
    setDraftBanner(true)
  }, [ready, shopId, listingDrafts])

  useEffect(() => {
    if (!ready || !shopId || restoredDraftShopRef.current !== shopId) return undefined
    const snapshot = {
      listingForm,
      bagItems,
      bagDraft,
      category,
      dateType,
      listingKind,
      dietary,
      showContact,
      happyHourEnabled,
      happyHourPctText,
      happyHourHoursText,
      photoUri,
      savedAt: Date.now(),
    }
    latestDraftRef.current = { shopId, snapshot }
    const timer = setTimeout(() => {
      if (hasDraftContent(snapshot)) saveListingDraft(shopId, snapshot)
      else clearListingDraft(shopId)
    }, 260)
    return () => clearTimeout(timer)
  }, [
    ready, shopId, listingForm, bagItems, bagDraft, category, dateType, listingKind,
    dietary, showContact, happyHourEnabled, happyHourPctText, happyHourHoursText, photoUri,
    saveListingDraft, clearListingDraft,
  ])
  useEffect(() => {
    const bParam = Array.isArray(billingParam) ? billingParam[0] : billingParam
    const tParam = Array.isArray(tabParam) ? tabParam[0] : tabParam
    if (bParam === 'paid' || tParam === 'billing') {
      setShopTab('billing')
      if (focusSyncRef.current.shopId) {
        void focusSyncRef.current.billing()
        void focusSyncRef.current.stock()
      }
      if (bParam === 'paid') setNotice({ key: 'billingPortalReturned' })
    }
  }, [billingParam, tabParam])
  const coordsPayload = pinCoords && inIndiaBounds(pinCoords.latitude, pinCoords.longitude)
    ? { latitude: pinCoords.latitude, longitude: pinCoords.longitude }
    : {}
  const timingsPayload = shopTimings.openTime && shopTimings.closeTime
    ? { openTime: shopTimings.openTime, closeTime: shopTimings.closeTime }
    : {}
  const registration = useMutation({
    mutationFn: () => editingAddress
      ? shopRequest(shopId, '/location', { method: 'PATCH', body: {
          shopNumber: shopForm.shopNumber, street: shopForm.street, area: shopForm.area,
          city: shopForm.city, state: shopForm.state, district: shopForm.district, pin: shopForm.pin,
          ...coordsPayload,
          ...timingsPayload,
        } })
      : registerShop({ ...shopForm, ...coordsPayload, ...timingsPayload, ...(challengeToken && { challenge: challengeToken }), termsVersion: merchantTermsVersion }),
    onSuccess: result => {
      const targetShopId = editingAddress ? shopId : result.shopId
      const cachedPayload = {
        shopNumber: shopForm.shopNumber ?? '',
        street: shopForm.street ?? '',
        area: shopForm.area ?? '',
        city: shopForm.city ?? '',
        state: shopForm.state ?? '',
        district: shopForm.district ?? '',
        pin: shopForm.pin ?? '',
        ...timingsPayload,
        ...(result?.latitude != null && result?.longitude != null
          ? { latitude: result.latitude, longitude: result.longitude }
          : coordsPayload),
      }
      if (targetShopId) saveShopAddress(targetShopId, result?.address ? { ...cachedPayload, ...result.address } : cachedPayload)
      if (!editingAddress) setSelectedShop(result.shopId)
      setShopForm({})
      setPinCoords(null)
      lastAutoPinRef.current = ''
      editedShopFieldsRef.current = new Set()
      setShopTerms(false)
      setChallengeToken('')
      setShopValidation(null)
      setSetup(false)
      setEditingAddress(false)
      setNotice({ key: result.locationMatched
        ? (editingAddress ? 'shopUpdatedMatched' : 'shopCreatedNotice')
        : 'shopSavedNoMatch' })
      void applications.refetch()
      void stock.refetch()
      void billing.refetch()
      void analytics.refetch()
      void pickups.refetch()
      for (const key of ['deals', 'saved-deals', 'deal', 'related-deals', 'nearby-shops', 'shop-summary', 'followed-shops', 'reservations']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: () => {
      setChallengeToken('')
    },
  })
  const change = useMutation({
    mutationFn: /** @param {{ path: string, method?: string, body?: unknown }} req */ ({ path, method = 'POST', body }) => shopRequest(shopId, path, { method, body }),
    onMutate: async ({ path, method = 'POST', body }) => {
      if (method === 'PATCH' && path.startsWith('/batches/') && shopId && body && typeof body === 'object') {
        const targetBatchId = decodeURIComponent(path.slice('/batches/'.length))
        const patchBody = /** @type {{ delta?: number, stock?: number, pricePaise?: number }} */ (body)
        setPendingStockMap(current => ({ ...current, [targetBatchId]: (current[targetBatchId] ?? 0) + 1 }))
        await client.cancelQueries({ queryKey: ['merchant-stock', shopId] })
        const prevStock = client.getQueryData(['merchant-stock', shopId])
        client.setQueryData(['merchant-stock', shopId], /** @param {{ items?: any[] } | undefined} current */ current => {
          if (!current || !Array.isArray(current.items)) return current
          return {
            ...current,
            items: current.items.map(item => {
              if (item.id !== targetBatchId) return item
              const nextStock = typeof patchBody.stock === 'number'
                ? Math.max(0, Math.min(9999, patchBody.stock))
                : typeof patchBody.delta === 'number'
                  ? Math.max(0, Math.min(9999, Number(item.stock ?? 0) + patchBody.delta))
                  : item.stock
              const nextPrice = typeof patchBody.pricePaise === 'number' ? patchBody.pricePaise : item.pricePaise
              return { ...item, stock: nextStock, pricePaise: nextPrice }
            }),
          }
        })
        return { targetBatchId, prevStock }
      }
      return undefined
    },
    onSuccess: (data, { path, method }) => {
      if (path === '/batches') {
        setListingForm({ stock: '1' })
        setListingSubmitError(null)
        setBagItems([])
        setBagDraft({ name: '', qty: '1', mrp: '' })
        setBagError('')
        setListingTerms(false)
        setShowContact(true)
        setListingKind('item')
        setDietary([])
        setHappyHourEnabled(false)
        setHappyHourPctText('15')
        setHappyHourHoursText('1')
        setDraftBanner(false)
        if (shopId) clearListingDraft(shopId)
        if (data?.id) setLastCreatedDeal(data)
        hapticSuccess()
        setNotice({ key: 'noticeListingSubmitted' })
        showToast({ message: t('noticeListingSubmitted'), seconds: 5 })
        requestAnimationFrame(() => panelScroll.current?.scrollTo({ y: 0, animated: true }))
      } else if (path === '/pickups/redeem') {
        hapticSuccess()
        playCollectedChime()
        setPickupCode('')
        setVerifyPreview(null)
        setVerifyErrorMsg('')
        setVerifyStreak(c => c + 1)
        const shouldScanNext = scanNextAfterRedeemRef.current
        scanNextAfterRedeemRef.current = false
        const redeemedItems = Array.isArray(data?.items) ? data.items : []
        if (shopId && redeemedItems.length) {
          const stockByBatch = new Map(redeemedItems.map(entry => [entry.batchId, entry.remainingStock]))
          client.setQueryData(['merchant-stock', shopId], /** @param {{ items?: any[] } | undefined} current */ current => {
            if (!current || !Array.isArray(current.items)) return current
            return {
              ...current,
              items: current.items.map(item => (
                stockByBatch.has(item.id)
                  ? { ...item, stock: stockByBatch.get(item.id) }
                  : item
              )),
            }
          })
        }
        if (shopId && data?.id) {
          client.setQueryData(['merchant-pickups', shopId], /** @param {{ items?: any[] } | undefined} current */ current => {
            if (!current || !Array.isArray(current.items)) return current
            return { ...current, items: current.items.filter(item => item.id !== data.id) }
          })
        }
        if (redeemedItems.length) {
          const summary = redeemedItems
            .map(entry => `${entry.quantity} × ${entry.name} (${t('heroStockLeft', { stock: entry.remainingStock })})`)
            .join(', ')
          setVerifyCelebration({ id: data?.id ?? String(Date.now()), summary, at: Date.now() })
          setNotice({ key: 'noticePickupCollectedDetails', vars: { items: summary } })
        } else {
          setVerifyCelebration({ id: data?.id ?? String(Date.now()), summary: t('noticePickupCollected'), at: Date.now() })
          setNotice({ key: 'noticePickupCollected' })
        }
        if (shouldScanNext) setScanningQr(true)
      } else if (path === '/radar') {
        const nextRadar = Boolean(data?.showOnRadar)
        if (shopId) {
          client.setQueryData(['shop-applications'], /** @param {{ items?: any[] } | undefined} current */ current => {
            if (!current || !Array.isArray(current.items)) return current
            return {
              ...current,
              items: current.items.map(item => (
                item.shopId === shopId
                  ? { ...item, showOnRadar: nextRadar, address: item.address ? { ...item.address, showOnRadar: nextRadar } : item.address }
                  : item
              )),
            }
          })
        }
        setNotice({ key: nextRadar ? 'noticeRadarShown' : 'noticeRadarHidden' })
      } else if (path === '/batches/bulk-close-out') {
        hapticSuccess()
        const count = Number(data?.updatedCount ?? 0)
        if (count <= 0) {
          setNotice({ key: 'noticeBulkNoneAffected' })
          showToast({ message: t('noticeBulkNoneAffected'), seconds: 5, tone: 'purple' })
        } else if (data?.action === 'sold_out_all') {
          setNotice({ key: 'noticeBulkSoldOutDone', vars: { count } })
          showToast({ message: t('noticeBulkSoldOutDone', { count }), seconds: 5, tone: 'coral' })
        } else if (data?.action === 'clear_expired') {
          setNotice({ key: 'noticeBulkClearExpiredDone', vars: { count } })
          showToast({ message: t('noticeBulkClearExpiredDone', { count }), seconds: 5, tone: 'purple' })
        } else if (data?.action === 'extend_expiring') {
          setNotice({ key: 'noticeBulkExtendedDone', vars: { count } })
          showToast({ message: t('noticeBulkExtendedDone', { count }), seconds: 5 })
        } else {
          setNotice({ key: 'noticeListingUpdated' })
        }
      } else if (path.endsWith('/withdraw')) {
        setNotice({ key: 'noticeListingWithdrawn' })
        showToast({ message: t('noticeListingWithdrawn'), seconds: 5, tone: 'purple' })
      } else if (path.endsWith('/suspend')) {
        setNotice({ key: 'noticeItemUnlisted' })
        showToast({ message: t('noticeItemUnlisted'), seconds: 5, tone: 'purple' })
      } else if (method === 'PATCH') {
        if (data?.id) {
          setStockDrafts(current => {
            if (!(data.id in current)) return current
            const next = { ...current }
            delete next[data.id]
            return next
          })
          setCostDrafts(current => {
            if (!(data.id in current)) return current
            const next = { ...current }
            delete next[data.id]
            return next
          })
          setEditingCostId(current => (current === data.id ? null : current))
          setHappyHourDrafts(current => {
            if (!(data.id in current)) return current
            const next = { ...current }
            delete next[data.id]
            return next
          })
          setEditingHappyHourId(current => (current === data.id ? null : current))
        }
        setNotice({ key: 'noticeListingUpdated' })
      } else {
        setNotice({ key: path === '/location' ? 'noticeLocationMatched' : 'noticeItemSoldOut' })
      }
      if (path !== '/batches' && path !== '/pickups/redeem') hapticLight()
      void stock.refetch()
      void billing.refetch()
      void analytics.refetch()
      void pickups.refetch()
      void applications.refetch()
      for (const key of ['deals', 'saved-deals', 'deal', 'related-deals', 'nearby-shops', 'shop-summary', 'followed-shops', 'reservations', 'customer-stats', 'pickup-notifications']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: (_, vars, ctx) => {
      hapticWarning()
      if (ctx?.targetBatchId && shopId && 'prevStock' in ctx && ctx.prevStock) {
        client.setQueryData(['merchant-stock', shopId], ctx.prevStock)
        setNotice({ key: 'stockSyncFailed' })
      }
      if (vars?.path === '/pickups/redeem') {
        scanNextAfterRedeemRef.current = false
        playErrorBuzz()
        triggerVerifyShake()
      }
    },
    onSettled: (_data, _err, _vars, ctx) => {
      if (ctx?.targetBatchId) {
        setPendingStockMap(current => {
          const prev = current[ctx.targetBatchId] ?? 0
          if (prev <= 1) {
            const next = { ...current }
            delete next[ctx.targetBatchId]
            return next
          }
          return { ...current, [ctx.targetBatchId]: prev - 1 }
        })
      }
    },
  })
  const previewPickup = useMutation({
    mutationFn: /** @param {string} code */ code => shopRequest(shopId, '/pickups/preview', { method: 'POST', body: { code } }),
    onSuccess: data => {
      setVerifyErrorMsg('')
      setVerifyCelebration(null)
      setVerifyPreview(data)
      playScanBeep()
      hapticMedium()
    },
    onError: err => {
      setVerifyPreview(null)
      const e = /** @type {{ message?: string }} */ (err)
      setVerifyErrorMsg(tMerchantError(lang, e?.message) || t('mErrGeneric'))
      playErrorBuzz()
      hapticWarning()
      triggerVerifyShake()
    },
  })
  const [shopProfileModal, setShopProfileModal] = useState(/** @type {null | 'shop_details' | 'owner_profile' | 'change_password' | 'delete_account'} */ (null))
  const [editShopName, setEditShopName] = useState('')
  const [editShopPhone, setEditShopPhone] = useState('')
  const [ownerEditName, setOwnerEditName] = useState('')
  const [ownerEditPhone, setOwnerEditPhone] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const exit = useMutation({
    mutationFn: signOut,
    onSettled: () => {
      resetAccountQueries(client)
      useShop.getState().setEntryRole(null)
      router.replace('/welcome')
    },
  })
  const editShopProfile = useMutation({
    mutationFn: () => shopRequest(shopId, '/profile', {
      method: 'PATCH',
      body: { name: editShopName.trim(), phone: editShopPhone.trim() },
    }),
    onSuccess: updated => {
      hapticSuccess()
      client.setQueryData(['shop-applications'], /** @param {{ items?: any[] } | undefined} current */ current => {
        if (!current || !Array.isArray(current.items)) return current
        return {
          ...current,
          items: current.items.map(item => (
            item.shopId === shopId
              ? { ...item, name: updated?.name ?? item.name, phone: updated?.phone ?? item.phone }
              : item
          )),
        }
      })
      void applications.refetch()
      for (const key of ['deals', 'saved-deals', 'deal', 'related-deals', 'nearby-shops', 'shop-summary', 'followed-shops']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      setShopProfileModal(null)
      showToast({ message: t('shopProfileSavedToast'), seconds: 5 })
    },
    onError: () => hapticWarning(),
  })
  const editOwnerProfile = useMutation({
    mutationFn: () => completeProfile({ name: ownerEditName.trim(), phone: ownerEditPhone.trim(), termsVersion: TERMS_VERSION }),
    onSuccess: updated => {
      hapticSuccess()
      client.setQueryData(['account'], updated)
      setShopProfileModal(null)
      showToast({ message: t('profileSavedNotice'), seconds: 5 })
    },
    onError: () => hapticWarning(),
  })
  const changeShopPassword = useMutation({
    mutationFn: /** @param {{ currentPassword: string, newPassword: string }} creds */ ({ currentPassword, newPassword }) =>
      changePassword(currentPassword, newPassword),
    onSuccess: () => {
      hapticSuccess()
      setShopProfileModal(null)
      showToast({ message: t('passwordChangedNotice'), seconds: 5 })
    },
    onError: () => hapticWarning(),
  })
  const removeAccount = useMutation({
    mutationFn: () => deleteAccount(deletePassword),
    onSuccess: () => {
      hapticSuccess()
      resetAccountQueries(client)
      useShop.getState().setEntryRole(null)
      router.replace('/welcome')
    },
    onError: () => {
      hapticWarning()
      void client.invalidateQueries({ queryKey: ['account'] })
    },
  })

  useEffect(() => {
    const errors = [
      applications.error, stock.error, billing.error, analytics.error, pickups.error, registration.error, change.error,
    ]
    if (errors.some(error => /** @type {{ status?: number } | null} */ (error)?.status === 401)) {
      void client.invalidateQueries({ queryKey: ['account'] })
    }
  }, [applications.error, stock.error, billing.error, analytics.error, pickups.error, registration.error, change.error, client])

  const rawPin = (shopForm.pin ?? '').replace(/\D/g, '')
  const showSetup = setup || editingAddress || Boolean(applications.data && !shop)

  useEffect(() => {
    setListingSubmitError(null)
  }, [listingForm, shopTimings.openTime, shopTimings.closeTime, listingTerms, bagItems.length, listingKind, category, dateType, happyHourEnabled, happyHourPctText, happyHourHoursText])

  useEffect(() => {
    if (!shopId || showSetup) return
    const cached = savedShopAddresses?.[shopId]
    const openTime = shop?.address?.openTime ?? cached?.openTime ?? ''
    const closeTime = shop?.address?.closeTime ?? cached?.closeTime ?? ''
    setShopTimings({ openTime, closeTime })
  }, [shopId, shop?.address?.openTime, shop?.address?.closeTime, savedShopAddresses, showSetup])

  useEffect(() => {
    if (!showSetup) {
      autoGpsTriedRef.current = false
      return
    }
    if (editingAddress || autoGpsTriedRef.current || pinCoords?.source === 'gps' || pinCoords?.source === 'map') return
    autoGpsTriedRef.current = true
    void requestCurrentLocation({ silent: true })
  }, [showSetup, editingAddress])

  useEffect(() => {
    if (!showSetup) return
    if (rawPin.length !== 6) {
      setPinLookup(current => (current.pin || current.areas.length || current.notFound || current.loading)
        ? { pin: '', loading: false, areas: [], city: '', state: '', district: '', latitude: null, longitude: null, notFound: false }
        : current)
      return
    }
    let active = true
    const pinChanged = lastAutoPinRef.current !== rawPin
    if (pinChanged) {
      setPinCoords(current => (current?.source === 'saved' || current?.source === 'pin' ? null : current))
    }
    setPinLookup(current => ({ ...current, pin: rawPin, loading: true, notFound: false }))
    const timer = setTimeout(() => {
      lookupPin(rawPin).then(res => {
        if (!active) return
        if (!res) {
          setPinLookup({ pin: rawPin, loading: false, areas: [], city: '', state: '', district: '', latitude: null, longitude: null, notFound: true })
          return
        }
        lastAutoPinRef.current = rawPin
        setPinLookup({
          pin: rawPin,
          loading: false,
          areas: Array.isArray(res.areas) ? res.areas : [],
          city: res.city || '',
          state: res.state || '',
          district: res.district || '',
          latitude: res.latitude ?? null,
          longitude: res.longitude ?? null,
          notFound: false,
        })
        setShopForm(current => ({
          ...current,
          ...(res.state && (!current.state || pinChanged) && { state: res.state }),
          ...(res.district && (!current.district || pinChanged) && { district: res.district }),
          ...(res.city && (!current.city || pinChanged) && { city: res.city }),
          ...(res.areas?.[0] && !current.area && (!editingAddress || pinChanged) && { area: res.areas[0] }),
        }))
        if (inIndiaBounds(res.latitude, res.longitude)) {
          setPinCoords(current => {
            if (!pinChanged && current?.source === 'saved') return current
            if (current?.source === 'gps' || current?.source === 'map') return current
            return { latitude: res.latitude, longitude: res.longitude, source: 'pin' }
          })
        }
      }).catch(() => {
        if (active) setPinLookup({ pin: rawPin, loading: false, areas: [], city: '', state: '', district: '', latitude: null, longitude: null, notFound: true })
      })
    }, 220)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [rawPin, showSetup])

  if (!ready) return null
  if (role !== 'shopkeeper') return <Redirect href="/welcome" />
  if (!connected || (!account.isPending && !account.data)) return <Redirect href="/welcome" />
  if (account.data?.provider === 'google' && !account.data?.profileCompleted) {
    return <Redirect href="/welcome?role=shopkeeper&mode=google_details" />
  }

  const busy = registration.isPending || change.isPending || photoUploading || savingTimings || previewPickup.isPending
  const requiresChallenge = !editingAddress && Boolean(features.data?.merchantChallengeSiteKey)
  const canShowCreateShop = showSetup && (editingAddress || features.isSuccess)
  function setShopField(key, value) {
    editedShopFieldsRef.current.add(key)
    setShopForm(current => ({ ...current, [key]: value }))
  }
  function openEditAddress() {
    registration.reset()
    setShopValidation(null)
    editedShopFieldsRef.current = new Set()
    const cached = (shopId && savedShopAddresses?.[shopId]) || {}
    const addr = shop?.address ?? {}
    const merged = {
      shopNumber: addr.shopNumber ?? cached.shopNumber ?? '',
      street: addr.street ?? cached.street ?? '',
      area: addr.area ?? cached.area ?? '',
      city: addr.city ?? cached.city ?? shop?.locality ?? '',
      state: addr.state ?? cached.state ?? '',
      district: addr.district ?? cached.district ?? '',
      pin: addr.pin ?? cached.pin ?? '',
    }
    lastAutoPinRef.current = String(merged.pin ?? '').replace(/\D/g, '')
    setShopForm(merged)
    setShopTimings({
      openTime: addr.openTime ?? cached.openTime ?? '',
      closeTime: addr.closeTime ?? cached.closeTime ?? '',
    })
    const lat = Number(shop?.latitude ?? addr.latitude ?? cached.latitude)
    const lng = Number(shop?.longitude ?? addr.longitude ?? cached.longitude)
    setPinCoords(inIndiaBounds(lat, lng) ? { latitude: lat, longitude: lng, source: 'saved' } : null)
    setEditingAddress(true)
    if (shopId && connected) {
      setLoadingEditAddress(true)
      void shopRequest(shopId, '/location').then(loc => {
        if (!loc) return
        const fresh = loc.address ?? {}
        const dirty = editedShopFieldsRef.current
        if (!dirty.has('pin') && fresh.pin) lastAutoPinRef.current = String(fresh.pin).replace(/\D/g, '')
        setShopForm(current => ({
          ...current,
          ...(!dirty.has('shopNumber') && fresh.shopNumber && { shopNumber: fresh.shopNumber }),
          ...(!dirty.has('street') && fresh.street && { street: fresh.street }),
          ...(!dirty.has('area') && fresh.area && { area: fresh.area }),
          ...(!dirty.has('city') && (fresh.city || loc.locality) && { city: fresh.city || loc.locality }),
          ...(!dirty.has('state') && fresh.state && { state: fresh.state }),
          ...(!dirty.has('district') && fresh.district && { district: fresh.district }),
          ...(!dirty.has('pin') && fresh.pin && { pin: fresh.pin }),
        }))
        if (!dirty.has('openTime') && !dirty.has('closeTime') && fresh.openTime && fresh.closeTime) {
          setShopTimings({ openTime: fresh.openTime, closeTime: fresh.closeTime })
        }
        const fLat = Number(loc.latitude ?? fresh.latitude)
        const fLng = Number(loc.longitude ?? fresh.longitude)
        if (!dirty.has('pinCoords') && inIndiaBounds(fLat, fLng)) {
          setPinCoords(current => (current?.source === 'gps' || current?.source === 'map')
            ? current
            : { latitude: fLat, longitude: fLng, source: 'saved' })
        }
      }).catch(() => {}).finally(() => setLoadingEditAddress(false))
    }
  }
  async function requestCurrentLocation({ silent = false } = {}) {
    if (!silent) Keyboard.dismiss()
    setLocatingGps(true)
    if (!silent) setShopValidation(null)
    try {
      const gps = await detectCurrentLocation({ requestPermission: true, requireIndia: true })
      if (!gps.ok) {
        if (!silent) {
          if (gps.reason === 'permission_denied') setShopValidation({ key: 'gpsPermissionNeeded' })
          else if (gps.reason === 'services_off') setShopValidation({ key: 'locServicesOff' })
          else if (gps.reason === 'outside_india') setShopValidation({ key: 'gpsOutsideIndia' })
          else setShopValidation({ key: 'gpsFetchFailed' })
        }
        return
      }
      const { latitude: lat, longitude: lng } = gps
      editedShopFieldsRef.current.add('pinCoords')
      setPinCoords({ latitude: lat, longitude: lng, source: 'gps' })
      try {
        const [place] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng })
        if (place) {
          setShopForm(current => ({
            ...current,
            ...(!current.pin && place.postalCode && { pin: place.postalCode.replace(/\D/g, '').slice(0, 6) }),
            ...(!current.city && (place.city || place.subregion) && { city: place.city || place.subregion || '' }),
            ...(!current.area && (place.district || place.name) && { area: place.district || place.name || '' }),
            ...(!current.street && place.street && { street: place.street }),
          }))
        }
      } catch {}
    } catch {
      if (!silent) setShopValidation({ key: 'gpsFetchFailed' })
    } finally {
      setLocatingGps(false)
    }
  }
  function submitShop() {
    Keyboard.dismiss()
    registration.reset()
    const requiredFields = editingAddress ? shopFields.slice(1, -1) : shopFields.filter(([key]) => key !== 'area')
    const missing = requiredFields.filter(([key]) => key !== 'area' && !shopForm[key]?.trim())
      .map(([, labelKey]) => t(labelKey))
    if (!shopForm.state) missing.push(t('stateUtLabel'))
    if (!shopForm.district) missing.push(t('districtLabel'))
    if (!editingAddress && !shopTerms) {
      setShopValidation({ key: 'acceptShopTermsError' })
    } else if (Boolean(shopTimings.openTime) !== Boolean(shopTimings.closeTime)) {
      setShopValidation({ key: 'shopTimingsRequiredError' })
    } else if (requiresChallenge && !challengeToken) {
      setShopValidation({ key: 'completeSecurityError' })
    } else if (missing.length) {
      setShopValidation({ key: 'completeRequiredFields', vars: { fields: missing.join(', ') } })
    } else {
      setShopValidation(null)
      setNotice(null)
      registration.mutate()
    }
  }
  const openTerms = () => {
    Linking.openURL(termsUrl).catch(() => Alert.alert(t('couldNotOpenTermsTitle'), t('couldNotOpenTermsBody', { url: termsUrl })))
  }
  const openPrivacy = () => {
    Linking.openURL(privacyUrl).catch(() => Alert.alert(t('couldNotOpenPrivacyTitle'), t('couldNotOpenTermsBody', { url: privacyUrl })))
  }
  async function pickPhoto(onPicked) {
    const grant = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!grant.granted) {
      Alert.alert(t('photoAccessTitle'), t('photoAccessBody'))
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    })
    if (!result.canceled && result.assets?.[0]?.uri) {
      await onPicked(result.assets[0].uri)
    }
  }
  function syncBagWorth(items, forceOriginal = false) {
    const mrpTotalPaise = items.reduce((sum, item) => {
      if (!item.mrp || !/^\d+(?:\.\d{1,2})?$/.test(item.mrp)) return sum
      return sum + item.qty * parseRupeesToPaise(item.mrp)
    }, 0)
    if (mrpTotalPaise > 0) {
      setListingForm(current => ({ ...current, original: formatPaiseInput(mrpTotalPaise) }))
    } else if (forceOriginal) {
      setListingForm(current => ({ ...current, original: '' }))
    }
  }
  function addBagItem() {
    const name = bagDraft.name.trim()
    const qtyText = bagDraft.qty.trim() || '1'
    const mrpText = bagDraft.mrp.trim()
    if (!name || !/^[1-9]\d{0,1}$/.test(qtyText) || (mrpText && !/^\d+(?:\.\d{1,2})?$/.test(mrpText))) {
      setBagError(t('bagItemInvalidError'))
      return
    }
    const next = [...bagItems, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, qty: Number(qtyText), ...(mrpText && { mrp: mrpText }) }]
    setBagItems(next)
    setBagDraft({ name: '', qty: '1', mrp: '' })
    setBagError('')
    syncBagWorth(next)
  }
  function removeBagItem(id) {
    const next = bagItems.filter(item => item.id !== id)
    setBagItems(next)
    syncBagWorth(next)
  }
  function appendVoiceBagItems(parsedItems) {
    if (!Array.isArray(parsedItems) || !parsedItems.length) return
    const additions = parsedItems.map((entry, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      name: String(entry.name || '').trim(),
      qty: Math.max(1, Math.min(99, Number(entry.qty) || 1)),
      ...(entry.mrp ? { mrp: String(entry.mrp) } : {}),
    })).filter(entry => entry.name.length >= 2)
    if (!additions.length) return
    const next = [...bagItems, ...additions]
    setBagItems(next)
    syncBagWorth(next)
    setBagError('')
  }
  function stepStock(delta) {
    const current = /^[1-9]\d{0,3}$/.test(listingForm.stock?.trim() || '') ? Number(listingForm.stock.trim()) : 1
    const next = Math.max(1, Math.min(9999, current + delta))
    setListingForm(prev => ({ ...prev, stock: String(next) }))
  }
  async function submitListing() {
    Keyboard.dismiss()
    change.reset()
    setNotice(null)
    setListingSubmitError(null)

    const priceFormat = /^\d+(?:\.\d{1,2})?$/
    const nameTrim = listingForm.name?.trim() || ''
    const priceTrim = listingForm.price?.trim() || ''
    const origTrim = listingForm.original?.trim() || ''
    const stockTrim = listingForm.stock?.trim() || ''
    const dateAt = parseIstInput(listingForm.dateAt)

    /** @param {any} errMsg */
    const failSubmit = errMsg => {
      hapticWarning()
      setListingSubmitError(errMsg)
    }

    if (nameTrim.length < 2) return failSubmit({ key: 'errMissingProductName' })
    if (listingKind === 'surprise_bag' && bagItems.length === 0) return failSubmit({ key: 'bagRequiresItemError' })
    if (!priceFormat.test(origTrim) || !priceFormat.test(priceTrim)) return failSubmit({ key: 'errMissingPrices' })
    const pricePaise = parseRupeesToPaise(priceTrim)
    const originalPaise = parseRupeesToPaise(origTrim)
    if (pricePaise < 100 || originalPaise <= pricePaise) return failSubmit({ key: 'discountPreviewHigher' })
    if (100 * (originalPaise - pricePaise) < 15 * originalPaise) {
      return failSubmit({ key: 'discountPreviewLow', vars: { max: money(Math.floor((originalPaise * 85) / 100)) } })
    }
    if (!/^[1-9]\d{0,3}$/.test(stockTrim)) return failSubmit({ key: 'errMissingStock' })
    if (!shopTimings.openTime || !shopTimings.closeTime) return failSubmit({ key: 'shopTimingsRequiredError' })
    if (!Number.isFinite(dateAt) || dateAt <= Date.now()) return failSubmit({ key: 'errMissingExpiryDate' })
    if (!hasRequiredDietaryTag(dietary)) return failSubmit({ key: 'errMissingDietary' })
    if (happyHourEnabled && !happyHourPctValid) return failSubmit({ key: 'happyHourPctRangeError' })
    if (happyHourEnabled && !happyHourLeadValid) return failSubmit({ key: 'happyHourTimeRangeError' })
    if (!listingTerms) return failSubmit({ key: 'errAcceptTermsSubmit' })

    hapticMedium()
    try {
      const body = listingPayload(listingForm, category, dateType, showContact, listingKind, dietary, bagItems, happyHourEnabled, happyHourExtraPct, happyHourLeadMins)
      const serverOpen = shop?.address?.openTime ?? savedShopAddresses?.[shopId]?.openTime ?? ''
      const serverClose = shop?.address?.closeTime ?? savedShopAddresses?.[shopId]?.closeTime ?? ''
      if (shopId && (shopTimings.openTime !== serverOpen || shopTimings.closeTime !== serverClose)) {
        setSavingTimings(true)
        try {
          const savedTimings = await shopRequest(shopId, '/timings', { method: 'PATCH', body: shopTimings })
          saveShopAddress(shopId, { ...(savedShopAddresses?.[shopId] ?? shop?.address ?? {}), ...savedTimings })
        } catch (timingsErr) {
          const e = /** @type {{ status?: number, message?: string }} */ (timingsErr)
          if (e?.status === 404 && e?.message === 'request_failed') {
            saveShopAddress(shopId, { ...(savedShopAddresses?.[shopId] ?? shop?.address ?? {}), ...shopTimings })
          } else {
            throw timingsErr
          }
        } finally {
          setSavingTimings(false)
        }
      }
      const pendingPhoto = photoUri
      const created = await change.mutateAsync({ path: '/batches', body })
      if (pendingPhoto && created?.id && shopId) {
        setPhotoUploading(true)
        try {
          const imgRes = await uploadBatchImage(shopId, created.id, pendingPhoto)
          if (imgRes?.imagePath) {
            setLastCreatedDeal(current => current?.id === created.id ? { ...current, imagePath: imgRes.imagePath } : current)
          }
          setPhotoUri('')
          setNotice({ key: 'noticeListingWithPhoto' })
          void stock.refetch()
        } catch (imgErr) {
          const e = /** @type {{ message?: string, reason?: string }} */ (imgErr)
          setPhotoUri('')
          setLastCreatedDeal(current => current?.id === created.id ? { ...current, imagePath: null } : current)
          void stock.refetch()
          if (e?.message === 'prohibited_image') {
            setNotice({ key: 'noticePhotoFlaggedSvg', vars: { reason: e.reason || 'harmful' } })
          } else {
            setNotice({ key: 'noticeListingPhotoFailed' })
          }
        } finally {
          setPhotoUploading(false)
        }
      }
    } catch (failure) {
      const f = /** @type {{ message?: string, category?: string }} */ (failure)
      const code = f?.message
      const customKey = code === 'prohibited_listing'
        ? (f?.category === 'firearms' ? 'mErrProhibitedFirearms' : f?.category === 'intoxicatives' ? 'mErrProhibitedIntoxicatives' : 'mErrProhibitedListing')
        : {
            bag_items_required: 'bagRequiresItemError',
            listing_price_not_discounted: 'discountPreviewHigher',
            listing_discount_too_low: 'bagInvalidDiscountError',
          }[code]
      const translated = customKey ? { key: customKey } : tMerchantError(lang, code)
      const msg = translated || { key: 'mErrGeneric' }
      failSubmit(msg)
    }
  }
  function duplicateBatch(item) {
    const now = Date.now()
    const nextDateAt = Math.max(now + 3_600_000, shiftClockForward(item.dateAt ?? item.pickupUntil ?? now + 86_400_000, now))
    const isBag = item.listingKind === 'surprise_bag'
    const parsedBag = isBag ? parseBagDescription(item.description) : { items: [], rest: item.description ?? '' }
    setListingKind(isBag ? 'surprise_bag' : 'item')
    setBagItems(parsedBag.items)
    setBagDraft({ name: '', qty: '1', mrp: '' })
    setBagError('')
    setDietary(Array.isArray(item.dietary) ? item.dietary : [])
    setCategory(categories.includes(item.category) ? item.category : 'Bakery')
    setDateType(item.dateType === 'Best before' ? 'Best before' : 'Use by')
    setShowContact(Boolean(item.showContact))
    setHappyHourEnabled(Boolean(item.happyHourEnabled))
    const dupPct = Number(item.happyHourExtraPct)
    setHappyHourPctText(String(dupPct >= 15 && dupPct <= 50 ? dupPct : 15))
    setHappyHourHoursText(formatHoursInputFromMins(item.happyHourLeadMins))
    setListingTerms(false)
    setListingForm({
      name: item.name ?? '',
      brand: item.brand ?? '',
      price: formatPaiseInput(item.pricePaise),
      original: item.originalPaise ? formatPaiseInput(item.originalPaise) : '',
      stock: item.stock > 0 ? String(item.stock) : '1',
      dateAt: `${formatIstInput(nextDateAt).slice(0, 10)} 23:59`,
      description: parsedBag.rest ?? '',
      notes: item.notes ?? '',
    })
    change.reset()
    setShopTab('list')
    setNotice({ key: 'noticeLoadedTemplate', vars: { name: item.name } })
    requestAnimationFrame(() => panelScroll.current?.scrollTo({ y: 0, animated: true }))
  }
  const field = ([key, labelKey, maxLength, keyboardType = undefined], values, setValues) => (
    <EntryField key={key} label={t(labelKey)} maxLength={maxLength} keyboardType={keyboardType}
      value={values[key] ?? ''} onChangeText={value => setValues(current => ({ ...current, [key]: value }))} />
  )
  const money = paise => '₹' + (paise / 100).toFixed(paise % 100 ? 2 : 0)

  function applyVoiceParsed(parsed) {
    if (!parsed) return
    if (parsed.category && categories.includes(parsed.category)) setCategory(parsed.category)
    if (parsed.listingKind === 'surprise_bag' || parsed.listingKind === 'item') setListingKind(parsed.listingKind)
    if (Array.isArray(parsed.dietary) && parsed.dietary.length) setDietary(parsed.dietary)
    const rawDate = String(parsed.dateAt ?? '').trim()
    const normalizedDateAt = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? `${rawDate} 23:59` : rawDate
    setListingForm(current => ({
      ...current,
      ...(parsed.name && { name: parsed.name }),
      ...(parsed.stock && { stock: String(parsed.stock) }),
      ...(parsed.original && { original: String(parsed.original) }),
      ...(parsed.price && { price: String(parsed.price) }),
      ...(normalizedDateAt && { dateAt: normalizedDateAt }),
    }))
    setListingSubmitError(null)
    setNotice({ key: 'voiceAppliedNotice' })
  }

  function refreshShop() {
    void applications.refetch()
    if (shopId) {
      void stock.refetch()
      void billing.refetch()
      void analytics.refetch()
      void pickups.refetch()
    }
  }
  async function openWebBillingPortal() {
    if (!shopId || checkoutPlan) return
    setCheckoutPlan('portal')
    setNotice(null)
    try {
      const webOrigin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : publicBaseOrigin
      const returnUrl = Platform.OS === 'web'
        ? `${webOrigin}/app/shopkeeper?tab=billing&billing=paid`
        : ExpoLinking.createURL('shopkeeper', { queryParams: { tab: 'billing', billing: 'paid' } })
      const session = await createBillingPortal(shopId, returnUrl)
      if (!session?.portalUrl) throw new Error('billing_portal_failed')
      if (Platform.OS === 'web') {
        await Linking.openURL(session.portalUrl)
      } else {
        await WebBrowser.openAuthSessionAsync(session.portalUrl, returnUrl)
      }
      await Promise.all([billing.refetch(), stock.refetch(), applications.refetch()])
      setNotice({ key: 'billingPortalReturned' })
    } catch {
      Alert.alert(t('billingTitle'), t('billingPortalFailed'))
    } finally {
      setCheckoutPlan(null)
    }
  }

  const shopValidationText = resolveMsg(t, shopValidation)
  const noticeText = resolveMsg(t, notice)
  const upcomingCount = pickups.data?.items?.length ?? 0

  function selectNavTab(nextTab) {
    if (nextTab !== 'verify' && scanningQr) setScanningQr(false)
    setShopTab(nextTab)
    if (shopId) {
      if (nextTab === 'stock' || nextTab === 'shop') void stock.refetch()
      if (nextTab === 'verify') void pickups.refetch()
      if (nextTab === 'stats') void analytics.refetch()
    }
    requestAnimationFrame(() => panelScroll.current?.scrollTo({ y: 0, animated: false }))
  }

  const refreshControl = (
    <RefreshControl
      refreshing={applications.isRefetching || stock.isRefetching || analytics.isRefetching || pickups.isRefetching}
      onRefresh={refreshShop}
      tintColor={color.acid}
      colors={[color.acid]}
    />
  )

  const feedbackBanners = <>
    {noticeText ? (
      <View style={styles.shopNoticeBox}>
        <Label accessibilityLiveRegion="polite" size={13} tone={color.acid} style={{ flex: 1 }}>{noticeText}</Label>
        <AnimatedPress pressScale={0.84} accessibilityRole="button" accessibilityLabel={t('closeTitleCase')} onPress={() => setNotice(null)}>
          <Label bold tone={color.muted}>✕</Label>
        </AnimatedPress>
      </View>
    ) : null}
    {lastCreatedDeal ? (
      <View style={styles.shopSectionCard}>
        <Label bold size={13} tone={color.acid}>{lastCreatedDeal.name}</Label>
        <View style={styles.recovery}>
          <Button primary onPress={() => setPosterDeal(lastCreatedDeal)}>{t('posterReadyBtn')}</Button>
          <Button onPress={() => setLastCreatedDeal(null)}>{t('closeTitleCase')}</Button>
        </View>
      </View>
    ) : null}
    {change.isError && <Label tone={color.orange} accessibilityLiveRegion="polite">
      {tMerchantError(lang, change.error.message) || t('mErrGeneric')}
    </Label>}
  </>

  if (showSetup || !shop) {
    return (
      <Panel
        scrollRef={panelScroll}
        refreshControl={refreshControl}
        footer={canShowCreateShop ? <>
          {(shopValidationText || registration.isError) && <Label size={12} tone={color.orange} accessibilityLiveRegion="polite">
            {shopValidationText || tMerchantError(lang, registration.error?.message) || t('shopCreateError')}
          </Label>}
          <Button primary disabled={busy} onPress={submitShop}>
            {registration.isPending
              ? (editingAddress ? t('updatingAddressUpper') : t('creatingShopUpper'))
              : (editingAddress ? t('saveAddressBtn') : t('submitShopBtn'))}
          </Button>
        </> : null}>
        <Masthead first="THE SHOP" second="DESK." outline />
        <OfflineBanner
          visible={connected && (applications.isError || stock.isError || billing.isError || analytics.isError || pickups.isError)}
          onRetry={refreshShop}
        />
        {!shop && (
          <View style={styles.recovery}>
            {languages.map(item => (
              <Button key={item.id} selected={lang === item.id} onPress={() => setLanguage(item.id)}>{item.label}</Button>
            ))}
          </View>
        )}
        <Label display size={34}>{t('shopDashboard')}</Label>
        {account.data && <Label tone={color.muted}>{t('signedInAs', { email: account.data.email })}</Label>}
        {applications.isPending && <Label tone={color.muted}>{t('loadingShops')}</Label>}
        {applications.isError && <Button onPress={() => applications.refetch()}>{t('retryLoadingShops')}</Button>}
        {feedbackBanners}
        {shop && (
          <Button disabled={busy} onPress={() => {
            registration.reset()
            setShopValidation(null)
            setEditingAddress(false)
            setSetup(false)
          }}>{t('backToShopBtn')}</Button>
        )}
        {showSetup && <View style={styles.form}>
          <Label display size={28}>{editingAddress ? t('editShopAddressTitle') : t('setupShopTitle')}</Label>
          {editingAddress && loadingEditAddress ? <Label size={12} tone={color.muted}>{t('loadingShops')}</Label> : null}
          {!editingAddress && features.isPending ? <Label>{t('checkingRegOptions')}</Label>
            : !editingAddress && features.isError ? <Button onPress={() => features.refetch()}>{t('retryRegOptions')}</Button>
            : <>
              {!editingAddress && field(shopFields[0], shopForm, (fn) => {
                editedShopFieldsRef.current.add('name')
                setShopForm(fn)
              })}
              <EntryField label={t(shopFields[1][1])} maxLength={shopFields[1][2]} keyboardType={shopFields[1][3]}
                value={shopForm.pin ?? ''} onChangeText={v => setShopField('pin', v)} />
              {rawPin.length === 6 && (
                <View style={styles.pinStatusBox}>
                  {pinLookup.loading && <Label size={12} tone={color.muted}>{t('pinLookupLoading', { pin: rawPin })}</Label>}
                  {!pinLookup.loading && !pinLookup.notFound && pinLookup.city ? (
                    <>
                      <Label size={12} bold tone={color.acid}>
                        {t('pinLookupFound', { pin: rawPin, place: [pinLookup.city, pinLookup.state].filter(Boolean).join(', ') })}
                      </Label>
                      {pinLookup.areas.length > 0 && (
                        <>
                          <Label size={11} tone={color.muted}>{t('pinAreaSuggestions', { pin: rawPin })}</Label>
                          <View style={styles.recovery}>
                            {pinLookup.areas.map(areaName => (
                              <Button key={areaName} selected={shopForm.area === areaName}
                                onPress={() => setShopField('area', areaName)}>{areaName}</Button>
                            ))}
                          </View>
                        </>
                      )}
                    </>
                  ) : null}
                  {!pinLookup.loading && pinLookup.notFound && (
                    <Label size={12} tone={color.orange}>{t('pinLookupNotFound', { pin: rawPin })}</Label>
                  )}
                </View>
              )}
              {/** @type {Array<['state' | 'district', string, boolean, string]>} */ ([
                ['state', t('stateUtLabel'), false, t('selectStatePlaceholder')],
                ['district', t('districtLabel'), !shopForm.state, t('selectDistrictPlaceholder')],
              ]).map(([key, label, disabled, placeholderText]) => (
                <View key={key} style={styles.fieldGroup}>
                  <Label bold size={12} tone={color.muted}>{label.toUpperCase()}</Label>
                  <AnimatedPress pressScale={0.985} disabledOpacity={0.5} accessibilityRole="button" accessibilityLabel={shopForm[key] || label}
                    accessibilityState={{ disabled, expanded: shopPicker === key }} disabled={disabled}
                    style={[styles.field, { justifyContent: 'center' }]} onPress={() => setShopPicker(key)}>
                    <Label tone={shopForm[key] ? color.input.text : color.input.hint}>
                      {shopForm[key] || (disabled ? t('selectStateFirst') : placeholderText)} ▾
                    </Label>
                  </AnimatedPress>
                </View>
              ))}
              {(editingAddress ? shopFields.slice(2, -1) : shopFields.slice(2)).map(([key, labelKey, maxLength, keyboardType]) => (
                <EntryField key={key} label={t(labelKey)} maxLength={maxLength} keyboardType={keyboardType}
                  value={shopForm[key] ?? ''} onChangeText={v => setShopField(key, v)} />
              ))}
              <View style={styles.pinStatusBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MapPin size={15} strokeWidth={1.8} color={pinCoords ? color.acid : color.muted} />
                  <Label bold size={12} tone={color.muted}>{t('shopPinLocationTitle')}</Label>
                </View>
                <Label size={12} tone={pinCoords ? color.acid : color.muted}>
                  {pinCoords
                    ? t(
                        pinCoords.source === 'gps' ? 'shopLocationGpsSet' : (pinCoords.source === 'pin' ? 'shopLocationPinSet' : 'shopLocationCustomPinSet'),
                        { lat: pinCoords.latitude.toFixed(4), lng: pinCoords.longitude.toFixed(4) },
                      )
                    : t('shopLocationNotSetYet')}
                </Label>
                <View style={styles.recovery}>
                  <View style={{ flex: 1 }}>
                    <Button disabled={busy || locatingGps} onPress={() => void requestCurrentLocation()}>
                      {locatingGps ? t('checkingBtn') : t('useMyGpsBtn')}
                    </Button>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button disabled={busy} selected={pinCoords?.source === 'map'} onPress={() => setPinPickerOpen(true)}>
                      {t('dragPinBtn')}
                    </Button>
                  </View>
                </View>
              </View>
              <View style={styles.pinStatusBox}>
                <Label bold size={12} tone={color.muted}>{t('shopTimingsLabel').toUpperCase()}</Label>
                <View style={styles.recovery}>
                  {/** @type {Array<['setupOpen' | 'setupClose', 'openTime' | 'closeTime', string]>} */ ([
                    ['setupOpen', 'openTime', 'shopOpensAtLabel'],
                    ['setupClose', 'closeTime', 'shopClosesAtLabel'],
                  ]).map(([pickerKey, fieldKey, labelKey]) => (
                    <View key={pickerKey} style={{ flex: 1, minWidth: 130, gap: 5 }}>
                      <Label bold size={11} tone={color.muted}>{t(labelKey).toUpperCase()}</Label>
                      <AnimatedPress pressScale={0.98} accessibilityRole="button" accessibilityLabel={t(labelKey)}
                        style={styles.pickerBtn} onPress={() => setShopTimePicker(pickerKey)}>
                        <Label tone={shopTimings[fieldKey] ? color.input.text : color.input.hint} style={{ flex: 1 }}>
                          {shopTimings[fieldKey] ? formatClockTime(shopTimings[fieldKey], lang) : t('tapToPickShopTime')}
                        </Label>
                        <AnimatedRotate active={shopTimePicker === pickerKey} deg={180}>
                          <Label bold size={12} tone={color.acid}>▾</Label>
                        </AnimatedRotate>
                      </AnimatedPress>
                    </View>
                  ))}
                </View>
              </View>
              {requiresChallenge && (
                <Button selected={Boolean(challengeToken)} onPress={() => setChallengeOpen(true)}>
                  {challengeToken ? t('humanityVerified') : t('verifyHumanity')}
                </Button>
              )}
              {!editingAddress && <>
                <Button onPress={openTerms}>{t('readShopkeeperTerms')}</Button>
                <Button selected={shopTerms} onPress={() => { setShopValidation(null); setShopTerms(value => !value) }}>
                  {shopTerms ? t('acceptedShopkeeperTerms') : t('acceptShopkeeperTerms')}
                </Button>
              </>}
            </>}
        </View>}
        {pinPickerOpen && (
          <ShopPinPickerSheet
            initialLat={pinCoords?.latitude ?? pinLookup.latitude ?? shop?.latitude}
            initialLng={pinCoords?.longitude ?? pinLookup.longitude ?? shop?.longitude}
            close={() => setPinPickerOpen(false)}
            onConfirm={coords => {
              editedShopFieldsRef.current.add('pinCoords')
              setPinCoords({ latitude: coords.latitude, longitude: coords.longitude, source: coords.source || 'map' })
              setPinPickerOpen(false)
            }}
          />
        )}
        {(shopTimePicker === 'setupOpen' || shopTimePicker === 'setupClose') && (
          <ShopTimePickerSheet
            title={t(shopTimePicker === 'setupOpen' ? 'shopOpensAtLabel' : 'shopClosesAtLabel')}
            value={(shopTimePicker === 'setupOpen' ? shopTimings.openTime : shopTimings.closeTime)
              || (shopTimePicker === 'setupOpen' ? '09:00' : '21:00')}
            close={() => setShopTimePicker(null)}
            onSelect={nextClock => {
              const isOpen = shopTimePicker === 'setupOpen'
              editedShopFieldsRef.current.add(isOpen ? 'openTime' : 'closeTime')
              setShopTimings(current => ({ ...current, [isOpen ? 'openTime' : 'closeTime']: nextClock }))
              setShopTimePicker(null)
            }}
          />
        )}
        {challengeOpen && features.data?.merchantChallengeSiteKey && (
          <TurnstileSheet siteKey={features.data.merchantChallengeSiteKey} close={() => setChallengeOpen(false)} onToken={setChallengeToken} />
        )}
        {!shop && <>
          <Button disabled={busy} onPress={() => { useShop.getState().setEntryRole(null); router.replace('/welcome') }}>{t('changeRole')}</Button>
          <Button disabled={busy || exit.isPending} onPress={() => exit.mutate()}>{t('signOut')}</Button>
        </>}
        {shopPicker && <Sheet title={shopPicker === 'state' ? t('stateUtPickerTitle') : t('districtPickerTitle')} close={() => setShopPicker(null)}>
          {(shopPicker === 'state' ? indiaStatesAndTerritories : indiaDistrictsByState[shopForm.state] ?? []).map(value =>
            <Button key={value} selected={shopForm[shopPicker] === value} onPress={() => {
              editedShopFieldsRef.current.add(shopPicker)
              if (shopPicker === 'state') editedShopFieldsRef.current.add('district')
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

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.shopHeader}>
        <BrandLockup compact />
        <Label size={11} bold tone={color.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
          {shop.name.toUpperCase()}
        </Label>
      </View>
      <OfflineBanner
        visible={connected && (applications.isError || stock.isError || billing.isError || analytics.isError || pickups.isError)}
        onRetry={refreshShop}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={panelScroll} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
          contentContainerStyle={[styles.scroll, { paddingTop: 16, paddingBottom: kbHeight > 0 ? 72 : 28 }]}>
          {feedbackBanners}
          <Animated.View key={shopTab} entering={reduced ? undefined : FadeIn.duration(180)}>

          {shopTab === 'list' && (() => {
            const validMoney = /^\d+(?:\.\d{1,2})?$/
            const priceOk = validMoney.test(listingForm.price?.trim() || '')
            const origOk = validMoney.test(listingForm.original?.trim() || '')
            const priceP = priceOk ? parseRupeesToPaise(listingForm.price) : 0
            const origP = origOk ? parseRupeesToPaise(listingForm.original) : 0
            const hasPair = origP > 0 && priceP > 0
            const discPct = hasPair ? Math.floor((100 * (origP - priceP)) / origP) : 0
            const bagTotalMrpP = bagItems.reduce((sum, item) => (
              item.mrp && validMoney.test(item.mrp) ? sum + item.qty * parseRupeesToPaise(item.mrp) : sum
            ), 0)
            return (
            <View style={styles.form}>
              <Label display size={34}>{t('listProduct')}</Label>
              {billing.data && (
                <View style={styles.shopSectionCard}>
                  <View style={styles.shopSectionHeader}>
                    <Label bold style={{ flex: 1 }}>{billing.data.pro ? t(proPlanSummaryKey(billing.data)) : t('freePaidSummary', { freeRemaining: billing.data.freeRemaining, credits: billing.data.credits })}</Label>
                    <AnimatedPress pressScale={0.92} accessibilityRole="button" onPress={() => selectNavTab('billing')}>
                      <Label size={12} bold tone={color.acid}>{t('shopNavBilling').toUpperCase()}</Label>
                    </AnimatedPress>
                  </View>
                </View>
              )}
              {billing.isError && <Button onPress={() => billing.refetch()}>{t('retryBilling')}</Button>}

              <VoiceListCard
                disabled={busy}
                onParseAudio={uri => parseVoiceListing(shopId, { audioUri: uri }).then(res => { applyVoiceParsed(res); return res })}
                onParseText={text => parseVoiceListing(shopId, { transcript: text }).then(res => { applyVoiceParsed(res); return res })}
              />
              {(draftBanner || hasDraftContent({ listingForm, bagItems, bagDraft, dietary, happyHourEnabled, photoUri })) && (
                <View style={[styles.shopSectionCard, { backgroundColor: color.purpleSurface }]}>
                  <View style={styles.shopSectionHeader}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Label bold size={12} tone={color.purple}>
                        {draftBanner ? t('draftRestoredTitle') : t('draftSavedPill')}
                      </Label>
                    </View>
                    <AnimatedPress
                      pressScale={0.93}
                      accessibilityRole="button"
                      onPress={() => {
                        hapticLight()
                        resetListingDraftFields({ keepKind: true })
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: color.panel }}
                    >
                      <Label bold size={11} tone={color.coral}>{t('draftDiscardBtn')}</Label>
                    </AnimatedPress>
                  </View>
                </View>
              )}

              <View style={styles.shopSectionCard} onLayout={event => { listingOffset.current = event.nativeEvent.layout.y }}>
                <Label size={12} bold tone={color.acid}>{t('listSec1Title')}</Label>
                <Label bold size={12} tone={color.muted}>{t('listingTypeUpper')}</Label>
                <View style={styles.recovery}>
                  {[['item', t('listingKindSingle')], ['surprise_bag', t('listingKindBag')]].map(([kind, title]) => (
                    <Button key={kind} selected={listingKind === kind} accent={kind === 'surprise_bag' ? 'purple' : 'lime'} onPress={() => {
                      setListingKind(kind)
                      if (kind === 'surprise_bag') {
                        setListingForm(current => ({
                          ...current,
                          name: current.name || t('surpriseBagDefaultName'),
                        }))
                      } else {
                        setListingForm(current => (
                          current.name === t('surpriseBagDefaultName')
                            ? { ...current, name: '' }
                            : current
                        ))
                      }
                    }}>{title}</Button>
                  ))}
                </View>
                <Label bold size={12} tone={color.muted}>{t('categoryUpper')}</Label>
                <View style={styles.recovery}>{categories.slice(1).map(value =>
                  <Button key={value} selected={category === value} onPress={() => setCategory(value)}>{tCategory(lang, value)}</Button>
                )}</View>
                {listingFields.slice(0, 2).map(item => field(item, listingForm, setListingForm))}

                {listingKind === 'surprise_bag' && (
                  <Animated.View entering={reduced ? undefined : FadeInDown.duration(200)} style={styles.pinStatusBox}>
                    <Label bold size={12} tone={color.purple}>{t('bagBuilderTitle')}</Label>
                    <Label size={12} tone={color.muted}>{t('bagBuilderSubtitle')}</Label>
                    <VoiceBagItemCard
                      disabled={busy}
                      onParseAudio={uri => parseVoiceListing(shopId, { audioUri: uri, mode: 'bag_items' }).then(res => { appendVoiceBagItems(res?.items); return res })}
                      onParseText={text => parseVoiceListing(shopId, { transcript: text, mode: 'bag_items' }).then(res => { appendVoiceBagItems(res?.items); return res })}
                    />
                    {bagItems.map(item => {
                      const itemMrp = item.mrp && validMoney.test(item.mrp) ? item.qty * parseRupeesToPaise(item.mrp) : 0
                      return (
                        <Animated.View key={item.id} entering={reduced ? undefined : FadeInDown.duration(180)} style={styles.bagItemCard}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Label bold size={13}>{item.qty} × {item.name}</Label>
                            {itemMrp > 0 && (
                              <Label size={11} tone={color.muted}>{t('bagItemWorthLabel', { amount: money(itemMrp) })}</Label>
                            )}
                          </View>
                          <AnimatedPress pressScale={0.82} accessibilityRole="button" accessibilityLabel={t('closeTitleCase')} onPress={() => removeBagItem(item.id)}>
                            <Label bold size={14} tone={color.orange}>✕</Label>
                          </AnimatedPress>
                        </Animated.View>
                      )
                    })}
                    <EntryField label={t('bagItemNamePlaceholder')} maxLength={60}
                      value={bagDraft.name} onChangeText={value => { setBagError(''); setBagDraft(d => ({ ...d, name: value })) }} />
                    <View style={styles.recovery}>
                      <View style={{ flex: 1, minWidth: 96 }}>
                        <EntryField label={t('bagItemQtyPlaceholder')} maxLength={2} keyboardType="number-pad"
                          value={bagDraft.qty} onChangeText={value => { setBagError(''); setBagDraft(d => ({ ...d, qty: value })) }} />
                      </View>
                      <View style={{ flex: 2, minWidth: 130 }}>
                        <EntryField label={t('bagItemMrpPlaceholder')} maxLength={8} keyboardType="decimal-pad"
                          value={bagDraft.mrp} onChangeText={value => { setBagError(''); setBagDraft(d => ({ ...d, mrp: value })) }} />
                      </View>
                    </View>
                    {bagError ? <Label size={12} tone={color.orange}>{bagError}</Label> : null}
                    <Button onPress={addBagItem}>{t('bagAddItemBtn')}</Button>
                    {bagTotalMrpP > 0 && (
                      <>
                        <Label size={12} bold tone={color.acid}>
                          {t('bagCombinedWorth', { worth: money(bagTotalMrpP) })}
                        </Label>
                        <Label size={11} tone={color.muted}>{t('bagDiscountRuleNotice')}</Label>
                      </>
                    )}
                  </Animated.View>
                )}
              </View>

              <View style={styles.shopSectionCard}>
                <Label size={12} bold tone={color.purple}>{t('listSec2Title')}</Label>
                {field(listingFields[3], listingForm, setListingForm)}
                {field(listingFields[2], listingForm, setListingForm)}
                {(() => {
                  const maxAllowedP = Math.floor((origP * 85) / 100)
                  if (origP >= 118 && (!hasPair || priceP >= origP || discPct < 15)) {
                    return (
                      <Label size={12} tone={hasPair ? color.orange : color.muted}>
                        {hasPair
                          ? t('discountPreviewLow', { max: money(maxAllowedP) })
                          : t('discountMaxPriceHint', { max: money(maxAllowedP) })}
                      </Label>
                    )
                  }
                  if (hasPair) {
                    return (
                      <Label size={12} tone={priceP >= origP ? color.orange : color.acid}>
                        {priceP >= origP
                          ? t('discountPreviewHigher')
                          : t('discountPreviewValid', { pct: discPct, saved: money(origP - priceP) })}
                      </Label>
                    )
                  }
                  return null
                })()}
                <View style={styles.fieldGroup}>
                  <Label bold size={12} tone={color.muted}>{t('fieldInventoryStock').toUpperCase()}</Label>
                  <View style={styles.stepperRow}>
                    <AnimatedPress pressScale={0.88} accessibilityRole="button" accessibilityLabel={t('minusOneStock')}
                      style={styles.stepperBtn} onPress={() => stepStock(-1)}>
                      <Label bold size={18}>−</Label>
                    </AnimatedPress>
                    <TextInput
                      accessibilityLabel={t('fieldInventoryStock')}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="1"
                      placeholderTextColor={color.input.hint}
                      selectionColor={color.input.accent}
                      style={[styles.field, { flex: 1, textAlign: 'center' }]}
                      value={listingForm.stock ?? ''}
                      onChangeText={value => setListingForm(current => ({ ...current, stock: value }))}
                    />
                    <AnimatedPress pressScale={0.88} accessibilityRole="button" accessibilityLabel={t('plusOneStock')}
                      style={[styles.stepperBtn]} onPress={() => stepStock(1)}>
                      <Label bold size={18}>+</Label>
                    </AnimatedPress>
                  </View>
                </View>
                <View style={styles.pinStatusBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Zap size={14} color={color.coral} />
                    <Label bold size={12} tone={color.coral}>{t('happyHourFieldTitle')}</Label>
                  </View>
                  <Label size={12} tone={color.muted}>{t('happyHourFieldSub')}</Label>
                  <Button selected={happyHourEnabled} accent="coral" onPress={() => setHappyHourEnabled(v => !v)}>
                    {happyHourEnabled
                      ? t('happyHourEnabledToggle', {
                          pct: happyHourPctValid ? happyHourExtraPct : 15,
                          lead: happyHourLeadValid ? formatHappyHourLead(happyHourLeadMins) : '1h',
                        })
                      : t('happyHourEnableToggle')}
                  </Button>
                  {happyHourEnabled && (
                    <View style={{ gap: 10 }}>
                      <Label bold size={11} tone={color.muted}>{t('happyHourExtraLabel')}</Label>
                      <View style={styles.recovery}>
                        {[15, 20, 25, 30].map(pct => (
                          <Button key={pct} selected={happyHourExtraPct === pct} accent="coral" onPress={() => setHappyHourPctText(String(pct))}>
                            −{pct}%
                          </Button>
                        ))}
                      </View>
                      <View style={styles.stockStepRow}>
                        <TextInput
                          accessibilityLabel={t('happyHourExtraLabel')}
                          keyboardType="number-pad"
                          maxLength={2}
                          placeholder={t('happyHourCustomPlaceholder')}
                          placeholderTextColor={color.input.hint}
                          selectionColor={color.input.accent}
                          style={[styles.field, { flex: 1 }]}
                          value={happyHourPctText}
                          onChangeText={val => setHappyHourPctText(val.replace(/\D/g, '').slice(0, 2))}
                        />
                        <Label bold size={16} tone={color.coral}>% extra</Label>
                      </View>
                      {!happyHourPctValid ? (
                        <Label size={11} tone={color.orange}>{t('happyHourPctRangeError')}</Label>
                      ) : hasPair && priceP >= 100 && priceP < origP ? (
                        <Label size={11} tone={color.acid}>
                          {t('happyHourFinalPricePreview', {
                            from: money(priceP),
                            to: money(Math.max(100, Math.min(Math.round((priceP * (100 - happyHourExtraPct)) / 100), Math.floor((origP * 85) / 100)))),
                          })}
                        </Label>
                      ) : null}

                      <Label bold size={11} tone={color.muted}>{t('happyHourTimeLabel')}</Label>
                      <View style={styles.recovery}>
                        {happyHourTimePresets.map(([label, hrsVal]) => (
                          <Button key={label} selected={happyHourHoursText.trim() === hrsVal} accent="purple"
                            onPress={() => setHappyHourHoursText(hrsVal)}>
                            {label}
                          </Button>
                        ))}
                      </View>
                      <View style={styles.stockStepRow}>
                        <TextInput
                          accessibilityLabel={t('happyHourTimeLabel')}
                          keyboardType="decimal-pad"
                          maxLength={5}
                          placeholder={t('happyHourTimePlaceholder')}
                          placeholderTextColor={color.input.hint}
                          selectionColor={color.input.accent}
                          style={[styles.field, { flex: 1 }]}
                          value={happyHourHoursText}
                          onChangeText={val => setHappyHourHoursText(val.replace(/[^0-9.]/g, '').slice(0, 5))}
                        />
                        <Label bold size={14} tone={color.purple}>hrs (≤ 2d)</Label>
                      </View>
                      {!happyHourLeadValid ? (
                        <Label size={11} tone={color.orange}>{t('happyHourTimeRangeError')}</Label>
                      ) : Number.isFinite(parseIstInput(listingForm.dateAt)) ? (
                        <Label size={11} tone={color.purple}>
                          {t('happyHourTriggerPreview', {
                            when: formatIstDateDisplay(formatIstInput(parseIstInput(listingForm.dateAt) - happyHourLeadMins * 60_000), lang, t) || formatIstInput(parseIstInput(listingForm.dateAt) - happyHourLeadMins * 60_000),
                            lead: formatHappyHourLead(happyHourLeadMins),
                          })}
                        </Label>
                      ) : null}
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.shopSectionCard}>
                <Label size={12} bold tone={color.coral}>{t('listSec3Title')}</Label>
                <Label bold size={12} tone={color.muted}>{t('shopTimingsLabel').toUpperCase()}</Label>
                <View style={styles.recovery}>
                  {/** @type {Array<['shopOpen' | 'shopClose', 'openTime' | 'closeTime', string]>} */ ([
                    ['shopOpen', 'openTime', 'shopOpensAtLabel'],
                    ['shopClose', 'closeTime', 'shopClosesAtLabel'],
                  ]).map(([pickerKey, fieldKey, labelKey]) => (
                    <View key={pickerKey} style={{ flex: 1, minWidth: 130, gap: 5 }}>
                      <Label bold size={11} tone={color.muted}>{t(labelKey).toUpperCase()}</Label>
                      <AnimatedPress pressScale={0.985} accessibilityRole="button" accessibilityLabel={t(labelKey)}
                        style={styles.pickerBtn} onPress={() => setShopTimePicker(pickerKey)}>
                        <Label tone={shopTimings[fieldKey] ? color.input.text : color.input.hint} style={{ flex: 1 }}>
                          {shopTimings[fieldKey] ? formatClockTime(shopTimings[fieldKey], lang) : t('tapToPickShopTime')}
                        </Label>
                        <AnimatedRotate active={shopTimePicker === pickerKey} deg={180}>
                          <Label bold size={12} tone={color.purple}>▾</Label>
                        </AnimatedRotate>
                      </AnimatedPress>
                    </View>
                  ))}
                </View>
                <Label bold size={12} tone={color.muted}>{t('dateTypeUpper')}</Label>
                <View style={styles.recovery}>{['Use by', 'Best before'].map(value =>
                  <Button key={value} selected={dateType === value} accent="coral" onPress={() => setDateType(value)}>{tDateType(lang, value)}</Button>
                )}</View>
                {(() => {
                  const formatted = formatIstDateDisplay(listingForm.dateAt, lang, t)
                  return (
                    <View style={styles.fieldGroup}>
                      <Label bold size={12} tone={color.muted}>{t('fieldExpiryAt').toUpperCase()}</Label>
                      <AnimatedPress pressScale={0.985} accessibilityRole="button" accessibilityLabel={t('fieldExpiryAt')}
                        style={styles.pickerBtn} onPress={() => setDatePickerField('dateAt')}>
                        <Label tone={formatted ? color.input.text : color.input.hint} style={{ flex: 1 }}>
                          {formatted || t('dtTapToPickDate')}
                        </Label>
                        <AnimatedRotate active={datePickerField === 'dateAt'} deg={180}>
                          <Label bold size={12} tone={color.coral}>▾</Label>
                        </AnimatedRotate>
                      </AnimatedPress>
                    </View>
                  )
                })()}
              </View>

              <View style={styles.shopSectionCard}>
                <Label size={12} bold tone={color.purple}>{t('listSec4Title')}</Label>
                <View style={styles.recovery}>
                  <Button onPress={() => void pickPhoto(uri => setPhotoUri(uri))}>
                    {photoUri ? t('changePhoto') : t('addPhoto')}
                  </Button>
                  {photoUri ? <Button onPress={() => setPhotoUri('')}>{t('removePhoto')}</Button> : null}
                </View>
                {photoUri ? (
                  <View style={{ gap: 6 }}>
                    <Image source={{ uri: photoUri }} style={{ width: '100%', height: 150, borderRadius: 12 }} resizeMode="cover" />
                    <Label size={11} tone={color.acid}>{t('photoSelected')}</Label>
                  </View>
                ) : null}
                <Label bold size={12} tone={hasRequiredDietaryTag(dietary) ? color.muted : color.coral}>{t('dietaryTagsUpper')}</Label>
                <View style={styles.recovery}>
                  {dietaryOptions.map(option => (
                    <Button key={option.id} selected={dietary.includes(option.id)} accent="purple"
                      onPress={() => setDietary(current => toggleDietaryList(current, option.id))}>{tDietary(lang, option.id)}</Button>
                  ))}
                </View>
                <Label bold size={12} tone={color.muted}>{t('allergensUpper')}</Label>
                <View style={styles.recovery}>
                  {allergenOptions.map(option => (
                    <Button key={option.id} selected={dietary.includes(option.id)} accent="coral"
                      onPress={() => setDietary(current => toggleDietaryList(current, option.id))}>{tDietary(lang, option.id)}</Button>
                  ))}
                </View>
                {listingFields.slice(6).map(item => field(item, listingForm, setListingForm))}
              </View>

              <View style={styles.shopSectionCard}>
                <Label size={12} bold tone={color.acid}>{t('listSec5Title')}</Label>
                <Button selected={showContact} onPress={() => setShowContact(value => !value)}>
                  {showContact ? t('showContactOnDeal') : t('hideContactOnDeal')}
                </Button>
                <Button onPress={openTerms}>{t('readListingTerms')}</Button>
                <Button selected={listingTerms} onPress={() => setListingTerms(value => !value)}>
                  {listingTerms ? t('acceptedListingTerms') : t('acceptListingTerms')}
                </Button>
                {(() => {
                  const inlineError = resolveMsg(t, listingSubmitError)
                  if (inlineError) {
                    return <Label size={13} bold accessibilityLiveRegion="polite" tone={color.orange}>{inlineError}</Label>
                  }
                  return <>
                    {(!shopTimings.openTime || !shopTimings.closeTime) && (
                      <Label size={12} tone={color.orange}>{t('shopTimingsRequiredError')}</Label>
                    )}
                    {listingKind === 'surprise_bag' && bagItems.length === 0 && (
                      <Label size={12} tone={color.orange}>{t('bagRequiresItemError')}</Label>
                    )}
                    {!hasRequiredDietaryTag(dietary) && (
                      <Label size={12} tone={color.orange}>{t('errMissingDietary')}</Label>
                    )}
                    {!listingTerms && (
                      <Label size={12} tone={color.muted}>{t('acceptTermsBeforeListing')}</Label>
                    )}
                  </>
                })()}
                <Button primary disabled={busy} onPress={submitListing}>
                  {busy ? t('submittingUpper') : t('submitReview')}
                </Button>
              </View>
            </View>
            )
          })()}

          {shopTab === 'verify' && (
            <View style={styles.form}>
              <Label display size={34}>{t('verifyPickup')}</Label>
              {verifyCelebration && (
                <VerifyCollectedBanner
                  celebration={verifyCelebration}
                  streakCount={verifyStreak}
                  onDismiss={() => setVerifyCelebration(null)}
                />
              )}
              {verifyPreview && (
                <VerifyHandoverCard
                  preview={verifyPreview}
                  stockItems={stock.data?.items ?? []}
                  money={money}
                  collecting={change.isPending}
                  streakCount={verifyStreak}
                  onCollectAndNext={() => {
                    scanNextAfterRedeemRef.current = true
                    setNotice(null)
                    change.mutate({ path: '/pickups/redeem', body: { code: verifyPreview.code } })
                  }}
                  onCollectOnly={() => {
                    scanNextAfterRedeemRef.current = false
                    setNotice(null)
                    change.mutate({ path: '/pickups/redeem', body: { code: verifyPreview.code } })
                  }}
                  onDismiss={() => {
                    setVerifyPreview(null)
                    setVerifyErrorMsg('')
                    setScanningQr(true)
                  }}
                />
              )}
              <Animated.View style={[styles.shopSectionCard, verifyShakeStyle]}>
                <EntryField
                  label={t('pickupCodeFieldLabel')}
                  value={pickupCode}
                  onChangeText={value => {
                    setPickupCode(value)
                    if (verifyErrorMsg) setVerifyErrorMsg('')
                  }}
                  maxLength={64}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                {pickupCode.trim().length > 0 && !/^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i.test(pickupCode.trim()) && (
                  <Label size={12} tone={color.orange}>{t('pickupCodeHint')}</Label>
                )}
                {verifyErrorMsg ? (
                  <Label bold size={13} tone={color.coral} accessibilityLiveRegion="polite">{verifyErrorMsg}</Label>
                ) : null}
                <View style={styles.recovery}>
                  <View style={{ flex: 1 }}>
                    <Button primary disabled={busy || !/^([2-9A-HJ-NP-Z]{6}|[a-f0-9]{64})$/i.test(pickupCode.trim())} onPress={() => {
                      Keyboard.dismiss()
                      setNotice(null)
                      setVerifyErrorMsg('')
                      const code = pickupCode.trim()
                      const normalized = code.length === 6 ? code.toUpperCase() : code.toLowerCase()
                      previewPickup.mutate(normalized)
                    }}>
                      {previewPickup.isPending ? t('verifyCheckingCode') : t('redeemPickup')}
                    </Button>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button selected={scanningQr} accent="purple" disabled={busy} onPress={() => {
                      setVerifyErrorMsg('')
                      setScanningQr(value => !value)
                    }}>
                      {scanningQr ? t('closeCamera') : t('scanQr')}
                    </Button>
                  </View>
                </View>
                {scanningQr && <QrScanner
                  onClose={() => setScanningQr(false)}
                  onScan={code => {
                    setScanningQr(false)
                    setPickupCode(code)
                    setNotice(null)
                    setVerifyErrorMsg('')
                    previewPickup.mutate(code)
                  }}
                />}
              </Animated.View>
              <Label bold size={12} tone={color.muted}>{t('upcomingPickups')} ({upcomingCount})</Label>
              {pickups.isPending && <StockListSkeleton count={2} compact />}
              {pickups.isError && <Button onPress={() => pickups.refetch()}>{t('retryNow')}</Button>}
              {pickups.data?.items?.length === 0 && <Label size={12} tone={color.muted}>{t('noUpcomingPickups')}</Label>}
              {pickups.data?.items?.map(p => {
                const mins = Math.max(1, Math.ceil((p.expiresAt - Date.now()) / 60_000))
                return (
                  <View key={p.id} style={styles.shopSectionCard}>
                    <Label bold size={14}>
                      {p.items.map(line => `${line.quantity} × ${line.name}`).join(', ')}
                    </Label>
                    <Label size={12} tone={color.coral}>
                      {t('pickupExpiresInMin', {
                        price: money(p.totalPaise),
                        mins,
                        hint: p.pickupHint ? t('pickupCodeShortHint', { code: p.pickupHint }) : '',
                      })}
                    </Label>
                  </View>
                )
              })}
            </View>
          )}

          {shopTab === 'stock' && (() => {
            const nowMs = Date.now()
            const allItems = stock.data?.items ?? []
            const isLiveItem = item => !item.suspended && item.moderationStatus === 'approved' && item.stock > 0 && item.pickupUntil > nowMs
            const liveCount = allItems.filter(isLiveItem).length
            const offCount = allItems.length - liveCount
            const expiringSoonCount = allItems.filter(item => isLiveItem(item) && item.pickupUntil <= nowMs + 12 * 3_600_000).length
            const expiredOrEmptyOpenCount = allItems.filter(item => !item.suspended && (item.pickupUntil <= nowMs || item.stock <= 0)).length
            const remainingOpenCount = allItems.filter(item => !item.suspended && item.moderationStatus !== 'rejected').length
            const visibleItems = stockFilter === 'live'
              ? allItems.filter(isLiveItem)
              : stockFilter === 'off'
                ? allItems.filter(item => !isLiveItem(item))
                : allItems
            return (
              <View style={styles.form}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <Label display size={34} style={{ flex: 1 }}>{t('inventory')}</Label>
                  <Button primary onPress={() => selectNavTab('list')}>{t('listNewShort')}</Button>
                </View>
                {allItems.length > 0 && (
                  <View style={styles.recovery}>
                    <Button selected={stockFilter === 'all'} accent="purple" onPress={() => setStockFilter('all')}>
                      {t('stockFilterAll', { count: allItems.length })}
                    </Button>
                    <Button selected={stockFilter === 'live'} accent="lime" onPress={() => setStockFilter('live')}>
                      {t('stockFilterLive', { count: liveCount })}
                    </Button>
                    <Button selected={stockFilter === 'off'} accent="coral" onPress={() => setStockFilter('off')}>
                      {t('stockFilterOff', { count: offCount })}
                    </Button>
                  </View>
                )}
                {allItems.length > 0 && (remainingOpenCount > 0 || expiringSoonCount > 0) && (
                  <View style={styles.shopSectionCard}>
                    <Label bold size={11} tone={color.coral}>{t('closingTimeTitle')}</Label>
                    <Label size={12} tone={color.muted}>
                      {t('closingTimeSub', { live: liveCount, expiring: expiringSoonCount, expired: expiredOrEmptyOpenCount })}
                    </Label>
                    <Label size={11} tone={color.acid}>{t('closingTimeHoldHint')}</Label>
                    <View style={{ gap: 8 }}>
                      {remainingOpenCount > 0 && (
                        <HoldToActivateButton
                          accent="coral"
                          disabled={busy}
                          onActivate={() => change.mutate({ path: '/batches/bulk-close-out', body: { action: 'sold_out_all' } })}
                        >
                          {t('bulkSoldOutBtn', { count: remainingOpenCount })}
                        </HoldToActivateButton>
                      )}
                      {expiredOrEmptyOpenCount > 0 && (
                        <HoldToActivateButton
                          accent="purple"
                          disabled={busy}
                          onActivate={() => change.mutate({ path: '/batches/bulk-close-out', body: { action: 'clear_expired' } })}
                        >
                          {t('bulkClearExpiredBtn', { count: expiredOrEmptyOpenCount })}
                        </HoldToActivateButton>
                      )}
                      {expiringSoonCount > 0 && (
                        <HoldToActivateButton
                          accent="lime"
                          disabled={busy}
                          onActivate={() => change.mutate({ path: '/batches/bulk-close-out', body: { action: 'extend_expiring' } })}
                        >
                          {t('bulkExtendExpiringBtn', { count: expiringSoonCount })}
                        </HoldToActivateButton>
                      )}
                    </View>
                  </View>
                )}
                {stock.isPending && <StockListSkeleton count={3} />}
                {stock.isError && <Button onPress={() => stock.refetch()}>{t('retryInventory')}</Button>}
                {!stock.isPending && allItems.length === 0 && (
                  <View style={styles.shopSectionCard}>
                    <Label tone={color.muted}>{t('noProductsListedYet')}</Label>
                  </View>
                )}
                {allItems.length > 0 && visibleItems.length === 0 && (
                  <View style={styles.shopSectionCard}>
                    <Label tone={color.muted}>{t('noFilteredStock')}</Label>
                  </View>
                )}
                {visibleItems.map(item => {
                  const expired = item.pickupUntil <= nowMs
                  const live = isLiveItem(item)
                  const outOfStock = item.stock <= 0
                  const statusLabel = live
                    ? t('statusLive')
                    : outOfStock
                      ? t('statusOutOfStock')
                      : item.suspended
                        ? t('statusUnlisted')
                        : expired
                          ? t('statusExpired')
                          : tModeration(lang, item.moderationStatus, item.suspended)
                  const statusBg = live ? color.accentSurface : expired ? color.dangerSurface : color.coralSurface
                  const statusTone = live ? color.acid : expired ? color.orange : color.coral
                  const pct = savingsPercent(item)
                  const maxDiscountedPaise = Math.floor(((item.originalPaise ?? 0) * 85) / 100)
                  const costEditing = editingCostId === item.id
                  const costDraftRaw = costDrafts[item.id] ?? formatPaiseInput(item.pricePaise)
                  const costValidFormat = /^\d+(?:\.\d{1,2})?$/.test(costDraftRaw.trim())
                  const costPaise = costValidFormat ? parseRupeesToPaise(costDraftRaw.trim()) : 0
                  const costValidMin = costPaise >= 100
                  const costMeetsMinDiscount = costValidMin && item.originalPaise > costPaise && 100 * (item.originalPaise - costPaise) >= 15 * item.originalPaise
                  const canSaveCost = costValidFormat && costMeetsMinDiscount && costPaise !== item.pricePaise
                  const previewDiscountPct = costMeetsMinDiscount ? Math.floor((100 * (item.originalPaise - costPaise)) / item.originalPaise) : 0
                  const canAdjustStock = !item.suspended && item.moderationStatus !== 'rejected' && !expired
                  const draftRaw = stockDrafts[item.id] ?? String(item.stock)
                  const draftValid = /^\d{1,4}$/.test(draftRaw.trim())
                  const draftVal = draftValid ? Number(draftRaw.trim()) : -1
                  const canSaveExact = draftValid && draftVal >= 0 && draftVal <= 9999 && draftVal !== item.stock
                  return (
                    <View key={item.id} style={styles.shopSectionCard}>
                      <View style={styles.stockItemHead}>
                        <View style={styles.stockThumb}>
                          <ProductImage deal={item} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Label bold size={16} numberOfLines={2}>
                            {item.name}
                            {item.listingKind === 'surprise_bag' ? <Label bold size={12} tone={color.purple}>{` · ${t('listingKindBag')}`}</Label> : null}
                          </Label>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                            <Label bold size={15} tone={color.acid}>{money(item.pricePaise)}</Label>
                            {item.originalPaise > item.pricePaise && (
                              <Label size={12} tone={color.muted} style={{ textDecorationLine: 'line-through' }}>{money(item.originalPaise)}</Label>
                            )}
                            {pct > 0 && <Label bold size={11} tone={color.purple}>{`-${pct}%`}</Label>}
                            <Label size={12} tone={color.muted}>{`· ${item.stock} ${t('stockLabelShort').toLowerCase()}`}</Label>
                          </View>
                          <Label size={12} tone={color.muted}>
                            {`${tCategory(lang, item.category)}${item.dietary?.length ? ` · ${item.dietary.map(tag => tDietary(lang, tag)).join(', ')}` : ''}`}
                          </Label>
                          {Boolean(item.happyHourTriggeredAt || item.happyHourEnabled) && (
                            <Label bold size={11} tone={color.coral}>
                              {item.happyHourTriggeredAt
                                ? t('happyHourTriggeredLine')
                                : t('happyHourScheduledBadge', {
                                    pct: item.happyHourExtraPct || 15,
                                    lead: formatHappyHourLead(item.happyHourLeadMins || 60),
                                  })}
                            </Label>
                          )}
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <View style={[styles.stockStatusPill, { backgroundColor: statusBg }]}>
                            <Label bold size={10} tone={statusTone}>{statusLabel}</Label>
                          </View>
                          {(pendingStockMap[item.id] ?? 0) > 0 && (
                            <View style={[styles.stockStatusPill, { backgroundColor: color.purpleSurface }]}>
                              <Label bold size={9} tone={color.purple}>{t('optimisticSavingBadge')}</Label>
                            </View>
                          )}
                        </View>
                      </View>

                      {canAdjustStock && (
                        <View style={styles.stockControlBox}>
                          <Label size={11} bold tone={color.muted}>{t('stockControlLabel')}</Label>
                          <View style={styles.stockStepRow}>
                            <AnimatedPress pressScale={0.94} disabled={item.stock <= 0} disabledOpacity={0.4}
                              style={styles.stockMiniBtn} accessibilityRole="button" accessibilityLabel="-5"
                              onPress={() => {
                                hapticLight()
                                change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { stock: Math.max(0, item.stock - 5) } })
                              }}>
                              <Label bold size={13}>−5</Label>
                            </AnimatedPress>
                            <AnimatedPress pressScale={0.94} disabled={item.stock <= 0} disabledOpacity={0.4}
                              style={styles.stockMiniBtn} accessibilityRole="button" accessibilityLabel="-1"
                              onPress={() => {
                                hapticLight()
                                change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { delta: -1 } })
                              }}>
                              <Label bold size={14}>−1</Label>
                            </AnimatedPress>
                            <TextInput
                              value={draftRaw}
                              onChangeText={val => setStockDrafts(current => ({ ...current, [item.id]: val.replace(/\D/g, '') }))}
                              keyboardType="number-pad"
                              maxLength={4}
                              accessibilityLabel={`${item.name} ${t('stockLabelShort')}`}
                              style={styles.stockInput}
                            />
                            <AnimatedPress pressScale={0.94} disabled={item.stock >= 9999} disabledOpacity={0.4}
                              style={styles.stockMiniBtn} accessibilityRole="button" accessibilityLabel="+1"
                              onPress={() => {
                                hapticLight()
                                change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { delta: 1 } })
                              }}>
                              <Label bold size={14}>+1</Label>
                            </AnimatedPress>
                            <AnimatedPress pressScale={0.94} disabled={item.stock >= 9999} disabledOpacity={0.4}
                              style={styles.stockMiniBtn} accessibilityRole="button" accessibilityLabel="+5"
                              onPress={() => {
                                hapticLight()
                                change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { stock: Math.min(9999, item.stock + 5) } })
                              }}>
                              <Label bold size={13}>+5</Label>
                            </AnimatedPress>
                            <AnimatedPress pressScale={0.94} disabled={busy || !canSaveExact} disabledOpacity={0.4}
                              style={[styles.stockMiniBtn, canSaveExact && { backgroundColor: accentFill }]}
                              accessibilityRole="button" accessibilityLabel={t('setStockBtn')}
                              onPress={() => change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { stock: draftVal } })}>
                              <Label bold size={12} tone={canSaveExact ? onAccent : color.muted}>{t('setStockBtn')}</Label>
                            </AnimatedPress>
                          </View>
                          {outOfStock && <Label size={11} tone={color.coral}>{t('stockZeroHiddenHint')}</Label>}
                        </View>
                      )}

                      {canAdjustStock && costEditing && (
                        <View style={styles.stockControlBox}>
                          <Label size={11} bold tone={color.muted}>
                            {t('editCostHeader', { mrp: money(item.originalPaise), max: money(maxDiscountedPaise) })}
                          </Label>
                          <View style={styles.stockStepRow}>
                            <Label bold size={16} tone={color.muted}>₹</Label>
                            <TextInput
                              value={costDraftRaw}
                              onChangeText={val => setCostDrafts(current => ({ ...current, [item.id]: val.replace(/[^0-9.]/g, '') }))}
                              keyboardType="decimal-pad"
                              maxLength={8}
                              accessibilityLabel={`${item.name} ${t('editCostBtn')}`}
                              style={[styles.stockInput, { flex: 1, textAlign: 'left', paddingHorizontal: 12 }]}
                            />
                            <AnimatedPress pressScale={0.94} disabled={busy || !canSaveCost} disabledOpacity={0.4}
                              style={[styles.stockMiniBtn, canSaveCost && { backgroundColor: accentFill }]}
                              accessibilityRole="button" accessibilityLabel={t('saveCostBtn')}
                              onPress={() => change.mutate({ path: '/batches/' + encodeURIComponent(item.id), method: 'PATCH', body: { pricePaise: costPaise } })}>
                              <Label bold size={12} tone={canSaveCost ? onAccent : color.muted}>{t('saveCostBtn')}</Label>
                            </AnimatedPress>
                            <AnimatedPress pressScale={0.94} disabled={busy} disabledOpacity={0.4}
                              style={styles.stockMiniBtn}
                              accessibilityRole="button" accessibilityLabel={t('cancelTitleCase')}
                              onPress={() => {
                                setEditingCostId(null)
                                setCostDrafts(current => {
                                  if (!(item.id in current)) return current
                                  const next = { ...current }
                                  delete next[item.id]
                                  return next
                                })
                              }}>
                              <Label bold size={12} tone={color.muted}>{t('cancelTitleCase')}</Label>
                            </AnimatedPress>
                          </View>
                          {(!costValidFormat || !costValidMin) ? (
                            <Label size={11} tone={color.orange}>{t('errEditCostInvalid')}</Label>
                          ) : !costMeetsMinDiscount ? (
                            <Label size={11} tone={color.orange}>{t('errEditCostMinDiscount', { max: money(maxDiscountedPaise) })}</Label>
                          ) : costPaise !== item.pricePaise ? (
                            <Label size={11} tone={color.acid}>
                              {t('editCostPreview', { pct: previewDiscountPct, saved: money(item.originalPaise - costPaise) })}
                            </Label>
                          ) : null}
                        </View>
                      )}

                      {canAdjustStock && editingHappyHourId === item.id && (() => {
                        const draft = happyHourDrafts[item.id] ?? {
                          pct: String(Number(item.happyHourExtraPct) >= 15 ? item.happyHourExtraPct : 15),
                          hours: formatHoursInputFromMins(item.happyHourLeadMins),
                        }
                        const hhVal = /^\d{1,2}$/.test(draft.pct.trim()) ? Number(draft.pct.trim()) : 0
                        const hhLeadVal = parseHappyHourHoursToMins(draft.hours)
                        const hhValid = hhVal >= 15 && hhVal <= 50
                        const hhLeadOk = hhLeadVal >= 15 && hhLeadVal <= 2880
                        const canSaveHh = hhValid && hhLeadOk
                        const hhPreviewP = hhValid
                          ? Math.max(100, Math.min(Math.round((item.pricePaise * (100 - hhVal)) / 100), maxDiscountedPaise || item.pricePaise))
                          : item.pricePaise
                        return (
                          <View style={styles.stockControlBox}>
                            <Label size={11} bold tone={color.coral}>{t('happyHourExtraLabel')}</Label>
                            <View style={styles.recovery}>
                              {[15, 20, 25, 30].map(p => (
                                <Button key={p} selected={hhVal === p} accent="coral"
                                  onPress={() => setHappyHourDrafts(current => ({ ...current, [item.id]: { ...draft, pct: String(p) } }))}>
                                  −{p}%
                                </Button>
                              ))}
                            </View>
                            <View style={styles.stockStepRow}>
                              <TextInput
                                value={draft.pct}
                                onChangeText={val => setHappyHourDrafts(current => ({ ...current, [item.id]: { ...draft, pct: val.replace(/\D/g, '').slice(0, 2) } }))}
                                keyboardType="number-pad"
                                maxLength={2}
                                placeholder={t('happyHourCustomPlaceholder')}
                                placeholderTextColor={color.input.hint}
                                accessibilityLabel={`${item.name} ${t('happyHourExtraLabel')}`}
                                style={[styles.stockInput, { flex: 1, textAlign: 'left', paddingHorizontal: 12 }]}
                              />
                              <Label bold size={14} tone={color.coral}>%</Label>
                            </View>

                            <Label size={11} bold tone={color.muted}>{t('happyHourTimeLabel')}</Label>
                            <View style={styles.recovery}>
                              {happyHourTimePresets.map(([label, hrsVal]) => (
                                <Button key={label} selected={draft.hours.trim() === hrsVal} accent="purple"
                                  onPress={() => setHappyHourDrafts(current => ({ ...current, [item.id]: { ...draft, hours: hrsVal } }))}>
                                  {label}
                                </Button>
                              ))}
                            </View>
                            <View style={styles.stockStepRow}>
                              <TextInput
                                value={draft.hours}
                                onChangeText={val => setHappyHourDrafts(current => ({ ...current, [item.id]: { ...draft, hours: val.replace(/[^0-9.]/g, '').slice(0, 5) } }))}
                                keyboardType="decimal-pad"
                                maxLength={5}
                                placeholder={t('happyHourTimePlaceholder')}
                                placeholderTextColor={color.input.hint}
                                accessibilityLabel={`${item.name} ${t('happyHourTimeLabel')}`}
                                style={[styles.stockInput, { flex: 1, textAlign: 'left', paddingHorizontal: 12 }]}
                              />
                              <Label bold size={13} tone={color.purple}>hrs (≤ 2d)</Label>
                              <AnimatedPress pressScale={0.94} disabled={busy || !canSaveHh} disabledOpacity={0.4}
                                style={[styles.stockMiniBtn, canSaveHh && { backgroundColor: accentFill }]}
                                accessibilityRole="button" accessibilityLabel={t('happyHourSaveBtn')}
                                onPress={() => change.mutate({
                                  path: '/batches/' + encodeURIComponent(item.id),
                                  method: 'PATCH',
                                  body: { happyHourEnabled: true, happyHourExtraPct: hhVal, happyHourLeadMins: hhLeadVal },
                                })}>
                                <Label bold size={12} tone={canSaveHh ? onAccent : color.muted}>{t('happyHourSaveBtn')}</Label>
                              </AnimatedPress>
                              {Boolean(item.happyHourEnabled) && (
                                <AnimatedPress pressScale={0.94} disabled={busy} disabledOpacity={0.4}
                                  style={styles.stockMiniBtn}
                                  accessibilityRole="button" accessibilityLabel={t('happyHourTurnOffBtn')}
                                  onPress={() => change.mutate({
                                    path: '/batches/' + encodeURIComponent(item.id),
                                    method: 'PATCH',
                                    body: { happyHourEnabled: false },
                                  })}>
                                  <Label bold size={12} tone={color.coral}>{t('happyHourTurnOffBtn')}</Label>
                                </AnimatedPress>
                              )}
                            </View>
                            {!hhValid ? (
                              <Label size={11} tone={color.orange}>{t('happyHourPctRangeError')}</Label>
                            ) : !hhLeadOk ? (
                              <Label size={11} tone={color.orange}>{t('happyHourTimeRangeError')}</Label>
                            ) : (
                              <Label size={11} tone={color.acid}>
                                {t('happyHourFinalPricePreview', { from: money(item.pricePaise), to: money(hhPreviewP) })} · {formatHappyHourLead(hhLeadVal)}
                              </Label>
                            )}
                          </View>
                        )
                      })()}

                      <View style={styles.recovery}>
                        {!item.suspended && item.moderationStatus !== 'rejected' && <>
                          {!expired && item.originalPaise > 0 && (
                            <Button selected={costEditing} accent="purple" disabled={busy}
                              onPress={() => {
                                if (costEditing) {
                                  setEditingCostId(null)
                                } else {
                                  setCostDrafts(current => ({ ...current, [item.id]: formatPaiseInput(item.pricePaise) }))
                                  setEditingCostId(item.id)
                                }
                              }}>{t('editCostBtn')}</Button>
                          )}
                          <Button disabled={busy}
                            onPress={() => void pickPhoto(async uri => {
                              setPhotoUploading(true)
                              try {
                                await uploadBatchImage(shopId, item.id, uri)
                                setNotice({ key: 'noticePhotoUploaded' })
                                void stock.refetch()
                                void client.invalidateQueries({ queryKey: ['deals'] })
                              } catch (imgErr) {
                                const e = /** @type {{ message?: string, reason?: string }} */ (imgErr)
                                void stock.refetch()
                                void client.invalidateQueries({ queryKey: ['deals'] })
                                if (e?.message === 'prohibited_image') {
                                  setNotice({ key: 'noticePhotoFlaggedSvg', vars: { reason: e.reason || 'harmful' } })
                                } else {
                                  setNotice({ key: 'noticePhotoFailed' })
                                }
                              } finally {
                                setPhotoUploading(false)
                              }
                            })}>{t(item.imagePath ? 'changePhoto' : 'addPhoto')}</Button>
                          {item.moderationStatus === 'pending' && <Button disabled={busy}
                            onPress={() => confirmAction(t('confirmWithdrawTitle'), t('confirmWithdrawMsg'), t('confirmWithdrawAction'), t('cancelTitleCase'),
                              () => change.mutate({ path: '/batches/' + encodeURIComponent(item.id) + '/withdraw' }))}>{t('withdraw')}</Button>}
                          <Button accent="purple" selected disabled={busy}
                            onPress={() => confirmAction(t('confirmUnlistTitle'), t('confirmUnlistMsg'), t('confirmUnlistAction'), t('cancelTitleCase'),
                              () => change.mutate({ path: '/batches/' + encodeURIComponent(item.id) + '/suspend' }))}>{t('unlistProduct')}</Button>
                          <Button accent="coral" selected disabled={busy}
                            onPress={() => confirmAction(t('confirmSoldOutTitle'), t('confirmSoldOutMsg'), t('confirmSoldOutAction'), t('cancelTitleCase'),
                              () => change.mutate({ path: '/batches/' + encodeURIComponent(item.id) + '/sold-out' }))}>{t('markSoldOut')}</Button>
                        </>}
                        {item.moderationStatus !== 'rejected' && (
                          <>
                            {!expired && !item.suspended && !item.happyHourTriggeredAt && (
                              <Button selected={Boolean(item.happyHourEnabled) || editingHappyHourId === item.id} accent="coral" disabled={busy}
                                onPress={() => {
                                  if (editingHappyHourId === item.id) {
                                    setEditingHappyHourId(null)
                                  } else {
                                    const currentPct = Number(item.happyHourExtraPct)
                                    setHappyHourDrafts(current => ({
                                      ...current,
                                      [item.id]: {
                                        pct: String(currentPct >= 15 && currentPct <= 50 ? currentPct : 15),
                                        hours: formatHoursInputFromMins(item.happyHourLeadMins),
                                      },
                                    }))
                                    setEditingHappyHourId(item.id)
                                  }
                                }}>
                                {item.happyHourEnabled
                                  ? t('happyHourStockToggleOn', { pct: item.happyHourExtraPct || 15, lead: formatHappyHourLead(item.happyHourLeadMins) })
                                  : t('happyHourStockToggleOff')}
                              </Button>
                            )}
                            <Button accent="lime" disabled={busy} onPress={() => setPosterDeal(item)}>
                              {t('posterBtnOpen')}
                            </Button>
                            <Button disabled={busy} onPress={() => duplicateBatch(item)}>{t('duplicateRelist')}</Button>
                          </>
                        )}
                      </View>
                    </View>
                  )
                })}
              </View>
            )
          })()}

          {shopTab === 'stats' && (
            <View style={styles.form}>
              <Label display size={34}>{t('analyticsSummaryTitle')}</Label>
              {analytics.isPending && <StatsGridSkeleton />}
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
                      <Label size={11} tone={color.muted}>{t('unitsRescuedCount', { count: analytics.data.unitsRescued })}</Label>
                    )}
                  </View>
                  <View style={styles.statCard}>
                    <Label size={11} bold tone={color.muted}>{t('cancelledExpiredLabel').toUpperCase()}</Label>
                    <Label display size={34} tone={color.coral}>{analytics.data.cancelledOrExpired}</Label>
                  </View>
                  <View style={styles.statCard}>
                    <Label size={11} bold tone={color.muted}>{t('peakRescueHourLabel').toUpperCase()}</Label>
                    <Label bold size={16} tone={analytics.data.peakRescueHour ? color.purple : color.muted}>
                      {analytics.data.peakRescueHour?.label ?? t('noPickupsYet')}
                    </Label>
                    {analytics.data.peakRescueHour && (
                      <Label size={11} tone={color.muted}>{t('collectedCountLabel', { count: analytics.data.peakRescueHour.count })}</Label>
                    )}
                  </View>
                </View>
              )}
            </View>
          )}

          {shopTab === 'billing' && (
            <BillingSection billing={billing} money={money} lang={lang}
              onOpenWebPortal={connected ? openWebBillingPortal : undefined}
              openingPortal={checkoutPlan === 'portal'} />
          )}

          {shopTab === 'shop' && (() => {
            const savedAddr = shop.address ?? savedShopAddresses?.[shopId] ?? {}
            const addrSummary = [savedAddr.shopNumber, savedAddr.street, savedAddr.area, savedAddr.city ?? shop.locality, savedAddr.state, savedAddr.pin].filter(Boolean).join(', ')
            const showOnRadar = shop.showOnRadar !== false && shop.address?.showOnRadar !== false
            const radarSub = !showOnRadar
              ? t('showOnRadarSubOff')
              : (shop.locationMatched === 0 ? t('showOnRadarSubNeedsPin') : t('showOnRadarSubOn'))
            const displayPhone = shop.phone || account.data?.phone || ''
            const initials = (shop.name || account.data?.name || account.data?.email || 'LC').slice(0, 2).toUpperCase()
            const hoursSubtitle = shopTimings.openTime && shopTimings.closeTime
              ? t('shopTimingsDisplay', { open: formatClockTime(shopTimings.openTime, lang), close: formatClockTime(shopTimings.closeTime, lang) })
              : t('shopTimingsNotSet')
            return (
              <View style={styles.form}>
                <View style={styles.shopSectionCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: accentFill, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Label bold size={18} tone={onAccent}>{initials}</Label>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Label display size={28} numberOfLines={2}>{shop.name}</Label>
                      {account.data && (
                        <Label size={12} tone={color.muted} numberOfLines={2}>
                          {account.data.name ? `${account.data.name} · ` : ''}{account.data.email}{displayPhone ? ` · ${displayPhone}` : ''}
                        </Label>
                      )}
                    </View>
                    <View style={{ gap: 4, alignItems: 'flex-end' }}>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: color.accentSurface }}>
                        <Label bold size={10} tone={color.acid}>{t('shopVerifiedChip')}</Label>
                      </View>
                      {account.data && (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: color.purpleSurface }}>
                          <Label bold size={10} tone={color.purple}>
                            {account.data.provider === 'google' ? t('providerGoogle') : t('providerEmail')}
                          </Label>
                        </View>
                      )}
                    </View>
                  </View>
                  <Label size={12} tone={color.muted}>
                    {t(shop.locationMatched === 0 ? 'shopStatusLocationPending' : 'shopStatusLocationMatched')}
                  </Label>
                </View>

                <ProfileSectionLabel>{t('shopSectionOverview')}</ProfileSectionLabel>
                <ProfileCard>
                  <ProfileRow
                    Icon={Edit}
                    subtitle={displayPhone ? t('editShopProfileSub', { name: shop.name, phone: displayPhone }) : shop.name}
                    onPress={() => {
                      hapticLight()
                      editShopProfile.reset()
                      setEditShopName(shop.name || '')
                      setEditShopPhone(displayPhone)
                      setShopProfileModal('shop_details')
                    }}
                  >
                    {t('editShopProfileBtn')}
                  </ProfileRow>
                  <ProfileRow
                    Icon={MapPin}
                    divided
                    subtitle={addrSummary || tLocality(lang, shop.locality)}
                    onPress={() => {
                      hapticLight()
                      openEditAddress()
                    }}
                  >
                    {t('editAddressBtn')}
                  </ProfileRow>
                  <ProfileRow
                    Icon={Clock}
                    divided
                    subtitle={hoursSubtitle}
                    onPress={() => {
                      hapticLight()
                      setShopTimePicker('shopOpen')
                    }}
                  >
                    {t('editShopTimingsBtn')}
                  </ProfileRow>
                  <ProfileRow
                    Icon={Package}
                    divided
                    detail={stock.data?.items ? String(stock.data.items.length) : undefined}
                    onPress={() => selectNavTab('stock')}
                  >
                    {t('inventory')}
                  </ProfileRow>
                </ProfileCard>

                <View style={styles.shopSectionCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Label bold size={14}>{t('showOnRadarLabel')}</Label>
                      <Label size={12} tone={showOnRadar && shop.locationMatched === 0 ? color.orange : color.muted}>{radarSub}</Label>
                    </View>
                    <Switch
                      accessibilityLabel={t('showOnRadarLabel')}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: showOnRadar }}
                      disabled={busy}
                      value={showOnRadar}
                      onValueChange={nextVal => {
                        setNotice(null)
                        change.mutate({ path: '/radar', method: 'PATCH', body: { showOnRadar: Boolean(nextVal) } })
                      }}
                      trackColor={{ false: color.buttonFill, true: color.acid }}
                      thumbColor={showOnRadar ? onAccent : color.text}
                    />
                  </View>
                  {shop.locationMatched === 0 && (
                    <Button accent="purple" disabled={busy} onPress={() => change.mutate({ path: '/location' })}>
                      {t('retryAddressMatchBtn')}
                    </Button>
                  )}
                </View>

                <ProfileSectionLabel>{t('shopSectionShops')}</ProfileSectionLabel>
                <View style={styles.shopSectionCard}>
                  {shops.length > 1 && <View style={styles.recovery}>{shops.map(item =>
                    <Button key={item.shopId} selected={shopId === item.shopId} accent="lime" disabled={busy} onPress={() => {
                      setSelectedShop(item.shopId)
                      setListingForm({ stock: '1' })
                      setListingSubmitError(null)
                      setBagItems([])
                      setBagDraft({ name: '', qty: '1', mrp: '' })
                      setBagError('')
                      setDatePickerField(null)
                      setListingTerms(false)
                      setShowContact(true)
                      setListingKind('item')
                      setDietary([])
                      setCategory('Bakery')
                      setDateType('Use by')
                      setPickupCode('')
                      setScanningQr(false)
                      change.reset()
                      setNotice(null)
                    }}>{item.name}</Button>
                  )}</View>}
                  <Button accent="purple" selected disabled={busy} onPress={() => {
                    registration.reset()
                    setShopValidation(null)
                    setShopForm({})
                    setShopTimings({ openTime: '', closeTime: '' })
                    setPinCoords(null)
                    lastAutoPinRef.current = ''
                    setEditingAddress(false)
                    setSetup(true)
                  }}>{t('addAnotherShopBtn')}</Button>
                </View>

                <ProfileSectionLabel>{t('shopSectionPlan')}</ProfileSectionLabel>
                <View style={styles.shopSectionCard}>
                  {billing.isPending && <Label tone={color.muted}>{t('loadingShops')}</Label>}
                  {billing.isError && <Button onPress={() => billing.refetch()}>{t('retryBilling')}</Button>}
                  {billing.data && <>
                    <Label bold>{billing.data.pro ? t(proPlanSummaryKey(billing.data)) : t('freePaidSummary', { freeRemaining: billing.data.freeRemaining, credits: billing.data.credits })}</Label>
                    <Label tone={color.muted}>{t('billingRatesSummary', {
                      monthly: money(billing.data.plans.monthly.pricePaise),
                      yearly: money(billing.data.plans.yearly.pricePaise),
                      item: money(billing.data.plans.item.pricePaise),
                    })}</Label>
                    <Button primary onPress={() => selectNavTab('billing')}>{t('openBillingTabBtn')}</Button>
                  </>}
                </View>

                <ProfileSectionLabel>{t('preferencesTitle')}</ProfileSectionLabel>
                <View style={styles.shopSectionCard}>
                  <Label bold>{t('languageLabel')}</Label>
                  <View style={styles.recovery}>
                    {languages.map(item => (
                      <Button key={item.id} selected={lang === item.id} accent="lime" onPress={() => setLanguage(item.id)}>{item.label}</Button>
                    ))}
                  </View>
                  <Label bold>{t('appearanceLabel')}</Label>
                  <View style={styles.recovery}>
                    {Object.entries(shopAppearanceKeys).map(([value, key]) => (
                      <Button key={value} selected={appearance === value} accent="purple" onPress={() => setAppearance(value)}>{t(key)}</Button>
                    ))}
                  </View>
                  <Button onPress={openTerms}>{t('readShopkeeperTerms')}</Button>
                  <Button onPress={openPrivacy}>{t('privacyPolicyReadBtn')}</Button>
                </View>

                <ProfileSectionLabel>{t('accountSecurityTitle')}</ProfileSectionLabel>
                <ProfileCard>
                  {account.data && (
                    <ProfileRow
                      Icon={Edit}
                      subtitle={t('editOwnerProfileSub')}
                      onPress={() => {
                        hapticLight()
                        editOwnerProfile.reset()
                        setOwnerEditName(account.data?.name || '')
                        setOwnerEditPhone(account.data?.phone || shop.phone || '')
                        setShopProfileModal('owner_profile')
                      }}
                    >
                      {t('editProfileBtn')}
                    </ProfileRow>
                  )}
                  {account.data && account.data.provider !== 'google' && features.data?.emailAuth && (
                    <ProfileRow
                      Icon={Key}
                      divided
                      subtitle={t('resetPasswordSub')}
                      onPress={() => {
                        hapticLight()
                        changeShopPassword.reset()
                        setShopProfileModal('change_password')
                      }}
                    >
                      {t('resetPasswordBtn')}
                    </ProfileRow>
                  )}
                  <ProfileRow
                    Icon={ShoppingBag}
                    divided={Boolean(account.data)}
                    detail={t('changeDetailBadge')}
                    subtitle={t('switchToShopperRoleSub')}
                    onPress={() => {
                      hapticLight()
                      useShop.getState().setEntryRole('customer')
                      router.replace('/(market)')
                    }}
                  >
                    {t('changeRole')}
                  </ProfileRow>
                  <ProfileRow
                    Icon={LogOut}
                    divided
                    disabled={busy || exit.isPending}
                    subtitle={t('signOutSub')}
                    onPress={() => {
                      hapticLight()
                      exit.mutate()
                    }}
                  >
                    {exit.isPending ? t('signingOutBtn') : t('signOut')}
                  </ProfileRow>
                </ProfileCard>

                {account.data && (
                  <ProfileRow
                    Icon={Trash}
                    destructive
                    disabled={busy || removeAccount.isPending}
                    onPress={() => {
                      hapticLight()
                      removeAccount.reset()
                      setDeletePassword('')
                      setDeleteConfirm('')
                      setShopProfileModal('delete_account')
                    }}
                  >
                    {t('deleteAccountBtn')}
                  </ProfileRow>
                )}
              </View>
            )
          })()}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {datePickerField === 'dateAt' && (
        <ExpiryCalendarSheet
          title={t('fieldExpiryAt')}
          value={listingForm.dateAt ?? ''}
          close={() => setDatePickerField(null)}
          onSelect={nextVal => {
            setListingForm(current => ({ ...current, dateAt: nextVal }))
            setDatePickerField(null)
          }}
        />
      )}

      {(shopTimePicker === 'shopOpen' || shopTimePicker === 'shopClose') && (
        <ShopTimePickerSheet
          title={t(shopTimePicker === 'shopOpen' ? 'shopOpensAtLabel' : 'shopClosesAtLabel')}
          value={(shopTimePicker === 'shopOpen' ? shopTimings.openTime : shopTimings.closeTime)
            || (shopTimePicker === 'shopOpen' ? '09:00' : '21:00')}
          close={() => setShopTimePicker(null)}
          onSelect={nextClock => {
            const fieldKey = shopTimePicker === 'shopOpen' ? 'openTime' : 'closeTime'
            const nextTimings = { ...shopTimings, [fieldKey]: nextClock }
            setShopTimings(nextTimings)
            if (shopTab === 'shop' && shopTimePicker === 'shopOpen') {
              setShopTimePicker('shopClose')
              return
            }
            setShopTimePicker(null)
            if (shopTab === 'shop' && shopId && nextTimings.openTime && nextTimings.closeTime) {
              void shopRequest(shopId, '/timings', { method: 'PATCH', body: nextTimings }).then(savedTimings => {
                saveShopAddress(shopId, { ...(savedShopAddresses?.[shopId] ?? shop?.address ?? {}), ...savedTimings })
                void applications.refetch()
                for (const key of ['deals', 'saved-deals', 'deal', 'related-deals', 'nearby-shops', 'shop-summary']) {
                  void client.invalidateQueries({ queryKey: [key] })
                }
                showToast({ message: t('shopTimingsDisplay', { open: formatClockTime(nextTimings.openTime, lang), close: formatClockTime(nextTimings.closeTime, lang) }), seconds: 5 })
              }).catch(() => {})
            }
          }}
        />
      )}

      {shopProfileModal === 'shop_details' && (
        <Sheet
          title={t('editShopProfileTitle')}
          backLabel={t('backBtn')}
          close={() => { if (!editShopProfile.isPending) setShopProfileModal(null) }}
        >
          <EntryField
            label={t('shopNameFieldLabel')}
            value={editShopName}
            onChangeText={setEditShopName}
            maxLength={80}
          />
          <EntryField
            label={t('shopPhoneFieldLabel')}
            value={editShopPhone}
            onChangeText={setEditShopPhone}
            keyboardType="phone-pad"
            maxLength={20}
          />
          {editShopProfile.isError && (
            <Label tone={color.orange}>{t('shopProfileSaveError')}</Label>
          )}
          <Button
            primary
            disabled={
              editShopProfile.isPending
              || editShopName.trim().length < 2
              || !/^\+?[0-9]{10,15}$/.test(editShopPhone.replace(/[\s().-]/g, ''))
            }
            onPress={() => editShopProfile.mutate()}
          >
            {editShopProfile.isPending ? t('savingUpper') : t('saveShopProfileBtn')}
          </Button>
        </Sheet>
      )}

      {shopProfileModal === 'owner_profile' && (
        <EditOwnerProfileSheet
          editName={ownerEditName}
          setEditName={setOwnerEditName}
          editPhone={ownerEditPhone}
          setEditPhone={setOwnerEditPhone}
          editProfile={editOwnerProfile}
          backLabel={t('backBtn')}
          close={() => { if (!editOwnerProfile.isPending) setShopProfileModal(null) }}
        />
      )}

      {shopProfileModal === 'change_password' && (
        <ChangePasswordSheet
          mutation={changeShopPassword}
          onForgotPassword={() => {
            setShopProfileModal(null)
            router.push({ pathname: '/welcome', params: { role: 'shopkeeper', mode: 'reset', fromProfile: '1' } })
          }}
          backLabel={t('backBtn')}
          close={() => { if (!changeShopPassword.isPending) setShopProfileModal(null) }}
        />
      )}

      {shopProfileModal === 'delete_account' && (
        <DeleteAccountSheet
          signedIn={account.data}
          password={deletePassword}
          setPassword={setDeletePassword}
          deleteConfirm={deleteConfirm}
          setDeleteConfirm={setDeleteConfirm}
          pending={removeAccount.isPending}
          isError={removeAccount.isError}
          onDelete={() => removeAccount.mutate()}
          backLabel={t('backBtn')}
          close={() => { if (!removeAccount.isPending) setShopProfileModal(null) }}
        />
      )}

      {!keyboardOpen && (
        <View accessibilityRole="tablist" style={[styles.shopNavBar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
          {shopNavTabs.map(([id, labelKey, Icon]) => {
            const active = shopTab === id
            const badge = id === 'verify' && upcomingCount > 0 ? upcomingCount : 0
            return (
              <AnimatedPress key={id} pressScale={0.92} accessibilityRole="tab" accessibilityState={{ selected: active }}
                accessibilityLabel={t(labelKey)} onPress={() => selectNavTab(id)}
                android_ripple={{ color: '#80808025' }} style={[styles.shopNavTab, active && styles.shopNavTabActive]}>
                <View style={styles.shopNavIconWrap}>
                  <Icon size={22} strokeWidth={active ? 2.2 : 1.7} color={active ? color.purple : (color.mode === 'light' ? '#7868AD' : '#8B7EC2')} />
                  {badge > 0 && (
                    <View style={styles.shopNavBadge}>
                      <Label size={9} bold tone={onAccent}>{badge > 99 ? '99+' : badge}</Label>
                    </View>
                  )}
                </View>
                <Label bold={active} size={10} numberOfLines={1} tone={active ? color.acid : color.muted}>{t(labelKey)}</Label>
              </AnimatedPress>
            )
          })}
        </View>
      )}
      <StoryPosterModal
        visible={Boolean(posterDeal)}
        deal={posterDeal}
        shopName={shop?.name}
        locality={shop?.locality || shop?.address?.area || shop?.address?.city || ''}
        close={() => setPosterDeal(null)}
      />
    </SafeAreaView>
  )
}
