import { savingsPercent } from '@lastcart/shared'
import { useRef, useState } from 'react'
import { Alert, Image, Linking, Modal, Platform, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { publicBaseOrigin } from './config'
import { Download, Share2, X, Zap } from './icons'
import { intlLocale, tCategory, useT } from './i18n'
import { accentFill, coralFill, onAccent, purpleFill, themedStyles, useTheme } from './theme'
import { AnimatedPress, Button, Label, ProductImage } from './ui'

let viewShotMod = null
try { viewShotMod = require('react-native-view-shot') } catch {}

let sharingMod = null
try { sharingMod = require('expo-sharing') } catch {}

let mediaLibMod = null
try { mediaLibMod = require('expo-media-library') } catch {}

function formatPosterDate(deal, lang) {
  const ms = Number(deal?.dateAt ?? deal?.pickupUntil ?? Date.now() + 86_400_000)
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    }).format(new Date(ms)).toUpperCase()
  } catch {
    return ''
  }
}

export function buildBroadcastCaption(deal, shopName, locality) {
  if (!deal) return ''
  const pct = savingsPercent(deal)
  const priceText = `₹${(deal.pricePaise / 100).toFixed(deal.pricePaise % 100 ? 2 : 0)}`
  const mrpText = deal.originalPaise > deal.pricePaise
    ? ` (MRP ₹${(deal.originalPaise / 100).toFixed(deal.originalPaise % 100 ? 2 : 0)}${pct > 0 ? ` · ${pct}% OFF` : ''})`
    : ''
  const webLink = `${publicBaseOrigin}/deal/${encodeURIComponent(deal.id)}`
  const appLink = `lastcart://deal/${deal.id}`
  return [
    deal.happyHourTriggeredAt ? `⚡ HAPPY HOUR DROP at ${shopName || deal.shop || 'LastCart'}` : `🔥 Fresh LastCart Deal at ${shopName || deal.shop || 'our shop'}`,
    `${deal.name} — ${priceText}${mrpText}`,
    `${deal.stock} left${locality ? ` · ${locality}` : ''}`,
    `Grab now: ${webLink}`,
    `App link: ${appLink}`,
  ].join('\n')
}

export function StoryPosterModal({ visible, deal, shopName, locality = '', close }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { lang, t } = useT()
  const { width: winWidth } = useWindowDimensions()
  const posterRef = useRef(null)
  const [sharingImage, setSharingImage] = useState(false)
  const [downloadingImage, setDownloadingImage] = useState(false)
  const [statusNote, setStatusNote] = useState('')

  if (!visible || !deal) return null

  const pct = savingsPercent(deal)
  const savedPaise = Math.max(0, (deal.originalPaise ?? 0) - (deal.pricePaise ?? 0))
  const money = paise => `₹${(paise / 100).toFixed(paise % 100 ? 2 : 0)}`
  const posterWidth = Math.min(312, Math.max(240, winWidth - 48))
  const appLink = `lastcart://deal/${deal.id}`
  const webLink = `${publicBaseOrigin}/deal/${encodeURIComponent(deal.id)}`
  const expiryLabel = formatPosterDate(deal, lang)
  const shopDisplay = (shopName || deal.shop || 'LASTCART SHOP').toUpperCase()
  const happyHourLive = Boolean(deal.happyHourTriggeredAt || deal.happyHourEnabled)

  async function capturePosterPng(resultMode = 'tmpfile') {
    if (typeof viewShotMod?.captureRef !== 'function' || !posterRef.current) return null
    return viewShotMod.captureRef(posterRef.current, {
      format: 'png',
      quality: 1,
      width: 1080,
      height: 1920,
      ...(resultMode === 'data-uri' ? { result: 'data-uri' } : {}),
    })
  }

  async function sharePosterImage() {
    if (sharingImage || downloadingImage) return
    setStatusNote('')
    setSharingImage(true)
    try {
      const canCapture = Platform.OS !== 'web' && typeof viewShotMod?.captureRef === 'function' && posterRef.current
      const canShareFile = canCapture && sharingMod && await sharingMod.isAvailableAsync()
      if (canCapture && canShareFile) {
        const uri = await capturePosterPng()
        if (!uri) throw new Error('capture_failed')
        await sharingMod.shareAsync(uri, {
          mimeType: 'image/png',
          UTI: 'public.png',
          dialogTitle: t('posterShareDialog'),
        })
        setStatusNote(t('posterSharedNotice'))
      } else {
        await shareCaptionText()
      }
    } catch {
      Alert.alert(t('posterShareFailedTitle'), t('posterShareFailedBody'))
    } finally {
      setSharingImage(false)
    }
  }

  async function downloadPosterImage() {
    if (downloadingImage || sharingImage) return
    setStatusNote('')
    setDownloadingImage(true)
    try {
      if (Platform.OS === 'web') {
        const dataUri = await capturePosterPng('data-uri')
        if (!dataUri || typeof document === 'undefined') throw new Error('web_capture_failed')
        const a = document.createElement('a')
        a.href = dataUri
        a.download = `lastcart-${String(deal.name || 'story').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setStatusNote(t('posterDownloadedNotice'))
        return
      }
      const uri = await capturePosterPng()
      if (!uri) throw new Error('capture_failed')
      if (mediaLibMod?.Asset?.create && typeof mediaLibMod.requestPermissionsAsync === 'function') {
        const perm = await mediaLibMod.requestPermissionsAsync(true).catch(() => ({ granted: false }))
        if (!perm?.granted) {
          Alert.alert(t('posterShareFailedTitle'), t('posterDownloadPermDenied'))
          return
        }
        await mediaLibMod.Asset.create(uri)
        setStatusNote(t('posterDownloadedNotice'))
        return
      }
      if (sharingMod && await sharingMod.isAvailableAsync()) {
        await sharingMod.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('posterDownloadBtn') })
        setStatusNote(t('posterSharedNotice'))
        return
      }
      Alert.alert(t('posterShareFailedTitle'), t('posterDownloadFailedBody'))
    } catch {
      Alert.alert(t('posterShareFailedTitle'), t('posterDownloadFailedBody'))
    } finally {
      setDownloadingImage(false)
    }
  }

  async function shareCaptionText() {
    const caption = buildBroadcastCaption(deal, shopName, locality)
    try {
      await Share.share({ message: caption, title: deal.name })
      setStatusNote(t('posterLinkSharedNotice'))
    } catch {
      const waUrl = `https://wa.me/?text=${encodeURIComponent(caption)}`
      await Linking.openURL(waUrl).catch(() => {})
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <Label bold size={17}>{t('posterModalTitle')}</Label>
            <Label size={12} tone={color.muted}>{t('posterFormatHint')}</Label>
          </View>
          <AnimatedPress pressScale={0.86} accessibilityRole="button" accessibilityLabel={t('closeTitleCase')}
            style={styles.closeBtn} onPress={close}>
            <X size={20} color={color.text} />
          </AnimatedPress>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View ref={posterRef} collapsable={false} style={[styles.posterCanvas, { width: posterWidth }]}>
            <View style={styles.safeTopSpacer} />

            <View style={styles.topRow}>
              <View style={styles.brandRow}>
                <Image source={require('../assets/lastcart-logo.png')} resizeMode="contain"
                  style={{ width: 22, height: 22, tintColor: accentFill }} />
                <Label display size={18} tone={accentFill}>LASTCART</Label>
              </View>
              {pct > 0 && (
                <View style={styles.discountBadge}>
                  <Label bold size={12} tone={onAccent}>−{pct}% OFF</Label>
                </View>
              )}
            </View>

            <View style={styles.tagRow}>
              {happyHourLive ? (
                <View style={styles.rushPill}>
                  <Zap size={11} color={coralFill} fill={coralFill} />
                  <Label bold size={10} tone={coralFill}>
                    {deal.happyHourTriggeredAt ? 'HAPPY HOUR RUSH LIVE' : `HAPPY HOUR -${deal.happyHourExtraPct || 15}% EXTRA`}
                  </Label>
                </View>
              ) : (
                <View style={styles.catPill}>
                  <Label bold size={10} tone={purpleFill}>
                    {tCategory(lang, deal.category).toUpperCase()} · {deal.stock} LEFT
                  </Label>
                </View>
              )}
            </View>

            <View style={styles.mediaBox}>
              <ProductImage deal={deal} contain />
            </View>

            <View style={styles.detailsBlock}>
              <Label size={11} bold tone={purpleFill} numberOfLines={1}>
                {shopDisplay}{locality ? ` · ${locality.toUpperCase()}` : ''}
              </Label>
              <Label display size={26} tone="#F2F1E8" numberOfLines={2} style={{ lineHeight: 28 }}>
                {deal.name.toUpperCase()}
              </Label>

              <View style={styles.priceBox}>
                <Label display size={42} tone={accentFill} style={{ lineHeight: 44 }}>
                  {money(deal.pricePaise)}
                </Label>
                {deal.originalPaise > deal.pricePaise && (
                  <View style={{ gap: 2 }}>
                    <Label size={14} tone="#AAAE9F" style={{ textDecorationLine: 'line-through' }}>
                      MRP {money(deal.originalPaise)}
                    </Label>
                    {savedPaise > 0 && (
                      <Label bold size={11} tone={coralFill}>SAVE {money(savedPaise)}</Label>
                    )}
                  </View>
                )}
              </View>

              <View style={styles.metaStrip}>
                <View style={styles.metaCell}>
                  <Label size={9} bold tone="#8E9382">STOCK</Label>
                  <Label bold size={12} tone="#F2F1E8">{deal.stock} LEFT</Label>
                </View>
                <View style={styles.metaCell}>
                  <Label size={9} bold tone="#8E9382">EXPIRY</Label>
                  <Label bold size={12} tone="#F2F1E8">{expiryLabel || 'TODAY'}</Label>
                </View>
              </View>
            </View>

            <View style={styles.linkCard}>
              <Label bold size={10} tone={onAccent}>OPEN IN LASTCART APP</Label>
              <Label bold size={11} tone={onAccent} numberOfLines={1}>{appLink}</Label>
              <Label size={9} tone="#252A1E" numberOfLines={1}>{webLink}</Label>
            </View>

            <View style={styles.safeBottomSpacer} />
          </View>

          {statusNote ? <Label size={12} bold tone={color.acid} style={{ textAlign: 'center' }}>{statusNote}</Label> : null}

          <View style={styles.actions}>
            <Button primary disabled={sharingImage || downloadingImage} onPress={sharePosterImage}>
              {sharingImage ? t('posterGeneratingBtn') : t('posterShareStoryBtn')}
            </Button>
            <Button accent="coral" selected disabled={downloadingImage || sharingImage} onPress={downloadPosterImage}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Download size={15} color={onAccent} />
                <Label bold tone={onAccent}>
                  {downloadingImage ? t('posterDownloadingBtn') : t('posterDownloadBtn')}
                </Label>
              </View>
            </Button>
            <Button accent="purple" selected disabled={downloadingImage || sharingImage} onPress={shareCaptionText}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Share2 size={15} color={onAccent} />
                <Label bold tone={onAccent}>{t('posterShareWhatsAppBtn')}</Label>
              </View>
            </Button>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14 },
  closeBtn: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: color.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  scroll: { paddingHorizontal: 18, paddingBottom: 32, alignItems: 'center', gap: 16 },
  posterCanvas: {
    aspectRatio: 9 / 16,
    backgroundColor: '#090B08',
    borderRadius: 22,
    paddingHorizontal: 18,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  safeTopSpacer: { height: '6%' },
  safeBottomSpacer: { height: '8%' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  discountBadge: { backgroundColor: accentFill, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  tagRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  rushPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#2E1A14', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4,
  },
  catPill: { backgroundColor: '#1F1A36', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  mediaBox: {
    height: '28%',
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#141711',
    marginVertical: 6,
  },
  detailsBlock: { gap: 6 },
  priceBox: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  metaStrip: {
    flexDirection: 'row', gap: 10, marginTop: 4,
    backgroundColor: '#141711', borderRadius: 12, padding: 10,
  },
  metaCell: { flex: 1, gap: 2 },
  linkCard: {
    backgroundColor: accentFill,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    marginTop: 6,
  },
  actions: { width: '100%', gap: 10, marginTop: 4 },
}))
