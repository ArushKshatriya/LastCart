import { localities } from '@lastcart/shared'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native'
import { useT } from './i18n'
import { Map, Search, X } from './icons'
import { useShop } from './state'
import { fonts, themedStyles, useTheme } from './theme'
import { Label } from './ui'

const geocoder = process.env.EXPO_PUBLIC_GEOCODER_URL || 'https://photon.komoot.io'

async function searchPlaces(query, signal) {
  const params = new URLSearchParams({ q: query, limit: '5', lang: 'en' })
  const response = await fetch(`${geocoder.replace(/\/$/, '')}/api/?${params}`, { signal })
  if (!response.ok) throw new Error('place_search_failed')
  const { features } = await response.json()
  return (Array.isArray(features) ? features : []).flatMap(feature => {
    const [longitude, latitude] = feature.geometry?.coordinates ?? []
    const address = feature.properties ?? {}
    const { street, housenumber, name, district, city, county, state, country } = address
    const title = name || [housenumber, street].filter(Boolean).join(' ') || city
    if (!title || !Number.isFinite(longitude) || !Number.isFinite(latitude) ||
      Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return []
    const detail = [...new Set([street, district, city || county, state, country].filter(part => part && part !== title))].join(', ')
    return [{ label: [title, detail].filter(Boolean).join(', '), title, detail, coordinates: [longitude, latitude] }]
  })
}

export function PlaceSearch() {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const place = useShop(state => state.place)
  const locality = useShop(state => state.locality)
  const setPlace = useShop(state => state.setPlace)
  const setLocality = useShop(state => state.setLocality)
  const recentPlaces = useShop(state => state.recentPlaces)
  const clearRecentPlaces = useShop(state => state.clearRecentPlaces)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])
  const ready = query.trim().length >= 3 && query.trim() === debounced
  const results = useQuery({
    queryKey: ['places', debounced], enabled: ready,
    queryFn: ({ signal }) => searchPlaces(debounced, signal),
    staleTime: 5 * 60 * 1000, retry: false,
  })
  function choose(result) {
    setPlace({ label: result.label, coordinates: result.coordinates })
    setQuery('')
    Keyboard.dismiss()
  }
  return <View style={styles.container}>
    <View style={styles.field}>
      <Search size={18} color={color.input.hint} />
      <TextInput accessibilityLabel={t('placePlaceholder')} style={styles.input}
        value={query} onChangeText={setQuery} autoCorrect={false} maxLength={120}
        placeholder={t('placePlaceholder')} placeholderTextColor={color.input.hint} underlineColorAndroid="transparent" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => { setQuery(''); setDebounced('') }} style={styles.clear}>
        <X size={17} color={color.input.hint} />
      </Pressable> : null}
    </View>
    {ready && <View style={styles.results}>
      {results.isPending && <ActivityIndicator color={color.acid} style={styles.status} />}
      {results.isError && <Pressable accessibilityRole="button" onPress={() => results.refetch()} style={styles.status}>
        <Label tone={color.muted}>Couldn’t find places. Tap to retry.</Label>
      </Pressable>}
      {results.isSuccess && !results.data.length && <Label tone={color.muted} style={styles.status}>No matching places.</Label>}
      {results.data?.map((item, index) => <Pressable key={`${item.coordinates.join(',')}-${index}`}
        accessibilityRole="button" accessibilityLabel={item.label} onPress={() => choose(item)} style={styles.result}>
        <Map size={17} color={color.acid} />
        <View style={styles.resultText}>
          <Label bold numberOfLines={1}>{item.title}</Label>
          {item.detail ? <Label tone={color.muted} size={11} numberOfLines={2}>{item.detail}</Label> : null}
        </View>
      </Pressable>)}
      {results.isSuccess && <Label size={10} tone={color.muted} style={styles.attribution}>Place data © OpenStreetMap contributors</Label>}
    </View>}
    <View style={styles.presetBlock}>
      <Label size={10} tone={color.muted} bold style={styles.presetHeading}>{t('quickAreas')}</Label>
      <View style={styles.chipRow}>
        {localities.map(area => {
          const active = !place && locality === area
          return <Pressable key={area} accessibilityRole="button" accessibilityLabel={area}
            onPress={() => { setLocality(area); Keyboard.dismiss() }}
            style={[styles.chip, active && styles.chipActive]}>
            <Label size={11} bold tone={active ? color.ink : color.text}>{area}</Label>
          </Pressable>
        })}
      </View>
    </View>
    {recentPlaces.length > 0 && <View style={styles.presetBlock}>
      <View style={styles.presetHeader}>
        <Label size={10} tone={color.muted} bold style={styles.presetHeading}>{t('recentAreas')}</Label>
        <Pressable accessibilityRole="button" onPress={clearRecentPlaces}>
          <Label size={11} bold tone={color.muted}>{t('clear')}</Label>
        </Pressable>
      </View>
      <View style={styles.chipRow}>
        {recentPlaces.map(saved => {
          const active = place?.label === saved.label
          return <Pressable key={saved.label} accessibilityRole="button" accessibilityLabel={saved.label}
            onPress={() => { setPlace(saved); Keyboard.dismiss() }}
            style={[styles.chip, active && styles.chipActive]}>
            <Label size={11} bold numberOfLines={1} tone={active ? color.ink : color.text}>{saved.label}</Label>
          </Pressable>
        })}
      </View>
    </View>}
    <View style={styles.selection} accessibilityLiveRegion="polite">
      <Map size={15} color={color.acid} />
      <Label bold size={12} style={styles.resultText}>{place?.label ?? locality}</Label>
      {place && <Pressable accessibilityRole="button" accessibilityLabel="Clear selected location"
        onPress={() => setPlace(null)} style={styles.clear}>
        <X size={16} color={color.muted} />
      </Pressable>}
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
  chip: { borderWidth: 1, borderColor: color.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: color.panel, maxWidth: '100%' },
  chipActive: { backgroundColor: color.acid, borderColor: color.acid },
  selection: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  results: { borderWidth: 1, borderRadius: 10, borderColor: color.line, backgroundColor: color.panel },
  result: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingHorizontal: 11, paddingVertical: 8 },
  resultText: { flex: 1, minWidth: 0 },
  status: { padding: 11 },
  attribution: { paddingHorizontal: 11, paddingBottom: 8 },
}))
