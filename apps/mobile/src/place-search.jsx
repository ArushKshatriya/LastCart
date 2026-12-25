import { inIndiaBounds } from '@lastcart/shared'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Keyboard, StyleSheet, TextInput, View } from 'react-native'
import { tLocality, useT } from './i18n'
import { Compass, Map, Search, X } from './icons'
import { detectCurrentLocation, fetchSuggestedAreas, indiaCityHubs, reverseLocatePlace } from './location'
import { useShop } from './state'
import { accentFill, fonts, onAccent, themedStyles, useTheme } from './theme'
import { AnimatedPress, Label } from './ui'

export function useLocateMe(onLocated = undefined) {
  const { t } = useT()
  const setPlace = useShop(state => state.setPlace)
  const [finding, setFinding] = useState(false)
  const [statusKey, setStatusKey] = useState('')

  async function locate() {
    setFinding(true)
    setStatusKey('')
    try {
      const res = await detectCurrentLocation({ requestPermission: true })
      if (!res.ok) {
        if (res.reason === 'permission_denied') setStatusKey('locPermissionOff')
        else if (res.reason === 'services_off') setStatusKey('locServicesOff')
        else setStatusKey('locFailed')
        return false
      }
      const coords = [res.longitude, res.latitude]
      setPlace({ label: 'Current location', coordinates: coords, gps: true })
      onLocated?.()
      if (res.accuracy != null && res.accuracy > 100) {
        setStatusKey('locApprox')
      }
      void reverseLocatePlace(res.latitude, res.longitude).then(resolved => {
        if (!resolved?.label) return
        const current = useShop.getState().place
        if (current?.gps && current.coordinates?.[0] === coords[0] && current.coordinates?.[1] === coords[1]) {
          useShop.getState().setPlace({ label: resolved.label, coordinates: coords, gps: true })
        }
      })
      return true
    } finally {
      setFinding(false)
    }
  }

  return { locate, finding, locationStatus: statusKey ? t(statusKey) : '' }
}

const geocoder = process.env.EXPO_PUBLIC_GEOCODER_URL || 'https://photon.komoot.io'

const hubBiasCoords = {
  'Thane West': [72.9781, 19.2183],
  Mumbai: [72.8777, 19.076],
  'Navi Mumbai': [73.0297, 19.033],
}

async function searchPlaces(query, signal, biasCoords) {
  const params = new URLSearchParams({ q: query, limit: '6', lang: 'en' })
  if (Array.isArray(biasCoords) && biasCoords.length === 2 && Number.isFinite(biasCoords[0]) && Number.isFinite(biasCoords[1])) {
    params.set('lon', String(biasCoords[0]))
    params.set('lat', String(biasCoords[1]))
  }
  const response = await fetch(`${geocoder.replace(/\/$/, '')}/api/?${params}`, { signal }).catch(() => null)
  const features = response?.ok ? (await response.json().catch(() => null))?.features : null
  const photonMatches = (Array.isArray(features) ? features : []).flatMap(feature => {
    const [longitude, latitude] = feature.geometry?.coordinates ?? []
    const address = feature.properties ?? {}
    const { street, housenumber, name, district, city, county, state, country, countrycode } = address
    const title = name || [housenumber, street].filter(Boolean).join(' ') || city
    if (!title || !Number.isFinite(longitude) || !Number.isFinite(latitude) ||
      Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return []
    const detail = [...new Set([street, district, city || county, state, country].filter(part => part && part !== title))].join(', ')
    const isIndia = ['in', 'ind'].includes(String(countrycode).toLowerCase()) || inIndiaBounds(latitude, longitude)
    return [{ label: [title, detail].filter(Boolean).join(', '), title, detail, coordinates: [longitude, latitude], isIndia }]
  })
  const indiaPhoton = photonMatches.filter(item => item.isIndia)
  if (indiaPhoton.length) return indiaPhoton.map(({ isIndia: _ignore, ...item }) => item)

  // Nominatim India-scoped fallback for hyperlocal neighbourhoods, streets, and PIN codes
  const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&countrycodes=in&format=jsonv2&addressdetails=1&limit=5`
  const nomRes = await fetch(nomUrl, { headers: { 'User-Agent': 'LastCart/1.0' }, signal }).catch(() => null)
  if (nomRes?.ok) {
    const nomData = await nomRes.json().catch(() => null)
    const nomMatches = (Array.isArray(nomData) ? nomData : []).flatMap(item => {
      const latitude = Number(item?.lat)
      const longitude = Number(item?.lon)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
      const addr = item.address ?? {}
      const title = item.name || addr.suburb || addr.neighbourhood || addr.road || addr.city || addr.town || addr.postcode
      if (!title) return []
      const detail = [...new Set([addr.road, addr.suburb, addr.city || addr.town || addr.state_district, addr.state].filter(part => part && part !== title))].join(', ')
      return [{ label: [title, detail].filter(Boolean).join(', '), title, detail, coordinates: [longitude, latitude] }]
    })
    if (nomMatches.length) return nomMatches
  }
  if (!response?.ok && !nomRes?.ok) throw new Error('place_search_failed')
  return photonMatches.map(({ isIndia: _ignore, ...item }) => item)
}

export function PlaceSearch() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t, lang } = useT()
  const place = useShop(state => state.place)
  const locality = useShop(state => state.locality)
  const setPlace = useShop(state => state.setPlace)
  const recentPlaces = useShop(state => state.recentPlaces)
  const clearRecentPlaces = useShop(state => state.clearRecentPlaces)
  const { locate, finding, locationStatus } = useLocateMe()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (place) return
    let active = true
    void detectCurrentLocation({ requestPermission: false }).then(async res => {
      if (!active || !res.ok || useShop.getState().place) return
      const coords = [res.longitude, res.latitude]
      const resolved = await reverseLocatePlace(res.latitude, res.longitude).catch(() => null)
      if (!active || useShop.getState().place) return
      useShop.getState().setPlace({ label: resolved?.label || 'Current location', coordinates: coords, gps: true })
    })
    return () => { active = false }
  }, [place])
  const biasCoords = place?.coordinates ?? hubBiasCoords[locality] ?? [78.9629, 20.5937]
  const areaKeyLng = place?.coordinates ? place.coordinates[0].toFixed(2) : null
  const areaKeyLat = place?.coordinates ? place.coordinates[1].toFixed(2) : null
  const suggestedAreas = useQuery({
    queryKey: ['suggested-areas', areaKeyLng, areaKeyLat],
    enabled: Boolean(place?.coordinates),
    queryFn: ({ signal }) => fetchSuggestedAreas(place.coordinates[1], place.coordinates[0], signal),
    staleTime: 10 * 60_000,
    retry: false,
  })
  const ready = query.trim().length >= 3 && query.trim() === debounced
  const results = useQuery({
    queryKey: ['places', debounced, locality, areaKeyLng, areaKeyLat], enabled: ready,
    queryFn: ({ signal }) => searchPlaces(debounced, signal, biasCoords),
    staleTime: 5 * 60 * 1000, retry: false,
  })
  function choose(result) {
    setPlace({ label: result.label, coordinates: result.coordinates })
    setQuery('')
    Keyboard.dismiss()
  }
  const hasSuggestedLocalAreas = Boolean(place?.coordinates && suggestedAreas.data?.length)
  const currentPlaceText = place?.gps
    ? (place.label && place.label !== 'Current location' ? `${t('currentLocation')} · ${place.label}` : t('currentLocation'))
    : (place?.label ?? tLocality(lang, locality))
  return <View style={styles.container}>
    <View style={styles.field}>
      <Search size={18} color={color.input.hint} />
      <TextInput accessibilityLabel={t('placePlaceholder')} style={styles.input}
        value={query} onChangeText={setQuery} autoCorrect={false} maxLength={120}
        placeholder={t('placePlaceholder')} placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" />
      {query ? <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel={t('clearSearchA11y')} onPress={() => { setQuery(''); setDebounced('') }} style={styles.clear}>
        <X size={17} color={color.input.hint} />
      </AnimatedPress> : null}
    </View>
    {ready && <View style={styles.results}>
      {results.isPending && <ActivityIndicator color={color.acid} style={styles.status} />}
      {results.isError && <AnimatedPress pressScale={0.97} accessibilityRole="button" onPress={() => results.refetch()} style={styles.status}>
        <Label tone={color.muted}>{t('placesSearchError')}</Label>
      </AnimatedPress>}
      {results.isSuccess && !results.data.length && <Label tone={color.muted} style={styles.status}>{t('placesNoMatch')}</Label>}
      {results.data?.map((item, index) => <AnimatedPress key={`${item.coordinates.join(',')}-${index}`}
        pressScale={0.98} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => choose(item)} style={styles.result}>
        <Map size={17} color={color.acid} />
        <View style={styles.resultText}>
          <Label bold numberOfLines={1}>{item.title}</Label>
          {item.detail ? <Label tone={color.muted} size={11} numberOfLines={2}>{item.detail}</Label> : null}
        </View>
      </AnimatedPress>)}
      {results.isSuccess && <Label size={10} tone={color.muted} style={styles.attribution}>{t('osmAttribution')}</Label>}
    </View>}
    <View style={styles.presetBlock}>
      <Label size={10} tone={color.muted} bold style={styles.presetHeading}>
        {hasSuggestedLocalAreas ? t('nearbySuggestedAreas') : t('quickAreas')}
      </Label>
      <View style={styles.chipRow}>
        <AnimatedPress pressScale={0.94} accessibilityRole="button" accessibilityLabel={t('nearMe')} disabled={finding}
          onPress={() => { Keyboard.dismiss(); void locate() }}
          style={[styles.chip, place?.gps && styles.chipActive]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Compass size={12} color={place?.gps ? onAccent : color.acid} />
            <Label size={11} bold tone={place?.gps ? onAccent : color.text}>{finding ? t('locating') : t('nearMe')}</Label>
          </View>
        </AnimatedPress>
        {hasSuggestedLocalAreas
          ? suggestedAreas.data.map(area => {
              const active = Boolean(place && !place.gps && place.label === area.label)
              return (
                <AnimatedPress key={area.label} pressScale={0.94} accessibilityRole="button" accessibilityLabel={area.label}
                  onPress={() => { setPlace({ label: area.label, coordinates: area.coordinates }); Keyboard.dismiss() }}
                  style={[styles.chip, active && styles.chipActive]}>
                  <Label size={11} bold numberOfLines={1} tone={active ? onAccent : color.text}>{area.shortLabel || area.label}</Label>
                </AnimatedPress>
              )
            })
          : indiaCityHubs.map(hub => {
              const active = Boolean(place && !place.gps && place.label === hub.label)
              return (
                <AnimatedPress key={hub.label} pressScale={0.94} accessibilityRole="button" accessibilityLabel={hub.label}
                  onPress={() => { setPlace({ label: hub.label, coordinates: hub.coordinates }); Keyboard.dismiss() }}
                  style={[styles.chip, active && styles.chipActive]}>
                  <Label size={11} bold tone={active ? onAccent : color.text}>{hub.label}</Label>
                </AnimatedPress>
              )
            })}
      </View>
      {locationStatus ? <Label size={11} tone={color.orange}>{locationStatus}</Label> : null}
    </View>
    {recentPlaces.length > 0 && <View style={styles.presetBlock}>
      <View style={styles.presetHeader}>
        <Label size={10} tone={color.muted} bold style={styles.presetHeading}>{t('recentAreas')}</Label>
        <AnimatedPress pressScale={0.92} accessibilityRole="button" onPress={clearRecentPlaces}>
          <Label size={11} bold tone={color.muted}>{t('clear')}</Label>
        </AnimatedPress>
      </View>
      <View style={styles.chipRow}>
        {recentPlaces.map(saved => {
          const active = place?.label === saved.label
          return <AnimatedPress key={saved.label} pressScale={0.94} accessibilityRole="button" accessibilityLabel={saved.label}
            onPress={() => { setPlace(saved); Keyboard.dismiss() }}
            style={[styles.chip, active && styles.chipActive]}>
            <Label size={11} bold numberOfLines={1} tone={active ? onAccent : color.text}>{saved.label}</Label>
          </AnimatedPress>
        })}
      </View>
    </View>}
    <View style={styles.selection} accessibilityLiveRegion="polite">
      <Map size={15} color={color.acid} />
      <Label bold size={12} style={styles.resultText}>{currentPlaceText}</Label>
      {place && <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel={t('clearLocationA11y')}
        onPress={() => setPlace(null)} style={styles.clear}>
        <X size={16} color={color.muted} />
      </AnimatedPress>}
    </View>
  </View>
}

const getStyles = themedStyles(color => StyleSheet.create({
  container: { gap: 8, marginBottom: 12 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 14, backgroundColor: color.input.fill, paddingLeft: 12, minHeight: 46 },
  input: { color: color.input.text, flex: 1, fontFamily: fonts.body, minHeight: 44, paddingRight: 8 },
  clear: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  presetBlock: { gap: 5 },
  presetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  presetHeading: { letterSpacing: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: color.panel, maxWidth: '100%',
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1 } : {}),
  },
  chipActive: { backgroundColor: accentFill },
  selection: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  results: {
    borderRadius: 12, backgroundColor: color.panel,
    ...(color.mode === 'light' ? { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 3 } : {}),
  },
  result: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingHorizontal: 11, paddingVertical: 8 },
  resultText: { flex: 1, minWidth: 0 },
  status: { padding: 11 },
  attribution: { paddingHorizontal: 11, paddingBottom: 8 },
}))
