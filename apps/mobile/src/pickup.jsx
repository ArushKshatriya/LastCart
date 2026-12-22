import { ratingTagLabels, ratingTags } from '@lastcart/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useRouter } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { SvgXml } from 'react-native-svg'
import { cancelOrder, connected, pickupNotifications, pickupPreferences, rateOrder, reportListing, reservations, updatePickupPreferences } from './api'
import { money } from './demo'
import { useT } from './i18n'
import { illustrations } from './illustrations'
import { Button, DirectionsButton, Label, pickupWindowLabel, Sheet } from './ui'
import { accentFill, onAccent, themedStyles, useTheme } from './theme'

const deadline = time => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(time))

function statusTone(status, color) {
  if (status === 'collected' || status === 'reserved') return color.acid
  if (status === 'cancelled' || status === 'expired') return color.orange
  return color.muted
}

function statusLabel(status) {
  if (status === 'reserved') return 'ACTIVE PICKUP'
  if (status === 'collected') return 'COLLECTED'
  if (status === 'cancelled') return 'CANCELLED'
  if (status === 'expired') return 'EXPIRED'
  return String(status || '').toUpperCase()
}

export function OrderSheet({ order, close, backLabel }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const client = useQueryClient()
  const [thumb, setThumb] = useState(null)
  const [selectedTags, setSelectedTags] = useState([])
  const [savedRating, setSavedRating] = useState(order.rating ?? null)
  const cancel = useMutation({
    mutationFn: () => cancelOrder(order.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservations'] })
      void client.invalidateQueries({ queryKey: ['customer-stats'] })
      void client.invalidateQueries({ queryKey: ['deals'] })
      close()
    },
  })
  const rate = useMutation({
    mutationFn: () => rateOrder(order.id, thumb, selectedTags),
    onSuccess: result => {
      setSavedRating(result)
      for (const key of ['reservations', 'deals', 'saved-deals', 'nearby-shops']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    },
  })
  const cancelFailed = cancel.isError
  const cancelUnavailable = /** @type {{ status?: number }} */ (cancel.error)?.status === 409 || /** @type {{ status?: number }} */ (cancel.error)?.status === 404
  const rating = savedRating ?? order.rating
  function toggleTag(id) {
    setSelectedTags(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }
  return (
    <Sheet title="YOUR PICKUP" close={close} backLabel={backLabel}>
      <View style={styles.sheetTop}>
        <View style={[styles.statusBadge, { borderColor: statusTone(order.status, color) }]}>
          <Label size={10} bold tone={statusTone(order.status, color)}>{statusLabel(order.status)}</Label>
        </View>
        {order.createdAt ? <Label size={11} tone={color.muted}>{deadline(order.createdAt)} IST</Label> : null}
      </View>
      {order.shopName && (
        <View style={styles.shopHeader}>
          <Label bold size={16}>{order.shopName}</Label>
          {order.shopLocality ? <Label size={12} tone={color.muted}>{order.shopLocality}</Label> : null}
        </View>
      )}
      <View style={styles.itemList}>
        {order.items.map(item => (
          <View key={item.batchId} style={styles.itemRow}>
            <View style={styles.thumb}>
              <SvgXml xml={illustrations[item.art] ?? illustrations.bag} width={30} height={30} />
            </View>
            <View style={styles.itemBody}>
              <Label bold numberOfLines={1}>{item.quantity} × {item.name}</Label>
              {item.listingKind === 'surprise_bag' && <Label size={10} bold tone={color.acid}>SURPRISE BAG</Label>}
              {pickupWindowLabel(item) && <Label size={11} tone={color.muted}>{pickupWindowLabel(item)}</Label>}
            </View>
            <Label bold>{money(item.pricePaise * item.quantity)}</Label>
          </View>
        ))}
      </View>
      <View style={styles.totalRow}>
        <Label bold size={15}>{money(order.totalPaise)} · {t('payAtPickup')}</Label>
        {order.savingsPaise > 0 && (
          <View style={styles.savingsPill}>
            <Label size={11} bold tone={color.acid}>{t('savedLabel')} {money(order.savingsPaise)}</Label>
          </View>
        )}
      </View>
      {order.shopLatitude != null && order.shopLongitude != null && (
        <DirectionsButton latitude={order.shopLatitude} longitude={order.shopLongitude} label={t('directions')} />
      )}
      {order.status === 'collected' && (
        rating ? (
          <View style={{ gap: 6, paddingTop: 6 }}>
            <Label bold tone={color.acid}>
              Your rating: {rating.thumb === 'up' ? '👍 Positive' : '👎 Negative'}
            </Label>
            {rating.tags?.length ? (
              <Label size={12} tone={color.muted}>{rating.tags.map(tag => ratingTagLabels[tag] ?? tag).join(' · ')}</Label>
            ) : null}
          </View>
        ) : (
          <View style={{ gap: 10, paddingTop: 8 }}>
            <Label display size={24}>{t('howWasIt')}</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button selected={thumb === 'up'} disabled={rate.isPending} onPress={() => setThumb('up')}>👍 Good</Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button selected={thumb === 'down'} disabled={rate.isPending} onPress={() => setThumb('down')}>👎 Bad</Button>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {ratingTags.map(tag => (
                <Button key={tag.id} selected={selectedTags.includes(tag.id)} disabled={rate.isPending}
                  onPress={() => toggleTag(tag.id)}>{tag.label}</Button>
              ))}
            </View>
            {rate.isError && <Label tone={color.orange}>Could not submit rating. Try again.</Label>}
            <Button primary disabled={!thumb || rate.isPending} onPress={() => rate.mutate()}>
              {rate.isPending ? 'SAVING…' : t('submitRating')}
            </Button>
          </View>
        )
      )}
      {order.pickupCode && <>
        <Label>Collect by {deadline(order.expiresAt)} IST</Label>
        <View accessible accessibilityLabel="Pickup QR code" style={{ backgroundColor: 'white', alignSelf: 'center', padding: 12 }}>
          <QRCode value={order.pickupCode} size={160} />
        </View>
        {order.pickupShortCode && <Label display size={36} tone={color.acid} selectable style={{ textAlign: 'center', letterSpacing: 6 }}>
          {order.pickupShortCode}
        </Label>}
        <Label size={11} tone={color.muted} selectable style={{ textAlign: 'center' }}>{order.pickupCode}</Label>
        {!cancelUnavailable && (
          <Button disabled={cancel.isPending} onPress={() => cancel.mutate()}>{cancel.isPending ? 'CANCELLING…' : 'CANCEL RESERVATION'}</Button>
        )}
        {cancelFailed && <Label tone={color.orange}>
          {cancelUnavailable ? 'This reservation can no longer be cancelled. Refresh your pickup history.' : 'Could not cancel this reservation. Refresh your pickups and try again.'}
        </Label>}
        {cancelFailed && <Button onPress={() => {
          void client.invalidateQueries({ queryKey: ['reservations'] })
          void client.invalidateQueries({ queryKey: ['customer-stats'] })
          close()
        }}>REFRESH PICKUPS</Button>}
      </>}
    </Sheet>
  )
}

function OrderCard({ order, onOrder, compact = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const previewItems = compact ? order.items.slice(0, 1) : order.items.slice(0, 2)
  const hiddenCount = Math.max(0, order.items.length - previewItems.length)
  const tone = statusTone(order.status, color)
  const actionTitle = order.status === 'reserved'
    ? t('showQr')
    : (order.status === 'collected' && !order.rating ? t('ratePickup') : `${t('showQr')}`)
  return (
    <Pressable accessibilityRole="button" onPress={() => onOrder(order)} style={styles.card}>
      <View style={styles.cardTop}>
        <View style={[styles.statusBadge, { borderColor: tone }]}>
          <Label size={10} bold tone={tone}>{statusLabel(order.status)}</Label>
        </View>
        <Label size={11} tone={color.muted}>{deadline(order.createdAt || order.expiresAt)} IST</Label>
      </View>
      <View style={styles.cardShopRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Label bold size={15} numberOfLines={1}>{order.shopName || order.items[0]?.name || 'Pickup'}</Label>
          {order.shopLocality ? <Label size={11} tone={color.muted} numberOfLines={1}>{order.shopLocality}</Label> : null}
        </View>
        <View style={styles.cardTotalCol}>
          <Label bold size={15}>{money(order.totalPaise)}</Label>
          {order.savingsPaise > 0 && (
            <Label size={10} bold tone={color.acid}>{t('savedLabel')} {money(order.savingsPaise)}</Label>
          )}
        </View>
      </View>
      <View style={styles.itemList}>
        {previewItems.map(item => (
          <View key={item.batchId} style={styles.itemRow}>
            <View style={styles.thumb}>
              <SvgXml xml={illustrations[item.art] ?? illustrations.bag} width={24} height={24} />
            </View>
            <View style={styles.itemBody}>
              <Label size={13} numberOfLines={1}>{item.quantity} × {item.name}</Label>
              {!compact && pickupWindowLabel(item) ? <Label size={11} tone={color.muted}>{pickupWindowLabel(item)}</Label> : null}
            </View>
            <Label size={12} tone={color.muted}>{money(item.pricePaise * item.quantity)}</Label>
          </View>
        ))}
        {hiddenCount > 0 && <Label size={11} tone={color.muted}>+{hiddenCount} more {hiddenCount === 1 ? 'item' : 'items'}</Label>}
      </View>
      {order.status === 'reserved' && order.pickupShortCode ? (
        <View style={styles.codeStrip}>
          <Label size={11} tone={color.muted}>{t('pickupCode')}</Label>
          <Label bold size={14} tone={color.acid} style={{ letterSpacing: 2 }}>{order.pickupShortCode}</Label>
        </View>
      ) : null}
      <View style={styles.cardActions}>
        <View style={{ flex: 1 }}>
          <Button primary={order.status === 'reserved' || (order.status === 'collected' && !order.rating)} onPress={() => onOrder(order)}>
            {order.status === 'collected' && order.rating
              ? `${t('rated')} ${order.rating.thumb === 'up' ? '👍' : '👎'}`
              : actionTitle}
          </Button>
        </View>
        {!compact && order.shopLatitude != null && order.shopLongitude != null && (
          <View style={{ flex: 1 }}>
            <DirectionsButton latitude={order.shopLatitude} longitude={order.shopLongitude} label={t('directions')} />
          </View>
        )}
      </View>
    </Pressable>
  )
}

export function PickupHistory({ onOrder, Action = Button, tone = undefined }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [filter, setFilter] = useState('all')
  const query = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected, refetchInterval: 30_000 })
  if (!connected) return <Label tone={tone ?? color.muted}>{t('connectOrders')}</Label>
  if (query.isPending) return <Label tone={tone ?? color.muted}>{t('loadingOrders')}</Label>
  if (query.isError) return <Action onPress={() => query.refetch()}>{t('retryPickups')}</Action>
  const items = query.data.items ?? []
  const tabs = [
    { id: 'all', label: t('ordersAll'), count: items.length },
    { id: 'active', label: t('ordersActive'), count: items.filter(o => o.status === 'reserved').length },
    { id: 'collected', label: t('ordersCollected'), count: items.filter(o => o.status === 'collected').length },
    { id: 'past', label: t('ordersPast'), count: items.filter(o => o.status === 'cancelled' || o.status === 'expired').length },
  ]
  const visible = items.filter(order => {
    if (filter === 'active') return order.status === 'reserved'
    if (filter === 'collected') return order.status === 'collected'
    if (filter === 'past') return order.status === 'cancelled' || order.status === 'expired'
    return true
  })
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterTabs}>
        {tabs.map(tab => {
          const active = filter === tab.id
          return (
            <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onPress={() => setFilter(tab.id)} style={[styles.filterTab, active && styles.filterTabActive]}>
              <Label size={12} bold tone={active ? onAccent : color.text}>{tab.label}{tab.count ? ` (${tab.count})` : ''}</Label>
            </Pressable>
          )
        })}
      </ScrollView>
      {visible.length
        ? visible.map(order => <OrderCard key={order.id} order={order} onOrder={onOrder} />)
        : <Label tone={tone ?? color.muted}>{t('noOrdersYet')}</Label>}
    </View>
  )
}

export function RecentOrdersPreview({ onOrder, onViewAll }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const query = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected, refetchInterval: 30_000 })
  if (!connected) return null
  if (query.isPending) return <Label size={12} tone={color.muted}>{t('loadingOrders')}</Label>
  if (query.isError) return <Button onPress={() => query.refetch()}>{t('retryPickups')}</Button>
  const items = query.data.items ?? []
  if (!items.length) return <Label size={12} tone={color.muted}>{t('noOrdersYet')}</Label>
  return (
    <View style={{ gap: 10 }}>
      {items.slice(0, 2).map(order => <OrderCard key={order.id} order={order} onOrder={onOrder} compact />)}
      <Button onPress={onViewAll}>{t('viewAllOrders')} ({items.length})</Button>
    </View>
  )
}

export function PickupUpdates({ Action = Button } = {}) {
  const color = useTheme()
  const client = useQueryClient()
  const preferences = useQuery({ queryKey: ['pickup-preferences'], queryFn: pickupPreferences, enabled: connected })
  const notifications = useQuery({ queryKey: ['pickup-notifications'], queryFn: pickupNotifications, enabled: connected })
  const change = useMutation({
    mutationFn: updatePickupPreferences,
    onSuccess: data => client.setQueryData(['pickup-preferences'], data),
  })
  if (!connected || !preferences.data) return null
  return <>
    <Action disabled={change.isPending} onPress={() => change.mutate({ pickupUpdates: !preferences.data.pickupUpdates })}>
      {preferences.data.pickupUpdates ? 'TURN OFF PICKUP UPDATES' : 'TURN ON PICKUP UPDATES'}
    </Action>
    <Action disabled={change.isPending} onPress={() => change.mutate({ dropAlerts: !(preferences.data.dropAlerts ?? true) })}>
      {preferences.data.dropAlerts !== false ? 'TURN OFF FOLLOWED SHOP ALERTS' : 'TURN ON FOLLOWED SHOP ALERTS'}
    </Action>
    {change.isError && <Label tone={color.orange}>Could not save your preference.</Label>}
    {notifications.data?.items.slice(0, 3).map(item => (
      <Label key={item.orderId + item.event} tone={color.muted}>
        {item.event.replace(/_/g, ' ').toUpperCase()} · {deadline(item.createdAt)}
      </Label>
    ))}
  </>
}

const reportReasons = [
  ['unsafe_product', 'Food safety issue'],
  ['date_mismatch', 'Incorrect expiry date'],
  ['item_unavailable', 'Item not available'],
  ['item_damaged', 'Item was damaged'],
  ['item_expired', 'Item already expired'],
  ['wrong_price', 'Item wasn’t sold at the listed price'],
  ['listing_inaccurate', 'Wrong details listed'],
  ['other', 'Other'],
]

export function ReportListing({ batchId, close }) {
  const color = useTheme()
  const router = useRouter()
  const client = useQueryClient()
  const [target, setTarget] = useState('item')
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const needsComment = reason === 'listing_inaccurate' || reason === 'other'
  const report = useMutation({
    mutationFn: () => reportListing(batchId, reason, needsComment ? details.trim() : '', target),
    onSuccess: () => {
      for (const key of ['deals', 'saved-deals', 'nearby-shops']) void client.invalidateQueries({ queryKey: [key] })
    },
  })
  if (report.isSuccess) return <>
    <Label tone={color.acid}>Report received.</Label>
    <Button primary onPress={close}>Done</Button>
  </>
  return <>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button selected={target === 'item'} disabled={report.isPending} onPress={() => setTarget('item')}>Item</Button>
      <Button selected={target === 'shopkeeper'} disabled={report.isPending} onPress={() => setTarget('shopkeeper')}>Shopkeeper</Button>
    </View>
    {reportReasons.map(([value, title]) => <Button key={value} selected={reason === value} disabled={report.isPending}
      onPress={() => { setReason(value); report.reset() }}>{title}</Button>)}
    {needsComment && <TextInput accessibilityLabel={reason === 'listing_inaccurate' ? 'What exactly was listed wrong?' : 'What happened?'}
      placeholder={reason === 'listing_inaccurate' ? 'What exactly was listed wrong?' : 'What happened?'}
      placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" value={details} onChangeText={setDetails} maxLength={500} multiline
      style={{ minHeight: 72, padding: 14, borderRadius: 14, color: color.input.text, backgroundColor: color.input.fill, textAlignVertical: 'top' }} />}
    {/** @type {Error & { status?: number }} */ (report.error)?.message === 'verified_account_required' || /** @type {Error & { status?: number }} */ (report.error)?.status === 401
      ? <Button onPress={() => { close(); router.push({ pathname: '/welcome', params: { role: 'customer', mode: 'login' } }) }}>Sign in to send a report</Button>
      : report.isError ? <Label tone={color.orange}>Report could not be sent. Try again.</Label> : null}
    <Button primary disabled={!reason || (needsComment && !details.trim()) || report.isPending}
      onPress={() => report.mutate()}>{report.isPending ? 'Sending…' : 'Send report'}</Button>
  </>
}

const getStyles = themedStyles(color => StyleSheet.create({
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shopHeader: { gap: 2 },
  statusBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: color.background },
  itemList: { gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 38, height: 38, borderRadius: 10, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1, minWidth: 0, gap: 2 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4 },
  savingsPill: { backgroundColor: color.accentSurface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  card: { borderWidth: 1, borderColor: color.line, borderRadius: 16, backgroundColor: color.panel, padding: 13, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardShopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  cardTotalCol: { alignItems: 'flex-end', gap: 2 },
  codeStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: color.accentSurface },
  cardActions: { flexDirection: 'row', gap: 8 },
  filterTabs: { flexDirection: 'row', gap: 6 },
  filterTab: { minHeight: 36, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: color.buttonFill, justifyContent: 'center', alignItems: 'center' },
  filterTabActive: { backgroundColor: accentFill },
}))
