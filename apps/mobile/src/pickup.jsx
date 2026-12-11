import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useRouter } from 'expo-router'
import { TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { cancelOrder, connected, pickupNotifications, pickupPreferences, reportListing, reservations, updatePickupPreferences } from './api'
import { money } from './demo'
import { Button, Label, Sheet } from './ui'
import { useTheme } from './theme'

const deadline = time => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(time))

export function OrderSheet({ order, close, backLabel }) {
  const color = useTheme()
  const client = useQueryClient()
  const cancel = useMutation({
    mutationFn: () => cancelOrder(order.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservations'] })
      void client.invalidateQueries({ queryKey: ['deals'] })
      close()
    },
  })
  return (
    <Sheet title="YOUR PICKUP" close={close} backLabel={backLabel}>
      <Label tone={color.acid} bold>{order.status.toUpperCase()}</Label>
      {order.items.map(item => <Label key={item.batchId}>{item.quantity} × {item.name}</Label>)}
      <Label bold>{money(order.totalPaise)} · Pay at pickup</Label>
      {order.pickupCode && <>
        <Label>Collect by {deadline(order.expiresAt)} IST</Label>
        <View accessible accessibilityLabel="Pickup QR code" style={{ backgroundColor: 'white', alignSelf: 'center', padding: 12 }}>
          <QRCode value={order.pickupCode} size={160} />
        </View>
        <Label size={11} selectable>{order.pickupCode}</Label>
        <Button disabled={cancel.isPending} onPress={() => cancel.mutate()}>{cancel.isPending ? 'CANCELLING…' : 'CANCEL RESERVATION'}</Button>
        {cancel.isError && <Label tone={color.orange}>Could not cancel this reservation. Refresh your pickups and try again.</Label>}
      </>}
    </Sheet>
  )
}

export function PickupHistory({ onOrder, Action = Button, tone }) {
  const color = useTheme()
  const query = useQuery({ queryKey: ['reservations'], queryFn: reservations, enabled: connected, refetchInterval: 30_000 })
  if (!connected) return <Label tone={tone ?? color.muted}>Connect to a LastCart server to see reservations.</Label>
  if (query.isPending) return <Label tone={tone ?? color.muted}>Loading pickups…</Label>
  if (query.isError) return <Action onPress={() => query.refetch()}>RETRY PICKUPS</Action>
  return query.data.items.length ? query.data.items.map(order => (
    <Action key={order.id} onPress={() => onOrder(order)}>
      {`${order.items[0]?.name ?? 'Pickup'} · ${order.status} · ${money(order.totalPaise)}`}
    </Action>
  )) : <Label tone={tone ?? color.muted}>Your reservations will appear here.</Label>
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
    <Action disabled={change.isPending} onPress={() => change.mutate(!preferences.data.pickupUpdates)}>
      {preferences.data.pickupUpdates ? 'TURN OFF PICKUP UPDATES' : 'TURN ON PICKUP UPDATES'}
    </Action>
    {change.isError && <Label tone={color.orange}>Could not save your preference.</Label>}
    {notifications.data?.items.slice(0, 3).map(item => (
      <Label key={item.orderId + item.event} tone={color.muted}>
        {item.event.toUpperCase()} · {deadline(item.createdAt)}
      </Label>
    ))}
  </>
}

const reportReasons = [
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
  if (report.isSuccess) return <Label tone={color.acid}>Report received.</Label>
  return <>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button selected={target === 'item'} onPress={() => setTarget('item')}>Item</Button>
      <Button selected={target === 'shopkeeper'} onPress={() => setTarget('shopkeeper')}>Shopkeeper</Button>
    </View>
    {reportReasons.map(([value, title]) => <Button key={value} selected={reason === value} disabled={report.isPending}
      onPress={() => { setReason(value); setDetails(''); report.reset() }}>{title}</Button>)}
    {needsComment && <TextInput accessibilityLabel={reason === 'listing_inaccurate' ? 'What exactly was listed wrong?' : 'What happened?'}
      placeholder={reason === 'listing_inaccurate' ? 'What exactly was listed wrong?' : 'What happened?'}
      placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" value={details} onChangeText={setDetails} maxLength={500} multiline
      style={{ minHeight: 72, padding: 14, borderRadius: 14, color: color.input.text, backgroundColor: color.input.fill, textAlignVertical: 'top' }} />}
    {report.error?.message === 'verified_account_required' || report.error?.status === 401
      ? <Button onPress={() => { close(); router.push({ pathname: '/welcome', params: { role: 'customer', mode: 'login' } }) }}>Sign in to send a report</Button>
      : report.isError ? <Label tone={color.orange}>Report could not be sent. Try again.</Label> : null}
    <Button primary disabled={!reason || (needsComment && !details.trim()) || report.isPending}
      onPress={() => report.mutate()}>{report.isPending ? 'Sending…' : 'Send report'}</Button>
  </>
}
