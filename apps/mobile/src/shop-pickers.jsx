import { inIndiaBounds } from '@lastcart/shared'
import * as Clipboard from 'expo-clipboard'
import { useEffect, useRef, useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeInUp, useReducedMotion } from 'react-native-reanimated'
import { billingUrl } from './config'
import { hapticLight } from './haptics'
import { ArrowUpRight, Check, ChevronRight } from './icons'
import { intlLocale, useT } from './i18n'
import { detectCurrentLocation } from './location'
import { ShopPinMap } from './radar-map'
import { onAccent, themedStyles, useTheme } from './theme'
import { showToast } from './toast'
import { AnimatedPress, AnimatedRotate, Button, Collapsible, Label, Sheet } from './ui'

export function formatIstInput(ms) {
  return new Date(ms + 19_800_000).toISOString().slice(0, 16).replace('T', ' ')
}

export function parseIstInput(raw) {
  const text = raw?.trim()
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text || '')) return NaN
  const ms = Date.parse(text.replace(' ', 'T') + ':00+05:30')
  return Number.isFinite(ms) && formatIstInput(ms) === text ? ms : NaN
}

export function formatIstDisplay(raw, lang, t) {
  const ms = parseIstInput(raw)
  if (!Number.isFinite(ms)) return ''
  const todayStr = formatIstInput(Date.now()).slice(0, 10)
  const tomorrowStr = formatIstInput(Date.now() + 86_400_000).slice(0, 10)
  const datePart = raw.slice(0, 10)
  let timeStr
  let dateLabel
  try {
    const d = new Date(ms)
    timeStr = new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
    }).format(d)
    dateLabel = datePart === todayStr
      ? t('dtToday')
      : datePart === tomorrowStr
        ? t('dtTomorrow')
        : new Intl.DateTimeFormat(intlLocale(lang), {
            timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
          }).format(d)
  } catch {
    const d = new Date(ms)
    timeStr = d.toISOString().slice(11, 16)
    dateLabel = datePart === todayStr ? t('dtToday') : datePart === tomorrowStr ? t('dtTomorrow') : datePart
  }
  return `${dateLabel}, ${timeStr} IST`
}

export function formatIstDateDisplay(raw, lang, t) {
  const iso = /^\d{4}-\d{2}-\d{2}/.test(raw?.trim() || '') ? raw.trim().slice(0, 10) : ''
  if (!iso) return ''
  const ms = parseIstInput(`${iso} 12:00`)
  if (!Number.isFinite(ms)) return ''
  const todayStr = formatIstInput(Date.now()).slice(0, 10)
  const tomorrowStr = formatIstInput(Date.now() + 86_400_000).slice(0, 10)
  if (iso === todayStr) return t('dtToday')
  if (iso === tomorrowStr) return t('dtTomorrow')
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    }).format(new Date(ms))
  } catch {
    return iso
  }
}

export function formatClockTime(hhmm, lang = 'en') {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return ''
  const [h, m] = hhmm.split(':').map(Number)
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'UTC', hour: 'numeric', minute: '2-digit',
    }).format(new Date(Date.UTC(2024, 0, 1, h, m)))
  } catch {
    const suffix = h >= 12 ? 'PM' : 'AM'
    const h12 = h % 12 === 0 ? 12 : h % 12
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`
  }
}

const dayOffsets = Array.from({ length: 31 }, (_, i) => i)
const hourItems = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(h => ({ value: h, label: String(h).padStart(2, '0') }))
const minuteItems = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => ({ value: m, label: String(m).padStart(2, '0') }))
const ROW_H = 44

function WheelScroller({ items, selectedValue, onSelect, styles, color, flex = 1 }) {
  const scrollRef = useRef(null)
  const selectedIndex = Math.max(0, items.findIndex(item => item.value === selectedValue))
  const mounted = useRef(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: selectedIndex * ROW_H, animated: mounted.current })
      mounted.current = true
    }, 10)
    return () => clearTimeout(timer)
  }, [selectedIndex])

  function commitOffset(y) {
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(y / ROW_H)))
    const target = items[idx]
    if (target && target.value !== selectedValue) onSelect(target.value)
  }

  return (
    <View style={[styles.wheelBox, { flex }]}>
      <View pointerEvents="none" style={styles.wheelHighlight} />
      <ScrollView
        ref={scrollRef}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW_H}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: ROW_H }}
        onMomentumScrollEnd={e => commitOffset(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={e => {
          const vy = Math.abs(e.nativeEvent.velocity?.y ?? 0)
          if (vy < 0.08) commitOffset(e.nativeEvent.contentOffset.y)
        }}
      >
        {items.map((item, idx) => {
          const active = item.value === selectedValue
          return (
            <AnimatedPress
              key={String(item.value)}
              pressScale={0.94}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={styles.wheelRow}
              onPress={() => {
                scrollRef.current?.scrollTo({ y: idx * ROW_H, animated: true })
                onSelect(item.value)
              }}
            >
              <Label bold={active} size={active ? 15 : 13} numberOfLines={1} tone={active ? color.acid : color.muted}>
                {item.label}
              </Label>
            </AnimatedPress>
          )
        })}
      </ScrollView>
    </View>
  )
}

export function DateTimePickerSheet({ title, value, close, onSelect }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const parsedExisting = parseIstInput(value)
  const defaultMs = Number.isFinite(parsedExisting) ? parsedExisting : Math.ceil(Date.now() / 300_000) * 300_000
  const initialStr = formatIstInput(defaultMs)
  const [selectedDay, setSelectedDay] = useState(initialStr.slice(0, 10))
  const initialH24 = Number(initialStr.slice(11, 13))
  const initialMin = Math.floor(Number(initialStr.slice(14, 16)) / 5) * 5
  const [ampm, setAmpm] = useState(initialH24 >= 12 ? 'PM' : 'AM')
  const [hour12, setHour12] = useState(initialH24 % 12 === 0 ? 12 : initialH24 % 12)
  const [minute, setMinute] = useState(initialMin)

  const h24 = ampm === 'AM' ? (hour12 === 12 ? 0 : hour12) : (hour12 === 12 ? 12 : hour12 + 12)
  const pad = n => String(n).padStart(2, '0')
  const composed = `${selectedDay} ${pad(h24)}:${pad(minute)}`
  const previewMs = parseIstInput(composed)
  const validFuture = Number.isFinite(previewMs) && previewMs > Date.now()

  const dayItems = dayOffsets.map(offset => {
    const ms = Date.now() + offset * 86_400_000
    const isoDay = formatIstInput(ms).slice(0, 10)
    let label
    if (offset === 0) label = t('dtToday')
    else if (offset === 1) label = t('dtTomorrow')
    else {
      try {
        label = new Intl.DateTimeFormat(intlLocale(lang), {
          timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
        }).format(new Date(ms))
      } catch {
        label = isoDay
      }
    }
    return { value: isoDay, label }
  })

  return (
    <Sheet title={title} close={close}>
      <Label size={11} bold tone={color.muted}>{t('dtDayTitle')}</Label>
      <WheelScroller items={dayItems} selectedValue={selectedDay} onSelect={setSelectedDay} styles={styles} color={color} />

      <Label size={11} bold tone={color.muted}>{t('dtQuickTimeTitle')}</Label>
      <View style={styles.wheelLabels}>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtHourLabel').toUpperCase()}</Label>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtMinuteLabel').toUpperCase()}</Label>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtAmPmLabel').toUpperCase()}</Label>
      </View>
      <View style={styles.wheelGrid}>
        <WheelScroller items={hourItems} selectedValue={hour12} onSelect={setHour12} styles={styles} color={color} />
        <WheelScroller items={minuteItems} selectedValue={minute} onSelect={setMinute} styles={styles} color={color} />
        <WheelScroller items={[{ value: 'AM', label: t('dtAm') }, { value: 'PM', label: t('dtPm') }]} selectedValue={ampm} onSelect={setAmpm} styles={styles} color={color} />
      </View>

      <View style={styles.previewBox}>
        <Label bold tone={validFuture ? color.acid : color.orange}>
          {formatIstDisplay(composed, lang, t) || composed}
        </Label>
        {!validFuture && <Label size={12} tone={color.orange}>{t('mErrExpiryPast')}</Label>}
      </View>

      <Button primary disabled={!validFuture} onPress={() => { onSelect(composed); close() }}>
        {t('dtConfirmBtn')}
      </Button>
    </Sheet>
  )
}

export function ShopTimePickerSheet({ title, value, close, onSelect }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const validInitial = /^\d{2}:\d{2}$/.test(value || '') ? value : '09:00'
  const [initH24, initMinRaw] = validInitial.split(':').map(Number)
  const initMin = Math.floor(initMinRaw / 5) * 5
  const [ampm, setAmpm] = useState(initH24 >= 12 ? 'PM' : 'AM')
  const [hour12, setHour12] = useState(initH24 % 12 === 0 ? 12 : initH24 % 12)
  const [minute, setMinute] = useState(initMin)

  const h24 = ampm === 'AM' ? (hour12 === 12 ? 0 : hour12) : (hour12 === 12 ? 12 : hour12 + 12)
  const pad = n => String(n).padStart(2, '0')
  const composed = `${pad(h24)}:${pad(minute)}`

  return (
    <Sheet title={title} close={close}>
      <Label size={11} bold tone={color.muted}>{t('dtClockTitle')}</Label>
      <View style={styles.wheelLabels}>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtHourLabel').toUpperCase()}</Label>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtMinuteLabel').toUpperCase()}</Label>
        <Label size={10} bold tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{t('dtAmPmLabel').toUpperCase()}</Label>
      </View>
      <View style={styles.wheelGrid}>
        <WheelScroller items={hourItems} selectedValue={hour12} onSelect={setHour12} styles={styles} color={color} />
        <WheelScroller items={minuteItems} selectedValue={minute} onSelect={setMinute} styles={styles} color={color} />
        <WheelScroller items={[{ value: 'AM', label: t('dtAm') }, { value: 'PM', label: t('dtPm') }]} selectedValue={ampm} onSelect={setAmpm} styles={styles} color={color} />
      </View>
      <View style={styles.previewBox}>
        <Label bold tone={color.acid}>
          {formatClockTime(composed, lang)} IST
        </Label>
      </View>
      <Button primary onPress={() => { onSelect(composed); close() }}>
        {t('dtConfirmTimeBtn')}
      </Button>
    </Sheet>
  )
}

export function ExpiryCalendarSheet({ title, value, minIso = '', close, onSelect }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const todayIso = formatIstInput(Date.now()).slice(0, 10)
  const cleanMin = /^\d{4}-\d{2}-\d{2}$/.test(minIso) && minIso > todayIso ? minIso : todayIso
  const minEndCheck = dayIso => {
    const endMs = parseIstInput(`${dayIso} 23:59`)
    return dayIso >= cleanMin && Number.isFinite(endMs) && endMs > Date.now()
  }
  const initialCandidate = /^\d{4}-\d{2}-\d{2}/.test(value?.trim() || '') ? value.trim().slice(0, 10) : ''
  const [selectedIso, setSelectedIso] = useState(
    initialCandidate && minEndCheck(initialCandidate) ? initialCandidate : cleanMin,
  )
  const [initY, initM] = (selectedIso || cleanMin).split('-').map(Number)
  const [minY, minM] = cleanMin.split('-').map(Number)
  const [viewYM, setViewYM] = useState({ year: initY, month: initM })

  const canPrev = viewYM.year > minY || (viewYM.year === minY && viewYM.month > minM)
  const maxYear = minY + 2
  const canNext = viewYM.year < maxYear || (viewYM.year === maxYear && viewYM.month < minM)

  function shiftMonth(delta) {
    setViewYM(({ year, month }) => {
      const idx = year * 12 + (month - 1) + delta
      return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
    })
  }

  let monthTitle
  try {
    monthTitle = new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'UTC', month: 'long', year: 'numeric',
    }).format(new Date(Date.UTC(viewYM.year, viewYM.month - 1, 1)))
  } catch {
    monthTitle = `${viewYM.year}-${String(viewYM.month).padStart(2, '0')}`
  }

  const weekdays = Array.from({ length: 7 }, (_, i) => {
    try {
      return new Intl.DateTimeFormat(intlLocale(lang), { timeZone: 'UTC', weekday: 'narrow' })
        .format(new Date(Date.UTC(2024, 0, 7 + i)))
    } catch {
      return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][i]
    }
  })

  const firstDow = new Date(Date.UTC(viewYM.year, viewYM.month - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(viewYM.year, viewYM.month, 0)).getUTCDate()
  const cells = [
    ...Array.from({ length: firstDow }, (_, i) => ({ key: `empty-pre-${i}`, day: 0, iso: '' })),
    ...Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1
      const iso = `${viewYM.year}-${String(viewYM.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      return { key: iso, day, iso }
    }),
  ]
  while (cells.length % 7 !== 0) cells.push({ key: `empty-post-${cells.length}`, day: 0, iso: '' })
  const rows = []
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7))

  const validSelected = Boolean(selectedIso) && minEndCheck(selectedIso)

  return (
    <Sheet title={title} close={close}>
      <Label size={12} tone={color.muted}>{t('dtCalendarHint')}</Label>
      <View style={styles.calHeader}>
        <AnimatedPress pressScale={0.9} disabled={!canPrev} disabledOpacity={0.35}
          accessibilityRole="button" accessibilityLabel="Previous month"
          style={styles.calNavBtn} onPress={() => shiftMonth(-1)}>
          <Label bold size={18}>‹</Label>
        </AnimatedPress>
        <Label bold size={15} style={{ textAlign: 'center', flex: 1 }}>{monthTitle}</Label>
        <AnimatedPress pressScale={0.9} disabled={!canNext} disabledOpacity={0.35}
          accessibilityRole="button" accessibilityLabel="Next month"
          style={styles.calNavBtn} onPress={() => shiftMonth(1)}>
          <Label bold size={18}>›</Label>
        </AnimatedPress>
      </View>

      <View style={styles.calWeekRow}>
        {weekdays.map((w, idx) => (
          <View key={idx} style={styles.calWeekCell}>
            <Label bold size={11} tone={color.muted}>{w}</Label>
          </View>
        ))}
      </View>

      <View style={styles.calGrid}>
        {rows.map((week, wIdx) => (
          <View key={wIdx} style={styles.calWeekRow}>
            {week.map(cell => {
              if (!cell.day) return <View key={cell.key} style={styles.calDayCell} />
              const enabled = minEndCheck(cell.iso)
              const active = selectedIso === cell.iso
              const isToday = cell.iso === todayIso
              return (
                <AnimatedPress
                  key={cell.key}
                  pressScale={0.9}
                  disabled={!enabled}
                  disabledOpacity={0.28}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !enabled, selected: active }}
                  accessibilityLabel={cell.iso}
                  style={[
                    styles.calDayCell,
                    styles.calDayBtn,
                    isToday && !active && styles.calDayToday,
                    active && styles.calDayActive,
                  ]}
                  onPress={() => setSelectedIso(cell.iso)}
                >
                  <Label bold={active || isToday} size={13} tone={active ? '#080908' : color.text}>
                    {cell.day}
                  </Label>
                </AnimatedPress>
              )
            })}
          </View>
        ))}
      </View>

      <View style={styles.previewBox}>
        <Label bold tone={validSelected ? color.acid : color.orange}>
          {formatIstDateDisplay(selectedIso, lang, t) || selectedIso}
        </Label>
      </View>

      <Button primary disabled={!validSelected} onPress={() => { onSelect(`${selectedIso} 23:59`); close() }}>
        {t('dtConfirmDateBtn')}
      </Button>
    </Sheet>
  )
}

export function ShopPinPickerSheet({ initialLat, initialLng, close, onConfirm }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const hasInitial = inIndiaBounds(initialLat, initialLng) && (initialLat !== 0 || initialLng !== 0)
  const [coords, setCoords] = useState({
    latitude: hasInitial ? initialLat : 19.2017,
    longitude: hasInitial ? initialLng : 73.0024,
    source: /** @type {'pin' | 'gps' | 'map'} */ ('map'),
  })
  const [gpsStatus, setGpsStatus] = useState('')
  const [locating, setLocating] = useState(false)
  const [draggingPin, setDraggingPin] = useState(false)

  useEffect(() => {
    if (hasInitial) return
    let active = true
    void detectCurrentLocation({ requestPermission: false, requireIndia: true }).then(res => {
      if (!active || !res.ok) return
      setCoords(current => (current.source === 'map' && current.latitude === 19.2017 && current.longitude === 73.0024)
        ? { latitude: res.latitude, longitude: res.longitude, source: 'gps' }
        : current)
    })
    return () => { active = false }
  }, [hasInitial])

  async function useCurrentGps() {
    setLocating(true)
    setGpsStatus('')
    try {
      const res = await detectCurrentLocation({ requestPermission: true, requireIndia: true })
      if (!res.ok) {
        if (res.reason === 'permission_denied') setGpsStatus(t('locPermissionOff'))
        else if (res.reason === 'services_off') setGpsStatus(t('locServicesOff'))
        else if (res.reason === 'outside_india') setGpsStatus(t('gpsOutsideIndia'))
        else setGpsStatus(t('locFailed'))
        return
      }
      setCoords({ latitude: res.latitude, longitude: res.longitude, source: 'gps' })
    } finally {
      setLocating(false)
    }
  }

  return (
    <Sheet title={t('dragPinTitle')} close={close} scrollEnabled={!draggingPin}>
      <Label size={12} tone={color.muted}>{t('dragPinHint')}</Label>
      <ShopPinMap latitude={coords.latitude} longitude={coords.longitude}
        onDragChange={setDraggingPin}
        onChange={pos => setCoords({ latitude: pos.latitude, longitude: pos.longitude, source: 'map' })} />
      <Label bold size={12} tone={color.acid}>
        {t('pinCoordinatesLabel', { lat: coords.latitude.toFixed(5), lng: coords.longitude.toFixed(5) })}
      </Label>
      {gpsStatus ? <Label size={12} tone={color.orange}>{gpsStatus}</Label> : null}
      <Button disabled={locating} onPress={() => void useCurrentGps()}>
        {locating ? t('locating') : t('useMyGpsBtn')}
      </Button>
      <Button primary onPress={() => { onConfirm(coords); close() }}>
        {t('confirmPinLocationBtn')}
      </Button>
    </Sheet>
  )
}

const faqIds = ['faq1', 'faq2', 'faq3', 'faq4', 'faq5', 'faq6']

/** @param {{ pro?: boolean, activePlan?: string | null, activeUntil?: number | null } | null | undefined} data */
export function resolveActiveProPlan(data) {
  if (!data?.pro) return null
  if (data.activePlan === 'yearly' || data.activePlan === 'monthly') return data.activePlan
  if (data.activeUntil && data.activeUntil - Date.now() > 45 * 86_400_000) return 'yearly'
  return 'monthly'
}

/** @param {{ pro?: boolean, activePlan?: string | null, activeUntil?: number | null } | null | undefined} data */
export function proPlanSummaryKey(data) {
  const plan = resolveActiveProPlan(data)
  if (plan === 'yearly') return 'proYearlySummary'
  if (plan === 'monthly') return 'proMonthlySummary'
  return 'proPlanSummary'
}

/** @param {{ billing: any, money: (p: number) => string, lang: string, onOpenWebPortal?: () => void, openingPortal?: boolean }} props */
export function BillingSection({ billing, money, lang, onOpenWebPortal = undefined, openingPortal = false }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const reduced = useReducedMotion()
  const [openFaq, setOpenFaq] = useState('faq1')
  const [copiedBillingUrl, setCopiedBillingUrl] = useState(false)
  const copyTimerRef = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null))
  const data = billing.data

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
  }, [])

  async function copyBillingAddress() {
    hapticLight()
    await Clipboard.setStringAsync(billingUrl).catch(() => {})
    setCopiedBillingUrl(true)
    showToast({ message: t('billingLinkCopiedToast'), tone: 'purple', seconds: 4 })
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => setCopiedBillingUrl(false), 2600)
  }
  const activeProPlan = resolveActiveProPlan(data)
  const isMonthlyActive = activeProPlan === 'monthly'
  const isYearlyActive = activeProPlan === 'yearly'

  let activeUntilText = ''
  if (data?.activeUntil) {
    try {
      activeUntilText = new Intl.DateTimeFormat(intlLocale(lang), {
        timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
      }).format(new Date(data.activeUntil))
    } catch {
      activeUntilText = formatIstInput(data.activeUntil)
    }
  }

  const packs = [
    {
      id: 'free',
      title: t('billingPackFreeTitle'),
      price: t('billingPackFreePrice'),
      desc: t('billingPackFreeDesc'),
      badge: data && !data.pro && data.freeRemaining > 0 ? t('billingPackActiveBadge') : t('billingPackFreeBadge'),
      active: Boolean(data && !data.pro && data.freeRemaining > 0),
    },
    ...(data ? [
      {
        id: 'monthly',
        title: t('billingPackMonthlyTitle'),
        price: t('billingPackMonthlyPrice', { price: money(data.plans.monthly.pricePaise) }),
        desc: t('billingPackMonthlyDesc'),
        badge: isMonthlyActive ? t('billingPackActiveBadge') : null,
        active: isMonthlyActive,
      },
      {
        id: 'yearly',
        title: t('billingPackYearlyTitle'),
        price: t('billingPackYearlyPrice', { price: money(data.plans.yearly.pricePaise) }),
        desc: t('billingPackYearlyDesc'),
        badge: isYearlyActive ? t('billingPackActiveBadge') : t('billingPackBestValue'),
        active: isYearlyActive,
      },
      {
        id: 'item',
        title: t('billingPackItemTitle'),
        price: t('billingPackItemPrice', { price: money(data.plans.item.pricePaise) }),
        desc: t('billingPackItemDesc'),
        badge: !data.pro && data.credits > 0 ? t('billingPackActiveBadge') : null,
        active: Boolean(!data.pro && data.credits > 0),
      },
    ] : []),
  ]
  const isIos = Platform.OS === 'ios'

  return (
    <View style={styles.container}>
      <Label display size={34}>{t('billingTitle')}</Label>
      <Label size={11} bold tone={color.muted}>{t('billingStatusCardTitle')}</Label>
      <View style={styles.card}>
        {billing.isPending && <Label tone={color.muted}>{t('loadingShops')}</Label>}
        {billing.isError && <Button onPress={() => billing.refetch()}>{t('retryBilling')}</Button>}
        {data && <>
          <Label bold size={16} tone={data.pro ? color.acid : color.text}>
            {data.pro ? t(proPlanSummaryKey(data)) : t('billingFreeRemaining', { freeRemaining: data.freeRemaining, credits: data.credits })}
          </Label>
          {activeUntilText ? <Label size={12} tone={color.muted}>{t('billingActiveUntil', { date: activeUntilText })}</Label> : null}
          {data.autopay?.status ? (
            <Label size={12} tone={color.purple}>
              {t('billingAutopayStatus', { status: data.autopay.status.toUpperCase() })}
            </Label>
          ) : null}
        </>}
      </View>

      {isIos ? (
        <View style={[styles.card, styles.portalCard]}>
          <View style={[styles.badge, { backgroundColor: color.mode === 'light' ? '#FFFFFF' : '#2C254B', alignSelf: 'flex-start' }]}>
            <Label size={10} bold tone={color.purple}>{t('billingIosNoteTitle')}</Label>
          </View>
          <Label display size={20}>{t('billingIosGuideTitle')}</Label>
          <Label size={13} tone={color.muted}>{t('billingIosNoteBody')}</Label>
          <View style={styles.stepsBox}>
            <Label size={12.5} tone={color.text}>{t('billingIosStep1')}</Label>
            <Label size={12.5} tone={color.text}>{t('billingIosStep2')}</Label>
            <Label size={12.5} tone={color.text}>{t('billingIosStep3')}</Label>
            <Label size={12.5} tone={color.text}>{t('billingIosStep4')}</Label>
          </View>
          <Label size={10} bold tone={color.muted}>{t('billingCopyUrlLabel')}</Label>
          <AnimatedPress
            accessibilityRole="button"
            accessibilityLabel={`${t('billingCopyLinkBtn')} ${billingUrl}`}
            pressScale={0.97}
            onPress={copyBillingAddress}
            style={[styles.copyUrlBox, copiedBillingUrl && styles.copyUrlBoxCopied]}
          >
            <Label bold size={12} selectable style={styles.copyUrlText}>{billingUrl}</Label>
            <View style={[styles.copyPill, copiedBillingUrl && styles.copyPillDone]}>
              {copiedBillingUrl ? <Check size={13} color={onAccent} /> : null}
              <Label size={11} bold tone={copiedBillingUrl ? onAccent : color.acid}>
                {copiedBillingUrl ? t('billingCopiedLinkBtn') : t('billingCopyLinkBtn')}
              </Label>
            </View>
          </AnimatedPress>
        </View>
      ) : (
        <>
          <View style={[styles.card, styles.portalCard]}>
            <View style={[styles.badge, { backgroundColor: color.mode === 'light' ? '#FFFFFF' : '#2C254B', alignSelf: 'flex-start' }]}>
              <Label size={10} bold tone={color.purple}>{t('billingPortalCardBadge')}</Label>
            </View>
            <Label display size={22}>{t('billingPortalCardTitle')}</Label>
            <Label size={13} tone={color.muted}>{t('billingPortalCardBody')}</Label>
            {onOpenWebPortal ? (
              <AnimatedPress
                accessibilityRole="button"
                accessibilityState={{ disabled: openingPortal }}
                disabled={openingPortal}
                pressScale={0.96}
                onPress={() => onOpenWebPortal()}
                style={styles.portalBtn}
              >
                <Label bold style={{ textAlign: 'center' }} tone={onAccent}>
                  {openingPortal ? t('openingWebPortal') : t('openWebBillingBtn')}
                </Label>
                <ArrowUpRight size={17} color={onAccent} />
              </AnimatedPress>
            ) : null}
          </View>

          <Label size={11} bold tone={color.muted}>{t('billingPacksTitle')}</Label>
          <Label size={12} tone={color.muted}>{t('billingReadOnlyHint')}</Label>
          {packs.map((pack, idx) => {
            const usePurple = pack.id === 'yearly' && !pack.active
            return (
            <Animated.View key={pack.id}
              entering={reduced ? undefined : FadeInUp.delay(idx * 45).duration(220)}
              style={[styles.card, pack.active && styles.cardActive]}>
              <View style={styles.packHead}>
                <Label bold size={15} style={{ flex: 1 }}>{pack.title}</Label>
                {pack.badge ? (
                  <View style={[styles.badge, usePurple && { backgroundColor: color.purpleSurface }, pack.active && styles.badgeActive]}>
                    <Label size={10} bold tone={pack.active ? '#080908' : (usePurple ? color.purple : color.acid)}>{pack.badge}</Label>
                  </View>
                ) : null}
              </View>
              <Label display size={26} tone={usePurple ? color.purple : color.acid}>{pack.price}</Label>
              <Label size={12} tone={color.muted}>{pack.desc}</Label>
            </Animated.View>
            )
          })}

          <Label size={11} bold tone={color.muted}>{t('billingCheckoutNoteTitle')}</Label>
          <View style={styles.card}>
            <Label size={12} tone={color.muted}>{t('billingCheckoutNote')}</Label>
          </View>
        </>
      )}

      <Label size={11} bold tone={color.muted}>{t('billingFaqsTitle')}</Label>
      {faqIds.map(id => {
        const expanded = openFaq === id
        return (
          <AnimatedPress key={id} pressScale={0.985} accessibilityRole="button" accessibilityState={{ expanded }}
            onPress={() => setOpenFaq(expanded ? '' : id)}
            style={[styles.card, expanded && styles.cardActive]}>
            <View style={styles.packHead}>
              <Label bold size={13} style={{ flex: 1 }}>{t(`${id}Q`)}</Label>
              <AnimatedRotate active={expanded} deg={90}>
                <ChevronRight size={17} color={expanded ? color.purple : color.muted} />
              </AnimatedRotate>
            </View>
            <Collapsible open={expanded}>
              <Label size={12} tone={color.muted} style={{ paddingTop: 4 }}>{t(`${id}A`)}</Label>
            </Collapsible>
          </AnimatedPress>
        )
      })}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  container: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  clockRow: { flexDirection: 'row', gap: 8 },
  numPill: { minWidth: 42, minHeight: 40, borderRadius: 10, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  numPillActive: { backgroundColor: '#C8E337' },
  previewBox: { padding: 12, borderRadius: 12, backgroundColor: color.surface, gap: 4 },
  card: {
    padding: 14, borderRadius: 16, backgroundColor: color.panel, gap: 7,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 } : {}),
  },
  cardActive: { backgroundColor: color.accentSurface },
  portalCard: { backgroundColor: color.purpleSurface, gap: 9 },
  portalBtn: {
    marginTop: 4, minHeight: 48, borderRadius: 14, backgroundColor: '#C8E337',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16,
  },
  stepsBox: { backgroundColor: color.surface, borderRadius: 14, padding: 12, gap: 6 },
  copyUrlBox: {
    backgroundColor: color.panel, borderRadius: 14, padding: 11,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  copyUrlBoxCopied: { backgroundColor: color.accentSurface },
  copyUrlText: { flex: 1, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  copyPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: color.accentSurface,
  },
  copyPillDone: { backgroundColor: '#C8E337' },
  packHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: color.accentSurface },
  badgeActive: { backgroundColor: '#C8E337' },
  wheelLabels: { flexDirection: 'row', gap: 8 },
  wheelGrid: { flexDirection: 'row', gap: 8 },
  wheelBox: { height: ROW_H * 3, borderRadius: 14, backgroundColor: color.surface, overflow: 'hidden', position: 'relative' },
  wheelHighlight: { position: 'absolute', left: 4, right: 4, top: ROW_H, height: ROW_H, borderRadius: 10, backgroundColor: color.accentSurface },
  wheelRow: { height: ROW_H, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  calNavBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: color.buttonFill, alignItems: 'center', justifyContent: 'center' },
  calGrid: { gap: 6 },
  calWeekRow: { flexDirection: 'row', gap: 6 },
  calWeekCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  calDayCell: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  calDayBtn: { borderRadius: 10 },
  calDayToday: { backgroundColor: color.surface },
  calDayActive: { backgroundColor: '#C8E337' },
}))
