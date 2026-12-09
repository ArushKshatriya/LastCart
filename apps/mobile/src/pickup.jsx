import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { cancelOrder, connected, pickupNotifications, pickupPreferences, reportListing, reservations, updatePickupPreferences } from './api'
import { money } from './demo'
import { Button, Label, Sheet } from './ui'
import { useTheme } from './theme'

const deadline = time => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(time))

export function OrderSheet({ order, close }) {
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
    <Sheet title="YOUR PICKUP" close={close}>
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

export function ReportListing({ batchId }) {
  const color = useTheme()
  const report = useMutation({ mutationFn: reason => reportListing(batchId, reason) })
  if (report.isSuccess) return <Label tone={color.acid}>Report received.</Label>
  return <>
    <Button disabled={report.isPending} onPress={() => report.mutate('date_mismatch')}>REPORT INCORRECT DATE</Button>
    <Button disabled={report.isPending} onPress={() => report.mutate('unsafe_product')}>REPORT A FOOD SAFETY ISSUE</Button>
    {report.isError && <Label tone={color.orange}>Report could not be sent. Try again.</Label>}
  </>
}
