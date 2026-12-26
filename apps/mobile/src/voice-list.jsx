import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, TextInput, View } from 'react-native'
import { Mic } from './icons'
import { hapticLight, hapticMedium, hapticSuccess, hapticWarning } from './haptics'
import { useT } from './i18n'
import { onAccent, purpleFill, themedStyles, useTheme } from './theme'
import { AnimatedPress, Button, Label } from './ui'

let audioMod = null
try { audioMod = require('expo-audio') } catch {}

function buildVoicePreset() {
  const base = audioMod?.RecordingPresets?.HIGH_QUALITY ?? {}
  return {
    ...base,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 32000,
  }
}

function resolveVoiceError(t, err) {
  const code = String(/** @type {{ message?: string } | null} */ (err)?.message || '')
  if (code === 'voice_whisper_empty') return t('voiceWhisperEmptyError')
  if (code === 'voice_audio_empty' || code === 'voice_transcript_required') return t('voiceAudioEmptyError')
  if (code === 'network_error') return t('voiceNetworkError')
  if (code === 'sign_in_required' || code === 'merchant_required') return t('mErrMerchantRequired')
  if (code === 'request_too_large') return t('voiceTooLargeError')
  return t('voiceParseFailedError')
}

function AudioMicButton({ disabled, busy, onAudioRecorded, onError }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const holdRef = useRef(false)
  const startedAtRef = useRef(0)
  const recorder = audioMod.useAudioRecorder(buildVoicePreset())

  useEffect(() => {
    if (!recording) {
      setSeconds(0)
      return undefined
    }
    const timer = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(timer)
  }, [recording])

  async function startRecording() {
    if (disabled || busy || recording) return
    onError('')
    try {
      const perm = await audioMod.AudioModule.requestRecordingPermissionsAsync()
      if (!perm?.granted) {
        holdRef.current = false
        onError(t('voiceMicPermissionError'))
        return
      }
      if (typeof audioMod.setAudioModeAsync === 'function') {
        await audioMod.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      }
      await recorder.prepareToRecordAsync()
      recorder.record()
      startedAtRef.current = Date.now()
      setRecording(true)
      hapticMedium()
    } catch {
      holdRef.current = false
      setRecording(false)
      hapticWarning()
      onError(t('voiceMicFailedError'))
    }
  }

  async function stopRecording() {
    if (!recording) return
    const elapsed = Date.now() - startedAtRef.current
    holdRef.current = false
    setRecording(false)
    hapticMedium()
    try {
      await recorder.stop()
      if (elapsed < 450) {
        hapticWarning()
        onError(t('voiceTooShortError'))
        return
      }
      const uri = recorder.uri || recorder.getStatus?.()?.url
      if (uri) await onAudioRecorded(uri)
      else {
        hapticWarning()
        onError(t('voiceMicFailedError'))
      }
    } catch {
      hapticWarning()
      onError(t('voiceMicFailedError'))
    }
  }

  function handlePress() {
    if (holdRef.current) return
    if (recording) void stopRecording()
    else void startRecording()
  }

  return (
    <AnimatedPress
      pressScale={0.96}
      disabled={disabled || busy}
      disabledOpacity={0.5}
      accessibilityRole="button"
      accessibilityLabel={recording ? t('voiceStopBtn') : t('voiceHoldMicBtn')}
      onPress={handlePress}
      onLongPress={() => {
        if (!recording) {
          holdRef.current = true
          void startRecording()
        }
      }}
      onPressOut={() => {
        if (holdRef.current && recording) void stopRecording()
      }}
      style={[styles.micBtn, recording && styles.micBtnActive]}
    >
      <Mic size={18} color={recording ? onAccent : color.purple} />
      <Label bold size={14} tone={recording ? onAccent : color.text} style={{ flexShrink: 1, textAlign: 'center' }}>
        {recording ? t('voiceListeningLabel', { seconds }) : busy ? t('voiceParsingBtn') : t('voiceHoldMicBtn')}
      </Label>
    </AnimatedPress>
  )
}

export function VoiceListCard({ disabled = false, onParseAudio, onParseText }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [transcript, setTranscript] = useState('')
  const [busy, setBusy] = useState(false)
  const [heardText, setHeardText] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const canUseAudio = Platform.OS !== 'web' && Boolean(audioMod?.useAudioRecorder && audioMod?.AudioModule)
  const examples = [
    t('voiceExample1'),
    t('voiceExample2'),
    t('voiceExample3'),
  ]

  async function runTextParse(rawText) {
    const clean = String(rawText ?? transcript).trim()
    if (clean.length < 2 || busy) {
      setErrorMsg(t('voiceTranscriptShort'))
      return
    }
    setBusy(true)
    setErrorMsg('')
    try {
      const parsed = await onParseText(clean)
      if (parsed?.transcript) setHeardText(parsed.transcript)
      hapticSuccess()
    } catch (err) {
      hapticWarning()
      setErrorMsg(resolveVoiceError(t, err))
    } finally {
      setBusy(false)
    }
  }

  async function runAudioParse(uri) {
    setBusy(true)
    setErrorMsg('')
    try {
      const parsed = await onAudioRecordedWithTrim(uri)
      if (parsed?.transcript) {
        setHeardText(parsed.transcript)
        setTranscript(parsed.transcript)
      }
      hapticSuccess()
    } catch (err) {
      hapticWarning()
      setErrorMsg(resolveVoiceError(t, err))
    } finally {
      setBusy(false)
    }
  }

  async function onAudioRecordedWithTrim(uri) {
    return onParseAudio(uri)
  }

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.iconBadge}>
          <Mic size={16} color={color.purple} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Label bold size={13} tone={color.purple}>{t('voiceCardTitle')}</Label>
          <Label size={12} tone={color.muted}>{t('voiceCardSubtitle')}</Label>
        </View>
      </View>

      {canUseAudio ? (
        <AudioMicButton
          disabled={disabled}
          busy={busy}
          onAudioRecorded={runAudioParse}
          onError={setErrorMsg}
        />
      ) : null}

      <View style={styles.exampleBox}>
        <Label bold size={11} tone={color.acid}>{t('voiceExamplesTitle')}</Label>
        {examples.map((sample, idx) => (
          <AnimatedPress
            key={idx}
            pressScale={0.985}
            disabled={disabled || busy}
            onPress={() => {
              setTranscript(sample)
              void runTextParse(sample)
            }}
            style={styles.examplePill}
          >
            <View style={styles.examplePillRow}>
              <View style={styles.exampleTextWrap}>
                <Label size={12} tone={color.text} style={styles.exampleText}>"{sample}"</Label>
              </View>
              <View style={styles.exampleTryBadge}>
                <Label bold size={10} tone={color.purple}>{t('voiceTryExample')}</Label>
              </View>
            </View>
          </AnimatedPress>
        ))}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={t('voiceTypeLabel')}
          placeholder={t('voiceTypePlaceholder')}
          placeholderTextColor={color.input.hint}
          selectionColor={color.input.accent}
          style={styles.input}
          value={transcript}
          onChangeText={val => {
            setErrorMsg('')
            setTranscript(val)
          }}
          multiline
          maxLength={300}
        />
      </View>

      <Button accent="purple" selected={transcript.trim().length >= 2} disabled={disabled || busy || transcript.trim().length < 2}
        onPress={() => void runTextParse(transcript)}>
        {busy ? t('voiceParsingBtn') : t('voiceFillFormBtn')}
      </Button>

      {heardText ? (
        <View style={styles.heardBox}>
          <Label size={11} bold tone={color.acid}>{t('voiceHeardPrefix')}</Label>
          <Label size={12} tone={color.text}>"{heardText}"</Label>
        </View>
      ) : null}

      {errorMsg ? <Label size={12} tone={color.orange}>{errorMsg}</Label> : null}
    </View>
  )
}

export function VoiceBagItemCard({ disabled = false, onParseAudio, onParseText }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [transcript, setTranscript] = useState('')
  const [busy, setBusy] = useState(false)
  const [addedNote, setAddedNote] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const canUseAudio = Platform.OS !== 'web' && Boolean(audioMod?.useAudioRecorder && audioMod?.AudioModule)
  const examples = [
    t('voiceBagExample1'),
    t('voiceBagExample2'),
    t('voiceBagExample3'),
  ]

  async function runTextAdd(rawText) {
    const clean = String(rawText ?? transcript).trim()
    if (clean.length < 2 || busy) {
      setErrorMsg(t('voiceTranscriptShort'))
      return
    }
    setBusy(true)
    setErrorMsg('')
    setAddedNote('')
    try {
      const parsed = await onParseText(clean)
      const count = Array.isArray(parsed?.items) ? parsed.items.length : 0
      if (count > 0) {
        const label = parsed.items.map(i => `${i.qty} × ${i.name}`).join(', ')
        setAddedNote(t('voiceBagAddedLabel', { items: label }))
        setTranscript('')
        hapticLight()
      }
    } catch (err) {
      hapticWarning()
      setErrorMsg(resolveVoiceError(t, err))
    } finally {
      setBusy(false)
    }
  }

  async function runAudioAdd(uri) {
    setBusy(true)
    setErrorMsg('')
    setAddedNote('')
    try {
      const parsed = await onParseAudio(uri)
      const count = Array.isArray(parsed?.items) ? parsed.items.length : 0
      if (count > 0) {
        const label = parsed.items.map(i => `${i.qty} × ${i.name}`).join(', ')
        setAddedNote(t('voiceBagAddedLabel', { items: label }))
        setTranscript('')
        hapticLight()
      }
    } catch (err) {
      hapticWarning()
      setErrorMsg(resolveVoiceError(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.bagVoiceBox}>
      <View style={styles.headRow}>
        <View style={styles.iconBadge}>
          <Mic size={15} color={color.purple} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Label bold size={12} tone={color.purple}>{t('voiceBagTitle')}</Label>
          <Label size={11} tone={color.muted}>{t('voiceBagSubtitle')}</Label>
        </View>
      </View>

      {canUseAudio ? (
        <AudioMicButton
          disabled={disabled}
          busy={busy}
          onAudioRecorded={runAudioAdd}
          onError={setErrorMsg}
        />
      ) : null}

      <View style={styles.exampleBox}>
        <Label bold size={10} tone={color.acid}>{t('voiceExamplesTitle')}</Label>
        {examples.map((sample, idx) => (
          <AnimatedPress
            key={idx}
            pressScale={0.985}
            disabled={disabled || busy}
            onPress={() => void runTextAdd(sample)}
            style={styles.examplePill}
          >
            <View style={styles.examplePillRow}>
              <View style={styles.exampleTextWrap}>
                <Label size={12} tone={color.text} style={styles.exampleText}>"{sample}"</Label>
              </View>
              <View style={styles.exampleTryBadge}>
                <Label bold size={10} tone={color.purple}>{t('voiceTryExample')}</Label>
              </View>
            </View>
          </AnimatedPress>
        ))}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={t('voiceBagTitle')}
          placeholder={t('voiceBagInputPlaceholder')}
          placeholderTextColor={color.input.hint}
          selectionColor={color.input.accent}
          style={styles.input}
          value={transcript}
          onChangeText={val => {
            setErrorMsg('')
            setTranscript(val)
          }}
          multiline
          maxLength={250}
        />
      </View>

      <Button accent="purple" selected={transcript.trim().length >= 2} disabled={disabled || busy || transcript.trim().length < 2}
        onPress={() => void runTextAdd(transcript)}>
        {busy ? t('voiceParsingBtn') : t('voiceBagAddBtn')}
      </Button>

      {addedNote ? (
        <View style={styles.heardBox}>
          <Label size={12} bold tone={color.acid}>{addedNote}</Label>
        </View>
      ) : null}

      {errorMsg ? <Label size={12} tone={color.orange}>{errorMsg}</Label> : null}
    </View>
  )
}

const getStyles = themedStyles(color => StyleSheet.create({
  card: { backgroundColor: color.panel, borderRadius: 20, padding: 16, gap: 10 },
  bagVoiceBox: { backgroundColor: color.surface, borderRadius: 16, padding: 12, gap: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBadge: {
    width: 34, height: 34, borderRadius: 11, backgroundColor: color.purpleSurface,
    alignItems: 'center', justifyContent: 'center',
  },
  micBtn: {
    minHeight: 50, borderRadius: 14, backgroundColor: color.purpleSurface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14,
  },
  micBtnActive: { backgroundColor: purpleFill },
  exampleBox: { backgroundColor: color.surface, borderRadius: 14, padding: 12, gap: 8 },
  examplePill: {
    width: '100%', overflow: 'hidden',
    backgroundColor: color.buttonFill, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, minHeight: 42,
  },
  examplePillRow: {
    width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
  exampleTextWrap: { flex: 1, minWidth: 0 },
  exampleText: { lineHeight: 17 },
  exampleTryBadge: {
    flexShrink: 0, alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, backgroundColor: color.purpleSurface,
  },
  inputRow: { backgroundColor: color.input.fill, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  input: {
    color: color.input.text, fontSize: 13, minHeight: 44, textAlignVertical: 'top',
  },
  heardBox: {
    backgroundColor: color.accentSurface, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2,
  },
}))
