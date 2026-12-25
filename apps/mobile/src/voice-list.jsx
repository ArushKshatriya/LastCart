import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, TextInput, View } from 'react-native'
import { Mic } from './icons'
import { useT } from './i18n'
import { onAccent, purpleFill, themedStyles, useTheme } from './theme'
import { AnimatedPress, Button, Label } from './ui'

let audioMod = null
try { audioMod = require('expo-audio') } catch {}

function AudioMicButton({ disabled, busy, onAudioRecorded, onError }) {
  const color = useTheme()
  const styles = getStyles(color)
  const { t } = useT()
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const holdRef = useRef(false)
  const recorder = audioMod.useAudioRecorder(audioMod.RecordingPresets.HIGH_QUALITY)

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
      setRecording(true)
    } catch {
      holdRef.current = false
      setRecording(false)
      onError(t('voiceMicFailedError'))
    }
  }

  async function stopRecording() {
    if (!recording) return
    holdRef.current = false
    setRecording(false)
    try {
      await recorder.stop()
      const uri = recorder.uri
      if (uri) await onAudioRecorded(uri)
      else onError(t('voiceMicFailedError'))
    } catch {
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
      <Label bold size={14} tone={recording ? onAccent : color.text}>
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
    } catch {
      setErrorMsg(t('voiceParseFailedError'))
    } finally {
      setBusy(false)
    }
  }

  async function runAudioParse(uri) {
    setBusy(true)
    setErrorMsg('')
    try {
      const parsed = await onParseAudio(uri)
      if (parsed?.transcript) {
        setHeardText(parsed.transcript)
        setTranscript(parsed.transcript)
      }
    } catch {
      setErrorMsg(t('voiceParseFailedError'))
    } finally {
      setBusy(false)
    }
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
            <Label size={12} tone={color.text}>"{sample}"</Label>
            <Label bold size={10} tone={color.purple}>{t('voiceTryExample')}</Label>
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

const getStyles = themedStyles(color => StyleSheet.create({
  card: { backgroundColor: color.panel, borderRadius: 20, padding: 16, gap: 10 },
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
  exampleBox: { backgroundColor: color.surface, borderRadius: 14, padding: 12, gap: 6 },
  examplePill: {
    backgroundColor: color.buttonFill, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  inputRow: { backgroundColor: color.input.fill, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  input: {
    color: color.input.text, fontSize: 13, minHeight: 44, textAlignVertical: 'top',
  },
  heardBox: {
    backgroundColor: color.accentSurface, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2,
  },
}))
