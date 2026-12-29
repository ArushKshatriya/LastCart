import { isStrongPassword, passwordRuleStatus, TERMS_VERSION } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Platform, StyleSheet, TextInput, View } from 'react-native'
import {
  capabilities, changePassword, completeProfile, connected, currentAccount, deleteAccount, registerDevice, resetAccountQueries, signOut, unregisterDevice,
} from './api'
import { useShop } from './state'
import { Bell, ChevronRight, Edit, Key, LogOut, ShoppingBag, Trash, User } from './icons'
import { money } from './demo'
import { tAuthError, useT } from './i18n'
import { accentFill, onAccent, useTheme, themedStyles } from './theme'
import { AnimatedPress, Button, Label, Sheet } from './ui'

export function ProfileRow({ children, onPress, detail = undefined, subtitle = undefined, disabled = false, Icon = User, destructive = false, divided = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const change = detail === 'Change'
  return <AnimatedPress accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
    accessibilityLabel={[children, subtitle, detail].filter(value => value != null).join(', ')}
    disabled={disabled} pressScale={0.985} pressOpacity={0.78} onPress={onPress} android_ripple={{ color: '#80808025' }}>
    <View style={[styles.row, divided && styles.divided, destructive && styles.destructive, disabled && styles.disabled]}>
      <View style={[styles.icon, Icon === ShoppingBag && { backgroundColor: color.purpleSurface }, destructive && styles.deleteIcon]}>
        <Icon size={destructive ? 16 : 20} color={destructive ? color.coral : (Icon === ShoppingBag ? color.purple : color.acid)} />
      </View>
      <View style={destructive ? undefined : styles.rowLabel}>
        <Label bold size={14}>{children}</Label>
        {subtitle && <Label size={12} tone={color.muted}>{subtitle}</Label>}
      </View>
      {detail != null && <View style={change ? styles.change : styles.badge}>
        <Label bold size={11} tone={change ? color.text : onAccent}>{detail}</Label>
      </View>}
      {!change && !destructive && <ChevronRight size={17} color={Icon === ShoppingBag && detail == null ? color.purple : color.muted} />}
    </View>
  </AnimatedPress>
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
  const { t } = useT()
  const client = useQueryClient()
  const router = useRouter()
  const features = useQuery({ queryKey: ['capabilities'], queryFn: capabilities, enabled: connected })
  const account = useQuery({ queryKey: ['account'], queryFn: currentAccount, enabled: connected })
  const [mode, setMode] = useState(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [password, setPassword] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [notice, setNotice] = useState('')
  const editProfile = useMutation({
    mutationFn: () => completeProfile({ name: editName.trim(), phone: editPhone.trim(), termsVersion: TERMS_VERSION }),
    onSuccess: updated => {
      client.setQueryData(['account'], updated)
      setNotice('profileSavedNotice')
      setMode(null)
    },
  })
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
    onSuccess: (_result, enable) => setNotice(enable ? 'notifEnabledNotice' : 'notifDisabledNotice'),
  })
  const changePw = useMutation({
    mutationFn: /** @param {{ currentPassword: string, newPassword: string }} creds */ ({ currentPassword, newPassword }) =>
      changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setNotice('passwordChangedNotice')
      setMode(null)
    },
  })
  const signedIn = account.data
  const checking = connected && account.isPending
  const openEntry = mode => router.push({ pathname: '/welcome', params: { role: 'customer', mode, fromProfile: '1' } })
  function open(next) {
    act.reset()
    editProfile.reset()
    changePw.reset()
    setPassword('')
    setDeleteConfirm('')
    if (next === 'edit' && signedIn) {
      setEditName(signedIn.name || '')
      setEditPhone(signedIn.phone || '')
    }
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
              {signedIn ? signedIn.name || t('yourAccount') : checking || account.isError ? t('yourProfile') : t('guestShopper')}
            </Label>
            {signedIn && <Label tone={color.muted} size={12} numberOfLines={2}>{signedIn.email}{signedIn.phone ? ` · ${signedIn.phone}` : ''}</Label>}
            {!checking && !account.isError && !signedIn && <Label tone={color.muted} size={12}>{t('guestReservationsNote')}</Label>}
          </View>
          {signedIn && <Label bold size={10} tone={color.purple} style={styles.provider}>{signedIn.provider === 'google' ? t('providerGoogle') : t('providerEmail')}</Label>}
        </View>
        {completed != null && <View style={styles.stats}>
          <View style={styles.rowLabel}><ProfileSectionLabel>{t('pickupsCollectedLabel')}</ProfileSectionLabel><Label bold size={18}>{completed}</Label></View>
          <View style={styles.rowLabel}><ProfileSectionLabel>{t('totalSavedLabel')}</ProfileSectionLabel><Label bold size={18} tone={color.acid}>{money(savings)}</Label></View>
        </View>}
        {checking && <Label tone={color.muted}>{t('loadingAccount')}</Label>}
        {account.isError && <Button onPress={() => account.refetch()}>{t('retryAccount')}</Button>}
        {!checking && !account.isError && !signedIn && <View style={styles.actions}>
          <Button primary onPress={() => openEntry('login')}>{t('signInBtn')}</Button>
          <Button onPress={() => openEntry('register')}>{t('createAccountBtn')}</Button>
        </View>}
      </View>
      {children}
      <ProfileCard>
        <ProfileRow Icon={ShoppingBag} subtitle={t('switchToShopkeeperSub')} onPress={() => router.push({ pathname: '/welcome', params: { role: 'shopkeeper', fromProfile: '1' } })}>{t('switchToShopkeeper')}</ProfileRow>
      </ProfileCard>
      {(signedIn || features.data?.push) && <>
        <ProfileSectionLabel>{t('accountSecurityTitle')}</ProfileSectionLabel>
        <ProfileCard>
          {signedIn && (
            <ProfileRow Icon={Edit} subtitle={t('editProfileSub')} onPress={() => open('edit')}>
              {t('editProfileBtn')}
            </ProfileRow>
          )}
          {signedIn && signedIn.provider !== 'google' && features.data?.emailAuth &&
            <ProfileRow Icon={Key} divided subtitle={t('resetPasswordSub')} onPress={() => open('change_password')}>{t('resetPasswordBtn')}</ProfileRow>}
          {features.data?.push && <>
            <ProfileRow Icon={Bell} divided={Boolean(signedIn)} disabled={push.isPending} onPress={() => push.mutate(true)}>{t('enableNotifsBtn')}</ProfileRow>
            <ProfileRow Icon={Bell} divided disabled={push.isPending} onPress={() => push.mutate(false)}>{t('disableNotifsBtn')}</ProfileRow>
          </>}
          {signedIn && <ProfileRow Icon={LogOut} divided
            disabled={act.isPending} onPress={() => act.mutate('exit')}>
            {act.isPending && act.variables === 'exit' ? t('signingOutBtn') : t('signOutBtn')}
          </ProfileRow>}
        </ProfileCard>
      </>}
      {push.isError && <Label tone={color.orange}>{t('notifPermissionError')}</Label>}
      {notice ? <Label tone={color.acid}>{t(notice)}</Label> : null}
      {signedIn && <ProfileRow Icon={Trash} disabled={act.isPending} destructive onPress={() => open('delete')}>{t('deleteAccountBtn')}</ProfileRow>}
      {act.isError && act.variables === 'exit' && <Label tone={color.orange}>{t('signOutError')}</Label>}
      {mode === 'edit' && (
        <EditOwnerProfileSheet
          editName={editName}
          setEditName={setEditName}
          editPhone={editPhone}
          setEditPhone={setEditPhone}
          editProfile={editProfile}
          close={() => { if (!editProfile.isPending) setMode(null) }}
        />
      )}
      {mode === 'change_password' && (
        <ChangePasswordSheet
          mutation={changePw}
          onForgotPassword={() => { setMode(null); openEntry('reset') }}
          close={() => { if (!changePw.isPending) setMode(null) }}
        />
      )}
      {mode === 'delete' && (
        <DeleteAccountSheet
          signedIn={signedIn}
          password={password}
          setPassword={setPassword}
          deleteConfirm={deleteConfirm}
          setDeleteConfirm={setDeleteConfirm}
          pending={act.isPending}
          isError={act.isError}
          onDelete={() => act.mutate('delete')}
          close={() => { if (!act.isPending) setMode(null) }}
        />
      )}
    </>
  )
}

export function EditOwnerProfileSheet({ editName, setEditName, editPhone, setEditPhone, editProfile, close, backLabel = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  return (
    <Sheet title={t('editProfileTitle')} backLabel={backLabel || t('backToProfileLabel')} close={close}>
      <Label bold size={11} tone={color.muted}>{t('fieldFullName').toUpperCase()}</Label>
      <TextInput placeholder={t('fieldFullName')} placeholderTextColor={color.input.hint} accessibilityLabel={t('fieldFullName')} underlineColorAndroid="transparent"
        maxLength={80} autoComplete="name" value={editName} onChangeText={setEditName} style={styles.field} />
      <Label bold size={11} tone={color.muted}>{t('fieldPhoneWithHint').toUpperCase()}</Label>
      <TextInput placeholder={t('fieldPhoneWithHint')} placeholderTextColor={color.input.hint} accessibilityLabel={t('fieldPhoneWithHint')} underlineColorAndroid="transparent"
        keyboardType="phone-pad" autoComplete="tel" maxLength={20} value={editPhone} onChangeText={setEditPhone} style={styles.field} />
      {editProfile.isError && <Label tone={color.orange}>{t('profileSaveError')}</Label>}
      <Button primary disabled={editProfile.isPending || editName.trim().length < 2 || !/^\+?[0-9]{10,15}$/.test(editPhone.replace(/[\s().-]/g, ''))} onPress={() => editProfile.mutate()}>
        {editProfile.isPending ? t('savingUpper') : t('saveProfileBtn')}
      </Button>
    </Sheet>
  )
}

export function PasswordChecklist({ password }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const status = passwordRuleStatus(password)
  /** @type {Array<[boolean, string]>} */
  const checks = [
    [status.minLength, t('pwRuleMin')],
    [status.upper, t('pwRuleUpper')],
    [status.lower, t('pwRuleLower')],
    [status.special, t('pwRuleSpecial')],
  ]
  return (
    <View style={styles.checklist}>
      {checks.map(([ok, label]) => (
        <View key={label} style={[styles.checkPill, ok && styles.checkPillOk]}>
          <Label bold size={11} tone={ok ? color.acid : color.muted}>
            {ok ? '✓ ' : '• '}{label}
          </Label>
        </View>
      ))}
    </View>
  )
}

export function ChangePasswordSheet({ mutation, onForgotPassword, close, backLabel = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)

  const strong = isStrongPassword(newPassword)
  const matches = confirmPassword.length > 0 && newPassword === confirmPassword
  const canSubmit = currentPassword.length >= 1 && strong && matches && !mutation.isPending

  return (
    <Sheet title={t('changePasswordTitle')} backLabel={backLabel || t('backToProfileLabel')} close={close}>
      <Label bold size={11} tone={color.muted}>{t('currentPasswordLabel').toUpperCase()}</Label>
      <TextInput
        placeholder={t('currentPasswordLabel')}
        placeholderTextColor={color.input.hint}
        accessibilityLabel={t('currentPasswordLabel')}
        underlineColorAndroid="transparent"
        secureTextEntry={!showPasswords}
        autoCapitalize="none"
        maxLength={128}
        autoComplete="current-password"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        style={styles.field}
      />
      <Label bold size={11} tone={color.muted}>{t('newPasswordLabel').toUpperCase()}</Label>
      <TextInput
        placeholder={t('newPasswordLabel')}
        placeholderTextColor={color.input.hint}
        accessibilityLabel={t('newPasswordLabel')}
        underlineColorAndroid="transparent"
        secureTextEntry={!showPasswords}
        autoCapitalize="none"
        maxLength={128}
        autoComplete="new-password"
        value={newPassword}
        onChangeText={setNewPassword}
        style={styles.field}
      />
      <PasswordChecklist password={newPassword} />
      <Label bold size={11} tone={color.muted}>{t('confirmPasswordLabel').toUpperCase()}</Label>
      <TextInput
        placeholder={t('confirmPasswordLabel')}
        placeholderTextColor={color.input.hint}
        accessibilityLabel={t('confirmPasswordLabel')}
        underlineColorAndroid="transparent"
        secureTextEntry={!showPasswords}
        autoCapitalize="none"
        maxLength={128}
        autoComplete="new-password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        style={styles.field}
      />
      <AnimatedPress pressScale={0.94} accessibilityRole="button" onPress={() => setShowPasswords(v => !v)} style={styles.textAction}>
        <Label bold tone={color.muted}>{showPasswords ? t('hidePassword') : t('showPassword')}</Label>
      </AnimatedPress>
      {confirmPassword.length > 0 && newPassword !== confirmPassword && (
        <Label size={12} tone={color.orange}>{t('pwMismatchError')}</Label>
      )}
      {mutation.isError && (
        <Label size={12} tone={color.orange}>{tAuthError(lang, mutation.error)}</Label>
      )}
      <Button primary disabled={!canSubmit} onPress={() => mutation.mutate({ currentPassword, newPassword })}>
        {mutation.isPending ? t('savingUpper') : t('savePasswordBtn')}
      </Button>
      {onForgotPassword && (
        <AnimatedPress pressScale={0.96} accessibilityRole="button" disabled={mutation.isPending} onPress={onForgotPassword} style={styles.textAction}>
          <Label bold size={12} tone={color.acid}>{t('forgotCurrentPwLink')}</Label>
        </AnimatedPress>
      )}
    </Sheet>
  )
}

export function DeleteAccountSheet({ signedIn, password, setPassword, deleteConfirm, setDeleteConfirm, pending, isError, onDelete, close, backLabel = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const isGoogle = signedIn?.provider === 'google'
  const canDelete = isGoogle
    ? deleteConfirm.trim() === 'DELETE'
    : password.length >= 1 && deleteConfirm.trim() === 'DELETE'
  return (
    <Sheet title={t('deleteAccountTitle')} backLabel={backLabel || t('backToProfileLabel')} close={close}>
      {isGoogle ? (
        <>
          <Label tone={color.orange}>{t('deleteGoogleWarn')}</Label>
          <TextInput
            placeholder={t('typeDeletePlaceholder')}
            placeholderTextColor={color.input.hint}
            accessibilityLabel={t('typeDeleteA11y')}
            underlineColorAndroid="transparent"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={16}
            value={deleteConfirm}
            onChangeText={setDeleteConfirm}
            style={styles.field}
          />
          {isError && <Label tone={color.orange}>{t('deleteErrorMsg')}</Label>}
        </>
      ) : (
        <>
          <Label tone={color.orange}>{t('deletePasswordWarn')}</Label>
          <TextInput
            placeholder={t('fieldPassword')}
            placeholderTextColor={color.input.hint}
            accessibilityLabel={t('fieldPassword')}
            underlineColorAndroid="transparent"
            secureTextEntry
            maxLength={128}
            autoComplete="current-password"
            value={password}
            onChangeText={setPassword}
            style={styles.field}
          />
          <TextInput
            placeholder={t('typeDeletePlaceholder')}
            placeholderTextColor={color.input.hint}
            accessibilityLabel={t('typeDeleteA11y')}
            underlineColorAndroid="transparent"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={16}
            value={deleteConfirm}
            onChangeText={setDeleteConfirm}
            style={styles.field}
          />
          {isError && <Label tone={color.orange}>{t('deletePasswordErrorMsg')}</Label>}
        </>
      )}
      <Button accent="coral" selected disabled={pending || !canDelete} onPress={onDelete}>
        {pending ? t('pleaseWaitUpper') : t('permanentlyDeleteUpper')}
      </Button>
    </Sheet>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  field: { borderRadius: 14, backgroundColor: color.input.fill, color: color.input.text, minHeight: 49, padding: 14 },
  card: {
    backgroundColor: color.panel, borderRadius: 16, overflow: 'hidden',
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 } : {}),
  },
  hero: {
    backgroundColor: color.panel, borderRadius: 18, padding: 16, gap: 14,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 } : {}),
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, flexShrink: 0, backgroundColor: accentFill, alignItems: 'center', justifyContent: 'center' },
  provider: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: color.purpleSurface },
  stats: { flexDirection: 'row', gap: 12, borderRadius: 12, backgroundColor: color.surface, padding: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  icon: { width: 37, height: 37, flexShrink: 0, backgroundColor: color.accentSurface, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 14, paddingVertical: 10 },
  divided: { paddingTop: 10 },
  destructive: { backgroundColor: color.coralSurface, borderRadius: 24, minHeight: 44, justifyContent: 'center', gap: 7 },
  rowLabel: { flex: 1, minWidth: 0, gap: 3 },
  disabled: { opacity: 0.65 },
  deleteIcon: { width: 20, height: 20, backgroundColor: 'transparent' },
  badge: { backgroundColor: accentFill, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  change: { backgroundColor: color.buttonFill, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7 },
  sectionLabel: { letterSpacing: 1.2 },
  checklist: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  checkPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: color.surface },
  checkPillOk: { backgroundColor: color.accentSurface },
  textAction: { alignSelf: 'flex-start', paddingVertical: 4 },
}))
