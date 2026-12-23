import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Audio, type AVPlaybackSource } from 'expo-av'

const TIMEFRAME_GROUPS = [
  ['M1', 'M2', 'M3', 'M5'],
  ['M15', 'M30'],
  ['H1', 'H3', 'H4'],
] as const

type Timeframe = (typeof TIMEFRAME_GROUPS)[number][number]
const TIMEFRAMES: Timeframe[] = TIMEFRAME_GROUPS.flat()

const DURATIONS: Record<Timeframe, number> = {
  M1: 60_000,
  M2: 120_000,
  M3: 180_000,
  M5: 300_000,
  M15: 900_000,
  M30: 1_800_000,
  H1: 3_600_000,
  H3: 10_800_000,
  H4: 14_400_000,
}

const STORAGE_KEY = 'trading-timer-timeframes'
const CLOSE_OFFSETS_STORAGE_KEY = 'trading-timer-close-offsets'
const HIDDEN_LOG_FRAMES_STORAGE_KEY = 'trading-timer-hidden-log-timeframes'
const SHOW_ALL_LOGS_STORAGE_KEY = 'trading-timer-show-all-logs'
const SOUND_SETTINGS_STORAGE_KEY = 'trading-timer-sound-settings'

type SoundChoice =
  | 'builtin:click'
  | 'builtin:pings-2'
  | 'builtin:pings-3'
  | 'builtin:bell'
  | 'builtin:gong'
  | 'builtin:deep-bell'
  | 'builtin:horn'
  | `file:${string}`

const DEFAULT_SOUND_SETTINGS: Record<Timeframe, SoundChoice> = {
  M1: 'builtin:click',
  M2: 'builtin:pings-2',
  M3: 'builtin:pings-3',
  M5: 'builtin:bell',
  M15: 'file:/hawk.mp3',
  M30: 'file:/raven.mp3',
  H1: 'builtin:gong',
  H3: 'builtin:deep-bell',
  H4: 'builtin:horn',
}

const BUILTIN_SOUND_OPTIONS: { value: SoundChoice; label: string }[] = [
  { value: 'builtin:click', label: 'Built-in: Click' },
  { value: 'builtin:pings-2', label: 'Built-in: 2 pings' },
  { value: 'builtin:pings-3', label: 'Built-in: 3 pings' },
  { value: 'builtin:bell', label: 'Built-in: Bell' },
  { value: 'builtin:gong', label: 'Built-in: Gong' },
  { value: 'builtin:deep-bell', label: 'Built-in: Deep bell' },
  { value: 'builtin:horn', label: 'Built-in: Horn' },
]

const AUDIO_FILE_OPTIONS: { value: SoundChoice; label: string }[] = [
  { value: 'file:/hawk.mp3', label: 'File: hawk.mp3' },
  { value: 'file:/raven.mp3', label: 'File: raven.mp3' },
  { value: 'file:/audio/andrew/H1.mp3', label: 'Andrew: H1' },
  { value: 'file:/audio/andrew/H4 - H1 - M30 - M15 (excited).mp3', label: 'Andrew: H4 - H1 - M30 - M15 (excited)' },
  { value: 'file:/audio/andrew/H4 - H1 - M30 - M15.mp3', label: 'Andrew: H4 - H1 - M30 - M15' },
  { value: 'file:/audio/andrew/M1.mp3', label: 'Andrew: M1' },
  { value: 'file:/audio/andrew/M15.mp3', label: 'Andrew: M15' },
  { value: 'file:/audio/andrew/M2 - M1.mp3', label: 'Andrew: M2 - M1' },
  { value: 'file:/audio/andrew/M2.mp3', label: 'Andrew: M2' },
  { value: 'file:/audio/andrew/M3 - M1.mp3', label: 'Andrew: M3 - M1' },
  { value: 'file:/audio/andrew/M3 - M2 - M1.mp3', label: 'Andrew: M3 - M2 - M1' },
  { value: 'file:/audio/andrew/M3.mp3', label: 'Andrew: M3' },
  { value: 'file:/audio/andrew/M30.mp3', label: 'Andrew: M30' },
  { value: 'file:/audio/andrew/M5.mp3', label: 'Andrew: M5' },
  { value: 'file:/audio/spuds-grandpa/H1.mp3', label: 'Spuds Grandpa: H1' },
  { value: 'file:/audio/spuds-grandpa/H4.mp3', label: 'Spuds Grandpa: H4' },
  { value: 'file:/audio/spuds-grandpa/M1.mp3', label: 'Spuds Grandpa: M1' },
  { value: 'file:/audio/spuds-grandpa/M15.mp3', label: 'Spuds Grandpa: M15' },
  { value: 'file:/audio/spuds-grandpa/M2.mp3', label: 'Spuds Grandpa: M2' },
  { value: 'file:/audio/spuds-grandpa/M3 - M2.mp3', label: 'Spuds Grandpa: M3 - M2' },
  { value: 'file:/audio/spuds-grandpa/M3.mp3', label: 'Spuds Grandpa: M3' },
  { value: 'file:/audio/spuds-grandpa/M30.mp3', label: 'Spuds Grandpa: M30' },
  { value: 'file:/audio/spuds-grandpa/M5.mp3', label: 'Spuds Grandpa: M5' },
]

const SOUND_OPTIONS = [...BUILTIN_SOUND_OPTIONS, ...AUDIO_FILE_OPTIONS]
const SOUND_OPTION_VALUES = new Set(SOUND_OPTIONS.map(option => option.value))

const SOUND_ASSETS: Record<string, AVPlaybackSource> = {
  'builtin:click': require('./assets/audio/click.wav'),
  'builtin:pings-2': require('./assets/audio/pings2.wav'),
  'builtin:pings-3': require('./assets/audio/pings3.wav'),
  'builtin:bell': require('./assets/audio/bell.wav'),
  'builtin:gong': require('./assets/audio/gong.wav'),
  'builtin:deep-bell': require('./assets/audio/deepbell.wav'),
  'builtin:horn': require('./assets/audio/horn.wav'),
  'file:/hawk.mp3': require('./assets/hawk.mp3'),
  'file:/raven.mp3': require('./assets/raven.mp3'),
  'file:/audio/andrew/H1.mp3': require('./assets/audio/andrew/H1.mp3'),
  'file:/audio/andrew/H4 - H1 - M30 - M15 (excited).mp3': require('./assets/audio/andrew/H4 - H1 - M30 - M15 (excited).mp3'),
  'file:/audio/andrew/H4 - H1 - M30 - M15.mp3': require('./assets/audio/andrew/H4 - H1 - M30 - M15.mp3'),
  'file:/audio/andrew/M1.mp3': require('./assets/audio/andrew/M1.mp3'),
  'file:/audio/andrew/M15.mp3': require('./assets/audio/andrew/M15.mp3'),
  'file:/audio/andrew/M2 - M1.mp3': require('./assets/audio/andrew/M2 - M1.mp3'),
  'file:/audio/andrew/M2.mp3': require('./assets/audio/andrew/M2.mp3'),
  'file:/audio/andrew/M3 - M1.mp3': require('./assets/audio/andrew/M3 - M1.mp3'),
  'file:/audio/andrew/M3 - M2 - M1.mp3': require('./assets/audio/andrew/M3 - M2 - M1.mp3'),
  'file:/audio/andrew/M3.mp3': require('./assets/audio/andrew/M3.mp3'),
  'file:/audio/andrew/M30.mp3': require('./assets/audio/andrew/M30.mp3'),
  'file:/audio/andrew/M5.mp3': require('./assets/audio/andrew/M5.mp3'),
  'file:/audio/spuds-grandpa/H1.mp3': require('./assets/audio/spuds-grandpa/H1.mp3'),
  'file:/audio/spuds-grandpa/H4.mp3': require('./assets/audio/spuds-grandpa/H4.mp3'),
  'file:/audio/spuds-grandpa/M1.mp3': require('./assets/audio/spuds-grandpa/M1.mp3'),
  'file:/audio/spuds-grandpa/M15.mp3': require('./assets/audio/spuds-grandpa/M15.mp3'),
  'file:/audio/spuds-grandpa/M2.mp3': require('./assets/audio/spuds-grandpa/M2.mp3'),
  'file:/audio/spuds-grandpa/M3 - M2.mp3': require('./assets/audio/spuds-grandpa/M3 - M2.mp3'),
  'file:/audio/spuds-grandpa/M3.mp3': require('./assets/audio/spuds-grandpa/M3.mp3'),
  'file:/audio/spuds-grandpa/M30.mp3': require('./assets/audio/spuds-grandpa/M30.mp3'),
  'file:/audio/spuds-grandpa/M5.mp3': require('./assets/audio/spuds-grandpa/M5.mp3'),
}

type HiddenLogFrames = Record<Timeframe, boolean>
const DEFAULT_HIDDEN_LOG_FRAMES = Object.fromEntries(TIMEFRAMES.map(tf => [tf, false])) as HiddenLogFrames

interface CloseOffsets { H3: number; H4: number }
const DEFAULT_CLOSE_OFFSETS: CloseOffsets = { H3: 0, H4: 0 }

interface Notice { id: string; text: string }
interface LogEntry { id: string; time: Date; closed: Timeframe[] }

const padTime = (value: number) => String(value).padStart(2, '0')

function isSoundChoice(value: unknown): value is SoundChoice {
  return typeof value === 'string' && SOUND_OPTION_VALUES.has(value as SoundChoice)
}

function loadJson<T>(raw: string | null, fallback: T, pick: (v: unknown) => T): T {
  if (!raw) return fallback
  try { return pick(JSON.parse(raw)) } catch { return fallback }
}

function parseEnabled(raw: string | null): Record<Timeframe, boolean> {
  const result = Object.fromEntries(TIMEFRAMES.map(tf => [tf, false])) as Record<Timeframe, boolean>
  return loadJson(raw, result, (saved) => {
    if (Array.isArray(saved)) for (const tf of saved) if (TIMEFRAMES.includes(tf as Timeframe)) result[tf as Timeframe] = true
    return { ...result }
  })
}

function parseOffsets(raw: string | null): CloseOffsets {
  const result = { ...DEFAULT_CLOSE_OFFSETS }
  return loadJson(raw, result, (saved) => {
    if (saved && typeof saved === 'object') {
      const h3 = (saved as { H3?: unknown }).H3
      const h4 = (saved as { H4?: unknown }).H4
      if (typeof h3 === 'number' && h3 >= 0 && h3 < 3) result.H3 = h3
      if (typeof h4 === 'number' && h4 >= 0 && h4 < 4) result.H4 = h4
    }
    return { ...result }
  })
}

function parseHidden(raw: string | null): HiddenLogFrames {
  const result = { ...DEFAULT_HIDDEN_LOG_FRAMES }
  return loadJson(raw, result, (saved) => {
    if (Array.isArray(saved)) for (const tf of saved) if (TIMEFRAMES.includes(tf as Timeframe)) result[tf as Timeframe] = true
    return { ...result }
  })
}

function parseSounds(raw: string | null): Record<Timeframe, SoundChoice> {
  const result = { ...DEFAULT_SOUND_SETTINGS }
  return loadJson(raw, result, (saved) => {
    if (saved && typeof saved === 'object') {
      for (const tf of TIMEFRAMES) {
        const value = (saved as Record<string, unknown>)[tf]
        if (isSoundChoice(value)) result[tf] = value
      }
    }
    return { ...result }
  })
}

function firstHourFor(tf: Timeframe, offsets: CloseOffsets): number {
  if (tf === 'H3') return offsets.H3
  if (tf === 'H4') return offsets.H4
  return 0
}

function closeSchedule(tf: Timeframe, firstHour: number): string[] {
  const step = DURATIONS[tf] / 60_000
  const count = 1440 / step
  const times: string[] = []
  for (let index = 0; index < count; index++) {
    const total = (firstHour * 60 + index * step) % 1440
    times.push(`${padTime(Math.floor(total / 60))}:${padTime(total % 60)}:00`)
  }
  return times
}

function closeKey(tf: Timeframe, now: Date, offsets: CloseOffsets): number {
  const step = DURATIONS[tf] / 60_000
  const first = firstHourFor(tf, offsets) * 60
  const minutes = now.getHours() * 60 + now.getMinutes()
  let delta = minutes - first
  if (delta < 0) delta += 1440
  const closure = (first + Math.floor(delta / step) * step) % 1440
  const dayOffset = closure > minutes ? -1 : 0
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, Math.floor(closure / 60), closure % 60).getTime()
}

function scheduledCloses(now: Date, schedules: Record<Timeframe, string[]>): LogEntry[] {
  const since = now.getTime() - 24 * 60 * 60 * 1000
  const from = new Date(since)
  const firstDay = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const lastDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const groups = new Map<number, Timeframe[]>()
  for (const day = new Date(firstDay); day.getTime() <= lastDay.getTime(); day.setDate(day.getDate() + 1)) {
    for (const tf of TIMEFRAMES) {
      for (const value of schedules[tf]) {
        const [hours, minutes] = value.split(':').map(Number)
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).getTime()
        if (at < since || at > now.getTime()) continue
        const current = groups.get(at)
        if (current) current.push(tf)
        else groups.set(at, [tf])
      }
    }
  }
  return [...groups.entries()].sort(([a], [b]) => b - a).map(([at, frames]) => ({ id: String(at), time: new Date(at), closed: frames.sort((a, b) => DURATIONS[b] - DURATIONS[a]) }))
}

function fmtTime(d: Date) {
  return `${padTime(d.getHours())}:${padTime(d.getMinutes())}:${padTime(d.getSeconds())}`
}
function fmtDate(d: Date) {
  return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

export default function App() {
  const [time, setTime] = useState(() => new Date())
  const [enabled, setEnabled] = useState<Record<Timeframe, boolean>>(Object.fromEntries(TIMEFRAMES.map(tf => [tf, false])) as Record<Timeframe, boolean>)
  const [notices, setNotices] = useState<Notice[]>([])
  const [logOpen, setLogOpen] = useState(false)
  const [showAllLogs, setShowAllLogs] = useState(false)
  const [logSettingsOpen, setLogSettingsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [closeOffsets, setCloseOffsets] = useState<CloseOffsets>(DEFAULT_CLOSE_OFFSETS)
  const [draftOffsets, setDraftOffsets] = useState<CloseOffsets>(DEFAULT_CLOSE_OFFSETS)
  const [hiddenLogFrames, setHiddenLogFrames] = useState<HiddenLogFrames>(DEFAULT_HIDDEN_LOG_FRAMES)
  const [draftHiddenLogFrames, setDraftHiddenLogFrames] = useState<HiddenLogFrames>(DEFAULT_HIDDEN_LOG_FRAMES)
  const [soundSettings, setSoundSettings] = useState<Record<Timeframe, SoundChoice>>(DEFAULT_SOUND_SETTINGS)
  const [draftSoundSettings, setDraftSoundSettings] = useState<Record<Timeframe, SoundChoice>>(DEFAULT_SOUND_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const prevBlocks = useRef<Partial<Record<Timeframe, number>>>({})

  useEffect(() => {
    ;(async () => {
      const [enabledRaw, offsetsRaw, hiddenRaw, showAllRaw, soundsRaw] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEY),
        AsyncStorage.getItem(CLOSE_OFFSETS_STORAGE_KEY),
        AsyncStorage.getItem(HIDDEN_LOG_FRAMES_STORAGE_KEY),
        AsyncStorage.getItem(SHOW_ALL_LOGS_STORAGE_KEY),
        AsyncStorage.getItem(SOUND_SETTINGS_STORAGE_KEY),
      ])
      setEnabled(parseEnabled(enabledRaw))
      const offs = parseOffsets(offsetsRaw)
      setCloseOffsets(offs); setDraftOffsets(offs)
      const hidden = parseHidden(hiddenRaw)
      setHiddenLogFrames(hidden); setDraftHiddenLogFrames(hidden)
      setShowAllLogs(showAllRaw === 'true')
      const sounds = parseSounds(soundsRaw)
      setSoundSettings(sounds); setDraftSoundSettings(sounds)
      setLoaded(true)
    })()
  }, [])

  useEffect(() => { if (loaded) void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(TIMEFRAMES.filter(tf => enabled[tf]))) }, [enabled, loaded])
  useEffect(() => { if (loaded) void AsyncStorage.setItem(CLOSE_OFFSETS_STORAGE_KEY, JSON.stringify(closeOffsets)) }, [closeOffsets, loaded])
  useEffect(() => { if (loaded) void AsyncStorage.setItem(HIDDEN_LOG_FRAMES_STORAGE_KEY, JSON.stringify(TIMEFRAMES.filter(tf => hiddenLogFrames[tf]))) }, [hiddenLogFrames, loaded])
  useEffect(() => { if (loaded) void AsyncStorage.setItem(SHOW_ALL_LOGS_STORAGE_KEY, String(showAllLogs)) }, [showAllLogs, loaded])
  useEffect(() => { if (loaded) void AsyncStorage.setItem(SOUND_SETTINGS_STORAGE_KEY, JSON.stringify(soundSettings)) }, [soundSettings, loaded])

  const playSoundChoice = useCallback(async (choice: SoundChoice) => {
    const source = SOUND_ASSETS[choice]
    if (!source) return
    try {
      const { sound } = await Audio.Sound.createAsync(source, { shouldPlay: true })
      sound.setOnPlaybackStatusUpdate((status) => { if (status.isLoaded && status.didJustFinish) void sound.unloadAsync() })
    } catch {
      return
    }
  }, [])

  const announce = useCallback((tf: Timeframe, closed: Timeframe[]) => {
    const id = `${Date.now()}-${Math.random()}`
    const internal = closed.filter(timeframe => timeframe !== tf)
    const text = `${tf} closed${internal.length > 0 ? `\nAlso ${internal.join(', ')}` : ''}`
    setNotices(current => [...current, { id, text }])
    setTimeout(() => { setNotices(current => current.filter(notice => notice.id !== id)) }, 20000)
    void playSoundChoice(soundSettings[tf])
  }, [playSoundChoice, soundSettings])

  useEffect(() => {
    const id = setInterval(() => {
      const now = new Date()
      setTime(now)
      const changed: Timeframe[] = []
      for (const tf of TIMEFRAMES) {
        if (!enabled[tf]) continue
        const block = closeKey(tf, now, closeOffsets)
        const previous = prevBlocks.current[tf]
        prevBlocks.current[tf] = block
        if (previous !== undefined && block !== previous) changed.push(tf)
      }
      if (changed.length > 0) {
        const largest = changed.reduce((a, b) => DURATIONS[a] > DURATIONS[b] ? a : b)
        announce(largest, changed.slice().reverse())
      }
    }, 250)
    return () => clearInterval(id)
  }, [enabled, announce, closeOffsets])

  const toggle = (tf: Timeframe) => {
    const next = !enabled[tf]
    setEnabled(current => ({ ...current, [tf]: next }))
    if (next) prevBlocks.current[tf] = closeKey(tf, new Date(), closeOffsets)
    else delete prevBlocks.current[tf]
  }

  const setAllTimeframes = (checked: boolean) => {
    setEnabled(Object.fromEntries(TIMEFRAMES.map(tf => [tf, checked])) as Record<Timeframe, boolean>)
    if (checked) { const now = new Date(); for (const tf of TIMEFRAMES) prevBlocks.current[tf] = closeKey(tf, now, closeOffsets) }
    else prevBlocks.current = {}
  }

  const toggleFocusMode = () => {
    const focusFrames: Timeframe[] = ['M1', 'M2', 'M3', 'M5']
    const next = !focusFrames.every(tf => enabled[tf])
    const now = new Date()
    setEnabled(current => { const updated = { ...current }; for (const tf of focusFrames) updated[tf] = next; return updated })
    if (next) for (const tf of focusFrames) prevBlocks.current[tf] = closeKey(tf, now, closeOffsets)
    else for (const tf of focusFrames) delete prevBlocks.current[tf]
  }

  const schedules = useMemo(() => Object.fromEntries(TIMEFRAMES.map(tf => [tf, closeSchedule(tf, firstHourFor(tf, closeOffsets))])) as Record<Timeframe, string[]>, [closeOffsets])
  const allCloses = scheduledCloses(time, schedules)
  const recentCloses = showAllLogs ? allCloses : allCloses.map(entry => ({ ...entry, closed: entry.closed.filter(tf => !hiddenLogFrames[tf]) })).filter(entry => entry.closed.length > 0)

  const openLogSettings = () => { setDraftOffsets(closeOffsets); setDraftHiddenLogFrames(hiddenLogFrames); setLogSettingsOpen(true) }
  const applyLogSettings = () => { setCloseOffsets(draftOffsets); setHiddenLogFrames(draftHiddenLogFrames); prevBlocks.current.H3 = closeKey('H3', new Date(), draftOffsets); prevBlocks.current.H4 = closeKey('H4', new Date(), draftOffsets); setLogSettingsOpen(false) }
  const resetLogSettings = () => { setDraftOffsets(DEFAULT_CLOSE_OFFSETS); setDraftHiddenLogFrames(DEFAULT_HIDDEN_LOG_FRAMES); setCloseOffsets(DEFAULT_CLOSE_OFFSETS); setHiddenLogFrames(DEFAULT_HIDDEN_LOG_FRAMES); setLogSettingsOpen(false) }
  const openSettings = () => { setDraftSoundSettings(soundSettings); setSettingsOpen(true) }
  const applySettings = () => { setSoundSettings(draftSoundSettings); setSettingsOpen(false) }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable style={styles.logToggle} onPress={() => setLogOpen(v => !v)}><Text style={styles.logToggleText}>Logs</Text></Pressable>
        {logOpen && (
          <View style={styles.logPanel}>
            <View style={styles.logToolbar}>
              <Pressable style={[styles.smallBtn, showAllLogs && styles.smallBtnActive]} onPress={() => setShowAllLogs(v => !v)}><Text style={[styles.smallBtnText, showAllLogs && styles.smallBtnTextActive]}>Show all</Text></Pressable>
              <Pressable style={styles.smallBtn} onPress={openLogSettings}><Text style={styles.smallBtnText}>⚙</Text></Pressable>
            </View>
            <View style={styles.logList}>
              {recentCloses.length === 0 ? <Text style={styles.logEmpty}>No closes in the last 24 hours</Text> : recentCloses.slice(0, 200).map(entry => (
                <View key={entry.id} style={styles.logEntry}>
                  <Text style={styles.logTime}>{entry.time.toLocaleString('en-US', { hour12: false })}</Text>
                  <Text style={styles.logFrames}>{entry.closed.join(', ')}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Text style={styles.clock}>{fmtTime(time)}</Text>
        <Text style={styles.date}>{fmtDate(time)}</Text>

        <View style={styles.timeframes}>
          {TIMEFRAME_GROUPS.map(group => (
            <View style={styles.tfRow} key={group.join('-')}>
              {group.map(tf => {
                const active = enabled[tf]
                const kind = (tf === 'H1' || tf === 'H3' || tf === 'H4') ? 'hourly' : (tf === 'M15' || tf === 'M30') ? 'major' : 'minor'
                return (
                  <Pressable key={tf} onPress={() => toggle(tf)} style={[styles.tfBtn, kind === 'major' && styles.tfMajor, kind === 'hourly' && styles.tfHourly, active && styles.tfActive, active && kind === 'major' && styles.tfMajorActive, active && kind === 'hourly' && styles.tfHourlyActive]}>
                    <Text style={[styles.tfText, kind === 'major' && styles.tfMajorText, kind === 'hourly' && styles.tfHourlyText, active && styles.tfTextActive, active && kind === 'major' && styles.tfMajorTextActive, active && kind === 'hourly' && styles.tfHourlyTextActive]}>{tf}</Text>
                  </Pressable>
                )
              })}
            </View>
          ))}
        </View>

        <View style={styles.actionsRow}>
          <Pressable style={styles.actionBtn} onPress={() => setAllTimeframes(true)}><Text style={styles.actionBtnText}>Check all</Text></Pressable>
          <Pressable style={styles.actionBtn} onPress={() => setAllTimeframes(false)}><Text style={styles.actionBtnText}>Uncheck all</Text></Pressable>
        </View>
        <View style={styles.focusRow}>
          <Pressable style={styles.actionBtn} onPress={toggleFocusMode}><Text style={styles.actionBtnText}>Focus mode</Text></Pressable>
        </View>
        <View style={styles.focusRow}>
          <Pressable style={styles.actionBtn} onPress={openSettings}><Text style={styles.actionBtnText}>Settings</Text></Pressable>
        </View>

        <View style={styles.notices}>
          {notices.map(n => (
            <View key={n.id} style={styles.notice}><Text style={styles.noticeText}>{n.text}</Text><Pressable onPress={() => setNotices(c => c.filter(x => x.id !== n.id))}><Text style={styles.noticeClose}>×</Text></Pressable></View>
          ))}
        </View>
      </ScrollView>

      <Modal visible={logSettingsOpen} transparent animationType="fade" onRequestClose={() => setLogSettingsOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}><Text style={styles.modalTitle}>Log settings</Text><Pressable onPress={() => setLogSettingsOpen(false)}><Text style={styles.closeX}>×</Text></Pressable></View>
            <ScrollView>
              {(['H3', 'H4'] as const).map(tf => (
                <View key={tf} style={styles.settingBlock}>
                  <Text style={styles.settingLabel}>{tf} first close (local)</Text>
                  <View style={styles.optionRow}>
                    {Array.from({ length: tf === 'H3' ? 3 : 4 }, (_, hour) => (
                      <Pressable key={hour} style={[styles.optionChip, draftOffsets[tf] === hour && styles.optionChipActive]} onPress={() => setDraftOffsets(c => ({ ...c, [tf]: hour }))}>
                        <Text style={[styles.optionChipText, draftOffsets[tf] === hour && styles.optionChipTextActive]}>{padTime(hour)}:00</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.previewText}>{closeSchedule(tf, draftOffsets[tf]).join(', ')}</Text>
                </View>
              ))}
              <Text style={styles.sectionTitle}>Hide in log</Text>
              {TIMEFRAME_GROUPS.map(group => (
                <View key={group.join('-')} style={styles.checkRow}>
                  {group.map(tf => (
                    <Pressable key={tf} style={styles.checkItem} onPress={() => setDraftHiddenLogFrames(c => ({ ...c, [tf]: !c[tf] }))}>
                      <Text style={styles.checkBox}>{draftHiddenLogFrames[tf] ? '☑' : '☐'}</Text>
                      <Text style={styles.checkLabel}>{tf}</Text>
                    </Pressable>
                  ))}
                </View>
              ))}
              <View style={styles.modalActions}>
                <Pressable style={styles.resetBtn} onPress={resetLogSettings}><Text style={styles.resetBtnText}>Reset to defaults</Text></Pressable>
                <Pressable style={styles.applyBtn} onPress={applyLogSettings}><Text style={styles.applyBtnText}>Apply</Text></Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}><Text style={styles.modalTitle}>Settings</Text><Pressable onPress={() => setSettingsOpen(false)}><Text style={styles.closeX}>×</Text></Pressable></View>
            <Text style={styles.tabActive}>Sounds</Text>
            <ScrollView>
              {TIMEFRAMES.map(tf => (
                <View key={tf} style={styles.soundRow}>
                  <Text style={styles.soundTf}>{tf}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.soundOptions}>
                    {SOUND_OPTIONS.map(opt => {
                      const selected = draftSoundSettings[tf] === opt.value
                      return (
                        <Pressable key={opt.value} style={[styles.soundChip, selected && styles.soundChipActive]} onPress={() => setDraftSoundSettings(c => ({ ...c, [tf]: opt.value }))}>
                          <Text style={[styles.soundChipText, selected && styles.soundChipTextActive]}>{opt.label}</Text>
                        </Pressable>
                      )
                    })}
                  </ScrollView>
                  <Pressable style={styles.playBtn} onPress={() => void playSoundChoice(draftSoundSettings[tf])}><Text style={styles.playBtnText}>▶</Text></Pressable>
                </View>
              ))}
              <View style={styles.modalActions}>
                <View />
                <Pressable style={styles.applyBtn} onPress={applySettings}><Text style={styles.applyBtnText}>Apply</Text></Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0f0f23' },
  container: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 16, paddingBottom: 60 },
  logToggle: { borderWidth: 2, borderColor: '#00ff8888', backgroundColor: '#0f0f23', paddingVertical: 8, paddingHorizontal: 20, borderRadius: 8, marginBottom: 10 },
  logToggleText: { color: '#00ff88', fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  logPanel: { width: '100%', maxWidth: 720, borderWidth: 1, borderColor: '#00ff88', borderRadius: 8, backgroundColor: '#0f0f23', padding: 12, marginBottom: 16 },
  logToolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  smallBtn: { paddingVertical: 4, paddingHorizontal: 10, borderWidth: 1, borderColor: '#00ff8855', borderRadius: 6 },
  smallBtnActive: { backgroundColor: '#00ff88' },
  smallBtnText: { color: '#00ff88aa', fontSize: 12, fontWeight: '600' },
  smallBtnTextActive: { color: '#06140d' },
  logList: { width: '50%', minWidth: 260, alignSelf: 'center', maxHeight: 260 },
  logEmpty: { paddingTop: 16, color: '#00ff8888', fontSize: 13 },
  logEntry: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#00ff8822' },
  logTime: { color: '#00ff8888', fontSize: 12 },
  logFrames: { color: '#00ff88', fontSize: 12, flexShrink: 1, textAlign: 'right' },
  clock: { fontSize: 64, color: '#00ff88', letterSpacing: 4, marginTop: 10 },
  date: { fontSize: 14, color: '#00ff88aa', letterSpacing: 1, marginTop: 8, marginBottom: 40, textAlign: 'center' },
  timeframes: { gap: 18, alignItems: 'center' },
  tfRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  tfBtn: { paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8, borderWidth: 2, borderColor: '#00ff8833' },
  tfText: { color: '#00ff8855', fontSize: 16, fontWeight: '600', letterSpacing: 1 },
  tfActive: { backgroundColor: '#00ff8822', borderColor: '#00ff88' },
  tfTextActive: { color: '#00ff88' },
  tfMajor: { paddingVertical: 14, paddingHorizontal: 24, borderColor: '#ffaa4444' },
  tfMajorText: { color: '#ffaa44aa', fontSize: 18 },
  tfMajorActive: { backgroundColor: '#ffaa4422', borderColor: '#ffaa44' },
  tfMajorTextActive: { color: '#ffaa44' },
  tfHourly: { paddingVertical: 16, paddingHorizontal: 28, borderColor: '#bb66ff44' },
  tfHourlyText: { color: '#bb66ffaa', fontSize: 20 },
  tfHourlyActive: { backgroundColor: '#bb66ff22', borderColor: '#bb66ff' },
  tfHourlyTextActive: { color: '#bb66ff' },
  actionsRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  focusRow: { flexDirection: 'row', marginTop: 10 },
  actionBtn: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#ffffff33', borderRadius: 6 },
  actionBtnText: { color: '#ffffff88', fontSize: 13 },
  notices: { marginTop: 24, alignItems: 'center', gap: 8, width: '100%' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#00ff8822', borderWidth: 1, borderColor: '#00ff88', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14, maxWidth: 420 },
  noticeText: { color: '#00ff88', fontSize: 13, flexShrink: 1 },
  noticeClose: { color: '#00ff88aa', fontSize: 18, lineHeight: 18 },
  modalOverlay: { flex: 1, backgroundColor: '#000a', alignItems: 'center', justifyContent: 'center', padding: 16 },
  modalCard: { width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: '#0f0f23', borderWidth: 1, borderColor: '#00ff88', borderRadius: 12, padding: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { color: '#00ff88', fontSize: 16, fontWeight: '600', letterSpacing: 1 },
  closeX: { color: '#00ff88aa', fontSize: 28, lineHeight: 28, paddingHorizontal: 6 },
  tabActive: { color: '#00ff88', alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#00ff8844', borderRadius: 6, marginBottom: 10, overflow: 'hidden' },
  settingBlock: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#00ff8822', gap: 8 },
  settingLabel: { color: '#00ff88', fontSize: 13 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: { paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: '#00ff8855', borderRadius: 6 },
  optionChipActive: { backgroundColor: '#00ff8822', borderColor: '#00ff88' },
  optionChipText: { color: '#00ff88aa', fontSize: 12 },
  optionChipTextActive: { color: '#00ff88' },
  previewText: { color: '#00ff8888', fontSize: 11, lineHeight: 16 },
  sectionTitle: { color: '#00ff88', fontSize: 13, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#00ff8822', marginTop: 4 },
  checkRow: { flexDirection: 'row', gap: 14, marginTop: 10, flexWrap: 'wrap' },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkBox: { color: '#00ff88', fontSize: 16 },
  checkLabel: { color: '#00ff88', fontSize: 13 },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, gap: 12 },
  resetBtn: { paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#00ff8855', borderRadius: 6 },
  resetBtnText: { color: '#00ff88aa', fontSize: 13 },
  applyBtn: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: '#00ff88', borderRadius: 6, backgroundColor: '#00ff8811' },
  applyBtnText: { color: '#00ff88', fontSize: 13, fontWeight: '600' },
  soundRow: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#00ff8822', gap: 8 },
  soundTf: { color: '#00ff88', fontSize: 14, fontWeight: '700' },
  soundOptions: { gap: 8, paddingVertical: 2 },
  soundChip: { paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: '#00ff8855', borderRadius: 6 },
  soundChipActive: { backgroundColor: '#00ff8822', borderColor: '#00ff88' },
  soundChipText: { color: '#00ff88aa', fontSize: 11 },
  soundChipTextActive: { color: '#00ff88' },
  playBtn: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: '#00ff8855', borderRadius: 6 },
  playBtnText: { color: '#00ff88', fontSize: 13 },
})
